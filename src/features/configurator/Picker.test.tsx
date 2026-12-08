import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { api } from "../../api/endpoints";
import type { ComponentOut, FacetsOut, RecommendationIn, RecommendationItem } from "../../api/types";
import { CPU, renderApp } from "../../test/fixtures";
import { Picker } from "./Picker";

function cpu(id: number, socket: string, price: number | null, compatible = true): RecommendationItem {
  const component: ComponentOut = {
    ...CPU,
    id,
    model: `Model ${id}`,
    title: `CPU ${id}`,
    specs: { ...CPU.specs, socket },
    min_price: price,
    min_price_store: price === null ? null : "dns",
  };
  return { component, compatible, reasons: compatible ? [] : ["Сокет не совпадает."] };
}

const ITEMS = [cpu(11, "AM5", 15000), cpu(12, "AM5", 25000), cpu(13, "LGA1700", 18000), cpu(14, "AM5", null, false)];

const FACETS: FacetsOut = {
  brands: ["AMD", "Intel"],
  brand_counts: { AMD: 3, Intel: 1 },
  price_min: 15000,
  price_max: 25000,
  specs: [{ key: "socket", label: "Сокет", values: ["AM5", "LGA1700"], counts: { AM5: 3, LGA1700: 1 } }],
};

/** Serves `items` page by page, like the backend. */
function mockRecommendations(items: RecommendationItem[]) {
  return vi.spyOn(api, "recommendations").mockImplementation(async (body: RecommendationIn) => {
    const offset = body.offset ?? 0;
    const limit = body.limit ?? 20;
    return {
      items: items.slice(offset, offset + limit),
      total: items.length,
      compatible_total: items.filter((i) => i.compatible).length,
    };
  });
}

function renderPicker() {
  return renderApp(<Picker category="cpu" items={[]} currentIds={[]} onSelect={() => {}} onClose={() => {}} />);
}

const shownIds = () =>
  screen.queryAllByTestId(/^picker-item-/).map((el) => Number(el.dataset.testid?.replace("picker-item-", "")));

describe("Picker filters", () => {
  it("keeps price and characteristics collapsed and the search focused", async () => {
    vi.spyOn(api, "facets").mockResolvedValue(FACETS);
    mockRecommendations(ITEMS);
    const user = userEvent.setup();
    renderPicker();

    await screen.findByTestId("picker-item-11");
    expect(screen.getByTestId("picker-search")).toHaveFocus();
    const toggle = screen.getByTestId("picker-filters-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("picker-filters")).toBeNull();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByTestId("picker-filters");
    expect(toggle).toHaveAttribute("aria-controls", panel.id);
    expect(within(panel).getByLabelText("Цена от")).toHaveAttribute("placeholder", "от 15000");
    expect(await within(panel).findByRole("checkbox", { name: /AM5\s*\(3\)/ })).toBeInTheDocument();
  });

  it("filters by a characteristic over the whole category and keeps the server order", async () => {
    const facets = vi.spyOn(api, "facets").mockResolvedValue(FACETS);
    const recommend = mockRecommendations(ITEMS);
    const user = userEvent.setup();
    renderPicker();
    await screen.findByTestId("picker-item-11");
    expect(recommend.mock.lastCall?.[0]).toMatchObject({ limit: 30, offset: 0 });

    await user.click(screen.getByTestId("picker-filters-toggle"));
    await user.click(await screen.findByRole("checkbox", { name: /AM5/ }));

    await waitFor(() => expect(shownIds()).toEqual([11, 12, 14]));
    expect(screen.getByTestId("picker-count")).toHaveTextContent(/Найдено: 3\sтовара, из них подходят к сборке: 2/);
    // the whole list is loaded in big pages; the filter itself is not sent to /recommendations
    const body = recommend.mock.lastCall?.[0];
    expect(body).toMatchObject({ category: "cpu", limit: 100, offset: 0 });
    expect(body).not.toHaveProperty("spec");
    // facet counts follow the selection, like in the catalogue
    await waitFor(() => expect(facets.mock.lastCall?.[2]).toMatchObject({ spec: ["socket:AM5"] }));
    expect(screen.getByTestId("picker-filters-toggle")).toHaveTextContent("1");
  });

  it("filters by price on Enter and resets the filters", async () => {
    vi.spyOn(api, "facets").mockResolvedValue(FACETS);
    mockRecommendations(ITEMS);
    const user = userEvent.setup();
    renderPicker();
    await screen.findByTestId("picker-item-11");

    await user.click(screen.getByTestId("picker-filters-toggle"));
    await user.type(screen.getByTestId("picker-price-min"), "16000");
    await user.type(screen.getByTestId("picker-price-max"), "20 000{Enter}");
    // a part without a price drops out as soon as a price range is set
    await waitFor(() => expect(shownIds()).toEqual([13]));

    await user.click(screen.getByTestId("picker-filters-reset"));
    await waitFor(() => expect(shownIds()).toEqual([11, 12, 13, 14]));
    expect(screen.getByTestId("picker-price-min")).toHaveValue("");
  });

  it("loads every page of a big category and pages the filtered list locally", async () => {
    vi.spyOn(api, "facets").mockResolvedValue(FACETS);
    const many = Array.from({ length: 150 }, (_, i) => cpu(100 + i, i % 2 ? "AM5" : "LGA1700", 10000 + i));
    const recommend = mockRecommendations(many);
    const user = userEvent.setup();
    renderPicker();
    await screen.findByTestId("picker-item-100");

    await user.click(screen.getByTestId("picker-filters-toggle"));
    await user.click(await screen.findByRole("checkbox", { name: /AM5/ }));
    await waitFor(() => expect(screen.getByTestId("picker-count")).toHaveTextContent("Найдено: 75"));
    const offsets = recommend.mock.calls.filter(([b]) => b.limit === 100).map(([b]) => b.offset);
    expect(offsets).toEqual([0, 100]);
    expect(shownIds()).toHaveLength(30);

    await user.click(screen.getByRole("button", { name: "Показать ещё" }));
    expect(shownIds()).toHaveLength(60);
  });

  it("offers to reset the filters when nothing matches", async () => {
    vi.spyOn(api, "facets").mockResolvedValue(FACETS);
    mockRecommendations(ITEMS);
    const user = userEvent.setup();
    renderPicker();
    await screen.findByTestId("picker-item-11");

    await user.click(screen.getByTestId("picker-filters-toggle"));
    await user.type(screen.getByTestId("picker-price-max"), "100{Enter}");
    await user.click(await screen.findByRole("button", { name: "Сбросить фильтры" }));
    await waitFor(() => expect(shownIds()).toEqual([11, 12, 13, 14]));
  });
});
