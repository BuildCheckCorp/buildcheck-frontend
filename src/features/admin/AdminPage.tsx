// Admin section. Loaded lazily: regular users never download this chunk.
import { useSearchParams } from "react-router-dom";

import { useDocumentTitle } from "../../lib/hooks";
import { ParsersTab } from "./ParsersTab";
import { RulesTab } from "./RulesTab";
import { SellersTab } from "./SellersTab";
import "./admin.css";

const TABS = [
  { id: "prices", label: "Обновление цен" },
  { id: "rules", label: "Правила совместимости" },
  { id: "sellers", label: "Доверенные продавцы Ozon" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function AdminPage() {
  useDocumentTitle("Управление");
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab");
  const active: TabId = TABS.some((t) => t.id === raw) ? (raw as TabId) : "prices";
  const select = (id: TabId) => setParams(id === "prices" ? {} : { tab: id });

  // WAI-ARIA tabs: only the active tab is a Tab stop; arrows, Home and End move
  // between tabs and activate them.
  function onTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex((t) => t.id === active);
    const last = TABS.length - 1;
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % TABS.length
        : event.key === "ArrowLeft"
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    select(TABS[next].id);
    document.getElementById(`admin-tab-${TABS[next].id}`)?.focus();
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Управление</h1>
      </div>
      <div className="tabs" role="tablist" aria-label="Разделы управления" onKeyDown={onTabKeyDown}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`admin-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls="admin-panel"
            tabIndex={active === tab.id ? 0 : -1}
            className="tab"
            onClick={() => select(tab.id)}
            data-testid={`admin-tab-${tab.id}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="admin-panel" aria-labelledby={`admin-tab-${active}`}>
        {active === "prices" ? <ParsersTab /> : active === "rules" ? <RulesTab /> : <SellersTab />}
      </div>
    </div>
  );
}
