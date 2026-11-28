import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError, errorMessage, publicOrigin } from "../../api/client";
import { api } from "../../api/endpoints";
import type { Category, ComponentOut, PriceLine } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { addItem, fromSavedBuild, hasUnsavedWork, removeItem, replaceItem, setName, setQty, toItemsIn } from "../../draft/draft";
import {
  activateDraft,
  buildContext,
  readDraft,
  rememberComponent,
  removeDraft,
  updateDraft,
  useActiveContext,
  useDraft,
  writeDraft,
  type DraftContext,
} from "../../draft/draftStore";
import { dropMissingComponents } from "../../draft/dropMissing";
import { formatMoney } from "../../lib/format";
import { copyText, useDocumentTitle } from "../../lib/hooks";
import { ConfirmDialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows, Spinner } from "../../ui/States";
import { showToast } from "../../ui/toast";
import { CompatPanel, issueKey, type Verdict } from "./CompatPanel";
import { Picker } from "./Picker";
import { PriceTable } from "./PriceTable";
import { SlotList } from "./SlotList";
import { useEvaluation } from "./useEvaluation";
import "./configurator.css";

const DEFAULT_BUILD_NAME = "Новая сборка";

export function shareUrl(token: string): string {
  return `${publicOrigin()}/b/${token}`;
}

/**
 * Makes `context` the draft this tab works on. Returns false for the one
 * render before the switch has happened (or when there is no context).
 */
function useDraftContext(context: DraftContext | null): boolean {
  const active = useActiveContext();
  useLayoutEffect(() => {
    if (context) activateDraft(context);
  }, [context]);
  return context !== null && active === context;
}

function PageSkeleton() {
  return (
    <div className="page">
      <SkeletonRows rows={8} height={64} />
    </div>
  );
}

/** `/` — the anonymous, not yet saved build. */
export function ConfiguratorPage() {
  useDocumentTitle("Конфигуратор");
  const ready = useDraftContext("new");
  return ready ? <Configurator context="new" /> : <PageSkeleton />;
}

/** `/builds/:id` — a saved build with its own local draft, in the same configurator. */
export function BuildEditorPage() {
  const { id } = useParams();
  const buildId = Number(id);
  const valid = Number.isInteger(buildId) && buildId > 0;
  const context = valid ? buildContext(buildId) : null;
  const ready = useDraftContext(context);
  const draft = useDraft();
  const query = useQuery({
    queryKey: ["build", buildId],
    queryFn: ({ signal }) => api.build(buildId, signal),
    enabled: valid,
    staleTime: 0,
  });
  const loaded = ready && draft.buildId === buildId;
  useDocumentTitle(loaded && draft.name ? draft.name : "Сборка");

  const build = query.data;
  useEffect(() => {
    if (!build || !context) return;
    const local = readDraft(context);
    // Take the server version unless this build has unsaved local edits.
    if (local.buildId !== build.id || !local.dirty) writeDraft(context, fromSavedBuild(build));
  }, [build, context]);

  if (!valid) {
    return (
      <div className="page">
        <div className="panel">
          <ErrorState title="Сборка не найдена">
            <Link to="/builds" className="btn">
              К моим сборкам
            </Link>
          </ErrorState>
        </div>
      </div>
    );
  }
  if (loaded && context) return <Configurator context={context} />;
  if (query.isError) {
    return (
      <div className="page">
        <div className="panel">
          <ErrorState
            title="Не удалось открыть сборку"
            error={query.error}
            onRetry={query.error instanceof ApiError && query.error.status === 404 ? undefined : () => void query.refetch()}
          >
            <Link to="/builds" className="btn">
              К моим сборкам
            </Link>
          </ErrorState>
        </div>
      </div>
    );
  }
  return <PageSkeleton />;
}

function Configurator({ context }: { context: DraftContext }) {
  const draft = useDraft();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const items = useMemo(() => toItemsIn(draft), [draft]);
  const evaluation = useEvaluation(items);
  const empty = draft.items.length === 0;
  // Last result we have; it may describe an earlier item list (see `verdict`).
  const result = empty ? null : evaluation.data;
  // A verdict is shown as current only when it was computed for exactly these items.
  const verdict: Verdict = empty
    ? "idle"
    : evaluation.fresh && result
      ? "fresh"
      : evaluation.error
        ? "failed"
        : "checking";

  const [picker, setPicker] = useState<{ category: Category; replaceId?: number } | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  const components = useMemo(() => {
    const map = new Map<number, ComponentOut>();
    for (const item of result?.items ?? []) map.set(item.component.id, item.component);
    return map;
  }, [result]);
  const lines = useMemo(() => {
    const map = new Map<number, PriceLine>();
    // Prices of a stale result are only valid for lines whose quantity did not change.
    for (const line of result?.pricing.lines ?? []) {
      const item = draft.items.find((i) => i.componentId === line.component_id);
      if (item && item.qty === line.qty) map.set(line.component_id, line);
    }
    return map;
  }, [result, draft.items]);

  // Toast for conflicts that appeared after a change (not for the first load).
  const knownIssues = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (draft.items.length === 0) {
      knownIssues.current = new Set();
      return;
    }
    if (!evaluation.data || !evaluation.fresh) return;
    const current = new Set(evaluation.data.compat.issues.map(issueKey));
    const previous = knownIssues.current;
    if (previous) {
      const fresh = evaluation.data.compat.issues.filter((i) => !previous.has(issueKey(i)));
      // A long list would only be noise: the panel shows everything anyway.
      for (const issue of fresh.filter((i) => i.component_ids.length > 0).slice(0, 3)) {
        showToast(issue.message, issue.severity === "error" ? "error" : "warning");
      }
    }
    knownIssues.current = current;
  }, [evaluation.data, evaluation.fresh, draft.items.length]);

  // Parts that vanished from the catalogue are removed from the draft; the
  // changed item list triggers a new check by itself.
  useEffect(() => {
    if (evaluation.error) dropMissingComponents(evaluation.error);
  }, [evaluation.error]);

  const highlighted = useMemo(() => {
    const issue = result?.compat.issues.find((i) => issueKey(i) === selectedIssue);
    return new Set(issue?.component_ids ?? []);
  }, [result, selectedIssue]);

  const onSelectPart = useCallback(
    (component: ComponentOut) => {
      rememberComponent(component);
      const part = { componentId: component.id, category: component.category };
      const replaceId = picker?.replaceId;
      if (replaceId !== undefined) {
        updateDraft((d) => replaceItem(d, replaceId, part));
      } else {
        let outcome = "added";
        updateDraft((d) => {
          const next = addItem(d, part);
          outcome = next.result;
          return next.draft;
        });
        if (outcome === "limit") showToast("Больше добавить нельзя: достигнут предел количества.", "warning");
      }
      setPicker(null);
    },
    [picker],
  );

  const saveInFlight = useRef(false);
  const save = useCallback(async () => {
    const sent = readDraft(context);
    if (sent.items.length === 0 || saveInFlight.current) return;
    if (!user) {
      showToast("Войдите, чтобы сохранить сборку. Конфигурация никуда не денется.", "info");
      navigate("/login", { state: { from: `${location.pathname}?save=1` } });
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    try {
      const name = sent.name.trim() || DEFAULT_BUILD_NAME;
      const payload = { name, items: toItemsIn(sent) };
      const build = sent.buildId !== null ? await api.updateBuild(sent.buildId, payload) : await api.createBuild(payload);
      let token = build.share_token;
      if (!token) {
        try {
          token = (await api.shareBuild(build.id)).share_token;
        } catch (error) {
          showToast(`Сборка сохранена, но ссылку создать не удалось: ${errorMessage(error)}`, "warning");
        }
      }
      const saved = { ...build, share_token: token };
      const target = buildContext(build.id);
      // The user may have kept editing while the request was in flight. Those
      // edits win: only the build id and the link are attached, and the draft
      // stays marked as unsaved.
      const latest = readDraft(context);
      const editedMeanwhile = latest !== sent;
      writeDraft(
        target,
        editedMeanwhile ? { ...latest, buildId: build.id, shareToken: token, dirty: true } : fromSavedBuild(saved),
      );
      if (context !== target) {
        // The anonymous draft became a saved build: continue in its own context.
        activateDraft(target);
        removeDraft(context);
      }
      queryClient.setQueryData(["build", build.id], saved);
      void queryClient.invalidateQueries({ queryKey: ["builds"] });
      showToast(
        editedMeanwhile ? "Сборка сохранена. Изменения, сделанные во время сохранения, ещё не сохранены." : "Сборка сохранена",
        editedMeanwhile ? "warning" : "ok",
      );
      if (location.pathname !== `/builds/${build.id}`) navigate(`/builds/${build.id}`, { replace: true });
    } catch (error) {
      if (!dropMissingComponents(error)) showToast(errorMessage(error), "error");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }, [context, user, navigate, location.pathname, queryClient]);

  // Returning from /login with ?save=1 finishes the interrupted save.
  useEffect(() => {
    if (searchParams.get("save") !== "1" || authLoading) return;
    const next = new URLSearchParams(searchParams);
    next.delete("save");
    setSearchParams(next, { replace: true });
    if (user) void save();
  }, [searchParams, setSearchParams, authLoading, user, save]);

  const saved = draft.buildId !== null;

  /** «Новая сборка»: from a saved build just go to the anonymous draft; there, clear it. */
  function startNew() {
    setSelectedIssue(null);
    setConfirmNew(false);
    if (context === "new") removeDraft("new");
    else navigate("/");
  }

  /** Throw away local edits of a saved build and take the server version again. */
  async function discardChanges() {
    if (draft.buildId === null) return;
    setDiscarding(true);
    try {
      const build = await api.build(draft.buildId);
      queryClient.setQueryData(["build", build.id], build);
      writeDraft(context, fromSavedBuild(build));
      showToast("Изменения отменены", "info");
    } catch (error) {
      showToast(errorMessage(error), "error");
    } finally {
      setDiscarding(false);
    }
  }

  async function changeShare(action: "open" | "close" | "regenerate") {
    if (draft.buildId === null) return;
    setShareBusy(true);
    try {
      if (action === "close") {
        await api.unshareBuild(draft.buildId);
        updateDraft((d) => ({ ...d, shareToken: null }));
        showToast("Доступ по ссылке закрыт", "ok");
      } else {
        const share = await api.shareBuild(draft.buildId, action === "regenerate");
        updateDraft((d) => ({ ...d, shareToken: share.share_token }));
        showToast(action === "regenerate" ? "Создана новая ссылка, старая больше не работает" : "Доступ по ссылке открыт", "ok");
      }
      void queryClient.invalidateQueries({ queryKey: ["builds"] });
    } catch (error) {
      showToast(errorMessage(error), "error");
    } finally {
      setShareBusy(false);
    }
  }

  const link = draft.shareToken ? shareUrl(draft.shareToken) : null;

  return (
    <div className="page cfg">
      <div className="cfg-bar">
        <div className="cfg-name">
          <label htmlFor="build-name" className="sr-only">
            Название сборки
          </label>
          <input
            id="build-name"
            className="input cfg-name-input"
            value={draft.name}
            maxLength={120}
            placeholder={DEFAULT_BUILD_NAME}
            onChange={(e) => updateDraft((d) => setName(d, e.target.value))}
            data-testid="build-name-input"
          />
          <span className="cfg-state" data-testid="build-state" data-dirty={String(draft.dirty)}>
            {saved ? (
              draft.dirty ? (
                <>
                  <span className="badge badge-warn">
                    <Icon name="alert" size={12} />
                    Есть несохранённые изменения
                  </span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => void discardChanges()}
                    disabled={discarding || saving}
                    data-testid="discard-changes"
                  >
                    Отменить
                  </button>
                </>
              ) : (
                <span className="badge badge-ok">
                  <Icon name="check" size={12} />
                  Сохранено
                </span>
              )
            ) : empty ? null : (
              <span className="badge" title="Черновик хранится в этом браузере, пока вы его не сохраните">
                Черновик на этом устройстве
              </span>
            )}
          </span>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => (context === "new" && hasUnsavedWork(draft) ? setConfirmNew(true) : startNew())}
            disabled={context === "new" && empty}
            data-testid="new-build"
          >
            Новая сборка
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void save()}
            disabled={empty || saving || (saved && !draft.dirty)}
            data-testid="save-build"
          >
            {saving ? <Spinner label="Сохраняем" /> : null}
            {saved ? "Сохранить изменения" : "Сохранить"}
          </button>
        </div>
      </div>

      {saved ? (
        <div className="cfg-share panel">
          <Icon name="link" />
          {link ? (
            <>
              <label htmlFor="share-link" className="cfg-share-label">
                Публичная ссылка
              </label>
              <input
                id="share-link"
                className="input cfg-share-input"
                readOnly
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                data-testid="share-link"
              />
              <button
                type="button"
                className="btn"
                data-testid="copy-share-link"
                onClick={() =>
                  void copyText(link).then((ok) =>
                    showToast(ok ? "Ссылка скопирована" : "Не удалось скопировать. Выделите ссылку и скопируйте вручную.", ok ? "ok" : "warning"),
                  )
                }
              >
                <Icon name="copy" />
                Скопировать ссылку
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void changeShare("regenerate")} disabled={shareBusy}>
                Новая ссылка
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => void changeShare("close")} disabled={shareBusy}>
                Закрыть доступ
              </button>
            </>
          ) : (
            <>
              <span className="grow muted">Сборку видите только вы.</span>
              <button type="button" className="btn" onClick={() => void changeShare("open")} disabled={shareBusy}>
                Открыть доступ по ссылке
              </button>
            </>
          )}
        </div>
      ) : null}

      <div className="cfg-grid">
        <section aria-label="Слоты сборки">
          <SlotList
            draft={draft}
            components={components}
            compat={result?.compat ?? null}
            stale={verdict !== "fresh"}
            lines={lines}
            highlighted={highlighted}
            onPick={(category, replaceId) => setPicker({ category, replaceId })}
            onRemove={(id) => updateDraft((d) => removeItem(d, id))}
            onQty={(id, qty) => updateDraft((d) => setQty(d, id, qty))}
          />
        </section>

        <aside className="cfg-side">
          <CompatPanel
            compat={result?.compat ?? null}
            verdict={verdict}
            error={evaluation.error}
            onRetry={evaluation.retry}
            onClear={() => removeDraft(context)}
            selectedKey={selectedIssue}
            onSelect={setSelectedIssue}
          />
          {result ? (
            <a className={`panel cfg-total${verdict === "fresh" ? "" : " cfg-total-stale"}`} href="#prices">
              <span className="muted">Минимальная стоимость</span>
              <strong>{formatMoney(result.pricing.min_total)}</strong>
              <span className="faint">Сравнение по магазинам ниже</span>
            </a>
          ) : null}
        </aside>
      </div>

      <div id="prices" className="cfg-prices">
        {result ? (
          <PriceTable pricing={result.pricing} stale={verdict !== "fresh"} />
        ) : empty ? (
          <div className="panel">
            <EmptyState title="Здесь появится сравнение цен" compact>
              <p>
                Добавьте детали в сборку: покажем цены в DNS, Ситилинке и Регарде и посчитаем минимальную стоимость. Можно
                начать и с <Link to="/catalog">каталога</Link>.
              </p>
            </EmptyState>
          </div>
        ) : evaluation.error ? null : (
          <SkeletonRows rows={4} height={48} />
        )}
      </div>

      {picker ? (
        <Picker
          category={picker.category}
          items={items}
          replaceId={picker.replaceId}
          currentIds={draft.items.filter((i) => i.category === picker.category).map((i) => i.componentId)}
          onSelect={onSelectPart}
          onClose={() => setPicker(null)}
        />
      ) : null}

      {confirmNew ? (
        <ConfirmDialog
          title="Начать новую сборку?"
          confirmLabel="Начать новую"
          danger
          onConfirm={startNew}
          onCancel={() => setConfirmNew(false)}
        >
          <p>Текущая конфигурация не сохранена и будет удалена.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
