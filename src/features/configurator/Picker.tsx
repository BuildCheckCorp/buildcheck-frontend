import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { api, type FacetsQuery } from "../../api/endpoints";
import type { Category, ComponentOut, ItemIn, RecommendationIn, RecommendationItem } from "../../api/types";
import { CATEGORY_LABEL, isMultiCategory, STORE_LABEL } from "../../lib/catalog";
import { matchesPrice, matchesSpecs, toggleValue } from "../../lib/filters";
import { countOf, formatMoney, WORDS } from "../../lib/format";
import { useDebounced } from "../../lib/hooks";
import { keySpecs } from "../../lib/specs";
import { PriceRange, SpecFacetGroups } from "../catalog/FilterControls";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows, Spinner } from "../../ui/States";

const PAGE_SIZE = 30;
/** Page size of the requests that load a whole category for the price and spec filters. */
const FULL_PAGE = 100;
/** At most this many candidates are loaded for the price and spec filters. */
export const FULL_LIMIT = 1000;

type RecommendationBody = Omit<RecommendationIn, "limit" | "offset">;

interface FullList {
  items: RecommendationItem[];
  /** Candidates on the server; more than `items.length` when FULL_LIMIT was hit. */
  total: number;
}

/**
 * The recommendations endpoint has no price or spec filters, so with those set
 * the picker loads the ranked candidates (keeping the server order) and filters
 * them here with the catalogue rules.
 */
async function fetchAllRecommendations(body: RecommendationBody, signal: AbortSignal): Promise<FullList> {
  const items: RecommendationItem[] = [];
  let total = 0;
  while (items.length < FULL_LIMIT) {
    const page = await api.recommendations({ ...body, limit: FULL_PAGE, offset: items.length }, signal);
    items.push(...page.items);
    total = page.total;
    if (page.items.length === 0 || items.length >= page.total) break;
  }
  return { items, total };
}

interface Props {
  category: Category;
  /** Current build: candidates are checked against it. */
  items: ItemIn[];
  /** Ids of this category already in the build (marked in the list). */
  currentIds: number[];
  /** Line being replaced, if the picker was opened with «Заменить». */
  replaceId?: number;
  onSelect: (component: ComponentOut, compatible: boolean) => void;
  onClose: () => void;
}

/** Part picker: recommendations for a category given the current build. */
export function Picker({ category, items, currentIds, replaceId, onSelect, onClose }: Props) {
  const [search, setSearch] = useState("");
  const [brands, setBrands] = useState<string[]>([]);
  const [onlyCompatible, setOnlyCompatible] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [priceMin, setPriceMin] = useState<number | undefined>();
  const [priceMax, setPriceMax] = useState<number | undefined>();
  const [specs, setSpecs] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const q = useDebounced(search.trim(), 250);
  // «Заменить» on one ram/storage line: the candidate replaces exactly that line.
  // Without it the backend ADDS the candidate to the existing lines of these
  // categories («Добавить ещё») and replaces the part of single-part categories.
  const replaceLineId = replaceId !== undefined && isMultiCategory(category) ? replaceId : undefined;

  const extraFilters = (priceMin !== undefined ? 1 : 0) + (priceMax !== undefined ? 1 : 0) + specs.length;
  const localFiltering = extraFilters > 0;

  const facetFilters: Omit<FacetsQuery, "category"> = {
    q: q || undefined,
    brand: brands.length ? brands : undefined,
    price_min: priceMin,
    price_max: priceMax,
    in_stock: inStockOnly || undefined,
    spec: specs.length ? specs : undefined,
  };
  const facets = useQuery({
    queryKey: ["facets", category, facetFilters],
    queryFn: ({ signal }) => api.facets(category, signal, facetFilters),
    staleTime: 5 * 60_000,
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === category ? previous : undefined),
  });

  const body: RecommendationBody = {
    category,
    items,
    replace_component_id: replaceLineId,
    q: q || null,
    brands,
    only_compatible: onlyCompatible,
    in_stock_only: inStockOnly,
  };

  const paged = useInfiniteQuery({
    queryKey: ["recommendations", category, items, replaceLineId, q, brands, onlyCompatible, inStockOnly],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api.recommendations({ ...body, limit: PAGE_SIZE, offset: pageParam }, signal),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded < last.total && last.items.length > 0 ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
    enabled: !localFiltering,
  });

  // Price and spec filters do not change the request: they are applied to the loaded list.
  const full = useQuery({
    queryKey: ["recommendations-all", category, items, replaceLineId, q, brands, onlyCompatible, inStockOnly],
    queryFn: ({ signal }) => fetchAllRecommendations(body, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
    enabled: localFiltering,
  });

  // «Показать ещё» over the locally filtered list; starts over when a filter changes.
  const filterKey = JSON.stringify([priceMin, priceMax, specs, full.data?.items.length]);
  const [shown, setShown] = useState({ key: "", count: PAGE_SIZE });
  const shownCount = shown.key === filterKey ? shown.count : PAGE_SIZE;

  let all: RecommendationItem[];
  let total: number | undefined;
  let compatibleTotal = 0;
  let hasMore: boolean;
  let loadingMore: boolean;
  let loadMore: () => void;
  let truncated = false;
  const active = localFiltering ? full : paged;
  if (localFiltering) {
    const matching = (full.data?.items ?? []).filter(
      (i) => matchesPrice(i.component.min_price, priceMin, priceMax) && matchesSpecs(i.component.specs, specs),
    );
    all = matching.slice(0, shownCount);
    total = full.data ? matching.length : undefined;
    compatibleTotal = matching.filter((i) => i.compatible).length;
    hasMore = matching.length > all.length;
    loadingMore = false;
    loadMore = () => setShown({ key: filterKey, count: shownCount + PAGE_SIZE });
    truncated = full.data !== undefined && full.data.items.length < full.data.total;
  } else {
    const first = paged.data?.pages[0];
    all = paged.data?.pages.flatMap((page) => page.items) ?? [];
    total = first?.total;
    compatibleTotal = first?.compatible_total ?? 0;
    hasMore = paged.hasNextPage;
    loadingMore = paged.isFetchingNextPage;
    loadMore = () => void paged.fetchNextPage();
  }
  const compatible = all.filter((i) => i.compatible);
  const incompatible = all.filter((i) => !i.compatible);
  const brandOptions = facets.data?.brands ?? [];
  const specFacets = facets.data?.specs ?? [];

  function resetExtraFilters() {
    setPriceMin(undefined);
    setPriceMax(undefined);
    setSpecs([]);
  }

  const renderItem = (item: RecommendationItem) => (
    <PickerItem
      key={item.component.id}
      item={item}
      current={currentIds.includes(item.component.id)}
      onSelect={() => onSelect(item.component, item.compatible)}
    />
  );

  return (
    <Dialog
      variant="drawer"
      testId="picker"
      title={CATEGORY_LABEL[category]}
      subtitle={
        replaceId !== undefined
          ? "Выберите замену. Сначала идут детали, совместимые с остальной сборкой."
          : "Сначала идут детали, совместимые с вашей сборкой, от дешёвых к дорогим."
      }
      onClose={onClose}
    >
      <div className="picker-controls">
        <div className="search">
          <Icon name="search" />
          <input
            className="input"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Модель, бренд или артикул"
            aria-label="Поиск по названию"
            data-testid="picker-search"
            data-autofocus
          />
        </div>
        <div className="row row-wrap picker-toggles">
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              checked={onlyCompatible}
              onChange={(e) => setOnlyCompatible(e.target.checked)}
              data-testid="picker-only-compatible"
            />
            Только совместимые
          </label>
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              data-testid="picker-in-stock"
            />
            Только в наличии
          </label>
          {active.isFetching && !active.isLoading ? <Spinner label="Обновляем список" /> : null}
        </div>
        {brandOptions.length > 1 ? (
          <div className="chips" role="group" aria-label="Бренды">
            {brandOptions.map((brand) => (
              <button
                key={brand}
                type="button"
                className="chip"
                aria-pressed={brands.includes(brand)}
                onClick={() => setBrands((list) => toggleValue(list, brand))}
              >
                {brand}
              </button>
            ))}
            {brands.length > 0 ? (
              <button type="button" className="link-btn" onClick={() => setBrands([])}>
                Сбросить
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="row picker-filters-head">
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            onClick={() => setFiltersOpen((open) => !open)}
            data-testid="picker-filters-toggle"
          >
            <Icon name="chevron" size={14} className="picker-filters-chevron" />
            Фильтры
            {extraFilters > 0 ? <span className="badge badge-accent">{extraFilters}</span> : null}
          </button>
          <span className="faint picker-filters-hint">Цена и характеристики</span>
          {extraFilters > 0 ? (
            <button type="button" className="link-btn" onClick={resetExtraFilters} data-testid="picker-filters-reset">
              Сбросить
            </button>
          ) : null}
        </div>
        {filtersOpen ? (
          <div id={filtersId} className="picker-filters" role="group" aria-label="Цена и характеристики" data-testid="picker-filters">
            <PriceRange
              min={priceMin}
              max={priceMax}
              facets={facets.data}
              onApply={(min, max) => {
                setPriceMin(min);
                setPriceMax(max);
              }}
              testIdPrefix="picker"
            />
            {facets.isLoading ? (
              <SkeletonRows rows={3} height={18} />
            ) : facets.isError && !facets.data ? (
              <ErrorState title="Фильтры не загрузились" error={facets.error} onRetry={() => void facets.refetch()} compact />
            ) : (
              <SpecFacetGroups
                category={category}
                facets={specFacets}
                selected={specs}
                onToggle={(token) => setSpecs((list) => toggleValue(list, token))}
              />
            )}
          </div>
        ) : null}
      </div>

      {active.isLoading ? (
        <SkeletonRows rows={7} height={62} />
      ) : active.isError && !active.data ? (
        <ErrorState error={active.error} onRetry={() => void active.refetch()} compact />
      ) : all.length === 0 ? (
        <EmptyState title="Ничего не найдено" icon="search" compact>
          <p>Попробуйте изменить запрос или снять фильтры.</p>
          {extraFilters > 0 ? (
            <button type="button" className="btn" onClick={resetExtraFilters}>
              Сбросить фильтры
            </button>
          ) : null}
        </EmptyState>
      ) : (
        <>
          {total !== undefined ? (
            <p className="picker-count faint" aria-live="polite" data-testid="picker-count">
              Найдено: {countOf(total, WORDS.item)}, из них подходят к сборке: {compatibleTotal}
            </p>
          ) : null}
          {truncated ? (
            <p className="picker-count faint" data-testid="picker-truncated">
              Фильтры по цене и характеристикам применены к первым {FULL_LIMIT} деталям. Уточните поиск или выберите бренд.
            </p>
          ) : null}
          {compatible.length > 0 ? <ul className="picker-list">{compatible.map(renderItem)}</ul> : null}
          {incompatible.length > 0 ? (
            <>
              <h3 className="picker-divider">
                <Icon name="alert" size={14} />
                Не подходят к текущей сборке
              </h3>
              <p className="faint picker-divider-note">
                Такую деталь можно выбрать, но сборка станет несовместимой, пока вы не замените конфликтующие части.
              </p>
              <ul className="picker-list">{incompatible.map(renderItem)}</ul>
            </>
          ) : null}
          {hasMore ? (
            <div className="picker-more">
              <button type="button" className="btn" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? <Spinner /> : null}
                Показать ещё
              </button>
            </div>
          ) : null}
        </>
      )}
    </Dialog>
  );
}

function PickerItem({ item, current, onSelect }: { item: RecommendationItem; current: boolean; onSelect: () => void }) {
  const { component, compatible, reasons } = item;
  const specs = keySpecs(component.category, component.specs);
  return (
    <li>
      <button
        type="button"
        className={`pick${compatible ? "" : " pick-bad"}`}
        onClick={onSelect}
        data-testid={`picker-item-${component.id}`}
        data-compatible={String(compatible)}
      >
        <span className="pick-main">
          <span className="pick-title">
            {component.title}
            {current ? <span className="badge badge-accent">в сборке</span> : null}
          </span>
          <span className="pick-specs">
            {specs.map((s) => (
              <span key={s.key}>
                <span className="spec-k">{s.label}</span> {s.value}
              </span>
            ))}
          </span>
          {!compatible ? (
            <span className="pick-reasons">
              <Icon name="alert" size={14} />
              <span>
                <span className="sr-only">Не подходит: </span>
                {reasons.length > 0 ? reasons.join(" ") : "Не подходит к текущей сборке."}
              </span>
            </span>
          ) : null}
        </span>
        <span className="pick-price">
          {component.min_price !== null ? (
            <>
              <strong>{formatMoney(component.min_price)}</strong>
              <span className="faint">
                {component.min_price_store ? STORE_LABEL[component.min_price_store] : ""}
              </span>
            </>
          ) : (
            <span className="badge">нет в наличии</span>
          )}
        </span>
        <span className="pick-action">{compatible ? "Выбрать" : "Выбрать всё равно"}</span>
      </button>
    </li>
  );
}
