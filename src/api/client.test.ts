import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  apiBase,
  buildUrl,
  errorMessage,
  getTokens,
  missingComponentIds,
  onSessionLost,
  publicOrigin,
  request,
  setTokens,
} from "./client";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const authOut = (n: number) => ({
  access_token: `access-${n}`,
  refresh_token: `refresh-${n}`,
  expires_in: 900,
  token_type: "bearer",
  user: { id: 1, email: "user@example.ru", role: "user", created_at: "2026-01-01T00:00:00Z" },
});

type FetchArgs = [input: string, init: RequestInit];

function authHeader(call: FetchArgs): string | undefined {
  return (call[1].headers as Record<string, string>).Authorization;
}

describe("api client", () => {
  let fetchMock: ReturnType<typeof vi.fn<(...args: FetchArgs) => Promise<Response>>>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.buildcheckDesktop;
  });

  it("sends the bearer token and parses JSON", async () => {
    setTokens({ access: "access-0", refresh: "refresh-0" });
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));

    await expect(request("/users/me")).resolves.toEqual({ ok: true });

    const call = fetchMock.mock.calls[0];
    expect(call[0]).toBe("/api/users/me");
    expect(authHeader(call)).toBe("Bearer access-0");
  });

  it("returns undefined for 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(request("/builds/1", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("refreshes the token on 401 and retries the request once", async () => {
    setTokens({ access: "access-0", refresh: "refresh-0" });
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: "Токен истёк" }))
      .mockResolvedValueOnce(json(200, authOut(1)))
      .mockResolvedValueOnce(json(200, [{ id: 7 }]));

    await expect(request("/builds")).resolves.toEqual([{ id: 7 }]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [, refreshCall, retryCall] = fetchMock.mock.calls;
    expect(refreshCall[0]).toBe("/api/auth/refresh");
    expect(JSON.parse(refreshCall[1].body as string)).toEqual({ refresh_token: "refresh-0" });
    expect(authHeader(refreshCall)).toBeUndefined();
    expect(authHeader(retryCall)).toBe("Bearer access-1");
    expect(getTokens()).toEqual({ access: "access-1", refresh: "refresh-1" });
  });

  it("uses a single refresh request for concurrent 401 responses", async () => {
    setTokens({ access: "access-0", refresh: "refresh-0" });
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (url, init) => {
      if (url === "/api/auth/refresh") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return json(200, authOut(1));
      }
      const token = (init.headers as Record<string, string>).Authorization;
      return token === "Bearer access-1" ? json(200, { url }) : json(401, { detail: "Токен истёк" });
    });

    const results = await Promise.all([request("/builds"), request("/users/me"), request("/builds/3")]);

    expect(refreshCalls).toBe(1);
    expect(results).toEqual([{ url: "/api/builds" }, { url: "/api/users/me" }, { url: "/api/builds/3" }]);
  });

  it("does not refresh again when another request already rotated the tokens", async () => {
    setTokens({ access: "access-0", refresh: "refresh-0" });
    fetchMock.mockImplementationOnce(async () => {
      // Simulates another tab finishing its refresh while this request was in flight.
      setTokens({ access: "access-9", refresh: "refresh-9" });
      return json(401, { detail: "Токен истёк" });
    });
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));

    await expect(request("/builds")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(authHeader(fetchMock.mock.calls[1])).toBe("Bearer access-9");
  });

  it("logs out when the refresh token is rejected", async () => {
    setTokens({ access: "access-0", refresh: "refresh-0" });
    const lost = vi.fn();
    const unsubscribe = onSessionLost(lost);
    fetchMock
      .mockResolvedValueOnce(json(401, { detail: "Токен истёк" }))
      .mockResolvedValueOnce(json(401, { detail: "Сессия недействительна" }));

    await expect(request("/builds")).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getTokens()).toBeNull();
    expect(lost).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("does not try to refresh requests sent without auth", async () => {
    setTokens({ access: "access-0", refresh: "refresh-0" });
    fetchMock.mockResolvedValueOnce(json(401, { detail: "Неверная почта или пароль" }));

    await expect(request("/auth/login", { method: "POST", body: {}, auth: false })).rejects.toMatchObject({
      status: 401,
      message: "Неверная почта или пароль",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authHeader(fetchMock.mock.calls[0])).toBeUndefined();
  });

  it("exposes the backend `detail` as the error message", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { detail: "Обновление уже в очереди" }));
    const error = await request("/admin/parsers/run", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(errorMessage(error)).toBe("Обновление уже в очереди");
  });

  it("exposes extra fields of the error body, e.g. missing component ids", async () => {
    fetchMock.mockResolvedValueOnce(json(422, { detail: "Детали не найдены: 7, 9", missing_component_ids: [7, 9] }));
    const error = await request("/configurator/evaluate", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).body).toEqual({ detail: "Детали не найдены: 7, 9", missing_component_ids: [7, 9] });
    expect(missingComponentIds(error)).toEqual([7, 9]);
    expect(missingComponentIds(new ApiError("Не найдено", 404))).toEqual([]);
    expect(missingComponentIds(new Error("x"))).toEqual([]);
  });

  it("falls back to a Russian message when the body has no detail", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    const error = await request("/categories").catch((e: unknown) => e);
    expect(errorMessage(error)).toBe("Ошибка сервера (502)");
  });

  it("marks unreachable server errors as network errors", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(request("/health")).rejects.toMatchObject({ kind: "network", status: 0 });
  });

  it("builds query strings with repeated parameters and skips empty values", () => {
    expect(
      buildUrl("/components", { category: "cpu", brand: ["AMD", "Intel"], q: "", price_min: undefined, in_stock: true, page: 2 }),
    ).toBe("/api/components?category=cpu&brand=AMD&brand=Intel&in_stock=true&page=2");
  });

  it("prefers the desktop API base URL injected by the Electron preload", () => {
    expect(apiBase()).toBe("");
    window.buildcheckDesktop = { isDesktop: true, apiBaseUrl: "https://buildcheck.example.ru/" };
    expect(apiBase()).toBe("https://buildcheck.example.ru");
    expect(buildUrl("/health")).toBe("https://buildcheck.example.ru/api/health");
    expect(publicOrigin()).toBe("https://buildcheck.example.ru");
  });
});
