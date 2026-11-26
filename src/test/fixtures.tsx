// Test fixtures typed with the generated API types, so they break when the contract changes.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";

import type { ComponentOut, EvaluationOut, OfferOut, PriceLine, PricingOut, Store } from "../api/types";
import { AuthProvider } from "../auth/AuthContext";
import { ToastRegion } from "../ui/toast";

export function offer(store: Store, price: number, extra: Partial<OfferOut> = {}): OfferOut {
  return {
    store,
    price,
    in_stock: true,
    url: `https://shop.example/${store}/${price}`,
    seller: null,
    is_demo: false,
    updated_at: new Date().toISOString(),
    ...extra,
  };
}

export const CPU: ComponentOut = {
  id: 1,
  category: "cpu",
  brand: "AMD",
  model: "Ryzen 5 7600X",
  title: "AMD Ryzen 5 7600X",
  mpn: "100-100000593WOF",
  specs: { socket: "AM5", tdp: 105, mem_type: ["DDR5"], cores: 6, threads: 12, igpu: true, cooler_included: false },
  is_demo: false,
  offers: [offer("dns", 18499), offer("citilink", 18990), offer("ozon", 17890, { seller: "Ozon" })],
  min_price: 17890,
  min_price_store: "ozon",
};

export const MOTHERBOARD: ComponentOut = {
  id: 2,
  category: "motherboard",
  brand: "MSI",
  model: "PRO B760M-A",
  title: "MSI PRO B760M-A",
  mpn: "B760M-A",
  specs: { socket: "LGA1700", form_factor: "mATX", mem_type: "DDR5", mem_slots: 4, max_mem: 192 },
  is_demo: false,
  offers: [offer("dns", 12999), offer("citilink", 12490, { in_stock: false })],
  min_price: 12999,
  min_price_store: "dns",
};

export const RAM: ComponentOut = {
  id: 3,
  category: "ram",
  brand: "Kingston",
  model: "Fury Beast 32 ГБ",
  title: "Kingston Fury Beast 32 ГБ",
  mpn: "KF560C40BBK2-32",
  specs: { type: "DDR5", modules: 2, capacity: 32, speed: 6000 },
  is_demo: true,
  offers: [offer("citilink", 9990, { is_demo: true })],
  min_price: 9990,
  min_price_store: "citilink",
};

function line(component: ComponentOut, qty: number, best: OfferOut | null): PriceLine {
  return {
    component_id: component.id,
    category: component.category,
    title: component.title,
    qty,
    offers: component.offers,
    best_offer: best,
    line_min_total: best ? best.price * qty : null,
  };
}

export const PRICING: PricingOut = {
  lines: [line(CPU, 1, CPU.offers[2]), line(MOTHERBOARD, 1, MOTHERBOARD.offers[0]), line(RAM, 2, RAM.offers[0])],
  stores: [
    { store: "dns", total: 31498, available_count: 2, missing_count: 1, complete: false },
    { store: "citilink", total: 38970, available_count: 2, missing_count: 1, complete: false },
    { store: "ozon", total: 17890, available_count: 1, missing_count: 2, complete: false },
  ],
  min_total: 50869,
  min_total_complete: true,
  unavailable_component_ids: [],
  best_single_store: null,
  has_demo_prices: true,
};

/** CPU (AM5) on an LGA1700 board: one error on both parts, one warning on the RAM. */
export const CONFLICT_EVALUATION: EvaluationOut = {
  items: [
    { component: CPU, qty: 1 },
    { component: MOTHERBOARD, qty: 1 },
    { component: RAM, qty: 2 },
  ],
  compat: {
    compatible: false,
    errors_count: 1,
    warnings_count: 1,
    issues: [
      {
        code: "cpu_mb_socket",
        severity: "error",
        message: "Сокет процессора AM5 не совпадает с сокетом платы LGA1700.",
        component_ids: [1, 2],
      },
      {
        code: "ram_speed",
        severity: "warning",
        message: "Память 6000 МГц будет работать на меньшей частоте.",
        component_ids: [3],
      },
    ],
    component_status: { "1": "error", "2": "error", "3": "warning" },
  },
  pricing: PRICING,
};

export function renderApp(ui: ReactElement, route = "/") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          {ui}
          <ToastRegion />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
