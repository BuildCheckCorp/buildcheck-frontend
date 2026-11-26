// Russian labels and value formatters for `ComponentOut.specs`.
// Field list mirrors buildcheck-backend/app/schemas/specs.py.
import type { Category } from "../api/types";

type Formatter = (value: unknown) => string;

interface SpecDef {
  label: string;
  format?: Formatter;
}

const NBSP = " ";

const unit =
  (suffix: string): Formatter =>
  (value) =>
    `${formatScalar(value)}${NBSP}${suffix}`;

const yesNo: Formatter = (value) => (value === true || value === "true" ? "есть" : "нет");

const list =
  (item: Formatter = formatScalar): Formatter =>
  (value) =>
    Array.isArray(value) ? value.map(item).join(", ") : item(value);

function formatScalar(value: unknown): string {
  if (typeof value === "number") return String(value).replace(".", ",");
  if (typeof value === "boolean") return yesNo(value);
  if (value === null || value === undefined) return "—";
  return String(value);
}

function formatCapacityGb(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return formatScalar(value);
  if (n >= 1000 && n % 500 === 0) return `${String(n / 1000).replace(".", ",")}${NBSP}ТБ`;
  return `${n}${NBSP}ГБ`;
}

const COOLER_TYPE: Record<string, string> = { air: "воздушное", aio: "жидкостное (СЖО)" };

const formatConnector: Formatter = (value) => (value === "none" ? "не требуется" : formatScalar(value));

const COMMON: Record<string, SpecDef> = {
  socket: { label: "Сокет" },
  tdp: { label: "Тепловыделение", format: unit("Вт") },
  mem_type: { label: "Тип памяти", format: list() },
  form_factor: { label: "Форм-фактор" },
  height_mm: { label: "Высота", format: unit("мм") },
};

const BY_CATEGORY: Record<Category, Record<string, SpecDef>> = {
  cpu: {
    socket: COMMON.socket,
    cores: { label: "Ядра" },
    threads: { label: "Потоки" },
    tdp: COMMON.tdp,
    max_power: { label: "Пиковая мощность", format: unit("Вт") },
    mem_type: COMMON.mem_type,
    igpu: { label: "Встроенная графика", format: yesNo },
    generation: { label: "Поколение" },
    cooler_included: { label: "Кулер в комплекте", format: yesNo },
  },
  motherboard: {
    socket: COMMON.socket,
    form_factor: COMMON.form_factor,
    chipset: { label: "Чипсет" },
    mem_type: COMMON.mem_type,
    mem_slots: { label: "Слоты памяти" },
    max_mem: { label: "Максимум памяти", format: unit("ГБ") },
    max_mem_speed: { label: "Частота памяти до", format: unit("МГц") },
    m2_slots: { label: "Слоты M.2" },
    sata_ports: { label: "Порты SATA" },
    bios_update_for: {
      label: "Нужно обновление BIOS для",
      format: (v) => (Array.isArray(v) && v.length === 0 ? "не требуется" : list()(v)),
    },
  },
  ram: {
    type: { label: "Тип" },
    capacity: { label: "Объём комплекта", format: unit("ГБ") },
    modules: { label: "Модулей в комплекте", format: unit("шт.") },
    speed: { label: "Частота", format: unit("МГц") },
    height_mm: COMMON.height_mm,
  },
  gpu: {
    vram_gb: { label: "Видеопамять", format: unit("ГБ") },
    length_mm: { label: "Длина", format: unit("мм") },
    slots: { label: "Толщина", format: unit("сл.") },
    tdp: { label: "Потребление", format: unit("Вт") },
    recommended_psu: { label: "Рекомендуемый БП", format: unit("Вт") },
    power_connector: { label: "Доп. питание", format: formatConnector },
  },
  psu: {
    wattage: { label: "Мощность", format: unit("Вт") },
    form_factor: COMMON.form_factor,
    efficiency: { label: "Сертификат" },
    pcie_8pin: { label: "Разъёмы PCIe 6+2", format: unit("шт.") },
    has_12v_2x6: { label: "Кабель 12V-2x6", format: yesNo },
    modular: { label: "Модульный", format: (v) => (v === true || v === "true" ? "да" : "нет") },
  },
  case: {
    supported_mb_form_factors: { label: "Форм-факторы плат", format: list() },
    max_gpu_length_mm: { label: "Видеокарта до", format: unit("мм") },
    max_cooler_height_mm: { label: "Кулер до", format: unit("мм") },
    psu_form_factor: { label: "Форм-фактор БП", format: list() },
    supported_radiators_mm: {
      label: "Радиаторы СЖО",
      format: (v) => (Array.isArray(v) && v.length === 0 ? "не поддерживаются" : list(unit("мм"))(v)),
    },
    drive_bays_25: { label: "Отсеки 2,5″", format: unit("шт.") },
    psu_included: { label: "БП в комплекте", format: yesNo },
  },
  cooler: {
    type: { label: "Тип", format: (v) => COOLER_TYPE[String(v)] ?? formatScalar(v) },
    supported_sockets: { label: "Сокеты", format: list() },
    height_mm: COMMON.height_mm,
    tdp_rating: { label: "Рассеиваемая мощность", format: unit("Вт") },
    radiator_mm: { label: "Радиатор", format: unit("мм") },
  },
  storage: {
    interface: { label: "Интерфейс" },
    capacity_gb: { label: "Объём", format: formatCapacityGb },
    form_factor: COMMON.form_factor,
  },
};

/** Specs shown in compact rows (slots, picker, catalogue), in display order. */
const KEY_SPECS: Record<Category, readonly string[]> = {
  cpu: ["socket", "cores", "threads", "tdp", "mem_type"],
  motherboard: ["socket", "form_factor", "chipset", "mem_type"],
  ram: ["type", "capacity", "modules", "speed"],
  gpu: ["vram_gb", "length_mm", "tdp", "recommended_psu"],
  psu: ["wattage", "form_factor", "efficiency"],
  case: ["supported_mb_form_factors", "max_gpu_length_mm", "max_cooler_height_mm"],
  cooler: ["type", "height_mm", "tdp_rating", "supported_sockets"],
  storage: ["interface", "capacity_gb", "form_factor"],
};

export interface SpecEntry {
  key: string;
  label: string;
  value: string;
}

function findDef(category: Category | undefined, key: string): SpecDef | undefined {
  if (category && BY_CATEGORY[category][key]) return BY_CATEGORY[category][key];
  for (const defs of Object.values(BY_CATEGORY)) {
    if (defs[key]) return defs[key];
  }
  return undefined;
}

/** Label of a spec key. Unknown keys get a neutral Russian fallback instead of the raw identifier. */
export function specLabel(key: string, category?: Category): string {
  return findDef(category, key)?.label ?? "Характеристика";
}

export function formatSpecValue(key: string, value: unknown, category?: Category): string {
  const def = findDef(category, key);
  if (value === null || value === undefined) return "—";
  if (def?.format) return def.format(value);
  return Array.isArray(value) ? list()(value) : formatScalar(value);
}

/** "Длина: 336 мм" */
export function formatSpec(key: string, value: unknown, category?: Category): string {
  return `${specLabel(key, category)}: ${formatSpecValue(key, value, category)}`;
}

function entries(category: Category, specs: Record<string, unknown>, keys: readonly string[]): SpecEntry[] {
  const result: SpecEntry[] = [];
  for (const key of keys) {
    const value = specs[key];
    if (value === null || value === undefined) continue;
    result.push({ key, label: specLabel(key, category), value: formatSpecValue(key, value, category) });
  }
  return result;
}

/** The few specs that matter most for the category. */
export function keySpecs(category: Category, specs: Record<string, unknown>): SpecEntry[] {
  return entries(category, specs, KEY_SPECS[category]);
}

/** Every known spec in a stable order, followed by any unknown extra keys. */
export function allSpecs(category: Category, specs: Record<string, unknown>): SpecEntry[] {
  const known = Object.keys(BY_CATEGORY[category]);
  const extra = Object.keys(specs).filter((k) => !known.includes(k));
  return entries(category, specs, [...known, ...extra]);
}

/** Formats a facet value (the backend sends facet values as strings). */
export function formatFacetValue(key: string, raw: string, category?: Category): string {
  let value: unknown = raw;
  if (raw === "true") value = true;
  else if (raw === "false") value = false;
  else if (raw.trim() !== "" && !Number.isNaN(Number(raw))) value = Number(raw);
  return formatSpecValue(key, value, category);
}
