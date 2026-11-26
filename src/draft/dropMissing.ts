import { missingComponentIds } from "../api/client";
import { plural } from "../lib/format";
import { showToast } from "../ui/toast";
import { removeItems } from "./draft";
import { getDraft, updateDraft } from "./draftStore";

/**
 * Handles the backend's "components not found" error: removes the parts that
 * no longer exist from the draft and tells the user. Returns true when the
 * draft was changed (the configurator then re-evaluates by itself).
 */
export function dropMissingComponents(error: unknown): boolean {
  const ids = missingComponentIds(error);
  if (ids.length === 0) return false;
  const present = getDraft().items.filter((i) => ids.includes(i.componentId)).length;
  if (present === 0) return false;
  updateDraft((draft) => removeItems(draft, ids));
  showToast(
    present === 1
      ? "Одна деталь больше недоступна и убрана из сборки"
      : `${present} ${plural(present, ["деталь", "детали", "деталей"])} больше недоступны и убраны из сборки`,
    "warning",
  );
  return true;
}
