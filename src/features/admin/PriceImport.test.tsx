import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import { api } from "../../api/endpoints";
import type { ParserRunDetail, RunTrigger } from "../../api/types";
import { RUN_TRIGGER_LABEL, RUN_TRIGGER_PHRASE } from "../../lib/catalog";
import { PriceImport } from "./PriceImport";

function importRun(overrides: Partial<ParserRunDetail> = {}): ParserRunDetail {
  return {
    id: 31,
    store: "dns",
    status: "success",
    trigger: "import",
    items_processed: 3,
    errors_count: 0,
    created_at: "2026-11-27T10:00:00Z",
    started_at: "2026-11-27T10:00:00Z",
    finished_at: "2026-11-27T10:00:02Z",
    errors: [],
    ...overrides,
  };
}

function problems(count: number): ParserRunDetail["errors"] {
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    message: i === 1 ? "предложение 2: продавец не входит в список доверенных: Shop" : `строка ${i + 5}: товара нет в каталоге: Деталь ${i + 1}`,
    url: null,
    created_at: "2026-11-27T10:00:01Z",
  }));
}

function renderImport() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const onOpenRun = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <PriceImport onOpenRun={onOpenRun} />
    </QueryClientProvider>,
  );
  return { invalidate, onOpenRun };
}

const csv = () => new File(["mpn;brand;model;price\nA;B;C;100"], "prices.csv", { type: "text/csv" });

describe("PriceImport", () => {
  it("enables the upload only when both a store and a file are chosen", async () => {
    const upload = vi.spyOn(api, "importPrices").mockResolvedValue(importRun());
    const user = userEvent.setup();
    renderImport();
    const submit = screen.getByTestId("import-submit");
    expect(submit).toBeDisabled();
    expect(screen.getByTestId("import-file")).toHaveAttribute("accept", ".csv,.xml,.yml");

    await user.selectOptions(screen.getByTestId("import-store"), "ozon");
    expect(submit).toBeDisabled();

    // Our own Russian texts instead of the browser's native file-input wording.
    expect(screen.getByTestId("import-file-name")).toHaveTextContent("Файл не выбран");
    const file = csv();
    await user.upload(screen.getByTestId("import-file"), file);
    expect(screen.getByTestId("import-file-name")).toHaveTextContent("prices.csv");
    expect(submit).toBeEnabled();

    await user.selectOptions(screen.getByTestId("import-store"), "");
    expect(submit).toBeDisabled();

    await user.selectOptions(screen.getByTestId("import-store"), "dns");
    await user.click(submit);
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledWith("dns", file);
  });

  it("shows a busy state while uploading and refreshes the cards and the journal afterwards", async () => {
    let finish!: (run: ParserRunDetail) => void;
    vi.spyOn(api, "importPrices").mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    const { invalidate } = renderImport();
    await user.selectOptions(screen.getByTestId("import-store"), "dns");
    await user.upload(screen.getByTestId("import-file"), csv());
    await user.click(screen.getByTestId("import-submit"));

    await waitFor(() => expect(screen.getByTestId("import-submit")).toHaveTextContent("Загружаем"));
    expect(screen.getByTestId("import-submit")).toBeDisabled();
    expect(screen.getByTestId("import-store")).toBeDisabled();
    expect(screen.queryByTestId("import-result")).not.toBeInTheDocument();
    expect(invalidate).not.toHaveBeenCalled();

    finish(importRun());
    const result = await screen.findByTestId("import-result");
    expect(result).toHaveAttribute("data-status", "success");
    expect(result).toHaveTextContent("Успешно");
    expect(screen.getByTestId("import-updated")).toHaveTextContent("3");
    expect(screen.getByTestId("import-problems")).toHaveTextContent("0");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin"] });
    // Ready for the next file.
    expect(screen.getByTestId("import-submit")).toBeDisabled();
    expect(screen.getByTestId("import-store")).toBeEnabled();
  });

  it("renders a partial result with its problems, the first 20 inline", async () => {
    vi.spyOn(api, "importPrices").mockResolvedValue(
      importRun({ status: "partial", store: "ozon", items_processed: 40, errors_count: 25, errors: problems(25) }),
    );
    const user = userEvent.setup();
    const { onOpenRun } = renderImport();
    await user.selectOptions(screen.getByTestId("import-store"), "ozon");
    await user.upload(screen.getByTestId("import-file"), csv());
    await user.click(screen.getByTestId("import-submit"));

    const result = await screen.findByTestId("import-result");
    expect(result).toHaveAttribute("data-status", "partial");
    expect(result).toHaveTextContent("С ошибками");
    expect(result).toHaveTextContent("Обновлено цен: 40");
    expect(result).toHaveTextContent("Строк с проблемами: 25");
    expect(within(result).getByText("строка 5: товара нет в каталоге: Деталь 1")).toBeInTheDocument();
    expect(within(result).getByText("предложение 2: продавец не входит в список доверенных: Shop")).toBeInTheDocument();
    expect(within(result).getAllByRole("listitem")).toHaveLength(20);
    expect(within(result).queryByText(/Деталь 25/)).not.toBeInTheDocument();

    await user.click(screen.getByTestId("import-show-all"));
    expect(within(result).getAllByRole("listitem")).toHaveLength(25);
    expect(within(result).getByText(/Деталь 25/)).toBeInTheDocument();
    expect(screen.queryByTestId("import-show-all")).not.toBeInTheDocument();

    await user.click(within(result).getByRole("button", { name: "Открыть запуск в журнале" }));
    expect(onOpenRun).toHaveBeenCalledWith(31);
  });

  it("shows the backend message when the file is too large (413) and still refreshes the journal", async () => {
    vi.spyOn(api, "importPrices").mockRejectedValue(new ApiError("Файл слишком большой: не больше 10 МБ", 413));
    const user = userEvent.setup();
    const { invalidate } = renderImport();
    await user.selectOptions(screen.getByTestId("import-store"), "citilink");
    await user.upload(screen.getByTestId("import-file"), csv());
    await user.click(screen.getByTestId("import-submit"));

    expect(await screen.findByTestId("import-error")).toHaveTextContent("Файл слишком большой: не больше 10 МБ");
    expect(screen.queryByTestId("import-result")).not.toBeInTheDocument();
    // The chosen file stays, so the user can retry or pick another store.
    expect(screen.getByTestId("import-submit")).toBeEnabled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin"] });
  });

  it("explains the accepted formats and the intended source of the files", () => {
    renderImport();
    const help = screen.getByText(/CSV-таблица с заголовком или YML-фид/).parentElement as HTMLElement;
    expect(help).toHaveTextContent("артикул (mpn), бренд, модель, название, цена (обязательно), наличие, ссылка, продавец");
    expect(help).toHaveTextContent("по артикулу производителя, а если его нет, по бренду и модели");
    expect(help).toHaveTextContent("Для Ozon принимаются только новые товары от доверенных продавцов");
    expect(help).toHaveTextContent("от самого магазина или от лицензированного поставщика данных");
  });

  it("labels every run trigger, including the file import", () => {
    const triggers: RunTrigger[] = ["schedule", "manual", "import"];
    expect(triggers.map((t) => RUN_TRIGGER_LABEL[t])).toEqual(["по расписанию", "вручную", "из файла"]);
    expect(RUN_TRIGGER_PHRASE.import).toBe("загружен из файла");
  });
});
