import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { api } from "../../api/endpoints";
import { CPU, renderApp } from "../../test/fixtures";
import { CatalogPage } from "./CatalogPage";

describe("CatalogPage filters", () => {
  it("sends the price range and characteristics to the components list", async () => {
    vi.spyOn(api, "categories").mockResolvedValue([]);
    vi.spyOn(api, "facets").mockResolvedValue({
      brands: ["AMD"],
      brand_counts: { AMD: 1 },
      price_min: 17890,
      price_max: 17890,
      specs: [{ key: "socket", label: "Сокет", values: ["AM5"], counts: { AM5: 1 } }],
    });
    const components = vi.spyOn(api, "components").mockResolvedValue({ items: [CPU], total: 1, page: 1, page_size: 20 });
    const user = userEvent.setup();
    renderApp(<CatalogPage />, "/catalog?category=cpu");
    await screen.findByTestId("catalog-item-1");

    await user.type(screen.getByTestId("catalog-price-min"), "10000{Enter}");
    await waitFor(() => expect(components.mock.lastCall?.[0]).toMatchObject({ category: "cpu", price_min: 10000 }));

    await user.click(screen.getByRole("checkbox", { name: /AM5\s*\(1\)/ }));
    await waitFor(() => expect(components.mock.lastCall?.[0]).toMatchObject({ price_min: 10000, spec: ["socket:AM5"] }));
  });
});
