import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Route, Routes } from "react-router-dom";

import { ApiError, setTokens } from "../../api/client";
import { api } from "../../api/endpoints";
import type { BuildOut, EvaluationOut, UserOut } from "../../api/types";
import { buildContext, draftStorageKey, getDraft, readDraft, resetDraftStoreForTests } from "../../draft/draftStore";
import { CONFLICT_EVALUATION, renderApp } from "../../test/fixtures";
import { BuildEditorPage, ConfiguratorPage } from "./ConfiguratorPage";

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
  localStorage.setItem(draftStorageKey("new"), JSON.stringify(draft));
  resetDraftStoreForTests();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const USER: UserOut = { id: 1, email: "user@example.ru", role: "user", created_at: "2026-11-01T10:00:00Z" };

function savedBuild(ramQty: number): BuildOut {
  return {
    id: 9,
    name: "Сохранённая",
    share_token: "tok-9",
    created_at: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    compat: COMPATIBLE.compat,
    pricing: COMPATIBLE.pricing,
    items: COMPATIBLE.items.map((i) => (i.component.category === "ram" ? { ...i, qty: ramQty } : i)),
  };
}

function logIn() {
  setTokens({ access: "access", refresh: "refresh" });
  vi.spyOn(api, "me").mockResolvedValue(USER);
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
    expect(screen.queryByText("Не удалось проверить совместимость")).not.toBeInTheDocument();
  });

  it("never shows an old verdict as current while a new check is running or has failed", async () => {
    const second = deferred<EvaluationOut>();
    vi.spyOn(api, "evaluate").mockResolvedValueOnce(COMPATIBLE).mockReturnValueOnce(second.promise);
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);

    const status = await screen.findByTestId("compat-status");
    await waitFor(() => expect(status).toHaveAttribute("data-compatible", "true"));
    expect(status).toHaveTextContent("Все детали совместимы");
    expect(screen.getByTestId("slot-cpu")).toHaveAttribute("data-status", "ok");

    // Change the build: the green verdict belongs to the previous item list.
    await user.click(within(screen.getByTestId("slot-ram")).getByRole("button", { name: "Увеличить количество" }));
    expect(status).not.toHaveAttribute("data-compatible");
    expect(status).toHaveAttribute("data-verdict", "checking");
    expect(status).toHaveTextContent("Проверяем совместимость");
    expect(status).not.toHaveTextContent(/совместимы/i);
    for (const slot of ["slot-cpu", "slot-motherboard", "slot-ram"]) {
      expect(screen.getByTestId(slot)).toHaveAttribute("data-status", "pending");
    }

    // The check for the new item list fails: still no verdict, and a way to retry.
    await waitFor(() => expect(api.evaluate).toHaveBeenCalledTimes(2));
    second.reject(new ApiError("Сервис временно недоступен", 503));
    await waitFor(() => expect(status).toHaveAttribute("data-verdict", "failed"));
    expect(status).toHaveTextContent("Не удалось проверить совместимость");
    expect(status).toHaveTextContent("Сервис временно недоступен");
    expect(status).not.toHaveAttribute("data-compatible");
    expect(screen.queryByText("Все детали совместимы")).not.toBeInTheDocument();
    expect(screen.queryByText("Замечаний нет.")).not.toBeInTheDocument();
    for (const slot of ["slot-cpu", "slot-motherboard", "slot-ram"]) {
      expect(screen.getByTestId(slot)).toHaveAttribute("data-status", "pending");
      expect(screen.getByTestId(slot)).toHaveTextContent("совместимость ещё не проверена");
    }
    expect(screen.getByTestId("compat-retry")).toBeInTheDocument();
  });

  it("keeps edits made while a save is in flight", async () => {
    logIn();
    seedDraft({});
    vi.spyOn(api, "evaluate").mockResolvedValue(COMPATIBLE);
    vi.spyOn(api, "build").mockResolvedValue(savedBuild(2));
    const pending = deferred<BuildOut>();
    const update = vi.spyOn(api, "updateBuild").mockReturnValue(pending.promise);
    const user = userEvent.setup();
    renderApp(
      <Routes>
        <Route path="/builds/:id" element={<BuildEditorPage />} />
      </Routes>,
      "/builds/9",
    );

    const state = await screen.findByTestId("build-state");
    expect(state).toHaveAttribute("data-dirty", "false");
    const plus = within(screen.getByTestId("slot-ram")).getByRole("button", { name: "Увеличить количество" });
    await user.click(plus); // 2 -> 3
    await waitFor(() => expect(screen.getByTestId("save-build")).toBeEnabled());
    await user.click(screen.getByTestId("save-build"));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][1].items).toContainEqual({ component_id: 3, qty: 3 });

    // The user keeps editing while the request is on its way.
    await user.click(plus); // 3 -> 4
    pending.resolve(savedBuild(3));

    await screen.findByText(/Сборка сохранена\. Изменения, сделанные во время сохранения/);
    expect(within(screen.getByTestId("slot-ram")).getByRole("status")).toHaveTextContent("4");
    expect(screen.getByTestId("build-state")).toHaveAttribute("data-dirty", "true");
    expect(readDraft(buildContext(9))).toMatchObject({ buildId: 9, dirty: true, shareToken: "tok-9" });
    expect(readDraft(buildContext(9)).items).toContainEqual({ componentId: 3, category: "ram", qty: 4 });
    // The newer edit can now be saved.
    expect(screen.getByTestId("save-build")).toBeEnabled();
  });

  it("turns a saved guest draft into the draft of the new build", async () => {
    logIn();
    vi.spyOn(api, "evaluate").mockResolvedValue(COMPATIBLE);
    const create = vi.spyOn(api, "createBuild").mockResolvedValue(savedBuild(2));
    const user = userEvent.setup();
    renderApp(<ConfiguratorPage />);

    await screen.findByTestId("price-table");
    await waitFor(() => expect(screen.getByTestId("save-build")).toBeEnabled());
    await user.click(screen.getByTestId("save-build"));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(readDraft(buildContext(9))).toMatchObject({ buildId: 9, dirty: false, shareToken: "tok-9" }));
    expect(readDraft("new").items).toEqual([]);
    expect(localStorage.getItem(draftStorageKey("new"))).toBeNull();
  });

  it("tells the backend which line is replaced only for «Заменить» on a memory or storage line", async () => {
    vi.spyOn(api, "evaluate").mockResolvedValue(COMPATIBLE);
    vi.spyOn(api, "facets").mockResolvedValue({ brands: [], brand_counts: {}, price_min: null, price_max: null, specs: [] });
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

    await screen.findByText("Не удалось проверить совместимость");
    await user.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() => expect(screen.getByTestId("compat-status")).toHaveAttribute("data-compatible", "true"));
    expect(evaluate).toHaveBeenCalledTimes(2);
  });
});
