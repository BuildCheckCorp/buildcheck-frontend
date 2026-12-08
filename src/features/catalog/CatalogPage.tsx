import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { api, type ComponentsQuery, type FacetsQuery } from "../../api/endpoints";
import type { Category, ComponentOut, ComponentSort, FacetsOut } from "../../api/types";
import { addToDraft } from "../../draft/addToDraft";
import { useDraft } from "../../draft/draftStore";
import { CATEGORIES, CATEGORY_LABEL, CATEGORY_LABEL_PLURAL, isCategory, STORE_LABEL, STORES } from "../../lib/catalog";
import { countOf, formatMoney, WORDS } from "../../lib/format";
import { useDebounced, useDocumentTitle } from "../../lib/hooks";
import { allSpecs, formatFacetValue } from "../../lib/specs";
import { Dialog } from "../../ui/Dialog";
import { CategoryIcon, Icon } from "../../ui/Icon";
import { KeySpecs, OfferCell, offerByStore } from "../../ui/Offer";
import { EmptyState, ErrorState, Pagination, SkeletonRows, Spinner } from "../../ui/States";
import "./catalog.css";

const PAGE_SIZE = 20;
const SORTS: Record<ComponentSort, string> = {
  price_asc: "Сначала дешёвые",
  price_desc: "Сначала дорогие",
  name: "По названию",
};

function isSort(value: string | null): value is ComponentSort {
  return value !== null && value in SORTS;
}

/** Catalogue filter state. Lives entirely in the URL query string. */
function useCatalogParams() {
  const [params, setParams] = useSearchParams();
  const categoryRaw = params.get("category");
  const sortRaw = params.get("sort");
  const priceMin = Number(params.get("price_min"));
  const priceMax = Number(params.get("price_max"));
  const state = {
    category: isCategory(categoryRaw) ? categoryRaw : undefined,
    q: params.get("q") ?? "",
    brands: params.getAll("brand"),
    priceMin: params.get("price_min") && priceMin > 0 ? priceMin : undefined,
    priceMax: params.get("price_max") && priceMax > 0 ? priceMax : undefined,
    inStock: params.get("in_stock") === "1",
    specs: params.getAll("spec"),
    sort: isSort(sortRaw) ? sortRaw : ("price_asc" as ComponentSort),
    page: Math.max(1, Math.trunc(Number(params.get("page")) || 1)),
    item: Number(params.get("item")) || undefined,
  };

  /** Patch the query string. Any filter change returns to page 1. */
  function update(patch: Record<string, string | string[] | undefined>, options?: { keepPage?: boolean; replace?: boolean }) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      next.delete(key);
      if (Array.isArray(value)) value.forEach((v) => next.append(key, v));
      else if (value !== undefined && value !== "") next.set(key, value);
    }
    if (!options?.keepPage) next.delete("page");
    setParams(next, { replace: options?.replace });
  }

  return { state, update };
}

export function CatalogPage() {
  useDocumentTitle("Каталог");
  const { state, update } = useCatalogParams();
  const draft = useDraft();
  const inDraft = new Set(draft.items.map((i) => i.componentId));

  const [search, setSearch] = useState(state.q);
  const debouncedSearch = useDebounced(search.trim(), 300);
  useEffect(() => {
    if (debouncedSearch !== state.q) update({ q: debouncedSearch || undefined }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);
  // Back/forward navigation changes the URL: reflect it in the input.
  useEffect(() => {
    setSearch((current) => (current.trim() === state.q ? current : state.q));
  }, [state.q]);

  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: ({ signal }) => api.categories(signal),
    staleTime: 5 * 60_000,
  });
  const facetFilters: Omit<FacetsQuery, "category"> = {
    q: state.q || undefined,
    brand: state.brands.length ? state.brands : undefined,
    price_min: state.priceMin,
    price_max: state.priceMax,
    in_stock: state.inStock || undefined,
    spec: state.specs.length ? state.specs : undefined,
  };
  const facets = useQuery({
    queryKey: ["facets", state.category ?? "all", facetFilters],
    queryFn: ({ signal }) => api.facets(state.category, signal, facetFilters),
    staleTime: 5 * 60_000,
    // keep the old counts on screen while new ones load, but never another category's values
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === (state.category ?? "all") ? previous : undefined,
  });

  const query: ComponentsQuery = {
    category: state.category,
    q: state.q || undefined,
    brand: state.brands.length ? state.brands : undefined,
    price_min: state.priceMin,
    price_max: state.priceMax,
    in_stock: state.inStock || undefined,
    spec: state.specs.length ? state.specs : undefined,
    sort: state.sort,
    page: state.page,
    page_size: PAGE_SIZE,
  };
  const list = useQuery({
    queryKey: ["components", query],
    queryFn: ({ signal }) => api.components(query, signal),
    placeholderData: keepPreviousData,
  });

  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const totalAll = categories.data?.reduce((sum, c) => sum + c.components_count, 0);
  const hasFilters =
    state.brands.length > 0 || state.specs.length > 0 || state.inStock || state.priceMin !== undefined || state.priceMax !== undefined || state.q !== "";

  function resetFilters() {
    setSearch("");
    update({ q: undefined, brand: undefined, spec: undefined, in_stock: undefined, price_min: undefined, price_max: undefined });
  }

  const openItem = state.item ? list.data?.items.find((c) => c.id === state.item) : undefined;

  return (
    <div className="page cat">
      <aside className="cat-side" aria-label="Категории и фильтры">
        <nav className="panel cat-nav" aria-label="Категории">
          <button
            type="button"
            className="cat-nav-item"
            aria-current={state.category === undefined ? "true" : undefined}
            onClick={() => update({ category: undefined, spec: undefined, brand: undefined })}
          >
            <Icon name="box" size={18} />
            <span className="grow">Все комплектующие</span>
            {totalAll !== undefined ? <span className="cat-count">{totalAll}</span> : null}
          </button>
          {CATEGORIES.map((category) => {
            const info = categories.data?.find((c) => c.code === category);
            return (
              <button
                key={category}
                type="button"
                className="cat-nav-item"
                aria-current={state.category === category ? "true" : undefined}
                onClick={() => update({ category, spec: undefined, brand: undefined })}
                data-testid={`catalog-category-${category}`}
              >
                <CategoryIcon category={category} size={18} />
                <span className="grow">{CATEGORY_LABEL_PLURAL[category]}</span>
                {info ? <span className="cat-count">{info.components_count}</span> : null}
              </button>
            );
          })}
        </nav>

        <Filters
          key={state.category ?? "all"}
          category={state.category}
          facets={facets.data}
          loading={facets.isLoading}
          error={facets.isError ? facets.error : undefined}
          onRetry={() => void facets.refetch()}
          state={state}
          update={update}
          hasFilters={hasFilters}
          onReset={resetFilters}
        />
      </aside>

      <section className="cat-main" aria-labelledby="cat-title">
        <div className="cat-top">
          <h1 id="cat-title">{state.category ? CATEGORY_LABEL_PLURAL[state.category] : "Каталог комплектующих"}</h1>
          <span className="muted" aria-live="polite" data-testid="catalog-total">
            {list.data ? countOf(total, WORDS.item) : ""}
          </span>
          {list.isFetching && list.data ? <Spinner label="Обновляем список" /> : null}
        </div>
        <div className="cat-tools">
          <div className="search grow">
            <Icon name="search" />
            <input
              className="input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Модель, бренд или артикул"
              aria-label="Поиск по каталогу"
              data-testid="catalog-search"
            />
          </div>
          <label className="row cat-sort">
            <span className="muted nowrap">Сортировка</span>
            <select
              className="select"
              value={state.sort}
              onChange={(e) => update({ sort: e.target.value === "price_asc" ? undefined : e.target.value })}
              data-testid="catalog-sort"
            >
              {Object.entries(SORTS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {list.isLoading ? (
          <SkeletonRows rows={8} height={76} />
        ) : list.isError && !list.data ? (
          <div className="panel">
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          </div>
        ) : total === 0 ? (
          <div className="panel">
            <EmptyState title={hasFilters ? "Ничего не найдено" : "В каталоге пока пусто"} icon="search">
              {hasFilters ? (
                <>
                  <p>Под такие условия ничего не подошло. Попробуйте ослабить фильтры.</p>
                  <button type="button" className="btn" onClick={resetFilters}>
                    Сбросить фильтры
                  </button>
                </>
              ) : (
                <p>Комплектующие появятся здесь после загрузки каталога.</p>
              )}
            </EmptyState>
          </div>
        ) : (
          <>
            <ul className={`cat-list${list.isPlaceholderData ? " cat-list-stale" : ""}`}>
              {list.data?.items.map((component) => (
                <CatalogRow
                  key={component.id}
                  component={component}
                  inDraft={inDraft.has(component.id)}
                  onOpen={() => update({ item: String(component.id) }, { keepPage: true })}
                />
              ))}
            </ul>
            <Pagination
              page={Math.min(state.page, pages)}
              pages={pages}
              onChange={(page) => update({ page: page > 1 ? String(page) : undefined }, { keepPage: true })}
            />
          </>
        )}
      </section>

      {state.item ? (
        <ComponentDrawer
          id={state.item}
          initial={openItem}
          inDraft={inDraft.has(state.item)}
          onClose={() => update({ item: undefined }, { keepPage: true })}
        />
      ) : null}
    </div>
  );
}

// -------------------------------------------------------------- filters

interface FiltersProps {
  category: Category | undefined;
  facets: FacetsOut | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  state: ReturnType<typeof useCatalogParams>["state"];
  update: ReturnType<typeof useCatalogParams>["update"];
  hasFilters: boolean;
  onReset: () => void;
}

function Filters({ category, facets, loading, error, onRetry, state, update, hasFilters, onReset }: FiltersProps) {
  const [min, setMin] = useState(state.priceMin ? String(state.priceMin) : "");
  const [max, setMax] = useState(state.priceMax ? String(state.priceMax) : "");
  useEffect(() => {
    setMin(state.priceMin ? String(state.priceMin) : "");
    setMax(state.priceMax ? String(state.priceMax) : "");
  }, [state.priceMin, state.priceMax]);

  function applyPrice() {
    const clean = (value: string) => {
      const n = Math.trunc(Number(value.replace(/\s/g, "")));
      return Number.isFinite(n) && n > 0 ? String(n) : undefined;
    };
    update({ price_min: clean(min), price_max: clean(max) });
  }

  function toggle(key: "brand" | "spec", value: string) {
    const current = key === "brand" ? state.brands : state.specs;
    update({ [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] });
  }

  return (
    <form
      className="panel cat-filters"
      aria-label="Фильтры"
      onSubmit={(e) => {
        e.preventDefault();
        applyPrice();
      }}
    >
      <div className="cat-filters-head">
        <h2>Фильтры</h2>
        {hasFilters ? (
          <button type="button" className="link-btn" onClick={onReset}>
            Сбросить
          </button>
        ) : null}
      </div>

      <label className="switch cat-filter-switch">
        <input
          type="checkbox"
          role="switch"
          checked={state.inStock}
          onChange={(e) => update({ in_stock: e.target.checked ? "1" : undefined })}
          data-testid="catalog-in-stock"
        />
        Только в наличии
      </label>

      <fieldset className="cat-group">
        <legend>Цена, ₽</legend>
        <div className="cat-price">
          <input
            className="input"
            inputMode="numeric"
            value={min}
            onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={applyPrice}
            placeholder={facets?.price_min != null ? `от ${Math.floor(facets.price_min)}` : "от"}
            aria-label="Цена от"
            data-testid="catalog-price-min"
          />
          <span aria-hidden="true">–</span>
          <input
            className="input"
            inputMode="numeric"
            value={max}
            onChange={(e) => setMax(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={applyPrice}
            placeholder={facets?.price_max != null ? `до ${Math.ceil(facets.price_max)}` : "до"}
            aria-label="Цена до"
            data-testid="catalog-price-max"
          />
        </div>
        <button type="submit" className="sr-only">
          Применить цену
        </button>
      </fieldset>

      {loading ? (
        <SkeletonRows rows={5} height={18} />
      ) : error !== undefined ? (
        <ErrorState title="Фильтры не загрузились" error={error} onRetry={onRetry} compact />
      ) : facets ? (
        <>
          {facets.brands.length > 0 ? (
            <fieldset className="cat-group">
              <legend>Бренд</legend>
              <div className="cat-options">
                {facets.brands.map((brand) => (
                  <FacetOption
                    key={brand}
                    label={brand}
                    count={facets.brand_counts[brand]}
                    checked={state.brands.includes(brand)}
                    onChange={() => toggle("brand", brand)}
                  />
                ))}
              </div>
            </fieldset>
          ) : null}
          {facets.specs.map((facet) => (
            <fieldset key={facet.key} className="cat-group">
              <legend>{facet.label}</legend>
              <div className="cat-options">
                {facet.values.map((value) => {
                  const token = `${facet.key}:${value}`;
                  return (
                    <FacetOption
                      key={value}
                      label={formatFacetValue(facet.key, value, category)}
                      count={facet.counts[value]}
                      checked={state.specs.includes(token)}
                      onChange={() => toggle("spec", token)}
                    />
                  );
                })}
              </div>
            </fieldset>
          ))}
          {!category ? <p className="faint cat-hint">Выберите категорию, чтобы фильтровать по характеристикам.</p> : null}
        </>
      ) : null}
    </form>
  );
}

/** A filter checkbox with the number of matching components in grey: "ASUS (50)". */
function FacetOption({ label, count, checked, onChange }: { label: string; count: number | undefined; checked: boolean; onChange: () => void }) {
  const empty = count === 0 && !checked;
  return (
    <label className={`check${empty ? " cat-opt-empty" : ""}`}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      {label}
      {count !== undefined ? <span className="cat-opt-count">({count})</span> : null}
    </label>
  );
}

// ----------------------------------------------------------------- rows

function AddButton({ component, inDraft }: { component: ComponentOut; inDraft: boolean }) {
  return (
    <button
      type="button"
      className={`btn ${inDraft ? "" : "btn-primary"}`}
      onClick={() => addToDraft(component)}
      data-testid={`add-to-build-${component.id}`}
      aria-label={`В сборку: ${component.title}`}
    >
      <Icon name={inDraft ? "check" : "plus"} size={14} />
      {inDraft ? "В сборке" : "В сборку"}
    </button>
  );
}

function CatalogRow({ component, inDraft, onOpen }: { component: ComponentOut; inDraft: boolean; onOpen: () => void }) {
  const offers = offerByStore(component.offers);
  return (
    <li className="panel cat-row" data-testid={`catalog-item-${component.id}`}>
      <span className="cat-row-icon" title={CATEGORY_LABEL[component.category]}>
        <CategoryIcon category={component.category} />
      </span>
      <div className="cat-row-main">
        <button type="button" className="cat-row-title" onClick={onOpen} aria-haspopup="dialog">
          {component.title}
        </button>
        <KeySpecs category={component.category} specs={component.specs} />
      </div>
      <div className="cat-row-stores">
        {STORES.map((store) => {
          const offer = offers[store];
          const best = offer !== undefined && offer.in_stock && component.min_price_store === store;
          return (
            <div key={store} className={`cat-store${best ? " cat-store-best" : ""}`}>
              <span className="cat-store-name">{STORE_LABEL[store]}</span>
              <OfferCell offer={offer} compact />
            </div>
          );
        })}
      </div>
      <div className="cat-row-buy">
        {component.min_price !== null ? (
          <span className="cat-min">
            <span className="faint">от</span> <strong>{formatMoney(component.min_price)}</strong>
          </span>
        ) : (
          <span className="badge">нет в наличии</span>
        )}
        <AddButton component={component} inDraft={inDraft} />
      </div>
    </li>
  );
}

// --------------------------------------------------------------- drawer

function ComponentDrawer({ id, initial, inDraft, onClose }: { id: number; initial: ComponentOut | undefined; inDraft: boolean; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["component", id],
    queryFn: ({ signal }) => api.component(id, signal),
    initialData: initial,
    staleTime: 60_000,
  });
  const component = query.data;
  const offers = component ? offerByStore(component.offers) : {};

  return (
    <Dialog
      variant="drawer"
      testId="component-drawer"
      title={component?.title ?? "Карточка товара"}
      subtitle={component ? CATEGORY_LABEL[component.category] : undefined}
      onClose={onClose}
      footer={
        component ? (
          <>
            <span className="grow cat-drawer-min">
              {component.min_price !== null ? (
                <>
                  <span className="faint">от</span> <strong>{formatMoney(component.min_price)}</strong>
                </>
              ) : (
                <span className="muted">Нет в наличии</span>
              )}
            </span>
            <AddButton component={component} inDraft={inDraft} />
          </>
        ) : undefined
      }
    >
      {!component && query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} compact />
      ) : !component ? (
        <SkeletonRows rows={8} height={22} />
      ) : (
        <div className="stack" style={{ gap: 20 }}>
          <section aria-labelledby="drawer-specs">
            <h3 id="drawer-specs" className="cat-drawer-h">
              Характеристики
            </h3>
            <dl className="cat-dl">
              <div>
                <dt>Бренд</dt>
                <dd>{component.brand}</dd>
              </div>
              <div>
                <dt>Модель</dt>
                <dd>{component.model}</dd>
              </div>
              <div>
                <dt>Артикул производителя</dt>
                <dd>{component.mpn}</dd>
              </div>
              {allSpecs(component.category, component.specs).map((spec) => (
                <div key={spec.key}>
                  <dt>{spec.label}</dt>
                  <dd>{spec.value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="drawer-prices">
            <h3 id="drawer-prices" className="cat-drawer-h">
              Цены в магазинах
            </h3>
            <table className="table cat-offers">
              <tbody>
                {STORES.map((store) => {
                  const offer = offers[store];
                  const best = offer !== undefined && offer.in_stock && component.min_price_store === store;
                  return (
                    <tr key={store} className={best ? "cat-offer-best" : undefined}>
                      <th scope="row">
                        {STORE_LABEL[store]}
                        {best ? <span className="badge badge-ok">лучшая цена</span> : null}
                      </th>
                      <td className="num">{offer ? <OfferCell offer={offer} /> : <span className="faint">нет предложений</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </Dialog>
  );
}
