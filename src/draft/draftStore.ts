// The working build, persisted in localStorage so guests can configure
// without an account and nothing is lost on reload or on the way to /login.
//
// There is one draft per *context*:
//   "new"        — the anonymous, not yet saved build (shown on "/");
//   "build:<id>" — local edits of a saved build (shown on "/builds/<id>").
// Each tab has one active context (remembered in sessionStorage). The "new"
// draft is synced between tabs; drafts of saved builds are NOT, otherwise
// opening another build in a second tab would swap the build under the first.
import { useSyncExternalStore } from "react";

import type { ComponentOut } from "../api/types";
import { detach, EMPTY_DRAFT, parseDraft, type Draft } from "./draft";

export type DraftContext = "new" | `build:${number}`;

const PREFIX = "buildcheck.draft.v2:";
const LEGACY_KEY = "buildcheck.draft.v1";
const ACTIVE_KEY = "buildcheck.draft.active";

export function buildContext(buildId: number): DraftContext {
  return `build:${buildId}`;
}

export function draftStorageKey(context: DraftContext): string {
  return PREFIX + context;
}

function isContext(value: string | null): value is DraftContext {
  return value === "new" || (value !== null && /^build:[1-9]\d*$/.test(value));
}

const cache = new Map<DraftContext, Draft>();
const listeners = new Set<() => void>();
let active: DraftContext | null = null;
let migrated = false;

function notify(): void {
  listeners.forEach((listener) => listener());
}

/** One-time move of the single pre-context draft to its context key. */
function migrateLegacy(): void {
  if (migrated) return;
  migrated = true;
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw === null) return;
    localStorage.removeItem(LEGACY_KEY);
    const legacy = parseDraft(raw);
    if (legacy.items.length === 0 && legacy.buildId === null) return;
    const context = legacy.buildId === null ? "new" : buildContext(legacy.buildId);
    const key = draftStorageKey(context);
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(legacy));
  } catch {
    /* storage unavailable: nothing to migrate */
  }
}

/** A draft always carries the build id of its context, whatever was stored. */
function normalize(context: DraftContext, draft: Draft): Draft {
  const buildId = context === "new" ? null : Number(context.slice("build:".length));
  if (draft.buildId === buildId) return draft;
  // A stored value that belongs to another context is not trusted at all.
  return context === "new" ? { ...draft, buildId: null, shareToken: null } : EMPTY_DRAFT;
}

export function readDraft(context: DraftContext): Draft {
  const cached = cache.get(context);
  if (cached) return cached;
  migrateLegacy();
  let draft = EMPTY_DRAFT;
  try {
    draft = normalize(context, parseDraft(localStorage.getItem(draftStorageKey(context))));
  } catch {
    /* storage unavailable */
  }
  cache.set(context, draft);
  return draft;
}

export function writeDraft(context: DraftContext, draft: Draft): Draft {
  const previous = readDraft(context);
  if (draft === previous) return previous;
  cache.set(context, draft);
  try {
    localStorage.setItem(draftStorageKey(context), JSON.stringify(draft));
  } catch {
    /* storage unavailable: the draft lives in memory only */
  }
  if (context === getActiveContext()) notify();
  return draft;
}

export function removeDraft(context: DraftContext): void {
  cache.set(context, EMPTY_DRAFT);
  try {
    localStorage.removeItem(draftStorageKey(context));
  } catch {
    /* nothing to remove */
  }
  if (context === getActiveContext()) notify();
}

// ------------------------------------------------------- active context

export function getActiveContext(): DraftContext {
  if (active === null) {
    let stored: string | null = null;
    try {
      stored = sessionStorage.getItem(ACTIVE_KEY);
    } catch {
      /* no sessionStorage */
    }
    active = isContext(stored) ? stored : "new";
  }
  return active;
}

/** Switch this tab to another draft (a route decides which one it shows). */
export function activateDraft(context: DraftContext): void {
  if (getActiveContext() === context) return;
  active = context;
  try {
    sessionStorage.setItem(ACTIVE_KEY, context);
  } catch {
    /* not remembered across reloads */
  }
  notify();
}

/** The draft this tab is working on. */
export function getDraft(): Draft {
  return readDraft(getActiveContext());
}

export function updateDraft(change: Draft | ((draft: Draft) => Draft)): Draft {
  const context = getActiveContext();
  const previous = readDraft(context);
  return writeDraft(context, typeof change === "function" ? change(previous) : change);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDraft(): Draft {
  return useSyncExternalStore(subscribe, getDraft, getDraft);
}

export function useActiveContext(): DraftContext {
  return useSyncExternalStore(subscribe, getActiveContext, getActiveContext);
}

// ------------------------------------------------------------ lifecycle

/**
 * The saved build behind a context is gone for this tab (deleted, or the user
 * logged out). Its parts are kept as the anonymous draft when that one is
 * empty, so work is not lost; the tab then switches to the anonymous draft.
 */
export function releaseBuildDraft(buildId: number): void {
  const context = buildContext(buildId);
  const draft = readDraft(context);
  const wasActive = getActiveContext() === context;
  if (wasActive && draft.items.length > 0 && readDraft("new").items.length === 0) {
    writeDraft("new", detach(draft));
  }
  removeDraft(context);
  if (wasActive) activateDraft("new");
}

/** On logout: local copies of saved builds belong to the account that left. */
export function releaseAllBuildDrafts(): void {
  const current = getActiveContext();
  if (current !== "new") releaseBuildDraft(Number(current.slice("build:".length)));
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(`${PREFIX}build:`)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* storage unavailable */
  }
  for (const context of [...cache.keys()]) {
    if (context !== "new") cache.delete(context);
  }
}

/**
 * Storage events come from other tabs. Only the anonymous draft follows them;
 * events for saved-build drafts (and any other key) are ignored on purpose.
 */
export function handleStorageEvent(event: Pick<StorageEvent, "key" | "newValue">): void {
  if (event.key !== draftStorageKey("new")) return;
  cache.set("new", normalize("new", parseDraft(event.newValue)));
  if (getActiveContext() === "new") notify();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", handleStorageEvent);
}

/** Test helper: a fresh "tab" — forget everything held in memory. */
export function resetDraftStoreForTests(): void {
  cache.clear();
  active = null;
  migrated = false;
}

// Components the user has just seen (picker, catalogue). Lets a slot show the
// title immediately, before the evaluate response arrives.
const knownComponents = new Map<number, ComponentOut>();

export function rememberComponent(component: ComponentOut): void {
  knownComponents.set(component.id, component);
}

export function recallComponent(id: number): ComponentOut | undefined {
  return knownComponents.get(id);
}
