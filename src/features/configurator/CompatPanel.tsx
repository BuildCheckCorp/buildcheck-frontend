import { errorMessage } from "../../api/client";
import type { CompatOut, IssueOut } from "../../api/types";
import { SEVERITY_LABEL } from "../../lib/catalog";
import { countOf, WORDS } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { Spinner } from "../../ui/States";

export function issueKey(issue: IssueOut): string {
  return `${issue.code}|${[...issue.component_ids].sort((a, b) => a - b).join(",")}`;
}

export function compatSummary(compat: CompatOut): string {
  const parts: string[] = [];
  if (compat.errors_count > 0) parts.push(countOf(compat.errors_count, WORDS.error));
  if (compat.warnings_count > 0) parts.push(countOf(compat.warnings_count, WORDS.warning));
  if (compat.compatible) {
    return parts.length ? `Совместимо, ${parts.join(", ")}` : "Все детали совместимы";
  }
  return parts.length ? `Несовместимо: ${parts.join(", ")}` : "Несовместимо";
}

/**
 * How far the shown compatibility result can be trusted:
 * - "idle"     — the build is empty, nothing to check;
 * - "fresh"    — `compat` was computed for exactly the current parts;
 * - "checking" — a check for the current parts is running (`compat`, if any, is older);
 * - "failed"   — the check for the current parts failed (`compat`, if any, is older).
 * Only "fresh" may show a verdict.
 */
export type Verdict = "idle" | "fresh" | "checking" | "failed";

interface Props {
  compat: CompatOut | null;
  verdict: Verdict;
  error?: unknown;
  onRetry?: () => void;
  /** «Очистить сборку» offered when the check keeps failing. */
  onClear?: () => void;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  /** Read-only pages have nothing to highlight on click. */
  interactive?: boolean;
}

/** Overall status banner + the list of issues. Clicking an issue highlights its parts. */
export function CompatPanel({ compat, verdict, error, onRetry, onClear, selectedKey, onSelect, interactive = true }: Props) {
  const current = verdict === "fresh" ? compat : null;
  const tone = !current ? "idle" : !current.compatible ? "err" : current.warnings_count > 0 ? "warn" : "ok";
  const icon = tone === "ok" ? "check" : tone === "err" ? "error" : tone === "warn" ? "alert" : verdict === "failed" ? "alert" : "info";
  // Issues of an older result stay readable (dimmed) while a new check runs,
  // but not after a failed one: nothing says they still apply.
  const listed = verdict === "fresh" || verdict === "checking" ? compat : null;
  // Errors first, then warnings; the backend order is kept inside each group.
  const issues = listed ? [...listed.issues].sort((a, b) => Number(a.severity !== "error") - Number(b.severity !== "error")) : [];

  const title =
    verdict === "idle"
      ? "Сборка пока пуста"
      : verdict === "checking"
        ? "Проверяем совместимость…"
        : verdict === "failed"
          ? "Не удалось проверить совместимость"
          : current
            ? compatSummary(current)
            : "";

  return (
    <section className="panel compat" aria-labelledby="compat-title">
      <h2 id="compat-title" className="sr-only">
        Совместимость
      </h2>
      <div
        className={`compat-status compat-${tone}`}
        role="status"
        aria-live="polite"
        data-testid="compat-status"
        data-verdict={verdict}
        data-compatible={current ? String(current.compatible) : undefined}
      >
        <Icon name={icon} size={20} />
        <div className="grow">
          <div className="compat-title">{title}</div>
          {verdict === "idle" ? (
            <div className="compat-sub">Выберите детали, и мы сразу проверим, подходят ли они друг к другу.</div>
          ) : null}
          {verdict === "failed" ? (
            <div className="compat-sub">
              {error !== undefined && error !== null ? `${errorMessage(error)} ` : ""}
              Отметки на деталях и цены могут не соответствовать текущему набору.
            </div>
          ) : null}
        </div>
        {verdict === "checking" ? <Spinner label="Проверяем совместимость" /> : null}
      </div>

      {verdict === "failed" ? (
        <div className="compat-actions">
          {onRetry ? (
            <button type="button" className="btn" onClick={onRetry} data-testid="compat-retry">
              <Icon name="refresh" />
              Повторить
            </button>
          ) : null}
          {onClear ? (
            <button type="button" className="link-btn" onClick={onClear}>
              Очистить сборку
            </button>
          ) : null}
        </div>
      ) : null}

      {issues.length > 0 ? (
        <ul className={`issues${verdict === "fresh" ? "" : " issues-stale"}`} aria-busy={verdict === "checking" || undefined}>
          {issues.map((issue) => {
            const key = issueKey(issue);
            const selected = key === selectedKey;
            const body = (
              <>
                <Icon name={issue.severity === "error" ? "error" : "alert"} />
                <span className="grow">
                  <span className="issue-sev">{SEVERITY_LABEL[issue.severity]}</span>
                  <span className="issue-msg">{issue.message}</span>
                </span>
              </>
            );
            return (
              <li key={key}>
                {interactive && issue.component_ids.length > 0 ? (
                  <button
                    type="button"
                    className={`issue issue-${issue.severity}`}
                    aria-pressed={selected}
                    title={selected ? "Снять выделение" : "Показать детали, к которым относится замечание"}
                    onClick={() => onSelect(selected ? null : key)}
                    data-testid={`issue-${issue.code}`}
                    data-severity={issue.severity}
                  >
                    {body}
                  </button>
                ) : (
                  <div
                    className={`issue issue-${issue.severity}`}
                    data-testid={`issue-${issue.code}`}
                    data-severity={issue.severity}
                  >
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : current ? (
        <p className="compat-none">Замечаний нет.</p>
      ) : null}
    </section>
  );
}
