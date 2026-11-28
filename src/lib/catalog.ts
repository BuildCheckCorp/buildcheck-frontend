import type { Category, RunStatus, RunTrigger, Severity, Store } from "../api/types";

/** Slot order of the configurator. */
export const CATEGORIES: readonly Category[] = [
  "cpu",
  "motherboard",
  "ram",
  "gpu",
  "psu",
  "case",
  "cooler",
  "storage",
];

export const CATEGORY_LABEL: Record<Category, string> = {
  cpu: "Процессор",
  motherboard: "Материнская плата",
  ram: "Оперативная память",
  gpu: "Видеокарта",
  psu: "Блок питания",
  case: "Корпус",
  cooler: "Охлаждение",
  storage: "Накопители",
};

export const CATEGORY_LABEL_PLURAL: Record<Category, string> = {
  cpu: "Процессоры",
  motherboard: "Материнские платы",
  ram: "Оперативная память",
  gpu: "Видеокарты",
  psu: "Блоки питания",
  case: "Корпуса",
  cooler: "Охлаждение",
  storage: "Накопители",
};

/** Accusative form for «Выбрать …». */
export const CATEGORY_PICK_LABEL: Record<Category, string> = {
  cpu: "процессор",
  motherboard: "материнскую плату",
  ram: "оперативную память",
  gpu: "видеокарту",
  psu: "блок питания",
  case: "корпус",
  cooler: "охлаждение",
  storage: "накопитель",
};

/** Maximum quantity of one line; categories absent here hold a single part. */
export const MULTI_CATEGORY_MAX_QTY: Partial<Record<Category, number>> = {
  ram: 4,
  storage: 6,
};

export function isMultiCategory(category: Category): boolean {
  return category in MULTI_CATEGORY_MAX_QTY;
}

export function maxQty(category: Category): number {
  return MULTI_CATEGORY_MAX_QTY[category] ?? 1;
}

export function isCategory(value: unknown): value is Category {
  return typeof value === "string" && (CATEGORIES as readonly string[]).includes(value);
}

export const STORES: readonly Store[] = ["dns", "citilink", "regard"];

export const STORE_LABEL: Record<Store, string> = {
  dns: "DNS",
  citilink: "Ситилинк",
  regard: "Регард",
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  error: "Ошибка",
  warning: "Предупреждение",
};

/** How a price update was started (journal column). Record type: a new backend value fails the build. */
export const RUN_TRIGGER_LABEL: Record<RunTrigger, string> = {
  schedule: "по расписанию",
  manual: "вручную",
  import: "из файла",
  catalog: "импорт каталога",
};

/** The same as a phrase for the run detail subtitle. */
export const RUN_TRIGGER_PHRASE: Record<RunTrigger, string> = {
  schedule: "запущен по расписанию",
  manual: "запущен вручную",
  import: "загружен из файла",
  catalog: "импорт каталога из DNS",
};

export const RUN_STATUS_LABEL: Record<RunStatus, string> = {
  queued: "В очереди",
  running: "Выполняется",
  success: "Успешно",
  partial: "С ошибками",
  failed: "Не удалось",
};
