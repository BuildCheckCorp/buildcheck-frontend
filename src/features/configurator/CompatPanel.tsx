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

interface Props {
  compat: CompatOut | null;
  loading: boolean;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  /** Read-only pages have nothing to highlight on click. */
  interactive?: boolean;
  /** The build has parts but there is no result yet (first check running or failed). */
  hasItems?: boolean;
}

/** Overall status banner + the list of issues. Clicking an issue highlights its parts. */
export function CompatPanel({ compat, loading, selectedKey, onSelect, interactive = true, hasItems = false }: Props) {
  const idleTitle = !hasItems ? "Сборка пока пуста" : loading ? "Проверяем совместимость" : "Проверка не выполнена";
  const tone = !compat ? "idle" : !compat.compatible ? "err" : compat.warnings_count > 0 ? "warn" : "ok";
  const icon = tone === "ok" ? "check" : tone === "err" ? "error" : tone === "warn" ? "alert" : "info";
  // Errors first, then warnings; the backend order is kept inside each group.
  const issues = compat ? [...compat.issues].sort((a, b) => Number(a.severity !== "error") - Number(b.severity !== "error")) : [];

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
        data-compatible={compat ? String(compat.compatible) : undefined}
      >
        <Icon name={icon} size={20} />
        <div className="grow">
          <div className="compat-title">{compat ? compatSummary(compat) : idleTitle}</div>
          {!compat && !hasItems ? <div className="compat-sub">Выберите детали, и мы сразу проверим, подходят ли они друг к другу.</div> : null}
        </div>
        {loading ? <Spinner label="Проверяем совместимость" /> : null}
      </div>

      {issues.length > 0 ? (
        <ul className="issues">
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
      ) : compat ? (
        <p className="compat-none">Замечаний нет.</p>
      ) : null}
    </section>
  );
}
