// Pieces shared by the runs journal, the run detail dialog and the file import result.
import type { ParserRunDetail, RunStatus } from "../../api/types";
import { RUN_STATUS_LABEL } from "../../lib/catalog";
import { formatDateTime } from "../../lib/format";
import { safeHttpUrl } from "../../lib/url";

const STATUS_BADGE: Record<RunStatus, string> = {
  queued: "badge-accent",
  running: "badge-accent",
  success: "badge-ok",
  partial: "badge-warn",
  failed: "badge-err",
};

export function RunBadge({ status }: { status: RunStatus }) {
  return (
    <span className={`badge ${STATUS_BADGE[status]}`}>
      {status === "running" || status === "queued" ? <span className="spinner" aria-hidden="true" style={{ width: 10, height: 10 }} /> : null}
      {RUN_STATUS_LABEL[status]}
    </span>
  );
}

/** URL of a run error: a link only when it is a real http(s) address, plain text otherwise. */
export function ErrorUrl({ url }: { url: string | null | undefined }) {
  if (!url) return null;
  const href = safeHttpUrl(url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="adm-error-url">
      {url}
    </a>
  ) : (
    <span className="adm-error-url faint">{url}</span>
  );
}

export function RunErrorList({ errors }: { errors: ParserRunDetail["errors"] }) {
  return (
    <ul className="adm-errors">
      {errors.map((error) => (
        <li key={error.id}>
          <span className="adm-error-msg">{error.message}</span>
          <ErrorUrl url={error.url} />
          <span className="faint">{formatDateTime(error.created_at)}</span>
        </li>
      ))}
    </ul>
  );
}
