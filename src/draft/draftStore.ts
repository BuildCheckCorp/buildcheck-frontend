// The working build, persisted in localStorage so guests can configure
// without an account and nothing is lost on reload or on the way to /login.
import { useSyncExternalStore } from "react";

import type { ComponentOut } from "../api/types";
import { EMPTY_DRAFT, parseDraft, type Draft } from "./draft";

const DRAFT_KEY = "buildcheck.draft.v1";

let current: Draft | null = null;
const listeners = new Set<() => void>();

function read(): Draft {
  try {
    return parseDraft(localStorage.getItem(DRAFT_KEY));
  } catch {
    return EMPTY_DRAFT;
  }
}

export function getDraft(): Draft {
  if (current === null) current = read();
  return current;
}

export function updateDraft(change: Draft | ((draft: Draft) => Draft)): Draft {
  const previous = getDraft();
  const next = typeof change === "function" ? change(previous) : change;
  if (next === previous) return previous;
  current = next;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: the draft lives in memory only */
  }
  listeners.forEach((listener) => listener());
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (typeof window !== "undefined") {
  // Keep several tabs in sync.
  window.addEventListener("storage", (event) => {
    if (event.key !== DRAFT_KEY) return;
    current = parseDraft(event.newValue);
    listeners.forEach((listener) => listener());
  });
}

export function useDraft(): Draft {
  return useSyncExternalStore(subscribe, getDraft, getDraft);
}

/** Test helper: forget the in-memory copy so the next read hits localStorage. */
export function resetDraftStoreForTests(): void {
  current = null;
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
