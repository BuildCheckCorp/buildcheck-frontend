import type { PricingOut } from "../../api/types";
import { CATEGORY_LABEL, STORE_LABEL, STORES } from "../../lib/catalog";
import { countOf, formatMoney, WORDS } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { OfferCell } from "../../ui/Offer";

interface Props {
  pricing: PricingOut;
  /** Dim the table while a newer result is loading. */
  stale?: boolean;
}

/**
 * Price comparison of the build: rows = parts, columns = stores, the best
 * offer of each row is marked, footer = per-store totals and the minimum total.
 */
export function PriceTable({ pricing, stale }: Props) {
  const totals = new Map(pricing.stores.map((s) => [s.store, s]));
  const unavailable = pricing.unavailable_component_ids.length;
  const bestStore = pricing.best_single_store;
  const bestStoreTotal = bestStore ? totals.get(bestStore) : undefined;

  return (
    <section className={`panel pt${stale ? " pt-stale" : ""}`} aria-labelledby="pt-title" data-testid="price-table">
      <div className="panel-head">
        <h2 id="pt-title">Цены в магазинах</h2>
        {pricing.has_demo_prices ? (
          <span className="faint pt-demo-note" data-testid="demo-note">
            Цены с пометкой «демо» условные и не отражают реальные цены магазинов.
          </span>
        ) : null}
      </div>
      <table className="table pt-table">
        <thead>
          <tr>
            <th scope="col">Деталь</th>
            {STORES.map((store) => (
              <th key={store} scope="col" className="num">
                {STORE_LABEL[store]}
              </th>
            ))}
            <th scope="col" className="num">
              Лучшая цена
            </th>
          </tr>
        </thead>
        <tbody>
          {pricing.lines.map((line) => (
            <tr key={line.component_id} data-testid={`price-row-${line.component_id}`}>
              <th scope="row" className="pt-part">
                <span className="pt-cat">{CATEGORY_LABEL[line.category]}</span>
                <span className="pt-name">
                  {line.title}
                  {line.qty > 1 ? <span className="pt-qty"> × {line.qty}</span> : null}
                </span>
              </th>
              {STORES.map((store) => {
                const offers = line.offers.filter((o) => o.store === store);
                // The backend's best offer wins; otherwise the cheapest in-stock one.
                const offer =
                  (line.best_offer?.store === store ? line.best_offer : undefined) ??
                  [...offers].sort((a, b) => Number(b.in_stock) - Number(a.in_stock) || a.price - b.price)[0];
                const best = line.best_offer?.store === store;
                return (
                  <td
                    key={store}
                    className={`num${best ? " pt-best" : ""}`}
                    data-best={best ? "true" : undefined}
                    data-testid={`price-cell-${line.component_id}-${store}`}
                  >
                    {best ? (
                      <span className="pt-best-mark">
                        <Icon name="check" size={12} />
                        лучшая цена
                      </span>
                    ) : null}
                    <OfferCell offer={offer} qty={line.qty} />
                  </td>
                );
              })}
              <td className="num pt-line-total">
                {line.line_min_total !== null && line.best_offer ? (
                  <>
                    <strong>{formatMoney(line.line_min_total)}</strong>
                    <span className="faint">{STORE_LABEL[line.best_offer.store]}</span>
                  </>
                ) : (
                  <span className="badge">нет в наличии</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Вся сборка в одном магазине</th>
            {STORES.map((store) => {
              const total = totals.get(store);
              const best = bestStore === store;
              return (
                <td
                  key={store}
                  className={`num${best ? " pt-best" : ""}`}
                  data-testid={`store-total-${store}`}
                  data-best={best ? "true" : undefined}
                >
                  {!total || total.available_count === 0 ? (
                    <span className="faint">нет деталей</span>
                  ) : (
                    <>
                      <strong>{formatMoney(total.total)}</strong>
                      {!total.complete ? (
                        <span className="pt-missing">нет {countOf(total.missing_count, WORDS.position)}</span>
                      ) : null}
                    </>
                  )}
                </td>
              );
            })}
            <td />
          </tr>
        </tfoot>
      </table>

      <div className="pt-summary">
        <div className="pt-min">
          <span className="pt-min-label">Минимальная стоимость сборки</span>
          <strong className="pt-min-value" data-testid="min-total">
            {formatMoney(pricing.min_total)}
          </strong>
        </div>
        <div className="pt-notes">
          <p>Если покупать каждую деталь там, где она дешевле.</p>
          {bestStore && bestStoreTotal ? (
            <p data-testid="best-single-store">
              Целиком в одном магазине дешевле всего в «{STORE_LABEL[bestStore]}»:{" "}
              <strong>{formatMoney(bestStoreTotal.total)}</strong>
            </p>
          ) : (
            <p data-testid="best-single-store">Ни в одном магазине нет всех деталей сборки сразу.</p>
          )}
          {!pricing.min_total_complete ? (
            <p className="pt-incomplete">
              <Icon name="alert" size={14} />
              В сумму не {unavailable === 1 ? "вошла" : "вошли"} {countOf(unavailable, WORDS.part)}: нет в наличии ни
              в одном магазине.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
