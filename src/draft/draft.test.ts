import { describe, expect, it } from "vitest";

import {
  addItem,
  detach,
  EMPTY_DRAFT,
  fromSavedBuild,
  hasUnsavedWork,
  parseDraft,
  removeItem,
  removeItems,
  replaceItem,
  setName,
  setQty,
  toItemsIn,
  type Draft,
} from "./draft";
import { getDraft, resetDraftStoreForTests, updateDraft } from "./draftStore";

const cpu = (id: number) => ({ componentId: id, category: "cpu" as const });
const ram = (id: number) => ({ componentId: id, category: "ram" as const });
const storage = (id: number) => ({ componentId: id, category: "storage" as const });

function build(...parts: { componentId: number; category: Draft["items"][number]["category"] }[]): Draft {
  return parts.reduce((draft, part) => addItem(draft, part).draft, EMPTY_DRAFT);
}

describe("draft: add", () => {
  it("adds a part to an empty single slot and marks the draft dirty", () => {
    const { draft, result } = addItem(EMPTY_DRAFT, cpu(1));
    expect(result).toBe("added");
    expect(draft.items).toEqual([{ componentId: 1, category: "cpu", qty: 1 }]);
    expect(draft.dirty).toBe(true);
  });

  it("replaces the part of a single-item category", () => {
    const { draft, result } = addItem(build(cpu(1)), cpu(2));
    expect(result).toBe("replaced");
    expect(draft.items).toEqual([{ componentId: 2, category: "cpu", qty: 1 }]);
  });

  it("does nothing when the same single part is added again", () => {
    const start = build(cpu(1));
    const { draft, result } = addItem(start, cpu(1));
    expect(result).toBe("unchanged");
    expect(draft).toBe(start);
  });

  it("keeps several different parts in multi-item categories", () => {
    const draft = build(ram(10), ram(11), storage(20));
    expect(draft.items.map((i) => i.componentId)).toEqual([10, 11, 20]);
  });

  it("raises the quantity when the same multi-item part is added again", () => {
    const { draft, result } = addItem(build(ram(10)), ram(10));
    expect(result).toBe("incremented");
    expect(draft.items[0].qty).toBe(2);
  });

  it("stops at the quantity limit: 4 for RAM, 6 for storage", () => {
    let draft = build(ram(10), storage(20));
    draft = setQty(draft, 10, 4);
    draft = setQty(draft, 20, 6);
    expect(addItem(draft, ram(10)).result).toBe("limit");
    expect(addItem(draft, storage(20)).result).toBe("limit");
    expect(addItem(draft, ram(10)).draft).toBe(draft);
  });

  it("keeps items in slot order regardless of insertion order", () => {
    const draft = build(storage(20), ram(10), cpu(1));
    expect(draft.items.map((i) => i.category)).toEqual(["cpu", "ram", "storage"]);
  });
});

describe("draft: quantity", () => {
  it("clamps quantity to the category limits", () => {
    const draft = build(cpu(1), ram(10), storage(20));
    expect(setQty(draft, 10, 9).items.find((i) => i.componentId === 10)?.qty).toBe(4);
    expect(setQty(draft, 20, 99).items.find((i) => i.componentId === 20)?.qty).toBe(6);
    expect(setQty(draft, 10, 0).items.find((i) => i.componentId === 10)?.qty).toBe(1);
    // single-item categories never exceed 1
    expect(setQty(draft, 1, 3)).toBe(draft);
  });

  it("ignores unknown components", () => {
    const draft = build(ram(10));
    expect(setQty(draft, 999, 2)).toBe(draft);
  });
});

describe("draft: replace and remove", () => {
  it("replaces one line keeping its position and quantity", () => {
    const draft = setQty(build(ram(10), ram(11)), 10, 2);
    const next = replaceItem(draft, 10, ram(12));
    expect(next.items).toEqual([
      { componentId: 12, category: "ram", qty: 2 },
      { componentId: 11, category: "ram", qty: 1 },
    ]);
  });

  it("merges quantities when the replacement is already another line", () => {
    const draft = setQty(setQty(build(ram(10), ram(11)), 10, 3), 11, 2);
    const next = replaceItem(draft, 10, ram(11));
    expect(next.items).toEqual([{ componentId: 11, category: "ram", qty: 4 }]);
  });

  it("removes several parts at once and ignores ids that are not in the draft", () => {
    const draft = build(cpu(1), ram(10), ram(11), storage(20));
    expect(removeItems(draft, [10, 20, 999]).items.map((i) => i.componentId)).toEqual([1, 11]);
    expect(removeItems(draft, [999])).toBe(draft);
  });

  it("removes a part", () => {
    const draft = build(cpu(1), ram(10));
    expect(removeItem(draft, 1).items).toEqual([{ componentId: 10, category: "ram", qty: 1 }]);
    expect(removeItem(draft, 999)).toBe(draft);
  });
});

describe("draft: saved builds", () => {
  const saved = fromSavedBuild({
    id: 5,
    name: "Игровой",
    share_token: "tok",
    items: [
      { qty: 2, component: { id: 10, category: "ram" } },
      { qty: 1, component: { id: 1, category: "cpu" } },
    ] as never,
  });

  it("mirrors a saved build without unsaved changes", () => {
    expect(saved).toMatchObject({ buildId: 5, name: "Игровой", shareToken: "tok", dirty: false });
    expect(saved.items.map((i) => i.componentId)).toEqual([1, 10]);
    expect(hasUnsavedWork(saved)).toBe(false);
  });

  it("becomes dirty after any edit, including a rename", () => {
    expect(hasUnsavedWork(setQty(saved, 10, 3))).toBe(true);
    expect(hasUnsavedWork(setName(saved, "Рабочий"))).toBe(true);
    expect(setName(saved, "Игровой")).toBe(saved);
  });

  it("detaches into a new unsaved draft on logout", () => {
    expect(detach(saved)).toMatchObject({ buildId: null, shareToken: null, dirty: true });
  });

  it("converts to the API item list", () => {
    expect(toItemsIn(saved)).toEqual([
      { component_id: 1, qty: 1 },
      { component_id: 10, qty: 2 },
    ]);
  });
});

describe("draft: persistence", () => {
  it("survives a reload through localStorage", () => {
    updateDraft((d) => addItem(d, cpu(1)).draft);
    updateDraft((d) => setName(d, "Мой ПК"));
    resetDraftStoreForTests();
    expect(getDraft()).toMatchObject({ name: "Мой ПК", dirty: true, items: [{ componentId: 1, category: "cpu", qty: 1 }] });
  });

  it("drops corrupted data and invalid items", () => {
    expect(parseDraft("{oops")).toEqual(EMPTY_DRAFT);
    expect(parseDraft(JSON.stringify({ items: "nope" }))).toEqual(EMPTY_DRAFT);
    const parsed = parseDraft(
      JSON.stringify({
        buildId: 3,
        name: "x",
        dirty: true,
        items: [
          { componentId: 1, category: "cpu", qty: 5 },
          { componentId: 1, category: "cpu", qty: 1 },
          { componentId: 2, category: "toaster", qty: 1 },
          { componentId: 10, category: "ram", qty: 40 },
        ],
      }),
    );
    expect(parsed.items).toEqual([
      { componentId: 1, category: "cpu", qty: 1 },
      { componentId: 10, category: "ram", qty: 4 },
    ]);
    expect(parsed.buildId).toBe(3);
  });
});
