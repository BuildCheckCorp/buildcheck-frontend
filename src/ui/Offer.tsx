import type { Category, OfferOut, Store } from "../api/types";
import { STORE_LABEL, STORES } from "../lib/catalog";
import { formatDateTime, formatMoney, formatRelativeDate, formatRelativeDateTime } from "../lib/format";
import { keySpecs, type SpecEntry } from "../lib/specs";
import { safeHttpUrl } from "../lib/url";
import { Icon } from "./Icon";

export function DemoBadge() {
  return (
    <span className="badge badge-demo" title="Демонстрационная цена, не из магазина">
      демо
    </span>
  );
}

interface OfferCellProps {
  offer: OfferOut | undefined;
  qty?: number;
  /** Hide the date/seller line (compact catalogue rows). */
  compact?: boolean;
}

/** One store's offer: price link, stock state, update date, demo mark, Ozon seller. */
export function OfferCell({ offer, qty = 1, compact }: OfferCellProps) {
  if (!offer) {
    return (
      <span className="offer offer-none">
        <span aria-hidden="true">—</span>
        <span className="sr-only">нет предложений</span>
      </span>
    );
  }
  const store = STORE_LABEL[offer.store];
  const price = formatMoney(offer.price);
  // The URL comes from scraped data: only a real http(s) address becomes a link.
  const href = safeHttpUrl(offer.url);
  const amount = (
    <>
      {qty > 1 ? <span className="offer-qty">{qty}&nbsp;×</span> : null}
      {price}
    </>
  );
  return (
    <span className={`offer${offer.in_stock ? "" : " offer-out"}`}>
      {href ? (
        <a
          className="offer-price"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${price} в магазине ${store}, открыть страницу товара в новой вкладке`}
        >
          {amount}
          <Icon name="external" size={12} />
        </a>
      ) : (
        <span className="offer-price">{amount}</span>
      )}
      {!offer.in_stock ? <span className="badge">нет в наличии</span> : null}
      {compact ? (
        offer.is_demo ? (
          <DemoBadge />
        ) : null
      ) : (
        <>
          <span className="offer-meta">
            {offer.is_demo ? <DemoBadge /> : null}
            <time dateTime={offer.updated_at} title={`Обновлено ${formatDateTime(offer.updated_at)}`}>
              {/* Real prices show when exactly they were collected; for demo ones the time means nothing. */}
              {offer.is_demo ? formatRelativeDate(offer.updated_at) : formatRelativeDateTime(offer.updated_at)}
            </time>
          </span>
          {offer.seller ? (
            <span className="offer-seller" title={`Продавец: ${offer.seller}`}>
              {offer.seller}
            </span>
          ) : null}
        </>
      )}
    </span>
  );
}

export function offerByStore(offers: OfferOut[]): Partial<Record<Store, OfferOut>> {
  const map: Partial<Record<Store, OfferOut>> = {};
  for (const store of STORES) {
    // Prefer an in-stock offer, then the cheapest one.
    const candidates = offers.filter((o) => o.store === store);
    candidates.sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || a.price - b.price);
    if (candidates[0]) map[store] = candidates[0];
  }
  return map;
}

export function SpecList({ entries }: { entries: SpecEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <ul className="specs">
      {entries.map((entry) => (
        <li key={entry.key}>
          <span className="spec-k">{entry.label}</span>
          {entry.value}
        </li>
      ))}
    </ul>
  );
}

export function KeySpecs({ category, specs }: { category: Category; specs: Record<string, unknown> }) {
  return <SpecList entries={keySpecs(category, specs)} />;
}
