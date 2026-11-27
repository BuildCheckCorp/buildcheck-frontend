import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import type { ParserRunOut, RunStatus, Store, StoreStatus } from "../../api/types";
import { RUN_STATUS_LABEL, STORE_LABEL, STORES } from "../../lib/catalog";
import { countOf, formatDateTime, formatDuration, formatNumber, formatRelativeDate, WORDS } from "../../lib/format";
import { safeHttpUrl } from "../../lib/url";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, Pagination, SkeletonRows, Spinner } from "../../ui/States";
import { showToast } from "../../ui/toast";

const ACTIVE_POLL_MS = 2000;
const IDLE_POLL_MS = 30_000;
const RUN_STATUSES: RunStatus[] = ["queued", "running", "success", "partial", "failed"];

const STATUS_BADGE: Record<RunStatus, string> = {
  queued: "badge-accent",
  running: "badge-accent",
  success: "badge-ok",
  partial: "badge-warn",
  failed: "badge-err",
};

function isActive(run: ParserRunOut | null | undefined): boolean {
  return run?.status === "queued" || run?.status === "running";
}

function RunBadge({ status }: { status: RunStatus }) {
  return (
    <span className={`badge ${STATUS_BADGE[status]}`}>
      {status === "running" || status === "queued" ? <span className="spinner" aria-hidden="true" style={{ width: 10, height: 10 }} /> : null}
      {RUN_STATUS_LABEL[status]}
    </span>
  );
}

export function ParsersTab() {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["admin", "status"],
    queryFn: ({ signal }) => api.parserStatus(signal),
    // Poll fast while something is queued or running.
    refetchInterval: (query) => (query.state.data?.some((s) => isActive(s.active_run)) ? ACTIVE_POLL_MS : IDLE_POLL_MS),
  });
  const anyActive = status.data?.some((s) => isActive(s.active_run)) ?? false;

  const run = useMutation({
    mutationFn: (store: Store | null) => api.runParsers(store),
    onSuccess: (_, store) => {
      showToast(store ? `Обновление цен «${STORE_LABEL[store]}» поставлено в очередь` : "Обновление цен во всех магазинах поставлено в очередь", "ok");
    },
    onError: (error) => showToast(errorMessage(error), "error"),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });

  const allBusy = status.data ? STORES.every((s) => isActive(status.data.find((x) => x.store === s)?.active_run)) : false;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <section aria-labelledby="stores-title">
        <div className="page-head">
          <h2 id="stores-title">Магазины</h2>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => run.mutate(null)}
            disabled={run.isPending || allBusy || !status.data}
            data-testid="admin-run-all"
          >
            <Icon name="refresh" />
            Обновить все
          </button>
        </div>
        {status.isLoading ? (
          <SkeletonRows rows={1} height={150} />
        ) : status.isError && !status.data ? (
          <div className="panel">
            <ErrorState error={status.error} onRetry={() => void status.refetch()} />
          </div>
        ) : (
          <div className="adm-stores">
            {STORES.map((store) => {
              const info = status.data?.find((s) => s.store === store);
              return info ? (
                <StoreCard key={store} info={info} onRun={() => run.mutate(store)} busy={run.isPending} />
              ) : null;
            })}
          </div>
        )}
      </section>

      <RunsJournal live={anyActive} />
    </div>
  );
}

function StoreCard({ info, onRun, busy }: { info: StoreStatus; onRun: () => void; busy: boolean }) {
  const active = isActive(info.active_run);
  const last = info.last_run;
  return (
    <article className="panel adm-store" data-testid={`admin-store-${info.store}`}>
      <div className="adm-store-head">
        <h3>{STORE_LABEL[info.store]}</h3>
        {info.active_run ? <RunBadge status={info.active_run.status} /> : null}
      </div>
      <dl className="adm-dl">
        <div>
          <dt>Предложений</dt>
          <dd>
            {formatNumber(info.offers_count)}
            {info.demo_offers_count > 0 ? <span className="faint"> (демо: {formatNumber(info.demo_offers_count)})</span> : null}
          </dd>
        </div>
        <div>
          <dt>Цены обновлены</dt>
          <dd>
            {info.last_price_update ? (
              <time dateTime={info.last_price_update} title={formatDateTime(info.last_price_update)}>
                {formatRelativeDate(info.last_price_update)}
              </time>
            ) : (
              "ещё не обновлялись"
            )}
          </dd>
        </div>
        <div>
          <dt>Последний запуск</dt>
          <dd>
            {last ? (
              <>
                <RunBadge status={last.status} />{" "}
                <span className="faint nowrap">{formatDateTime(last.finished_at ?? last.started_at ?? last.created_at)}</span>
              </>
            ) : (
              "запусков не было"
            )}
          </dd>
        </div>
      </dl>
      <button
        type="button"
        className="btn"
        onClick={onRun}
        disabled={active || busy}
        data-testid={`admin-run-${info.store}`}
        aria-label={`Обновить цены: ${STORE_LABEL[info.store]}`}
      >
        {active ? <Spinner label="Обновление идёт" /> : <Icon name="refresh" />}
        {active ? "Обновляется" : "Обновить"}
      </button>
    </article>
  );
}

function RunsJournal({ live }: { live: boolean }) {
  const [store, setStore] = useState<Store | "">("");
  const [status, setStatus] = useState<RunStatus | "">("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);

  const runs = useQuery({
    queryKey: ["admin", "runs", store, status, page],
    queryFn: ({ signal }) => api.parserRuns({ store: store || undefined, status: status || undefined, page }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: live ? ACTIVE_POLL_MS : IDLE_POLL_MS,
  });
  const pages = runs.data ? Math.max(1, Math.ceil(runs.data.total / runs.data.page_size)) : 1;

  return (
    <section aria-labelledby="runs-title">
      <div className="page-head">
        <h2 id="runs-title">Журнал запусков</h2>
        <div className="row">
          <label className="row">
            <span className="muted">Магазин</span>
            <select
              className="select adm-select"
              value={store}
              onChange={(e) => {
                setStore(e.target.value as Store | "");
                setPage(1);
              }}
            >
              <option value="">Все</option>
              {STORES.map((s) => (
                <option key={s} value={s}>
                  {STORE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="row">
            <span className="muted">Статус</span>
            <select
              className="select adm-select"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as RunStatus | "");
                setPage(1);
              }}
              data-testid="admin-runs-status"
            >
              <option value="">Любой</option>
              {RUN_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {RUN_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {runs.isLoading ? (
        <SkeletonRows rows={5} height={40} />
      ) : runs.isError && !runs.data ? (
        <div className="panel">
          <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />
        </div>
      ) : runs.data && runs.data.items.length === 0 ? (
        <div className="panel">
          <EmptyState title={store || status ? "Таких запусков нет" : "Запусков пока не было"} compact>
            <p>{store || status ? "Измените фильтры журнала." : "Нажмите «Обновить все», чтобы собрать цены из магазинов."}</p>
          </EmptyState>
        </div>
      ) : (
        <div className="panel" style={{ overflow: "hidden" }}>
          <table className="table adm-runs" data-testid="admin-runs">
            <thead>
              <tr>
                <th scope="col">№</th>
                <th scope="col">Магазин</th>
                <th scope="col">Статус</th>
                <th scope="col">Запуск</th>
                <th scope="col">Начало</th>
                <th scope="col" className="num">
                  Длительность
                </th>
                <th scope="col" className="num">
                  Обработано
                </th>
                <th scope="col" className="num">
                  Ошибок
                </th>
                <th scope="col">
                  <span className="sr-only">Подробности</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.data?.items.map((run) => (
                <tr key={run.id}>
                  <td>{run.id}</td>
                  <td>{STORE_LABEL[run.store]}</td>
                  <td>
                    <RunBadge status={run.status} />
                  </td>
                  <td>{run.trigger === "manual" ? "вручную" : "по расписанию"}</td>
                  <td>{formatDateTime(run.started_at ?? run.created_at)}</td>
                  <td className="num">{formatDuration(run.started_at, run.finished_at)}</td>
                  <td className="num">{formatNumber(run.items_processed)}</td>
                  <td className="num">{run.errors_count > 0 ? <strong className="adm-err">{run.errors_count}</strong> : 0}</td>
                  <td className="num">
                    <button type="button" className="btn btn-sm" onClick={() => setOpenId(run.id)} aria-label={`Подробности запуска №${run.id}`}>
                      Подробнее
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={pages} onChange={setPage} />
      {openId !== null ? <RunDetail id={openId} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}

/** URL of a parser error: a link only when it is a real http(s) address, plain text otherwise. */
export function ErrorUrl({ url }: { url: string | null | undefined }) {
  if (!url) return null;
  const href = safeHttpUrl(url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="adm-error-url">
      {url}
    </a>
  ) : (
    <span className="adm-error-url faint">{url}</span>
  );
}

function RunDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ["admin", "run", id],
    queryFn: ({ signal }) => api.parserRun(id, signal),
    refetchInterval: (query) => (isActive(query.state.data) ? ACTIVE_POLL_MS : false),
  });
  const run = detail.data;
  return (
    <Dialog
      variant="wide"
      title={`Запуск №${id}`}
      subtitle={run ? `${STORE_LABEL[run.store]}, ${run.trigger === "manual" ? "запущен вручную" : "запущен по расписанию"}` : undefined}
      onClose={onClose}
      testId="admin-run-detail"
    >
      {detail.isLoading ? (
        <SkeletonRows rows={4} height={28} />
      ) : detail.isError || !run ? (
        <ErrorState error={detail.error ?? undefined} onRetry={() => void detail.refetch()} compact />
      ) : (
        <div className="stack">
          <dl className="adm-dl adm-dl-wide">
            <div>
              <dt>Статус</dt>
              <dd>
                <RunBadge status={run.status} />
              </dd>
            </div>
            <div>
              <dt>Начало</dt>
              <dd>{formatDateTime(run.started_at ?? run.created_at)}</dd>
            </div>
            <div>
              <dt>Длительность</dt>
              <dd>{formatDuration(run.started_at, run.finished_at)}</dd>
            </div>
            <div>
              <dt>Обработано товаров</dt>
              <dd>{formatNumber(run.items_processed)}</dd>
            </div>
          </dl>
          <h3>{run.errors.length > 0 ? `Ошибки: ${countOf(run.errors_count, WORDS.error)}` : "Ошибок нет"}</h3>
          {run.errors.length > 0 ? (
            <ul className="adm-errors">
              {run.errors.map((error) => (
                <li key={error.id}>
                  <span className="adm-error-msg">{error.message}</span>
                  <ErrorUrl url={error.url} />
                  <span className="faint">{formatDateTime(error.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
