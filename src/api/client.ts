// Thin fetch wrapper: base URL resolution, JWT auth header, transparent
// single-flight token refresh on 401, and uniform error objects.
import type { AuthOut } from "./types";

const TOKENS_KEY = "buildcheck.auth.v1";

export interface Tokens {
  access: string;
  refresh: string;
}

export class ApiError extends Error {
  readonly status: number;
  /** "network" = the server could not be reached at all. */
  readonly kind: "http" | "network";
  /** Parsed JSON body of the error response: `detail` plus any extra fields the backend adds. */
  readonly body: Readonly<Record<string, unknown>>;

  constructor(message: string, status: number, kind: "http" | "network" = "http", body: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.kind = kind;
    this.body = body;
  }
}

/**
 * Ids from the "components not found" error (`missing_component_ids` next to
 * `detail`). Empty for any other error.
 */
export function missingComponentIds(error: unknown): number[] {
  if (!(error instanceof ApiError)) return [];
  const ids = error.body.missing_component_ids;
  return Array.isArray(ids) ? ids.filter((id): id is number => Number.isInteger(id)) : [];
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.kind === "network";
}

/** Message suitable for showing to the user (always Russian). */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Что-то пошло не так. Попробуйте ещё раз.";
}

/** Base URL of the API host, without a trailing slash. Empty = same origin. */
export function apiBase(): string {
  const desktop = typeof window !== "undefined" ? window.buildcheckDesktop?.apiBaseUrl : undefined;
  const raw = typeof desktop === "string" && desktop.trim() ? desktop.trim() : (import.meta.env.VITE_API_BASE ?? "");
  return raw.replace(/\/+$/, "");
}

/** Origin used for public share links: the API host in desktop mode, the page origin otherwise. */
export function publicOrigin(): string {
  const desktop = window.buildcheckDesktop;
  if (desktop?.isDesktop || desktop?.apiBaseUrl) {
    try {
      return new URL(apiBase()).origin;
    } catch {
      /* fall through to the page origin */
    }
  }
  return window.location.origin;
}

// ---------------------------------------------------------------- tokens

type Listener = () => void;

/** localStorage key of the token pair (shared by all tabs). */
export const TOKENS_STORAGE_KEY = TOKENS_KEY;

export function getTokens(): Tokens | null {
  try {
    const raw = localStorage.getItem(TOKENS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Tokens>;
    if (typeof parsed.access === "string" && typeof parsed.refresh === "string") {
      return { access: parsed.access, refresh: parsed.refresh };
    }
  } catch {
    /* corrupted or unavailable storage = logged out */
  }
  return null;
}

export function setTokens(tokens: Tokens | null): void {
  try {
    if (tokens) localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    else localStorage.removeItem(TOKENS_KEY);
  } catch {
    /* storage unavailable: the session lives only until reload */
  }
}

// --------------------------------------------------------------- request

export type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[];

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal;
  /** false = never attach the token and never try to refresh (login, register, refresh). */
  auth?: boolean;
}

export function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === null || value === undefined || value === "") continue;
      if (Array.isArray(value)) {
        for (const v of value) params.append(key, String(v));
      } else {
        params.append(key, String(value));
      }
    }
  }
  const qs = params.toString();
  return `${apiBase()}/api${path}${qs ? `?${qs}` : ""}`;
}

const STATUS_MESSAGES: Record<number, string> = {
  401: "Нужно войти в аккаунт",
  403: "Недостаточно прав",
  404: "Не найдено",
  409: "Действие сейчас невозможно",
  413: "Файл слишком большой",
  422: "Проверьте введённые данные",
  429: "Слишком много запросов, попробуйте позже",
};

async function toApiError(response: Response): Promise<ApiError> {
  let message = STATUS_MESSAGES[response.status] ?? `Ошибка сервера (${response.status})`;
  let body: Record<string, unknown> = {};
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object" && !Array.isArray(data)) body = data as Record<string, unknown>;
    const detail = body.detail;
    if (typeof detail === "string" && detail.trim()) message = detail;
  } catch {
    /* not JSON: keep the default message */
  }
  return new ApiError(message, response.status, "http", body);
}

async function send(path: string, options: RequestOptions, accessToken: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  // FormData (file uploads) goes as is: the browser sets the multipart
  // Content-Type with its boundary. Everything else is sent as JSON.
  const multipart = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body !== undefined && !multipart) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(buildUrl(path, options.query), {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : multipart ? (options.body as FormData) : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if ((error as { name?: string } | null)?.name === "AbortError") throw error;
    throw new ApiError("Сервер недоступен. Проверьте подключение и попробуйте ещё раз.", 0, "network");
  }
}

const REFRESH_LOCK = "buildcheck-refresh";

/** Runs `task` under a cross-tab Web Lock when the browser has one. */
function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) return task();
  return locks.request(REFRESH_LOCK, task) as Promise<T>;
}

export interface ApiClient {
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  /** Same as `request`, for an endpoint that answers with a file. */
  requestBlob(path: string, options?: RequestOptions): Promise<Blob>;
  /** Called when the refresh token is rejected and the user has to log in again. */
  onSessionLost(listener: Listener): () => void;
}

export interface ApiClientOptions {
  /**
   * How long to wait for another tab to store its freshly rotated tokens
   * before a rejected refresh is treated as the end of the session.
   */
  rotationGraceMs?: number;
}

/**
 * One client per browser tab. Tokens live in localStorage and are shared by
 * all tabs; the refresh state (single-flight promise, listeners) is per tab.
 * Tests create several clients to simulate several tabs.
 */
export function createApiClient({ rotationGraceMs = 300 }: ApiClientOptions = {}): ApiClient {
  const listeners = new Set<Listener>();
  let refreshInFlight: Promise<Tokens | null> | null = null;

  /** Tokens rotated by someone else since `sentRefresh` was read, if any. */
  function rotatedElsewhere(sentRefresh: string): Tokens | null {
    const stored = getTokens();
    return stored && stored.refresh !== sentRefresh ? stored : null;
  }

  async function doRefresh(failedAccess: string): Promise<Tokens | null> {
    // Re-read inside the lock: another tab may have refreshed while we waited.
    const current = getTokens();
    if (!current) return null;
    if (current.access !== failedAccess) return current;

    const response = await send(
      "/auth/refresh",
      { method: "POST", body: { refresh_token: current.refresh }, auth: false },
      null,
    );
    if (response.ok) {
      const data = (await response.json()) as AuthOut;
      const next = { access: data.access_token, refresh: data.refresh_token };
      setTokens(next);
      return next;
    }
    // Only a definite rejection ends the session; a 5xx may be temporary.
    if (response.status !== 401 && response.status !== 403 && response.status !== 422) {
      throw await toApiError(response);
    }
    // Refresh tokens rotate: if another tab used this one first, our request
    // is rejected although the session is alive. That tab's new pair is (or is
    // about to be) in storage: use it instead of logging everybody out.
    let winner = rotatedElsewhere(current.refresh);
    if (!winner && rotationGraceMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, rotationGraceMs));
      winner = rotatedElsewhere(current.refresh);
    }
    if (winner) return winner;
    // Nobody else rotated it: the session is really over. Remove only the pair
    // we tried, never tokens stored by another tab in the meantime.
    if (getTokens()?.refresh === current.refresh) setTokens(null);
    listeners.forEach((listener) => listener());
    return null;
  }

  /**
   * Exchange the refresh token for a new pair. Single-flight inside the tab
   * and serialized across tabs: concurrent 401s share one request.
   * Resolves to null when the session cannot be restored.
   */
  function refreshTokens(failedAccess: string): Promise<Tokens | null> {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = withRefreshLock(() => doRefresh(failedAccess)).finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  /** A successful response (token attached and refreshed as needed); ApiError otherwise. */
  async function okResponse(path: string, options: RequestOptions): Promise<Response> {
    const useAuth = options.auth !== false;
    const tokens = useAuth ? getTokens() : null;
    let response = await send(path, options, tokens?.access ?? null);

    if (response.status === 401 && useAuth && tokens) {
      const renewed = await refreshTokens(tokens.access);
      if (!renewed) throw new ApiError("Сессия истекла. Войдите снова.", 401);
      response = await send(path, options, renewed.access);
    }

    if (!response.ok) throw await toApiError(response);
    return response;
  }

  async function clientRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = await okResponse(path, options);
    if (response.status === 204 || response.status === 205) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async function clientRequestBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
    const response = await okResponse(path, options);
    return response.blob();
  }

  return {
    request: clientRequest,
    requestBlob: clientRequestBlob,
    onSessionLost(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The client of this tab. */
const defaultClient = createApiClient();

export function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return defaultClient.request<T>(path, options);
}

export function requestBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
  return defaultClient.requestBlob(path, options);
}

/** Called when the refresh token is rejected and the user has to log in again. */
export function onSessionLost(listener: Listener): () => void {
  return defaultClient.onSessionLost(listener);
}
