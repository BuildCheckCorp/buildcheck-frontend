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

  return (
    <div className="page">
      <div className="page-head">
        <h1>Управление</h1>
      </div>
      <div className="tabs" role="tablist" aria-label="Разделы управления">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`admin-tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls="admin-panel"
            className="tab"
            onClick={() => setParams(tab.id === "prices" ? {} : { tab: tab.id })}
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
