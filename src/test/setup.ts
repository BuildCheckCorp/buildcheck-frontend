import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

import { resetDraftStoreForTests } from "../draft/draftStore";
import { clearToastsForTests } from "../ui/toast";

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  resetDraftStoreForTests();
  clearToastsForTests();
});
