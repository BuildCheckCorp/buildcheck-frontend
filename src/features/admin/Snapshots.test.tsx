import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "../../api/endpoints";
import type { SnapshotOut } from "../../api/types";
import { snapshotFileName, Snapshots } from "./Snapshots";

const snap: SnapshotOut = {
  id: "0123456789abcdef",
  store: "regard",
  kind: "rate_limit",
  kind_label: "магазин просит реже отправлять запросы",
  status: 429,
  url: "https://www.regard.ru/catalog?search=AMD%20Ryzen%205%205600",
  final_url: "https://www.regard.ru/catalog?search=AMD%20Ryzen%205%205600",
  message: "магазин просит реже отправлять запросы (HTTP 429)",
  title: "429 Too Many Requests",
  first_seen: "2026-11-28T09:44:19+00:00",
  last_seen: "2026-11-28T09:47:09+00:00",
  count: 3,
  run_id: 26,
  last_run_id: 26,
  size: 2048,
  truncated: false,
};

function renderSnapshots() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Snapshots />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("Snapshots", () => {
  it("lists the saved responses with how often they occurred", async () => {
    vi.spyOn(api, "snapshots").mockResolvedValue([snap]);
    renderSnapshots();
    const row = await screen.findByTestId(`admin-snapshot-${snap.id}`);
    expect(row).toHaveTextContent("Регард");
    expect(row).toHaveTextContent("HTTP 429");
    expect(row).toHaveTextContent("«429 Too Many Requests»");
    expect(row).toHaveTextContent("3");
    expect(row).toHaveTextContent("HTML · 2 КБ");
  });

  it("says so when nothing unexpected happened", async () => {
    vi.spyOn(api, "snapshots").mockResolvedValue([]);
    renderSnapshots();
    expect(await screen.findByText("Неожиданных ответов не было")).toBeInTheDocument();
  });

  it("downloads the HTML file with the token, under a readable name", async () => {
    vi.spyOn(api, "snapshots").mockResolvedValue([snap]);
    const html = vi.spyOn(api, "snapshotHtml").mockResolvedValue(new Blob(["<html></html>"], { type: "text/html" }));
    const createUrl = vi.fn(() => "blob:snap");
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });
    const user = userEvent.setup();
    renderSnapshots();
    await user.click(await screen.findByTestId(`admin-snapshot-download-${snap.id}`));
    await waitFor(() => expect(clicked).toEqual(["regard-rate_limit-429-2026-11-28_09-44-19.html"]));
    expect(html).toHaveBeenCalledWith(snap.id);
    expect(snapshotFileName(snap)).toBe(clicked[0]);
  });

  it("deletes a snapshot and reloads the list", async () => {
    const list = vi.spyOn(api, "snapshots").mockResolvedValue([snap]);
    const remove = vi.spyOn(api, "deleteSnapshot").mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSnapshots();
    await user.click(await screen.findByTestId(`admin-snapshot-delete-${snap.id}`));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(snap.id));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });

  it("clears the whole list after a confirmation", async () => {
    const list = vi.spyOn(api, "snapshots").mockResolvedValue([snap]);
    const clear = vi.spyOn(api, "clearSnapshots").mockResolvedValue({ deleted: 1 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    renderSnapshots();
    const button = await screen.findByTestId("admin-snapshots-clear");
    await user.click(button);
    expect(clear).not.toHaveBeenCalled(); // cancelled
    await user.click(button);
    await waitFor(() => expect(clear).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("has no clear button for an empty list", async () => {
    vi.spyOn(api, "snapshots").mockResolvedValue([]);
    renderSnapshots();
    await screen.findByText("Неожиданных ответов не было");
    expect(screen.queryByTestId("admin-snapshots-clear")).toBeNull();
  });
});
