/**
 * Returns the URL only if it is an absolute http(s) URL, otherwise undefined.
 * Every external URL that comes from data (store offers, parser errors) must
 * pass through here before it becomes an `href`: a `javascript:` or `data:`
 * URL from a poisoned source would otherwise run in our origin on click.
 */
export function safeHttpUrl(url: string | null | undefined): string | undefined {
  if (typeof url !== "string" || url.trim() === "") return undefined;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}
