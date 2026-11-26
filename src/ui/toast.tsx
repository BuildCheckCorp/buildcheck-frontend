import { useSyncExternalStore } from "react";

import { Icon, type IconName } from "./Icon";

export type ToastKind = "info" | "ok" | "error" | "warning";

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const MAX_VISIBLE = 4;
const LIFETIME_MS: Record<ToastKind, number> = { info: 4500, ok: 4000, warning: 8000, error: 9000 };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: Toast[]) {
  toasts = next;
  listeners.forEach((listener) => listener());
}

export function dismissToast(id: number): void {
  emit(toasts.filter((t) => t.id !== id));
}

/** Show a notification. Can be called from anywhere, not only from components. */
export function showToast(message: string, kind: ToastKind = "info"): void {
  if (toasts.some((t) => t.message === message && t.kind === kind)) return;
  const id = nextId++;
  emit([...toasts, { id, kind, message }].slice(-MAX_VISIBLE));
  setTimeout(() => dismissToast(id), LIFETIME_MS[kind]);
}

export function clearToastsForTests(): void {
  emit([]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const ICONS: Record<ToastKind, IconName> = { info: "info", ok: "check", error: "error", warning: "alert" };

export function ToastRegion() {
  const items = useSyncExternalStore(
    subscribe,
    () => toasts,
    () => toasts,
  );
  return (
    <div className="toasts" role="region" aria-label="Уведомления">
      {/* Two live regions: errors interrupt, the rest is announced politely. */}
      <div aria-live="assertive" aria-atomic="false" style={{ display: "contents" }}>
        {items.filter((t) => t.kind === "error").map(renderToast)}
      </div>
      <div aria-live="polite" aria-atomic="false" style={{ display: "contents" }}>
        {items.filter((t) => t.kind !== "error").map(renderToast)}
      </div>
    </div>
  );
}

function renderToast(toast: Toast) {
  return (
    <div key={toast.id} className={`toast toast-${toast.kind}`} data-testid="toast">
      <Icon name={ICONS[toast.kind]} />
      <div className="grow">{toast.message}</div>
      <button
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        onClick={() => dismissToast(toast.id)}
        aria-label="Закрыть уведомление"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
