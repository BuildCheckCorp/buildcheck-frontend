import type { ComponentOut } from "../api/types";
import { CATEGORY_LABEL, maxQty } from "../lib/catalog";
import { showToast } from "../ui/toast";
import { addItem, type AddResult } from "./draft";
import { rememberComponent, updateDraft } from "./draftStore";

/** «В сборку» from the catalogue: updates the draft and tells the user what happened. */
export function addToDraft(component: ComponentOut): AddResult {
  rememberComponent(component);
  let result: AddResult = "unchanged";
  updateDraft((draft) => {
    const next = addItem(draft, { componentId: component.id, category: component.category });
    result = next.result;
    return next.draft;
  });
  const outcome = result as AddResult;
  const label = CATEGORY_LABEL[component.category].toLowerCase();
  switch (outcome) {
    case "added":
      showToast(`Добавлено в сборку: ${component.title}`, "ok");
      break;
    case "replaced":
      showToast(`Заменено: ${label} в сборке теперь ${component.title}`, "ok");
      break;
    case "incremented":
      showToast(`Количество увеличено: ${component.title}`, "ok");
      break;
    case "limit":
      showToast(`Больше нельзя: не более ${maxQty(component.category)} шт. одной позиции.`, "warning");
      break;
    case "unchanged":
      showToast("Эта деталь уже в сборке", "info");
      break;
  }
  return outcome;
}
