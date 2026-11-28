import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import type { SnapshotOut } from "../../api/types";
import { STORE_LABEL } from "../../lib/catalog";
import { formatDateTime, formatNumber } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows, Spinner } from "../../ui/States";
import { showToast } from "../../ui/toast";
import { ErrorUrl } from "./RunParts";

const POLL_MS = 30_000;

export function snapshotFileName(s: SnapshotOut): string {
  const stamp = s.first_seen.slice(0, 19).replace("T", "_").replaceAll(":", "-");
  return `${s.store}-${s.kind}-${s.status ?? "na"}-${stamp}.html`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${formatNumber(Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} МБ`;
}

/** Save a blob under a file name (the browser's download, nothing is opened on this site). */
function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Pages the stores answered unexpectedly with (429, captcha, anti-bot page...), saved by the parsers. */
export function Snapshots() {
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin", "snapshots"],
    queryFn: ({ signal }) => api.snapshots(signal),
    refetchInterval: POLL_MS,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteSnapshot(id),
    onSuccess: () => showToast("Снимок удалён: следующий такой ответ сохранится заново", "ok"),
    onError: (error) => showToast(errorMessage(error), "error"),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin", "snapshots"] }),
  });

  const clear = useMutation({
    mutationFn: () => api.clearSnapshots(),
    onSuccess: ({ deleted }) => showToast(`Список очищен: удалено ${formatNumber(deleted)}`, "ok"),
    onError: (error) => showToast(errorMessage(error), "error"),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin", "snapshots"] }),
  });

  function confirmClear() {
    if (window.confirm("Удалить все сохранённые неожиданные ответы магазинов?")) clear.mutate();
  }

  async function download(s: SnapshotOut) {
    setDownloading(s.id);
    try {
      saveFile(await api.snapshotHtml(s.id), snapshotFileName(s));
    } catch (error) {
      showToast(errorMessage(error), "error");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <section aria-labelledby="snapshots-title">
      <div className="page-head">
        <h2 id="snapshots-title">Неожиданные ответы магазинов</h2>
        {list.data && list.data.length > 0 ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={confirmClear}
            disabled={clear.isPending}
            data-testid="admin-snapshots-clear"
          >
            {clear.isPending ? <Spinner label="Очистка" /> : <Icon name="trash" />}
            Очистить список
          </button>
        ) : null}
      </div>
      <p className="muted adm-snap-help">
        Когда магазин вместо страницы отдаёт «слишком много запросов», капчу, защиту от ботов, ошибку или
        страницу, которую не удалось разобрать, парсер сохраняет её HTML-файлом. Одинаковые ответы сохраняются
        один раз, повторы только считаются. После удаления следующий такой ответ сохранится заново.
      </p>
      {list.isLoading ? (
        <SkeletonRows rows={2} height={40} />
      ) : list.isError && !list.data ? (
        <div className="panel">
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        </div>
      ) : !list.data || list.data.length === 0 ? (
        <div className="panel">
          <EmptyState title="Неожиданных ответов не было" compact>
            <p>Магазины отдавали обычные страницы.</p>
          </EmptyState>
        </div>
      ) : (
        <div className="panel" style={{ overflowX: "auto" }}>
          <table className="table adm-snaps" data-testid="admin-snapshots">
            <thead>
              <tr>
                <th scope="col">Магазин</th>
                <th scope="col">Что случилось</th>
                <th scope="col">Страница</th>
                <th scope="col">Когда</th>
                <th scope="col" className="num">
                  Раз
                </th>
                <th scope="col">
                  <span className="sr-only">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id} data-testid={`admin-snapshot-${s.id}`}>
                  <td>{STORE_LABEL[s.store]}</td>
                  <td>
                    <div className="adm-error-msg">
                      {s.kind_label}
                      {s.status ? <span className="faint"> · HTTP {s.status}</span> : null}
                    </div>
                    {s.message && s.message !== s.kind_label ? <div className="faint adm-snap-msg">{s.message}</div> : null}
                  </td>
                  <td>
                    {s.title ? <div className="adm-snap-title">«{s.title}»</div> : null}
                    <ErrorUrl url={s.final_url} />
                  </td>
                  <td>
                    <div className="nowrap">{formatDateTime(s.last_seen)}</div>
                    {s.count > 1 ? <div className="faint nowrap">впервые {formatDateTime(s.first_seen)}</div> : null}
                  </td>
                  <td className="num">{formatNumber(s.count)}</td>
                  <td className="num">
                    <div className="row adm-snap-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void download(s)}
                        disabled={downloading === s.id}
                        aria-label={`Скачать HTML: ${STORE_LABEL[s.store]}, ${s.kind_label}`}
                        data-testid={`admin-snapshot-download-${s.id}`}
                      >
                        {downloading === s.id ? <Spinner label="Скачивание" /> : null}
                        HTML · {formatSize(s.size)}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => remove.mutate(s.id)}
                        disabled={remove.isPending}
                        aria-label={`Удалить снимок: ${STORE_LABEL[s.store]}, ${s.kind_label}`}
                        data-testid={`admin-snapshot-delete-${s.id}`}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
