import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import { api } from "../../api/endpoints";
import type { ParserRunOut } from "../../api/types";
import { CatalogImport } from "./CatalogImport";

const queued: ParserRunOut = {
  id: 40,
  store: "dns",
  status: "queued",
  trigger: "catalog",
  items_processed: 0,
  errors_count: 0,
  created_at: "2026-11-28T10:00:00Z",
  started_at: null,
  finished_at: null,
};

function renderImport(dnsBusy = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  render(
    <QueryClientProvider client={queryClient}>
      <CatalogImport dnsBusy={dnsBusy} />
    </QueryClientProvider>,
  );
  return { invalidate };
}

describe("CatalogImport", () => {
  it("queues the import and refreshes the store status and journal", async () => {
    const start = vi.spyOn(api, "importCatalog").mockResolvedValue(queued);
    const user = userEvent.setup();
    const { invalidate } = renderImport();
    await user.click(screen.getByTestId("catalog-import-start"));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin"] }));
  });

  it("is disabled while DNS is being updated", () => {
    renderImport(true);
    expect(screen.getByTestId("catalog-import-start")).toBeDisabled();
    expect(screen.getByTestId("catalog-import-start")).toHaveTextContent("DNS занят");
  });

  it("keeps the button usable after a refusal", async () => {
    vi.spyOn(api, "importCatalog").mockRejectedValue(new ApiError("DNS уже обновляется или стоит в очереди", 409));
    const user = userEvent.setup();
    renderImport();
    await user.click(screen.getByTestId("catalog-import-start"));
    await waitFor(() => expect(screen.getByTestId("catalog-import-start")).toBeEnabled());
  });
});
