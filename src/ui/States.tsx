import type { CSSProperties, ReactNode } from "react";

import { errorMessage } from "../api/client";
import { Icon, type IconName } from "./Icon";

export function Skeleton({ width, height = 14, style }: { width?: number | string; height?: number | string; style?: CSSProperties }) {
  return <span className="skeleton" style={{ width: width ?? "100%", height, ...style }} aria-hidden="true" />;
}

/** A column of placeholder rows with a single screen-reader announcement. */
export function SkeletonRows({ rows = 5, height = 44 }: { rows?: number; height?: number }) {
  return (
    <div className="stack" role="status" aria-label="Загрузка" style={{ gap: 8 }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={height} />
      ))}
    </div>
  );
}

interface ErrorStateProps {
  error?: unknown;
  title?: string;
  onRetry?: () => void;
  compact?: boolean;
  children?: ReactNode;
}

export function ErrorState({ error, title = "Не удалось загрузить данные", onRetry, compact, children }: ErrorStateProps) {
  return (
    <div className={`state state-error${compact ? " state-compact" : ""}`} role="alert">
      <span className="state-icon">
        <Icon name="error" size={20} />
      </span>
      <h3>{title}</h3>
      {error !== undefined ? <p>{errorMessage(error)}</p> : null}
      {children}
      {onRetry ? (
        <button type="button" className="btn" onClick={onRetry}>
          <Icon name="refresh" />
          Повторить
        </button>
      ) : null}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  icon?: IconName;
  children?: ReactNode;
  compact?: boolean;
}

export function EmptyState({ title, icon = "box", children, compact }: EmptyStateProps) {
  return (
    <div className={`state${compact ? " state-compact" : ""}`}>
      <span className="state-icon">
        <Icon name={icon} size={20} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Spinner({ label = "Загрузка" }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

export function Tip({ text, children, align }: { text: ReactNode; children: ReactNode; align?: "start" | "end" }) {
  return (
    <span className={`tip${align ? ` tip-${align}` : ""}`}>
      {children}
      <span className="tip-body" role="tooltip">
        {text}
      </span>
    </span>
  );
}

export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  const numbers = new Set<number>([1, pages, page - 1, page, page + 1]);
  const visible = [...numbers].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const parts: ReactNode[] = [];
  let previous = 0;
  for (const n of visible) {
    if (n - previous > 1) {
      parts.push(
        <span key={`gap-${n}`} className="faint" aria-hidden="true">
          …
        </span>,
      );
    }
    parts.push(
      <button
        key={n}
        type="button"
        className="btn btn-sm"
        aria-current={n === page ? "page" : undefined}
        aria-label={`Страница ${n}`}
        onClick={() => onChange(n)}
      >
        {n}
      </button>,
    );
    previous = n;
  }
  return (
    <nav className="pagination" aria-label="Страницы">
      <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Назад
      </button>
      {parts}
      <button type="button" className="btn btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Вперёд
      </button>
    </nav>
  );
}

export function Stepper({
  value,
  min = 1,
  max,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Уменьшить количество">
        <Icon name="minus" size={14} />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Увеличить количество">
        <Icon name="plus" size={14} />
      </button>
    </span>
  );
}
