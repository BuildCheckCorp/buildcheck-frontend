// Filter controls shared by the catalogue page and the configurator picker.
import { useEffect, useState } from "react";

import type { Category, FacetsOut, SpecFacet } from "../../api/types";
import { parsePrice, specToken } from "../../lib/filters";
import { formatFacetValue } from "../../lib/specs";
import "./filters.css";

/** A filter checkbox with the number of matching components in grey: "ASUS (50)". */
export function FacetOption({ label, count, checked, onChange }: { label: string; count: number | undefined; checked: boolean; onChange: () => void }) {
  const empty = count === 0 && !checked;
  return (
    <label className={`check${empty ? " cat-opt-empty" : ""}`}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      {label}
      {count !== undefined ? <span className="cat-opt-count">({count})</span> : null}
    </label>
  );
}

interface PriceRangeProps {
  min: number | undefined;
  max: number | undefined;
  /** Facets of the category: their price range is shown as placeholders. */
  facets: Pick<FacetsOut, "price_min" | "price_max"> | undefined;
  onApply: (min: number | undefined, max: number | undefined) => void;
  /** Prefix of the input test ids: `{prefix}-price-min`, `{prefix}-price-max`. */
  testIdPrefix: string;
}

/** «Цена, ₽» from – to. Applied on blur, on Enter and with the (visually hidden) button. */
export function PriceRange({ min, max, facets, onApply, testIdPrefix }: PriceRangeProps) {
  const [minText, setMinText] = useState(min ? String(min) : "");
  const [maxText, setMaxText] = useState(max ? String(max) : "");
  useEffect(() => {
    setMinText(min ? String(min) : "");
    setMaxText(max ? String(max) : "");
  }, [min, max]);

  function apply() {
    const nextMin = parsePrice(minText);
    const nextMax = parsePrice(maxText);
    if (nextMin !== min || nextMax !== max) onApply(nextMin, nextMax);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    apply();
  }

  return (
    <fieldset className="cat-group">
      <legend>Цена, ₽</legend>
      <div className="cat-price">
        <input
          className="input"
          inputMode="numeric"
          value={minText}
          onChange={(e) => setMinText(e.target.value.replace(/[^\d]/g, ""))}
          onBlur={apply}
          onKeyDown={onKeyDown}
          placeholder={facets?.price_min != null ? `от ${Math.floor(facets.price_min)}` : "от"}
          aria-label="Цена от"
          data-testid={`${testIdPrefix}-price-min`}
        />
        <span aria-hidden="true">–</span>
        <input
          className="input"
          inputMode="numeric"
          value={maxText}
          onChange={(e) => setMaxText(e.target.value.replace(/[^\d]/g, ""))}
          onBlur={apply}
          onKeyDown={onKeyDown}
          placeholder={facets?.price_max != null ? `до ${Math.ceil(facets.price_max)}` : "до"}
          aria-label="Цена до"
          data-testid={`${testIdPrefix}-price-max`}
        />
      </div>
      <button type="button" className="sr-only" onClick={apply}>
        Применить цену
      </button>
    </fieldset>
  );
}

interface SpecFacetGroupsProps {
  category: Category | undefined;
  facets: SpecFacet[];
  /** Selected `key:value` tokens. */
  selected: readonly string[];
  onToggle: (token: string) => void;
}

/** One group of checkboxes per characteristic, with the number of matching components. */
export function SpecFacetGroups({ category, facets, selected, onToggle }: SpecFacetGroupsProps) {
  return (
    <>
      {facets.map((facet) => (
        <fieldset key={facet.key} className="cat-group" data-testid={`facet-${facet.key}`}>
          <legend>{facet.label}</legend>
          <div className="cat-options">
            {facet.values.map((value) => {
              const token = specToken(facet.key, value);
              return (
                <FacetOption
                  key={value}
                  label={formatFacetValue(facet.key, value, category)}
                  count={facet.counts[value]}
                  checked={selected.includes(token)}
                  onChange={() => onToggle(token)}
                />
              );
            })}
          </div>
        </fieldset>
      ))}
    </>
  );
}
