import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { setTokens, TOKENS_STORAGE_KEY } from "../api/client";
import { api } from "../api/endpoints";
import type { UserOut } from "../api/types";
import { activateDraft, buildContext, getActiveContext, readDraft, writeDraft } from "../draft/draftStore";
import { AuthProvider, useAuth } from "./AuthContext";

const X: UserOut = { id: 1, email: "x@example.ru", role: "user", created_at: "2026-11-01T10:00:00Z" };
const Y: UserOut = { id: 2, email: "y@example.ru", role: "user", created_at: "2026-11-02T10:00:00Z" };

function Probe() {
  const { user, loading } = useAuth();
  return <p data-testid="who">{loading ? "…" : (user?.email ?? "гость")}</p>;
}

function renderAuth() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

/** Another tab changed the token pair: the browser fires `storage` in this one. */
function otherTabSetsTokens(tokens: { access: string; refresh: string } | null) {
  const oldValue = localStorage.getItem(TOKENS_STORAGE_KEY);
  setTokens(tokens);
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", { key: TOKENS_STORAGE_KEY, oldValue, newValue: localStorage.getItem(TOKENS_STORAGE_KEY) }),
    );
  });
}

describe("AuthProvider: sessions changed in another tab", () => {
  it("ends the session here when another tab logs out, without calling the API", async () => {
    setTokens({ access: "access-x", refresh: "refresh-x" });
    vi.spyOn(api, "me").mockResolvedValue(X);
    const logout = vi.spyOn(api, "logout");
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("x@example.ru"));
    queryClient.setQueryData(["builds"], [{ id: 5 }]);
    writeDraft(buildContext(5), { buildId: 5, name: "Сборка X", shareToken: null, dirty: false, items: [{ componentId: 1, category: "cpu", qty: 1 }] });
    activateDraft(buildContext(5));

    otherTabSetsTokens(null);

    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("гость"));
    expect(logout).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["builds"])).toBeUndefined();
    // The saved build is no longer editable here; its parts stay as an anonymous draft.
    expect(getActiveContext()).toBe("new");
    expect(readDraft("new")).toMatchObject({ buildId: null, items: [{ componentId: 1 }] });
  });

  it("switches to the other account and drops the previous user's cached data", async () => {
    setTokens({ access: "access-x", refresh: "refresh-x" });
    const me = vi.spyOn(api, "me").mockResolvedValueOnce(X).mockResolvedValue(Y);
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("x@example.ru"));
    queryClient.setQueryData(["builds"], [{ id: 5, name: "Сборка X" }]);
    queryClient.setQueryData(["build", 5], { id: 5 });
    queryClient.setQueryData(["categories"], [{ code: "cpu" }]);

    otherTabSetsTokens({ access: "access-y", refresh: "refresh-y" });

    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("y@example.ru"));
    expect(me).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(["builds"])).toBeUndefined();
    expect(queryClient.getQueryData(["build", 5])).toBeUndefined();
    // Public data is not affected.
    expect(queryClient.getQueryData(["categories"])).toEqual([{ code: "cpu" }]);
  });

  it("keeps cached data when the same user's tokens were merely rotated by another tab", async () => {
    setTokens({ access: "access-x", refresh: "refresh-x" });
    vi.spyOn(api, "me").mockResolvedValue(X);
    const queryClient = renderAuth();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("x@example.ru"));
    queryClient.setQueryData(["builds"], [{ id: 5 }]);

    otherTabSetsTokens({ access: "access-x2", refresh: "refresh-x2" });

    await waitFor(() => expect(api.me).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("who")).toHaveTextContent("x@example.ru");
    expect(queryClient.getQueryData(["builds"])).toEqual([{ id: 5 }]);
  });

  it("picks up a login made in another tab", async () => {
    vi.spyOn(api, "me").mockResolvedValue(Y);
    renderAuth();
    expect(screen.getByTestId("who")).toHaveTextContent("гость");

    otherTabSetsTokens({ access: "access-y", refresh: "refresh-y" });

    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("y@example.ru"));
  });

  it("ignores storage events for other keys", async () => {
    setTokens({ access: "access-x", refresh: "refresh-x" });
    const me = vi.spyOn(api, "me").mockResolvedValue(X);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId("who")).toHaveTextContent("x@example.ru"));

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "buildcheck.theme", newValue: "dark" }));
    });

    expect(me).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("who")).toHaveTextContent("x@example.ru");
  });
});
