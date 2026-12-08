// Catalogue filter helpers shared by the catalogue page and the configurator picker.

/** Adds the value to the list or removes it if it is already there. */
export function toggleValue(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Spec filter token in the API format: `socket:AM5`. */
export function specToken(key: string, value: string): string {
  return `${key}:${value}`;
}

/** Text of a price input -> positive whole number of roubles, or undefined. */
export function parsePrice(text: string): number | undefined {
  const n = Math.trunc(Number(text.replace(/\s/g, "")));
  return text.trim() !== "" && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** `["socket:AM5", "socket:AM4", "form_factor:ATX"]` -> {socket: [AM5, AM4], form_factor: [ATX]} */
export function groupSpecTokens(tokens: readonly string[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const token of tokens) {
    const at = token.indexOf(":");
    if (at <= 0 || at === token.length - 1) continue;
    const key = token.slice(0, at);
    groups.set(key, [...(groups.get(key) ?? []), token.slice(at + 1)]);
  }
  return groups;
}

/**
 * Whether one spec value (a scalar or a list) matches a facet value. Facet values
 * come from the backend as strings, so numbers and booleans are compared by value,
 * the same way the backend filter does.
 */
function specValueMatches(raw: unknown, value: string): boolean {
  const items = Array.isArray(raw) ? raw : [raw];
  const number = value.trim() !== "" ? Number(value) : Number.NaN;
  const lower = value.toLowerCase();
  return items.some((item) => {
    if (typeof item === "string") return item === value;
    if (typeof item === "number") return !Number.isNaN(number) && item === number;
    if (typeof item === "boolean") return (lower === "true" || lower === "false") && item === (lower === "true");
    return false;
  });
}

/**
 * Spec filters of the catalogue applied to one component: values of one key are
 * alternatives (OR), different keys must all match (AND).
 */
export function matchesSpecs(specs: Record<string, unknown>, tokens: readonly string[]): boolean {
  for (const [key, values] of groupSpecTokens(tokens)) {
    if (!values.some((value) => specValueMatches(specs[key], value))) return false;
  }
  return true;
}

/** Price range of the catalogue: a part without a price never matches a set range. */
export function matchesPrice(price: number | null, min: number | undefined, max: number | undefined): boolean {
  if (min === undefined && max === undefined) return true;
  if (price === null) return false;
  return (min === undefined || price >= min) && (max === undefined || price <= max);
}
