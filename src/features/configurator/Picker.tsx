import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "../../api/endpoints";
import type { Category, ComponentOut, ItemIn, RecommendationItem } from "../../api/types";
import { CATEGORY_LABEL, isMultiCategory, STORE_LABEL } from "../../lib/catalog";
import { countOf, formatMoney, WORDS } from "../../lib/format";
import { useDebounced } from "../../lib/hooks";
import { keySpecs } from "../../lib/specs";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { DemoBadge } from "../../ui/Offer";
import { EmptyState, ErrorState, SkeletonRows, Spinner } from "../../ui/States";

const PAGE_SIZE = 30;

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
  const q = useDebounced(search.trim(), 250);
  // «Заменить» on one ram/storage line: the candidate replaces exactly that line.
  // Without it the backend ADDS the candidate to the existing lines of these
  // categories («Добавить ещё») and replaces the part of single-part categories.
  const replaceLineId = replaceId !== undefined && isMultiCategory(category) ? replaceId : undefined;

  const facets = useQuery({
    queryKey: ["facets", category],
    queryFn: ({ signal }) => api.facets(category, signal),
    staleTime: 5 * 60_000,
  });

  const query = useInfiniteQuery({
    queryKey: ["recommendations", category, items, replaceLineId, q, brands, onlyCompatible, inStockOnly],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api.recommendations(
        {
          category,
          items,
          replace_component_id: replaceLineId,
          q: q || null,
          brands,
          only_compatible: onlyCompatible,
          in_stock_only: inStockOnly,
          limit: PAGE_SIZE,
          offset: pageParam,
        },
        signal,
      ),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded < last.total && last.items.length > 0 ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
  });

  const first = query.data?.pages[0];
  const all = query.data?.pages.flatMap((page) => page.items) ?? [];
  const compatible = all.filter((i) => i.compatible);
  const incompatible = all.filter((i) => !i.compatible);
  const brandOptions = facets.data?.brands ?? [];

  function toggleBrand(brand: string) {
    setBrands((list) => (list.includes(brand) ? list.filter((b) => b !== brand) : [...list, brand]));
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
          {query.isFetching && !query.isLoading ? <Spinner label="Обновляем список" /> : null}
        </div>
        {brandOptions.length > 1 ? (
          <div className="chips" role="group" aria-label="Бренды">
            {brandOptions.map((brand) => (
              <button
                key={brand}
                type="button"
                className="chip"
                aria-pressed={brands.includes(brand)}
                onClick={() => toggleBrand(brand)}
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
      </div>

      {query.isLoading ? (
        <SkeletonRows rows={7} height={62} />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
      ) : all.length === 0 ? (
        <EmptyState title="Ничего не найдено" icon="search" compact>
          <p>Попробуйте изменить запрос или снять фильтры.</p>
        </EmptyState>
      ) : (
        <>
          {first ? (
            <p className="picker-count faint" aria-live="polite">
              Найдено: {countOf(first.total, WORDS.item)}, из них подходят к сборке: {first.compatible_total}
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
          {query.hasNextPage ? (
            <div className="picker-more">
              <button type="button" className="btn" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                {query.isFetchingNextPage ? <Spinner /> : null}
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
  const demo = component.is_demo || component.offers.some((o) => o.is_demo);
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
                {component.min_price_store ? STORE_LABEL[component.min_price_store] : ""} {demo ? <DemoBadge /> : null}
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
