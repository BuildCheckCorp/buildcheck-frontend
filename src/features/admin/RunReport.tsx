// Detailed report of a store update: every catalogue part it searched for, found or not,
// with a link to the product page or to the store search the parser opened.
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { api } from "../../api/endpoints";
import type { RunReportItem } from "../../api/types";
import { CATEGORY_LABEL, isCategory } from "../../lib/catalog";
import { formatMoney, formatNumber } from "../../lib/format";
import { safeHttpUrl } from "../../lib/url";
import { EmptyState, ErrorState, SkeletonRows } from "../../ui/States";

type Filter = "all" | "found" | "missing";

const FILTER_LABEL: Record<Filter, string> = { all: "Все", found: "Найдено", missing: "Не найдено" };

function ExternalLink({ url, children }: { url: string | null | undefined; children: string }) {
  const href = url ? safeHttpUrl(url) : null;
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : null;
}

function partName(item: RunReportItem): string {
  return `${item.brand} ${item.model}`.trim();
}

export function RunReport({ runId }: { runId: number }) {
  const report = useQuery({
    queryKey: ["admin", "run-report", runId],
    queryFn: ({ signal }) => api.parserRunReport(runId, signal),
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [text, setText] = useState("");

  const items = useMemo(() => {
    const needle = text.trim().toLowerCase();
    return (report.data?.items ?? []).filter(
      (item) =>
        (filter === "all" || item.found === (filter === "found")) &&
        (!needle || partName(item).toLowerCase().includes(needle)),
    );
  }, [report.data, filter, text]);

  if (report.isLoading) return <SkeletonRows rows={6} height={28} />;
  if (report.isError || !report.data) {
    return <ErrorState error={report.error ?? undefined} onRetry={() => void report.refetch()} compact />;
  }
  const data = report.data;
  if (data.items.length === 0) {
    return (
      <EmptyState title="Отчёта нет" compact>
        <p>
          Этот запуск ничего не искал в магазине (импорт файла цен или каталога), либо все его детали уже проверил более
          новый запуск этого магазина.
        </p>
      </EmptyState>
    );
  }

  return (
    <div className="stack" data-testid="admin-run-report">
      <p className="muted">
        Проверено деталей: {formatNumber(data.items.length)} — найдено {formatNumber(data.found_count)}, не найдено{" "}
        {formatNumber(data.not_found_count)}. Деталь, которую позже проверил новый запуск, показана в его отчёте.
      </p>
      <div className="row" style={{ flexWrap: "wrap", gap: 12 }}>
        <label className="row">
          <span className="muted">Показать</span>
          <select
            className="select adm-select"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
            data-testid="admin-run-report-filter"
          >
            {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
              <option key={f} value={f}>
                {FILTER_LABEL[f]}
                {f === "found" ? ` (${data.found_count})` : f === "missing" ? ` (${data.not_found_count})` : ""}
              </option>
            ))}
          </select>
        </label>
        <input
          className="input"
          style={{ maxWidth: 280 }}
          type="search"
          placeholder="Поиск по названию"
          aria-label="Поиск по названию детали"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {items.length === 0 ? (
        <p className="muted">Ничего не подходит под фильтр.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Деталь</th>
                <th scope="col">Результат</th>
                <th scope="col" className="num">
                  Цена
                </th>
                <th scope="col">Ссылки</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.component_id}>
                  <td>
                    <div>{partName(item)}</div>
                    <div className="faint">{isCategory(item.category) ? CATEGORY_LABEL[item.category] : item.category}</div>
                  </td>
                  <td>
                    {item.found ? (
                      <span className="badge badge-ok">{item.in_stock === false ? "Найдено, нет в наличии" : "Найдено"}</span>
                    ) : (
                      <span className="badge badge-warn">Не найдено</span>
                    )}
                  </td>
                  <td className="num">{item.found ? formatMoney(item.price) : "—"}</td>
                  <td>
                    <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                      <ExternalLink url={item.offer_url}>Товар</ExternalLink>
                      <ExternalLink url={item.search_url}>Поиск в магазине</ExternalLink>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
