import type { Category, CompatOut, ComponentOut, IssueOut, PriceLine, Severity } from "../../api/types";
import type { Draft, DraftItem } from "../../draft/draft";
import { itemsOf } from "../../draft/draft";
import { recallComponent } from "../../draft/draftStore";
import { CATEGORIES, CATEGORY_LABEL, CATEGORY_PICK_LABEL, isMultiCategory, maxQty, STORE_LABEL } from "../../lib/catalog";
import { formatMoney } from "../../lib/format";
import { CategoryIcon, Icon } from "../../ui/Icon";
import { KeySpecs } from "../../ui/Offer";
import { Skeleton, Stepper, Tip } from "../../ui/States";

interface Props {
  draft: Draft;
  /** Components by id from the last evaluate response. */
  components: Map<number, ComponentOut>;
  compat: CompatOut | null;
  /**
   * `compat` was not computed for the current parts (a check is running or
   * failed). A part without a known problem is then "pending", never "ok".
   */
  stale?: boolean;
  lines: Map<number, PriceLine>;
  highlighted: ReadonlySet<number>;
  onPick: (category: Category, replaceId?: number) => void;
  onRemove: (componentId: number) => void;
  onQty: (componentId: number, qty: number) => void;
  readOnly?: boolean;
}

export type SlotStatus = "empty" | "pending" | "ok" | Severity;

/** Status of a filled slot. Without a current result nothing is declared fine. */
export function slotStatus(statuses: (Severity | undefined)[], stale: boolean): SlotStatus {
  if (statuses.includes("error")) return "error";
  if (statuses.includes("warning")) return "warning";
  return stale ? "pending" : "ok";
}

const STATUS_TEXT: Record<SlotStatus, string> = {
  empty: "не выбрано",
  pending: "совместимость ещё не проверена",
  ok: "без замечаний",
  warning: "есть предупреждения",
  error: "есть ошибки совместимости",
};

/** Conflict mark of one part: icon + text (never colour alone) + tooltip with its issues. */
export function PartMark({ componentId, severity, issues }: { componentId: number; severity: Severity; issues: IssueOut[] }) {
  const own = issues.filter((i) => i.component_ids.includes(componentId));
  const label = severity === "error" ? "Конфликт" : "Замечание";
  return (
    <Tip
      align="start"
      text={
        own.length > 0 ? (
          <span className="mark-tip">
            {own.map((issue, i) => (
              <span key={i}>{issue.message}</span>
            ))}
          </span>
        ) : (
          label
        )
      }
    >
      <span
        className={`mark mark-${severity}`}
        tabIndex={0}
        data-testid={`part-mark-${componentId}`}
        data-severity={severity}
        aria-label={`${label}: ${own.map((i) => i.message).join(" ") || STATUS_TEXT[severity]}`}
      >
        <Icon name={severity === "error" ? "error" : "alert"} size={14} />
        {label}
      </span>
    </Tip>
  );
}

function Node({ status }: { status: SlotStatus }) {
  return (
    <span className={`slot-node slot-node-${status}`} aria-hidden="true">
      {status === "ok" ? <Icon name="check" size={12} /> : null}
      {status === "error" ? <Icon name="close" size={12} /> : null}
      {status === "warning" ? <span className="slot-node-bang">!</span> : null}
      {status === "pending" ? <span className="slot-node-dots">…</span> : null}
    </span>
  );
}

export function SlotList(props: Props) {
  return (
    <ol className="slots" aria-label="Детали сборки">
      {CATEGORIES.map((category) => (
        <Slot key={category} category={category} {...props} />
      ))}
    </ol>
  );
}

function Slot({
  category,
  draft,
  components,
  compat,
  stale = false,
  lines,
  highlighted,
  onPick,
  onRemove,
  onQty,
  readOnly,
}: Props & { category: Category }) {
  const items = itemsOf(draft, category);
  const multi = isMultiCategory(category);
  const status: SlotStatus =
    items.length === 0
      ? "empty"
      : slotStatus(
          items.map((i) => compat?.component_status[String(i.componentId)]),
          stale || compat === null,
        );
  const isHighlighted = items.some((i) => highlighted.has(i.componentId));
  const label = CATEGORY_LABEL[category];

  return (
    <li
      className={`slot slot-${status}${isHighlighted ? " slot-hl" : ""}`}
      data-testid={`slot-${category}`}
      data-status={status}
      data-highlighted={isHighlighted ? "true" : undefined}
    >
      <Node status={status} />
      <div className="slot-card">
        <div className="slot-icon">
          <CategoryIcon category={category} />
        </div>
        <div className="slot-main">
          <div className="slot-head">
            <h3 className="slot-cat">
              {label}
              <span className="sr-only">: {STATUS_TEXT[status]}</span>
            </h3>
            {items.length === 0 && !readOnly ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onPick(category)}
                data-testid={`slot-${category}-pick`}
                aria-label={`Выбрать ${CATEGORY_PICK_LABEL[category]}`}
              >
                <Icon name="plus" size={14} />
                Выбрать
              </button>
            ) : null}
            {items.length > 0 && multi && !readOnly ? (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => onPick(category)}
                data-testid={`slot-${category}-pick`}
                aria-label={`Добавить ещё: ${CATEGORY_PICK_LABEL[category]}`}
              >
                <Icon name="plus" size={14} />
                Добавить ещё
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="slot-hint">{readOnly ? "Не выбрано" : "Не выбрано. Покажем подходящие к остальным деталям."}</p>
          ) : (
            items.map((item, index) => (
              <SlotLine
                key={item.componentId}
                item={item}
                first={index === 0}
                multi={multi}
                component={components.get(item.componentId) ?? recallComponent(item.componentId)}
                severity={compat?.component_status[String(item.componentId)]}
                issues={compat?.issues ?? []}
                line={lines.get(item.componentId)}
                onPick={onPick}
                onRemove={onRemove}
                onQty={onQty}
                readOnly={readOnly}
              />
            ))
          )}
        </div>
      </div>
    </li>
  );
}

interface LineProps {
  item: DraftItem;
  first: boolean;
  multi: boolean;
  component: ComponentOut | undefined;
  severity: Severity | undefined;
  issues: IssueOut[];
  line: PriceLine | undefined;
  onPick: Props["onPick"];
  onRemove: Props["onRemove"];
  onQty: Props["onQty"];
  readOnly?: boolean;
}

function SlotLine({ item, first, multi, component, severity, issues, line, onPick, onRemove, onQty, readOnly }: LineProps) {
  const { category, componentId } = item;
  const best = line?.best_offer ?? null;
  const title = component?.title ?? line?.title;

  return (
    <div className="slot-line" data-testid={`slot-line-${componentId}`}>
      <div className="slot-info">
        {title ? (
          <div className="slot-title">
            <span>{title}</span>
            {severity ? <PartMark componentId={componentId} severity={severity} issues={issues} /> : null}
          </div>
        ) : (
          <Skeleton width="60%" height={18} />
        )}
        {component ? <KeySpecs category={category} specs={component.specs} /> : <Skeleton width="80%" height={12} style={{ marginTop: 6 }} />}
      </div>

      <div className="slot-price">
        {line ? (
          best && line.line_min_total !== null ? (
            <>
              <strong>{formatMoney(line.line_min_total)}</strong>
              <span className="faint">
                {item.qty > 1 ? `${item.qty} × ${formatMoney(best.price)}, ` : ""}
                {STORE_LABEL[best.store]}
              </span>
            </>
          ) : (
            <span className="badge">нет в наличии</span>
          )
        ) : component?.min_price != null ? (
          <>
            <strong>{formatMoney(component.min_price * item.qty)}</strong>
            {component.min_price_store ? <span className="faint">{STORE_LABEL[component.min_price_store]}</span> : null}
          </>
        ) : (
          <Skeleton width={70} height={16} />
        )}
      </div>

      {readOnly ? (
        multi && item.qty > 1 ? <span className="slot-qty-ro">× {item.qty}</span> : null
      ) : (
        <div className="slot-actions">
          {multi ? (
            <Stepper
              value={item.qty}
              max={maxQty(category)}
              onChange={(qty) => onQty(componentId, qty)}
              label={`Количество: ${title ?? CATEGORY_LABEL[category]}`}
            />
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onPick(category, componentId)}
            data-testid={multi ? `slot-${category}-replace-${componentId}` : `slot-${category}-pick`}
            aria-label={`Заменить: ${title ?? CATEGORY_LABEL[category]}`}
          >
            <Icon name="swap" size={14} />
            Заменить
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost btn-icon"
            onClick={(event) => {
              // the button disappears with its line: keep focus in the same slot
              const slot = event.currentTarget.closest<HTMLElement>(".slot");
              onRemove(componentId);
              window.setTimeout(() => {
                if (document.activeElement && document.activeElement !== document.body) return;
                const target =
                  slot?.querySelector<HTMLElement>(`[data-testid="slot-${category}-pick"]`) ?? slot?.querySelector<HTMLElement>("button");
                target?.focus();
              }, 0);
            }}
            data-testid={first ? `slot-${category}-remove` : `slot-${category}-remove-${componentId}`}
            aria-label={`Удалить: ${title ?? CATEGORY_LABEL[category]}`}
            title="Удалить"
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
