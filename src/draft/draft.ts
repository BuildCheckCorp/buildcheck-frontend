// Pure logic of the working build ("draft"). No I/O here: see draftStore.ts.
import type { BuildItemOut, Category, ItemIn } from "../api/types";
import { CATEGORIES, isCategory, isMultiCategory, maxQty } from "../lib/catalog";

export interface DraftItem {
  componentId: number;
  category: Category;
  qty: number;
}

export interface Draft {
  /** Id of the saved build being edited, or null for a new unsaved build. */
  buildId: number | null;
  name: string;
  items: DraftItem[];
  /** True when the draft differs from what is saved on the server. */
  dirty: boolean;
  shareToken: string | null;
}

export type AddResult = "added" | "replaced" | "incremented" | "limit" | "unchanged";

export const EMPTY_DRAFT: Draft = { buildId: null, name: "", items: [], dirty: false, shareToken: null };

function sortItems(items: DraftItem[]): DraftItem[] {
  // Stable: keeps insertion order inside a category.
  return [...items].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
}

function clampQty(category: Category, qty: number): number {
  const n = Number.isFinite(qty) ? Math.trunc(qty) : 1;
  return Math.min(Math.max(n, 1), maxQty(category));
}

function withItems(draft: Draft, items: DraftItem[]): Draft {
  return { ...draft, items: sortItems(items), dirty: true };
}

/**
 * Add a part. Single-item categories replace their current part; `ram` and
 * `storage` add a new line or raise the quantity of an existing one.
 */
export function addItem(
  draft: Draft,
  part: { componentId: number; category: Category },
): { draft: Draft; result: AddResult } {
  const same = draft.items.find((i) => i.componentId === part.componentId);

  if (!isMultiCategory(part.category)) {
    if (same) return { draft, result: "unchanged" };
    const hadOther = draft.items.some((i) => i.category === part.category);
    const rest = draft.items.filter((i) => i.category !== part.category);
    return {
      draft: withItems(draft, [...rest, { ...part, qty: 1 }]),
      result: hadOther ? "replaced" : "added",
    };
  }

  if (same) {
    if (same.qty >= maxQty(part.category)) return { draft, result: "limit" };
    return {
      draft: withItems(
        draft,
        draft.items.map((i) => (i === same ? { ...i, qty: i.qty + 1 } : i)),
      ),
      result: "incremented",
    };
  }
  return { draft: withItems(draft, [...draft.items, { ...part, qty: 1 }]), result: "added" };
}

/** Swap one line for another part of the same category, keeping position and quantity. */
export function replaceItem(
  draft: Draft,
  oldComponentId: number,
  part: { componentId: number; category: Category },
): Draft {
  if (oldComponentId === part.componentId) return draft;
  const old = draft.items.find((i) => i.componentId === oldComponentId);
  if (!old) return addItem(draft, part).draft;
  const duplicate = draft.items.find((i) => i.componentId === part.componentId);
  if (duplicate) {
    // The new part is already another line: merge quantities into it.
    return withItems(
      draft,
      draft.items
        .filter((i) => i !== old)
        .map((i) => (i === duplicate ? { ...i, qty: clampQty(i.category, i.qty + old.qty) } : i)),
    );
  }
  return withItems(
    draft,
    draft.items.map((i) => (i === old ? { ...part, qty: clampQty(part.category, old.qty) } : i)),
  );
}

export function removeItem(draft: Draft, componentId: number): Draft {
  if (!draft.items.some((i) => i.componentId === componentId)) return draft;
  return withItems(
    draft,
    draft.items.filter((i) => i.componentId !== componentId),
  );
}

/** Remove several parts at once (e.g. components that no longer exist in the catalogue). */
export function removeItems(draft: Draft, componentIds: readonly number[]): Draft {
  if (!draft.items.some((i) => componentIds.includes(i.componentId))) return draft;
  return withItems(
    draft,
    draft.items.filter((i) => !componentIds.includes(i.componentId)),
  );
}

export function setQty(draft: Draft, componentId: number, qty: number): Draft {
  const item = draft.items.find((i) => i.componentId === componentId);
  if (!item) return draft;
  const next = clampQty(item.category, qty);
  if (next === item.qty) return draft;
  return withItems(
    draft,
    draft.items.map((i) => (i === item ? { ...i, qty: next } : i)),
  );
}

export function setName(draft: Draft, name: string): Draft {
  if (name === draft.name) return draft;
  return { ...draft, name, dirty: draft.dirty || draft.buildId !== null || draft.items.length > 0 };
}

/** Draft that mirrors a saved build (after loading or saving it). */
export function fromSavedBuild(build: {
  id: number;
  name: string;
  share_token: string | null;
  items: BuildItemOut[];
}): Draft {
  return {
    buildId: build.id,
    name: build.name,
    shareToken: build.share_token,
    dirty: false,
    items: sortItems(
      build.items.map((i) => ({ componentId: i.component.id, category: i.component.category, qty: i.qty })),
    ),
  };
}

/** New unsaved draft with the parts of someone else's (shared) build. */
export function fromSharedBuild(name: string, items: BuildItemOut[]): Draft {
  return {
    buildId: null,
    name,
    shareToken: null,
    dirty: true,
    items: sortItems(
      items.map((i) => ({
        componentId: i.component.id,
        category: i.component.category,
        qty: clampQty(i.component.category, i.qty),
      })),
    ),
  };
}

/** Detach from the saved build (e.g. after logout): the parts stay as a new unsaved draft. */
export function detach(draft: Draft): Draft {
  if (draft.buildId === null) return draft;
  return { ...draft, buildId: null, shareToken: null, dirty: draft.items.length > 0 };
}

export function toItemsIn(draft: Draft): ItemIn[] {
  return draft.items.map((i) => ({ component_id: i.componentId, qty: i.qty }));
}

export function itemsOf(draft: Draft, category: Category): DraftItem[] {
  return draft.items.filter((i) => i.category === category);
}

export function hasUnsavedWork(draft: Draft): boolean {
  return draft.dirty && (draft.items.length > 0 || draft.buildId !== null);
}

/** Tolerant parser for whatever is in localStorage. */
export function parseDraft(raw: string | null): Draft {
  if (!raw) return EMPTY_DRAFT;
  try {
    const data = JSON.parse(raw) as Partial<Draft> | null;
    if (!data || typeof data !== "object" || !Array.isArray(data.items)) return EMPTY_DRAFT;
    const seen = new Set<number>();
    const items: DraftItem[] = [];
    for (const item of data.items as Partial<DraftItem>[]) {
      if (!item || !Number.isInteger(item.componentId) || !isCategory(item.category)) continue;
      if (seen.has(item.componentId as number)) continue;
      seen.add(item.componentId as number);
      items.push({
        componentId: item.componentId as number,
        category: item.category,
        qty: clampQty(item.category, Number(item.qty)),
      });
    }
    return {
      buildId: Number.isInteger(data.buildId) ? (data.buildId as number) : null,
      name: typeof data.name === "string" ? data.name : "",
      items: sortItems(items),
      dirty: Boolean(data.dirty),
      shareToken: typeof data.shareToken === "string" ? data.shareToken : null,
    };
  } catch {
    return EMPTY_DRAFT;
  }
}
