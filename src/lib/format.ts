const moneyFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const numberFormat = new Intl.NumberFormat("ru-RU");
const dateTimeFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const dateFormat = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });

const NBSP = " ";

/** 18499 -> "18 499 ₽" (non-breaking spaces, no kopecks). */
export function formatMoney(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "—";
  return `${moneyFormat.format(Math.round(n))}${NBSP}₽`;
}

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/**
 * Russian plural form: plural(1, ["ошибка","ошибки","ошибок"]) -> "ошибка".
 * Forms: [one, few, many].
 */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return forms[2];
  if (mod10 === 1) return forms[0];
  if (mod10 >= 2 && mod10 <= 4) return forms[1];
  return forms[2];
}

/** "3 ошибки" */
export function countOf(n: number, forms: readonly [string, string, string]): string {
  return `${numberFormat.format(n)}${NBSP}${plural(n, forms)}`;
}

export const WORDS = {
  error: ["ошибка", "ошибки", "ошибок"],
  warning: ["предупреждение", "предупреждения", "предупреждений"],
  day: ["день", "дня", "дней"],
  position: ["позиции", "позиций", "позиций"],
  part: ["деталь", "детали", "деталей"],
  item: ["товар", "товара", "товаров"],
  offer: ["предложение", "предложения", "предложений"],
  build: ["сборка", "сборки", "сборок"],
  piece: ["штука", "штуки", "штук"],
} as const satisfies Record<string, readonly [string, string, string]>;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Calendar-day based relative date: «сегодня», «вчера», «3 дня назад», then a plain date. */
export function formatRelativeDate(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return "сегодня";
  if (days === 1) return "вчера";
  if (days <= 30) return `${countOf(days, WORDS.day)} назад`;
  return dateFormat.format(date);
}

const timeFormat = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Like formatRelativeDate, but with the time for recent dates: «сегодня в 02:23», «вчера в 14:05». */
export function formatRelativeDateTime(iso: string | null | undefined, now: Date = new Date()): string {
  const relative = formatRelativeDate(iso, now);
  if (relative !== "сегодня" && relative !== "вчера") return relative;
  return `${relative} в${NBSP}${timeFormat.format(new Date(iso as string))}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return dateTimeFormat.format(date).replace(",", "");
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return dateFormat.format(date);
}

/** Duration between two timestamps: "42 с", "3 мин 05 с". */
export function formatDuration(fromIso: string | null | undefined, toIso: string | null | undefined): string {
  if (!fromIso || !toIso) return "—";
  const seconds = Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 1000));
  if (!Number.isFinite(seconds)) return "—";
  if (seconds < 60) return `${seconds}${NBSP}с`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}${NBSP}мин ${String(s).padStart(2, "0")}${NBSP}с`;
}
