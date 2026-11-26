import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError, errorMessage, publicOrigin } from "../../api/client";
import { api } from "../../api/endpoints";
import type { Category, ComponentOut, PriceLine } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import {
  addItem,
  EMPTY_DRAFT,
  fromSavedBuild,
  hasUnsavedWork,
  removeItem,
  replaceItem,
  setName,
  setQty,
  toItemsIn,
} from "../../draft/draft";
import { getDraft, rememberComponent, updateDraft, useDraft } from "../../draft/draftStore";
import { dropMissingComponents } from "../../draft/dropMissing";
import { formatMoney } from "../../lib/format";
import { copyText, useDocumentTitle } from "../../lib/hooks";
import { ConfirmDialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows, Spinner } from "../../ui/States";
import { showToast } from "../../ui/toast";
import { CompatPanel, issueKey } from "./CompatPanel";
import { Picker } from "./Picker";
import { PriceTable } from "./PriceTable";
import { SlotList } from "./SlotList";
import { useEvaluation } from "./useEvaluation";
import "./configurator.css";

const DEFAULT_BUILD_NAME = "Новая сборка";

export function shareUrl(token: string): string {
  return `${publicOrigin()}/b/${token}`;
}

/** `/` — the working draft. */
export function ConfiguratorPage() {
  useDocumentTitle("Конфигуратор");
  return <Configurator />;
}

/** `/builds/:id` — loads a saved build into the draft, then shows the same configurator. */
export function BuildEditorPage() {
  const { id } = useParams();
  const buildId = Number(id);
  const valid = Number.isInteger(buildId) && buildId > 0;
  const draft = useDraft();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["build", buildId],
    queryFn: ({ signal }) => api.build(buildId, signal),
    enabled: valid,
    staleTime: 0,
  });
  useDocumentTitle(draft.buildId === buildId && draft.name ? draft.name : "Сборка");

  const build = query.data;
  const isCurrent = draft.buildId === buildId;
  // Opening another build must not silently destroy unsaved work.
  const needsConfirm = Boolean(build) && !isCurrent && hasUnsavedWork(draft);

  useEffect(() => {
    if (!build) return;
    const current = getDraft();
    if (current.buildId === build.id) {
      // Same build already open: take the server version unless there are local edits.
      if (!current.dirty) updateDraft(fromSavedBuild(build));
    } else if (!hasUnsavedWork(current)) {
      updateDraft(fromSavedBuild(build));
    }
  }, [build]);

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
  if (isCurrent) return <Configurator />;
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
  if (needsConfirm && build) {
    return (
      <div className="page">
        <ConfirmDialog
          title={`Открыть сборку «${build.name}»?`}
          confirmLabel="Открыть"
          onConfirm={() => updateDraft(fromSavedBuild(build))}
          onCancel={() => navigate("/")}
        >
          <p>В конфигураторе есть несохранённые изменения. Если открыть другую сборку, они будут потеряны.</p>
        </ConfirmDialog>
      </div>
    );
  }
  return (
    <div className="page">
      <SkeletonRows rows={8} height={64} />
    </div>
  );
}

function Configurator() {
  const draft = useDraft();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const items = useMemo(() => toItemsIn(draft), [draft]);
  const evaluation = useEvaluation(items);
  const result = draft.items.length > 0 ? evaluation.data : null;

  const [picker, setPicker] = useState<{ category: Category; replaceId?: number } | null>(null);
  const [selectedIssue, setSelectedIssue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);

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
    const current = getDraft();
    if (current.items.length === 0 || saveInFlight.current) return;
    if (!user) {
      showToast("Войдите, чтобы сохранить сборку. Конфигурация никуда не денется.", "info");
      navigate("/login", { state: { from: `${location.pathname}?save=1` } });
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    try {
      const name = current.name.trim() || DEFAULT_BUILD_NAME;
      const payload = { name, items: toItemsIn(current) };
      const build =
        current.buildId !== null ? await api.updateBuild(current.buildId, payload) : await api.createBuild(payload);
      let token = build.share_token;
      if (!token) {
        try {
          token = (await api.shareBuild(build.id)).share_token;
        } catch (error) {
          showToast(`Сборка сохранена, но ссылку создать не удалось: ${errorMessage(error)}`, "warning");
        }
      }
      const saved = { ...build, share_token: token };
      queryClient.setQueryData(["build", build.id], saved);
      void queryClient.invalidateQueries({ queryKey: ["builds"] });
      updateDraft(fromSavedBuild(saved));
      showToast("Сборка сохранена", "ok");
      if (location.pathname !== `/builds/${build.id}`) navigate(`/builds/${build.id}`, { replace: true });
    } catch (error) {
      if (!dropMissingComponents(error)) showToast(errorMessage(error), "error");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }, [user, navigate, location.pathname, queryClient]);

  // Returning from /login with ?save=1 finishes the interrupted save.
  useEffect(() => {
    if (searchParams.get("save") !== "1" || authLoading) return;
    const next = new URLSearchParams(searchParams);
    next.delete("save");
    setSearchParams(next, { replace: true });
    if (user) void save();
  }, [searchParams, setSearchParams, authLoading, user, save]);

  function startNew() {
    updateDraft(EMPTY_DRAFT);
    setSelectedIssue(null);
    setConfirmNew(false);
    if (location.pathname !== "/") navigate("/");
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

  const saved = draft.buildId !== null;
  const empty = draft.items.length === 0;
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
                <span className="badge badge-warn">
                  <Icon name="alert" size={12} />
                  Есть несохранённые изменения
                </span>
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
            onClick={() => (hasUnsavedWork(draft) ? setConfirmNew(true) : startNew())}
            disabled={empty && !saved}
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
            lines={lines}
            highlighted={highlighted}
            onPick={(category, replaceId) => setPicker({ category, replaceId })}
            onRemove={(id) => updateDraft((d) => removeItem(d, id))}
            onQty={(id, qty) => updateDraft((d) => setQty(d, id, qty))}
          />
        </section>

        <aside className="cfg-side">
          {evaluation.error && !empty ? (
            <div className="panel">
              <ErrorState title="Не удалось проверить сборку" error={evaluation.error} onRetry={evaluation.retry} compact>
                <button type="button" className="link-btn" onClick={startNew}>
                  Очистить сборку
                </button>
              </ErrorState>
            </div>
          ) : null}
          <CompatPanel
            compat={result?.compat ?? null}
            loading={evaluation.loading && !empty}
            hasItems={!empty}
            selectedKey={selectedIssue}
            onSelect={setSelectedIssue}
          />
          {result ? (
            <a className="panel cfg-total" href="#prices">
              <span className="muted">Минимальная стоимость</span>
              <strong>{formatMoney(result.pricing.min_total)}</strong>
              <span className="faint">Сравнение по магазинам ниже</span>
            </a>
          ) : null}
        </aside>
      </div>

      <div id="prices" className="cfg-prices">
        {result ? (
          <PriceTable pricing={result.pricing} stale={!evaluation.fresh} />
        ) : empty ? (
          <div className="panel">
            <EmptyState title="Здесь появится сравнение цен" compact>
              <p>
                Добавьте детали в сборку: покажем цены в DNS, Ситилинке и Ozon и посчитаем минимальную стоимость. Можно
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
          <p>
            {saved
              ? `Несохранённые изменения в сборке «${draft.name || DEFAULT_BUILD_NAME}» будут потеряны. Сама сборка останется в «Моих сборках».`
              : "Текущая конфигурация не сохранена и будет удалена."}
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
