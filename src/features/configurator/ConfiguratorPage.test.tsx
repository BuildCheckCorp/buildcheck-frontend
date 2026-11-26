import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import { api } from "../../api/endpoints";
import type { EvaluationOut } from "../../api/types";
import { getDraft, resetDraftStoreForTests } from "../../draft/draftStore";
import { CONFLICT_EVALUATION, renderApp } from "../../test/fixtures";
import { ConfiguratorPage } from "./ConfiguratorPage";

const DRAFT = {
  buildId: null,
  name: "Тестовая сборка",
  dirty: true,
  shareToken: null,
  items: [
    { componentId: 1, category: "cpu", qty: 1 },
    { componentId: 2, category: "motherboard", qty: 1 },
    { componentId: 3, category: "ram", qty: 2 },
  ],
};

const COMPATIBLE: EvaluationOut = {
  ...CONFLICT_EVALUATION,
  compat: { compatible: true, errors_count: 0, warnings_count: 0, issues: [], component_status: {} },
};

function seedDraft(draft: object = DRAFT) {
  localStorage.setItem("buildcheck.draft.v1", JSON.stringify(draft));
  resetDraftStoreForTests();
}

describe("ConfiguratorPage", () => {
  beforeEach(() => {
    seedDraft();
  });

  it("marks conflicting parts from the evaluate response", async () => {
    const evaluate = vi.spyOn(api, "evaluate").mockResolvedValue(CONFLICT_EVALUATION);
    renderApp(<ConfiguratorPage />);

    const status = await screen.findByTestId("compat-status");
    await waitFor(() => expect(status).toHaveAttribute("data-compatible", "false"));
    expect(status).toHaveTextContent(/Несовместимо: 1\sошибка, 1\sпредупреждение/);

    expect(evaluate).toHaveBeenCalledWith(
      [
        { component_id: 1, qty: 1 },
        { component_id: 2, qty: 1 },
        { component_id: 3, qty: 2 },
      ],
      expect.any(AbortSignal),
    );

    // Every conflicting part carries a mark with text, not just a colour.
    const cpuMark = screen.getByTestId("part-mark-1");
    expect(cpuMark).toHaveAttribute("data-severity", "error");
    expect(cpuMark).toHaveTextContent("Конфликт");
    expect(cpuMark).toHaveAccessibleName(/Сокет процессора AM5 не совпадает/);
    expect(screen.getByTestId("part-mark-2")).toHaveAttribute("data-severity", "error");
    const ramMark = screen.getByTestId("part-mark-3");
    expect(ramMark).toHaveAttribute("data-severity", "warning");
    expect(ramMark).toHaveTextContent("Замечание");

    expect(screen.getByTestId("slot-cpu")).toHaveAttribute("data-status", "error");
    expect(screen.getByTestId("slot-motherboard")).toHaveAttribute("data-status", "error");
    expect(screen.getByTestId("slot-ram")).toHaveAttribute("data-status", "warning");
    expect(screen.getByTestId("slot-gpu")).toHaveAttribute("data-status", "empty");

    // Issues are listed with their messages; rule codes are never shown as text.
    const issue = screen.getByTestId("issue-cpu_mb_socket");
    expect(issue).toHaveTextContent("Сокет процессора AM5 не совпадает с сокетом платы LGA1700.");
    expect(document.body).not.toHaveTextContent("cpu_mb_socket");
  });

  it("highlights the involved slots when an issue is clicked", async () => {
    vi.spyOn(api, "evaluate").mockResolvedValue(CONFLICT_EVALUATION);
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);

    await user.click(await screen.findByTestId("issue-cpu_mb_socket"));

    expect(screen.getByTestId("slot-cpu")).toHaveAttribute("data-highlighted", "true");
    expect(screen.getByTestId("slot-motherboard")).toHaveAttribute("data-highlighted", "true");
    expect(screen.getByTestId("slot-ram")).not.toHaveAttribute("data-highlighted");

    await user.click(screen.getByTestId("issue-cpu_mb_socket"));
    expect(screen.getByTestId("slot-cpu")).not.toHaveAttribute("data-highlighted");
  });

  it("re-evaluates after a change and shows a toast for a new conflict", async () => {
    const evaluate = vi.spyOn(api, "evaluate").mockResolvedValueOnce(COMPATIBLE).mockResolvedValue(CONFLICT_EVALUATION);
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);

    const status = await screen.findByTestId("compat-status");
    await waitFor(() => expect(status).toHaveAttribute("data-compatible", "true"));
    expect(screen.queryByTestId("toast")).not.toBeInTheDocument();
    expect(screen.queryByTestId("part-mark-1")).not.toBeInTheDocument();

    const ram = within(screen.getByTestId("slot-ram"));
    await user.click(ram.getByRole("button", { name: "Увеличить количество" }));

    await waitFor(() => expect(status).toHaveAttribute("data-compatible", "false"));
    expect(evaluate).toHaveBeenLastCalledWith(
      expect.arrayContaining([{ component_id: 3, qty: 3 }]),
      expect.any(AbortSignal),
    );
    const toasts = await screen.findAllByTestId("toast");
    expect(toasts.map((t) => t.textContent).join(" ")).toContain("Сокет процессора AM5 не совпадает");
  });

  it("removes a part and limits the RAM quantity to 4", async () => {
    vi.spyOn(api, "evaluate").mockResolvedValue(COMPATIBLE);
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);
    await screen.findByTestId("price-table");

    const ram = within(screen.getByTestId("slot-ram"));
    const plus = ram.getByRole("button", { name: "Увеличить количество" });
    await user.click(plus);
    await user.click(plus);
    expect(plus).toBeDisabled();

    await user.click(screen.getByTestId("slot-cpu-remove"));
    expect(screen.getByTestId("slot-cpu")).toHaveAttribute("data-status", "empty");
    expect(screen.getByTestId("slot-cpu-pick")).toHaveTextContent("Выбрать");
  });

  it("does not call the API for an empty build", async () => {
    seedDraft({ buildId: null, name: "", dirty: false, shareToken: null, items: [] });
    const evaluate = vi.spyOn(api, "evaluate");
    renderApp(<ConfiguratorPage />);

    const status = screen.getByTestId("compat-status");
    expect(status).toHaveTextContent("Сборка пока пуста");
    expect(status).not.toHaveAttribute("data-compatible");
    expect(screen.getByTestId("save-build")).toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(evaluate).not.toHaveBeenCalled();
  });

  it("removes parts the backend no longer knows and checks the rest again", async () => {
    const gone = new ApiError("Детали не найдены: 2", 422, "http", { detail: "Детали не найдены: 2", missing_component_ids: [2] });
    const withoutBoard: EvaluationOut = { ...COMPATIBLE, items: COMPATIBLE.items.filter((i) => i.component.id !== 2) };
    const evaluate = vi.spyOn(api, "evaluate").mockRejectedValueOnce(gone).mockResolvedValue(withoutBoard);
    renderApp(<ConfiguratorPage />);

    await waitFor(() => expect(screen.getByTestId("slot-motherboard")).toHaveAttribute("data-status", "empty"));
    expect(getDraft().items.map((i) => i.componentId)).toEqual([1, 3]);
    const toast = await screen.findByTestId("toast");
    expect(toast).toHaveTextContent("Одна деталь больше недоступна и убрана из сборки");

    await waitFor(() => expect(screen.getByTestId("compat-status")).toHaveAttribute("data-compatible", "true"));
    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(evaluate).toHaveBeenLastCalledWith(
      [
        { component_id: 1, qty: 1 },
        { component_id: 3, qty: 2 },
      ],
      expect.any(AbortSignal),
    );
    expect(screen.queryByText("Не удалось проверить сборку")).not.toBeInTheDocument();
  });

  it("tells the backend which line is replaced only for «Заменить» on a memory or storage line", async () => {
    vi.spyOn(api, "evaluate").mockResolvedValue(COMPATIBLE);
    vi.spyOn(api, "facets").mockResolvedValue({ brands: [], price_min: null, price_max: null, specs: [] });
    const recommend = vi.spyOn(api, "recommendations").mockResolvedValue({ items: [], total: 0, compatible_total: 0 });
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);
    await screen.findByTestId("price-table");

    // «Заменить» on the RAM line: exactly that line is replaced.
    await user.click(screen.getByTestId("slot-ram-replace-3"));
    await waitFor(() => expect(recommend).toHaveBeenCalled());
    expect(recommend.mock.lastCall?.[0]).toMatchObject({ category: "ram", replace_component_id: 3 });
    await user.keyboard("{Escape}");

    // «Добавить ещё»: the candidate is added to the existing lines.
    recommend.mockClear();
    await user.click(screen.getByTestId("slot-ram-pick"));
    await waitFor(() => expect(recommend).toHaveBeenCalled());
    expect(recommend.mock.lastCall?.[0]).toMatchObject({ category: "ram" });
    expect(recommend.mock.lastCall?.[0].replace_component_id).toBeUndefined();
    await user.keyboard("{Escape}");

    // «Заменить» in a single-part category needs no hint.
    recommend.mockClear();
    await user.click(screen.getByTestId("slot-cpu-pick"));
    await waitFor(() => expect(recommend).toHaveBeenCalled());
    expect(recommend.mock.lastCall?.[0]).toMatchObject({ category: "cpu" });
    expect(recommend.mock.lastCall?.[0].replace_component_id).toBeUndefined();
  });

  it("shows an error state with retry when the check fails", async () => {
    const evaluate = vi.spyOn(api, "evaluate").mockRejectedValueOnce(new Error("boom")).mockResolvedValue(COMPATIBLE);
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);

    await screen.findByText("Не удалось проверить сборку");
    await user.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() => expect(screen.getByTestId("compat-status")).toHaveAttribute("data-compatible", "true"));
    expect(evaluate).toHaveBeenCalledTimes(2);
  });
});
