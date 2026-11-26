import { describe, expect, it } from "vitest";

import { countOf, formatDuration, formatMoney, formatRelativeDate, formatRelativeDateTime, plural, WORDS } from "./format";
import { allSpecs, formatFacetValue, formatSpec, formatSpecValue, keySpecs, specLabel } from "./specs";

/** Intl uses non-breaking spaces; compare with regular ones for readability. */
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("formatMoney", () => {
  it("formats rubles with grouping and the ruble sign", () => {
    expect(plain(formatMoney(18499))).toBe("18 499 ₽");
    expect(plain(formatMoney(1234567.4))).toBe("1 234 567 ₽");
    expect(plain(formatMoney(0))).toBe("0 ₽");
    expect(plain(formatMoney("2999.00"))).toBe("2 999 ₽");
  });

  it("shows a dash for missing values", () => {
    expect(formatMoney(null)).toBe("—");
    expect(formatMoney(undefined)).toBe("—");
    expect(formatMoney(Number.NaN)).toBe("—");
  });
});

describe("plural", () => {
  it.each([
    [0, "ошибок"],
    [1, "ошибка"],
    [2, "ошибки"],
    [4, "ошибки"],
    [5, "ошибок"],
    [11, "ошибок"],
    [12, "ошибок"],
    [14, "ошибок"],
    [21, "ошибка"],
    [22, "ошибки"],
    [25, "ошибок"],
    [101, "ошибка"],
    [111, "ошибок"],
    [112, "ошибок"],
  ])("%i → %s", (n, expected) => {
    expect(plural(n, WORDS.error)).toBe(expected);
  });

  it("joins the number and the word", () => {
    expect(plain(countOf(3, WORDS.warning))).toBe("3 предупреждения");
    expect(plain(countOf(5, WORDS.day))).toBe("5 дней");
  });
});

describe("formatRelativeDate", () => {
  const now = new Date(2026, 10, 27, 15, 0, 0);
  const daysAgo = (days: number, hour = 9) => new Date(2026, 10, 27 - days, hour, 0, 0).toISOString();

  it("uses calendar days", () => {
    expect(formatRelativeDate(daysAgo(0, 0), now)).toBe("сегодня");
    expect(formatRelativeDate(daysAgo(1, 23), now)).toBe("вчера");
    expect(plain(formatRelativeDate(daysAgo(3), now))).toBe("3 дня назад");
    expect(plain(formatRelativeDate(daysAgo(5), now))).toBe("5 дней назад");
    expect(plain(formatRelativeDate(daysAgo(21), now))).toBe("21 день назад");
  });

  it("switches to a plain date after a month and handles bad input", () => {
    expect(formatRelativeDate(new Date(2026, 8, 5, 12).toISOString(), now)).toBe("05.09.2026");
    expect(formatRelativeDate(null, now)).toBe("—");
    expect(formatRelativeDate("not a date", now)).toBe("—");
  });

  it("adds the time for today and yesterday only", () => {
    expect(plain(formatRelativeDateTime(new Date(2026, 10, 27, 2, 23).toISOString(), now))).toBe("сегодня в 02:23");
    expect(plain(formatRelativeDateTime(new Date(2026, 10, 26, 14, 5).toISOString(), now))).toBe("вчера в 14:05");
    expect(plain(formatRelativeDateTime(daysAgo(3), now))).toBe("3 дня назад");
    expect(formatRelativeDateTime(null, now)).toBe("—");
  });

  it("treats a slightly future timestamp as today", () => {
    expect(formatRelativeDate(new Date(2026, 10, 27, 18).toISOString(), now)).toBe("сегодня");
  });
});

describe("formatDuration", () => {
  it("formats seconds and minutes", () => {
    expect(plain(formatDuration("2026-11-27T10:00:00Z", "2026-11-27T10:00:42Z"))).toBe("42 с");
    expect(plain(formatDuration("2026-11-27T10:00:00Z", "2026-11-27T10:03:05Z"))).toBe("3 мин 05 с");
    expect(formatDuration(null, "2026-11-27T10:03:05Z")).toBe("—");
  });
});

describe("spec labels", () => {
  it("formats units, lists and booleans in Russian", () => {
    expect(plain(formatSpec("length_mm", 336, "gpu"))).toBe("Длина: 336 мм");
    expect(formatSpec("supported_sockets", ["AM4", "AM5"], "cooler")).toBe("Сокеты: AM4, AM5");
    expect(formatSpec("igpu", true, "cpu")).toBe("Встроенная графика: есть");
    expect(formatSpec("cooler_included", false, "cpu")).toBe("Кулер в комплекте: нет");
    expect(plain(formatSpec("wattage", 750, "psu"))).toBe("Мощность: 750 Вт");
    expect(plain(formatSpec("slots", 2.5, "gpu"))).toBe("Толщина: 2,5 сл.");
  });

  it("resolves keys that mean different things per category", () => {
    expect(specLabel("tdp", "cpu")).toBe("Тепловыделение");
    expect(specLabel("tdp", "gpu")).toBe("Потребление");
    expect(formatSpecValue("type", "aio", "cooler")).toBe("жидкостное (СЖО)");
    expect(formatSpecValue("type", "DDR5", "ram")).toBe("DDR5");
    expect(plain(formatSpecValue("capacity", 32, "ram"))).toBe("32 ГБ");
  });

  it("formats storage capacity in GB or TB", () => {
    expect(plain(formatSpecValue("capacity_gb", 500, "storage"))).toBe("500 ГБ");
    expect(plain(formatSpecValue("capacity_gb", 2000, "storage"))).toBe("2 ТБ");
    expect(plain(formatSpecValue("capacity_gb", 1024, "storage"))).toBe("1024 ГБ");
  });

  it("handles special values", () => {
    expect(formatSpecValue("power_connector", "none", "gpu")).toBe("не требуется");
    expect(formatSpecValue("supported_radiators_mm", [], "case")).toBe("не поддерживаются");
    expect(plain(formatSpecValue("supported_radiators_mm", [240, 360], "case"))).toBe("240 мм, 360 мм");
    expect(formatSpecValue("bios_update_for", [], "motherboard")).toBe("не требуется");
  });

  it("never shows a raw key for an unknown spec", () => {
    expect(specLabel("some_new_field", "cpu")).toBe("Характеристика");
  });

  it("has a Russian label for every backend spec field", () => {
    const fields = {
      cpu: ["socket", "tdp", "mem_type", "cores", "threads", "max_power", "igpu", "generation", "cooler_included"],
      motherboard: ["socket", "form_factor", "mem_type", "mem_slots", "max_mem", "chipset", "m2_slots", "sata_ports", "max_mem_speed", "bios_update_for"],
      ram: ["type", "modules", "capacity", "speed", "height_mm"],
      gpu: ["length_mm", "tdp", "recommended_psu", "slots", "power_connector", "vram_gb"],
      psu: ["wattage", "form_factor", "efficiency", "pcie_8pin", "has_12v_2x6", "modular"],
      case: ["supported_mb_form_factors", "max_gpu_length_mm", "max_cooler_height_mm", "psu_form_factor", "supported_radiators_mm", "drive_bays_25", "psu_included"],
      cooler: ["supported_sockets", "height_mm", "type", "tdp_rating", "radiator_mm"],
      storage: ["interface", "capacity_gb", "form_factor"],
    } as const;
    for (const [category, keys] of Object.entries(fields)) {
      for (const key of keys) {
        const label = specLabel(key, category as keyof typeof fields);
        expect(label, `${category}.${key}`).not.toBe("Характеристика");
        expect(label, `${category}.${key}`).toMatch(/[А-Яа-я]/);
      }
    }
  });

  it("picks key specs and skips missing ones", () => {
    const specs = { socket: "AM5", cores: 6, threads: 12, tdp: 105, mem_type: ["DDR5"], igpu: true };
    expect(keySpecs("cpu", specs).map((s) => plain(`${s.label} ${s.value}`))).toEqual([
      "Сокет AM5",
      "Ядра 6",
      "Потоки 12",
      "Тепловыделение 105 Вт",
      "Тип памяти DDR5",
    ]);
    expect(keySpecs("cpu", { socket: "AM5" })).toHaveLength(1);
    expect(allSpecs("cpu", specs).map((s) => s.key)).toContain("igpu");
  });

  it("formats facet values that arrive as strings", () => {
    expect(formatFacetValue("igpu", "true", "cpu")).toBe("есть");
    expect(plain(formatFacetValue("tdp", "105", "cpu"))).toBe("105 Вт");
    expect(formatFacetValue("socket", "AM5", "cpu")).toBe("AM5");
  });
});
