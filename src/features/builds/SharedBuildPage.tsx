import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { api } from "../../api/endpoints";
import type { ComponentOut, PriceLine } from "../../api/types";
import { fromSharedBuild, hasUnsavedWork } from "../../draft/draft";
import { activateDraft, readDraft, rememberComponent, writeDraft } from "../../draft/draftStore";
import { formatDateTime } from "../../lib/format";
import { useDocumentTitle } from "../../lib/hooks";
import { ConfirmDialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows } from "../../ui/States";
import { showToast } from "../../ui/toast";
import { CompatPanel, issueKey } from "../configurator/CompatPanel";
import { PriceTable } from "../configurator/PriceTable";
import { SlotList } from "../configurator/SlotList";
import "../configurator/configurator.css";
import "./builds.css";

/** `/b/:token` — public read-only view of a shared build. */
export function SharedBuildPage() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["shared", token],
    queryFn: ({ signal }) => api.sharedBuild(token, signal),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const build = query.data;
  useDocumentTitle(build?.name ?? "Сборка по ссылке");

  const [selectedIssue, setSelectedIssue] = useState<string | null>(null);
  const [confirmCopy, setConfirmCopy] = useState(false);

  const view = useMemo(() => {
    if (!build) return null;
    const components = new Map<number, ComponentOut>(build.items.map((i) => [i.component.id, i.component]));
    const lines = new Map<number, PriceLine>(build.pricing.lines.map((l) => [l.component_id, l]));
    // Read-only "draft" with the real quantities of the shared build.
    const draft = {
      ...fromSharedBuild(build.name, build.items),
      items: build.items.map((i) => ({ componentId: i.component.id, category: i.component.category, qty: i.qty })),
    };
    return { components, lines, draft };
  }, [build]);

  const highlighted = useMemo(() => {
    const issue = build?.compat.issues.find((i) => issueKey(i) === selectedIssue);
    return new Set(issue?.component_ids ?? []);
  }, [build, selectedIssue]);

  function copyToConfigurator() {
    if (!build) return;
    build.items.forEach((item) => rememberComponent(item.component));
    // Always into the anonymous draft, whatever this tab was editing before.
    writeDraft("new", fromSharedBuild(build.name, build.items));
    activateDraft("new");
    showToast("Сборка скопирована в конфигуратор", "ok");
    navigate("/");
  }

  if (query.isLoading) {
    return (
      <div className="page">
        <SkeletonRows rows={8} height={60} />
      </div>
    );
  }
  if (query.isError || !build || !view) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="page">
        <div className="panel">
          <ErrorState
            title={notFound ? "Сборка недоступна" : "Не удалось открыть сборку"}
            error={query.error ?? undefined}
            onRetry={notFound ? undefined : () => void query.refetch()}
          >
            <Link to="/" className="btn">
              Собрать свой компьютер
            </Link>
          </ErrorState>
        </div>
      </div>
    );
  }

  return (
    <div className="page cfg">
      <div className="shared-head">
        <div>
          <h1 data-testid="shared-build-title">{build.name}</h1>
          <p className="muted">Сборка по ссылке, только для просмотра. Обновлена {formatDateTime(build.updated_at)}.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => (hasUnsavedWork(readDraft("new")) ? setConfirmCopy(true) : copyToConfigurator())}
          disabled={build.items.length === 0}
          data-testid="copy-to-configurator"
        >
          <Icon name="copy" />
          Скопировать в конфигуратор
        </button>
      </div>

      {build.items.length === 0 ? (
        <div className="panel">
          <EmptyState title="В этой сборке пока нет деталей" />
        </div>
      ) : (
        <>
          <div className="cfg-grid">
            <section aria-label="Детали сборки">
              <SlotList
                draft={view.draft}
                components={view.components}
                compat={build.compat}
                lines={view.lines}
                highlighted={highlighted}
                onPick={() => undefined}
                onRemove={() => undefined}
                onQty={() => undefined}
                readOnly
              />
            </section>
            <aside className="cfg-side">
              <CompatPanel compat={build.compat} verdict="fresh" selectedKey={selectedIssue} onSelect={setSelectedIssue} />
            </aside>
          </div>
          <div className="cfg-prices">
            <PriceTable pricing={build.pricing} />
          </div>
        </>
      )}

      {confirmCopy ? (
        <ConfirmDialog
          title="Заменить текущую конфигурацию?"
          confirmLabel="Заменить"
          onConfirm={copyToConfigurator}
          onCancel={() => setConfirmCopy(false)}
        >
          <p>В конфигураторе есть несохранённые изменения. Они будут заменены деталями этой сборки.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
