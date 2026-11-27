import { describe, expect, it } from "vitest";

import { addItem, EMPTY_DRAFT, fromSharedBuild, setQty, type Draft } from "./draft";
import {
  activateDraft,
  buildContext,
  draftStorageKey,
  getActiveContext,
  getDraft,
  handleStorageEvent,
  readDraft,
  releaseAllBuildDrafts,
  releaseBuildDraft,
  resetDraftStoreForTests,
  updateDraft,
  writeDraft,
} from "./draftStore";

function saved(buildId: number, componentId: number, extra: Partial<Draft> = {}): Draft {
  return { buildId, name: `Сборка ${buildId}`, shareToken: null, dirty: false, items: [{ componentId, category: "cpu", qty: 1 }], ...extra };
}

/** What another tab does: write to the shared localStorage, then the browser fires `storage` here. */
function otherTabWrites(key: string, value: Draft | null) {
  const newValue = value === null ? null : JSON.stringify(value);
  if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  handleStorageEvent({ key, newValue });
}

describe("draft store: contexts", () => {
  it("keeps the anonymous draft and drafts of saved builds apart", () => {
    updateDraft((d) => addItem(d, { componentId: 1, category: "cpu" }).draft);
    writeDraft(buildContext(5), saved(5, 50));

    expect(getActiveContext()).toBe("new");
    expect(getDraft().items.map((i) => i.componentId)).toEqual([1]);
    activateDraft(buildContext(5));
    expect(getDraft()).toMatchObject({ buildId: 5, items: [{ componentId: 50 }] });
    expect(readDraft("new").items.map((i) => i.componentId)).toEqual([1]);
  });

  it("remembers the active context of the tab across a reload", () => {
    writeDraft(buildContext(5), saved(5, 50, { dirty: true }));
    activateDraft(buildContext(5));
    resetDraftStoreForTests(); // reload: memory is gone, session/local storage stay
    expect(getActiveContext()).toBe("build:5");
    expect(getDraft()).toMatchObject({ buildId: 5, dirty: true });
  });

  it("does not trust a stored draft that belongs to another build", () => {
    localStorage.setItem(draftStorageKey(buildContext(5)), JSON.stringify(saved(7, 70)));
    expect(readDraft(buildContext(5))).toEqual(EMPTY_DRAFT);
  });
});

describe("draft store: two tabs", () => {
  it("does not swap the build under a tab when another tab opens a different build", () => {
    // Tab A edits build 5.
    writeDraft(buildContext(5), saved(5, 50));
    activateDraft(buildContext(5));
    updateDraft((d) => ({ ...d, name: "Правка в A", dirty: true }));
    const before = getDraft();

    // Tab B opens build 7 and edits it; it also touches the old single-draft key.
    otherTabWrites(draftStorageKey(buildContext(7)), saved(7, 70));
    otherTabWrites("buildcheck.draft.v1", saved(7, 70));
    // Tab B even opens build 5 itself and overwrites its stored copy.
    otherTabWrites(draftStorageKey(buildContext(5)), saved(5, 99));

    expect(getActiveContext()).toBe("build:5");
    expect(getDraft()).toBe(before);
    expect(getDraft()).toMatchObject({ buildId: 5, name: "Правка в A", dirty: true, items: [{ componentId: 50 }] });
  });

  it("still syncs the anonymous draft between tabs", () => {
    expect(getDraft().items).toEqual([]);
    const fromOtherTab: Draft = { ...EMPTY_DRAFT, dirty: true, items: [{ componentId: 3, category: "ram", qty: 2 }] };
    otherTabWrites(draftStorageKey("new"), fromOtherTab);
    expect(getDraft().items).toEqual([{ componentId: 3, category: "ram", qty: 2 }]);

    otherTabWrites(draftStorageKey("new"), null);
    expect(getDraft().items).toEqual([]);
  });

  it("does not let the anonymous draft of another tab leak into a saved-build tab", () => {
    writeDraft(buildContext(5), saved(5, 50));
    activateDraft(buildContext(5));
    otherTabWrites(draftStorageKey("new"), { ...EMPTY_DRAFT, dirty: true, items: [{ componentId: 3, category: "ram", qty: 1 }] });
    expect(getDraft()).toMatchObject({ buildId: 5, items: [{ componentId: 50 }] });
    // ...but the anonymous draft itself is up to date when the tab returns to it.
    activateDraft("new");
    expect(getDraft().items).toEqual([{ componentId: 3, category: "ram", qty: 1 }]);
  });
});

describe("draft store: flows that cross contexts", () => {
  it("copies a shared build into the anonymous draft from any context", () => {
    writeDraft(buildContext(5), saved(5, 50));
    activateDraft(buildContext(5));

    writeDraft("new", fromSharedBuild("Чужая", [{ qty: 1, component: { id: 8, category: "gpu" } }] as never));
    activateDraft("new");

    expect(getDraft()).toMatchObject({ buildId: null, name: "Чужая", dirty: true, items: [{ componentId: 8 }] });
    expect(readDraft(buildContext(5))).toMatchObject({ buildId: 5 });
  });

  it("keeps the parts as an anonymous draft when the open build is deleted", () => {
    writeDraft(buildContext(5), saved(5, 50));
    activateDraft(buildContext(5));
    releaseBuildDraft(5);
    expect(getActiveContext()).toBe("new");
    expect(getDraft()).toMatchObject({ buildId: null, dirty: true, items: [{ componentId: 50 }] });
    expect(localStorage.getItem(draftStorageKey(buildContext(5)))).toBeNull();
  });

  it("never overwrites an existing anonymous draft when a build is released", () => {
    updateDraft((d) => addItem(d, { componentId: 1, category: "cpu" }).draft);
    writeDraft(buildContext(5), saved(5, 50));
    activateDraft(buildContext(5));
    releaseBuildDraft(5);
    expect(getDraft().items.map((i) => i.componentId)).toEqual([1]);
  });

  it("removes every saved-build draft on logout", () => {
    writeDraft(buildContext(5), saved(5, 50));
    writeDraft(buildContext(6), saved(6, 60));
    activateDraft(buildContext(6));
    releaseAllBuildDrafts();
    expect(getActiveContext()).toBe("new");
    expect(Object.keys(localStorage).filter((k) => k.includes(":build:"))).toEqual([]);
    expect(readDraft(buildContext(5))).toEqual(EMPTY_DRAFT);
  });
});

describe("draft store: migration of the old single key", () => {
  it("moves an old anonymous draft to the new key", () => {
    const old = setQty(addItem(addItem(EMPTY_DRAFT, { componentId: 1, category: "cpu" }).draft, { componentId: 3, category: "ram" }).draft, 3, 2);
    localStorage.setItem("buildcheck.draft.v1", JSON.stringify(old));
    resetDraftStoreForTests();

    expect(getDraft().items).toEqual(old.items);
    expect(localStorage.getItem("buildcheck.draft.v1")).toBeNull();
    expect(localStorage.getItem(draftStorageKey("new"))).not.toBeNull();
  });

  it("moves an old saved-build draft to that build's key and leaves the anonymous draft empty", () => {
    localStorage.setItem("buildcheck.draft.v1", JSON.stringify(saved(5, 50, { dirty: true })));
    resetDraftStoreForTests();

    expect(getDraft()).toEqual(EMPTY_DRAFT);
    expect(readDraft(buildContext(5))).toMatchObject({ buildId: 5, dirty: true, items: [{ componentId: 50 }] });
    expect(localStorage.getItem("buildcheck.draft.v1")).toBeNull();
  });

  it("ignores a corrupted old value", () => {
    localStorage.setItem("buildcheck.draft.v1", "{oops");
    resetDraftStoreForTests();
    expect(getDraft()).toEqual(EMPTY_DRAFT);
  });
});
