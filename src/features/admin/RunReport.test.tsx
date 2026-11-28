import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { api } from "../../api/endpoints";
import type { ParserRunReport } from "../../api/types";
import { RunReport } from "./RunReport";

const report: ParserRunReport = {
  run_id: 31,
  store: "citilink",
  found_count: 1,
  not_found_count: 1,
  items: [
    {
      component_id: 1,
      category: "cpu",
      brand: "AMD",
      model: "Ryzen 5 7600",
      found: true,
      searched_at: "2026-11-28T12:00:00Z",
      price: "15990.00",
      in_stock: true,
      offer_url: "https://www.citilink.ru/product/ryzen-5-7600-123/",
      search_url: "https://www.citilink.ru/search/?text=AMD%20Ryzen%205%207600",
    },
    {
      component_id: 2,
      category: "case",
      brand: "Zalman",
      model: "S2 Black",
      found: false,
      searched_at: "2026-11-28T12:01:00Z",
      price: null,
      in_stock: null,
      offer_url: null,
      search_url: "https://www.citilink.ru/search/?text=Zalman%20S2%20Black",
    },
  ],
};

function renderReport() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RunReport runId={31} />
    </QueryClientProvider>,
  );
}

describe("RunReport", () => {
  it("lists found and missing parts with product and search links", async () => {
    vi.spyOn(api, "parserRunReport").mockResolvedValue(report);
    renderReport();
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("AMD Ryzen 5 7600");
    expect(rows[0]).toHaveTextContent("Найдено");
    expect(within(rows[0]).getByRole("link", { name: "Товар" })).toHaveAttribute("href", report.items[0].offer_url);
    expect(rows[1]).toHaveTextContent("Не найдено");
    expect(within(rows[1]).queryByRole("link", { name: "Товар" })).toBeNull();
    expect(within(rows[1]).getByRole("link", { name: "Поиск в магазине" })).toHaveAttribute(
      "href",
      report.items[1].search_url,
    );
  });

  it("filters by result and by name", async () => {
    vi.spyOn(api, "parserRunReport").mockResolvedValue(report);
    const user = userEvent.setup();
    renderReport();
    await user.selectOptions(await screen.findByTestId("admin-run-report-filter"), "missing");
    expect(screen.getAllByRole("row")).toHaveLength(2); // header + Zalman
    expect(screen.getByRole("table")).toHaveTextContent("Zalman S2 Black");

    await user.selectOptions(screen.getByTestId("admin-run-report-filter"), "all");
    await user.type(screen.getByRole("searchbox"), "ryzen");
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByRole("table")).toHaveTextContent("AMD Ryzen 5 7600");
  });

  it("explains an empty report", async () => {
    vi.spyOn(api, "parserRunReport").mockResolvedValue({ ...report, found_count: 0, not_found_count: 0, items: [] });
    renderReport();
    expect(await screen.findByText("Отчёта нет")).toBeInTheDocument();
  });
});
