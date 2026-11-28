import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PricingOut } from "../../api/types";
import { PRICING } from "../../test/fixtures";
import { PriceTable } from "./PriceTable";

const plain = (s: string | null) => (s ?? "").replace(/[  ]/g, " ");

describe("PriceTable", () => {
  it("highlights the best offer of each row", () => {
    render(<PriceTable pricing={PRICING} />);

    const best = screen.getByTestId("price-cell-1-regard");
    expect(best).toHaveAttribute("data-best", "true");
    expect(best).toHaveTextContent("лучшая цена");
    expect(plain(best.textContent)).toContain("17 890 ₽");
    expect(screen.getByRole("columnheader", { name: /Регард/ })).toBeInTheDocument();

    expect(screen.getByTestId("price-cell-1-dns")).not.toHaveAttribute("data-best");
    expect(screen.getByTestId("price-cell-1-citilink")).not.toHaveAttribute("data-best");
    expect(screen.getByTestId("price-cell-2-dns")).toHaveAttribute("data-best", "true");
    // exactly one best cell per row
    expect(document.querySelectorAll('tbody td[data-best="true"]')).toHaveLength(PRICING.lines.length);
  });

  it("links prices to the store page in a new tab", () => {
    render(<PriceTable pricing={PRICING} />);
    const link = within(screen.getByTestId("price-cell-1-dns")).getByRole("link");
    expect(link).toHaveAttribute("href", "https://shop.example/dns/18499");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("shows stock state, missing offers and the quantity multiplier, without demo marks", () => {
    render(<PriceTable pricing={PRICING} />);

    expect(screen.getByTestId("price-cell-2-citilink")).toHaveTextContent("нет в наличии");
    expect(screen.getByTestId("price-cell-2-regard")).toHaveTextContent("нет предложений");

    const ram = screen.getByTestId("price-cell-3-citilink");
    expect(ram).not.toHaveTextContent("демо");
    expect(plain(ram.textContent)).toContain("2 ×");
    expect(ram).toHaveTextContent("сегодня");
    expect(plain(screen.getByTestId("price-row-3").textContent)).toContain("19 980 ₽");
    expect(screen.queryByTestId("demo-note")).not.toBeInTheDocument();
  });

  it("shows per-store totals with missing positions and the minimum total", () => {
    render(<PriceTable pricing={PRICING} />);

    const dns = screen.getByTestId("store-total-dns");
    expect(plain(dns.textContent)).toContain("31 498 ₽");
    expect(plain(dns.textContent)).toContain("нет 1 позиции");
    expect(plain(screen.getByTestId("store-total-regard").textContent)).toContain("нет 2 позиций");

    expect(plain(screen.getByTestId("min-total").textContent)).toBe("50 869 ₽");
    expect(screen.getByTestId("best-single-store")).toHaveTextContent("Ни в одном магазине нет всех деталей");
  });

  it("names the cheapest single store when one has the whole build", () => {
    const pricing: PricingOut = {
      ...PRICING,
      has_demo_prices: false,
      best_single_store: "dns",
      stores: [
        { store: "dns", total: 52000, available_count: 3, missing_count: 0, complete: true },
        ...PRICING.stores.slice(1),
      ],
    };
    render(<PriceTable pricing={pricing} />);

    const note = screen.getByTestId("best-single-store");
    expect(plain(note.textContent)).toContain("в «DNS»: 52 000 ₽");
    expect(screen.getByTestId("store-total-dns")).toHaveAttribute("data-best", "true");
    expect(screen.getByTestId("store-total-dns")).not.toHaveTextContent("нет");
    expect(screen.queryByTestId("demo-note")).not.toBeInTheDocument();
  });

  it("warns when some parts are unavailable everywhere", () => {
    const pricing: PricingOut = { ...PRICING, min_total_complete: false, unavailable_component_ids: [2] };
    render(<PriceTable pricing={pricing} />);
    expect(plain(document.body.textContent)).toContain("В сумму не вошла 1 деталь");
  });
});
