import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import type { BuildSummary } from "../../api/types";
import { detach } from "../../draft/draft";
import { updateDraft } from "../../draft/draftStore";
import { countOf, formatDateTime, formatMoney, formatRelativeDate, WORDS } from "../../lib/format";
import { copyText, useDocumentTitle } from "../../lib/hooks";
import { shareUrl } from "../configurator/ConfiguratorPage";
import { ConfirmDialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows } from "../../ui/States";
import { showToast } from "../../ui/toast";
import "./builds.css";

function CompatBadge({ build }: { build: BuildSummary }) {
  if (build.items_count === 0) return <span className="badge">пустая</span>;
  if (!build.compatible) {
    return (
      <span className="badge badge-err">
        <Icon name="error" size={12} />
        {countOf(build.errors_count, WORDS.error)}
      </span>
    );
  }
  if (build.warnings_count > 0) {
    return (
      <span className="badge badge-warn">
        <Icon name="alert" size={12} />
        {countOf(build.warnings_count, WORDS.warning)}
      </span>
    );
  }
  return (
    <span className="badge badge-ok">
      <Icon name="check" size={12} />
      совместима
    </span>
  );
}

export function BuildsPage() {
  useDocumentTitle("Мои сборки");
  const queryClient = useQueryClient();
  const builds = useQuery({ queryKey: ["builds"], queryFn: ({ signal }) => api.builds(signal) });
  const [toDelete, setToDelete] = useState<BuildSummary | null>(null);

  const remove = useMutation({
    mutationFn: (build: BuildSummary) => api.deleteBuild(build.id),
    onSuccess: (_, build) => {
      // The configurator may still hold this build: keep its parts as an unsaved draft.
      updateDraft((d) => (d.buildId === build.id ? detach(d) : d));
      queryClient.removeQueries({ queryKey: ["build", build.id] });
      void queryClient.invalidateQueries({ queryKey: ["builds"] });
      showToast(`Сборка «${build.name}» удалена`, "ok");
      setToDelete(null);
    },
    onError: (error) => showToast(errorMessage(error), "error"),
  });

  return (
    <div className="page">
      <div className="page-head">
        <h1>Мои сборки</h1>
        <Link to="/" className="btn">
          В конфигуратор
        </Link>
      </div>

      {builds.isLoading ? (
        <SkeletonRows rows={4} height={56} />
      ) : builds.isError ? (
        <div className="panel">
          <ErrorState error={builds.error} onRetry={() => void builds.refetch()} />
        </div>
      ) : builds.data && builds.data.length === 0 ? (
        <div className="panel">
          <EmptyState title="Сохранённых сборок пока нет">
            <p>Соберите конфигурацию и нажмите «Сохранить»: она появится здесь, и ей можно будет поделиться по ссылке.</p>
            <Link to="/" className="btn btn-primary">
              Собрать компьютер
            </Link>
          </EmptyState>
        </div>
      ) : (
        <div className="panel builds">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Название</th>
                <th scope="col">Совместимость</th>
                <th scope="col" className="num">
                  Деталей
                </th>
                <th scope="col" className="num">
                  Минимальная стоимость
                </th>
                <th scope="col">Изменена</th>
                <th scope="col">Ссылка</th>
                <th scope="col">
                  <span className="sr-only">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {builds.data?.map((build) => (
                <tr key={build.id} data-testid={`build-row-${build.id}`}>
                  <td>
                    <Link to={`/builds/${build.id}`} className="builds-name">
                      {build.name}
                    </Link>
                  </td>
                  <td>
                    <CompatBadge build={build} />
                  </td>
                  <td className="num">{build.items_count}</td>
                  <td className="num">
                    <strong>{build.items_count > 0 ? formatMoney(build.min_total) : "—"}</strong>
                  </td>
                  <td>
                    <time dateTime={build.updated_at} title={formatDateTime(build.updated_at)}>
                      {formatRelativeDate(build.updated_at)}
                    </time>
                  </td>
                  <td>
                    {build.share_token ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          void copyText(shareUrl(build.share_token as string)).then((ok) =>
                            showToast(ok ? "Ссылка скопирована" : "Не удалось скопировать ссылку", ok ? "ok" : "warning"),
                          )
                        }
                        aria-label={`Скопировать ссылку на сборку «${build.name}»`}
                      >
                        <Icon name="copy" size={14} />
                        Скопировать
                      </button>
                    ) : (
                      <span className="faint">закрыта</span>
                    )}
                  </td>
                  <td className="num">
                    <span className="row" style={{ justifyContent: "flex-end" }}>
                      <Link to={`/builds/${build.id}`} className="btn btn-sm">
                        Открыть
                      </Link>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost btn-icon"
                        onClick={() => setToDelete(build)}
                        aria-label={`Удалить сборку «${build.name}»`}
                        title="Удалить"
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {toDelete ? (
        <ConfirmDialog
          title={`Удалить сборку «${toDelete.name}»?`}
          confirmLabel="Удалить"
          danger
          busy={remove.isPending}
          onConfirm={() => remove.mutate(toDelete)}
          onCancel={() => setToDelete(null)}
        >
          <p>Сборка будет удалена без возможности восстановления. Публичная ссылка на неё перестанет работать.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
