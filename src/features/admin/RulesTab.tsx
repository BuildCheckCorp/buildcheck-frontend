import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import type { RuleOut, RuleUpdateIn, Severity } from "../../api/types";
import { CATEGORIES, CATEGORY_LABEL, isCategory } from "../../lib/catalog";
import { ErrorState, SkeletonRows } from "../../ui/States";
import { showToast } from "../../ui/toast";

/** Russian labels of rule parameters (keys come from the backend rule classes). */
const PARAM_LABEL: Record<string, string> = {
  clearance_mm: "Запас по размеру, мм",
  base_load_w: "Потребление остальной системы, Вт",
  cpu_tdp_factor: "Коэффициент пиковой мощности процессора",
  max_load_percent: "Допустимая загрузка блока питания, %",
  single_categories: "Категории, где допустима одна деталь",
  required_categories: "Обязательные категории",
};

function paramLabel(key: string): string {
  return PARAM_LABEL[key] ?? "Дополнительный параметр";
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function RulesTab() {
  const queryClient = useQueryClient();
  const rules = useQuery({ queryKey: ["admin", "rules"], queryFn: ({ signal }) => api.rules(signal) });

  const update = useMutation({
    mutationFn: ({ code, body }: { code: string; body: RuleUpdateIn }) => api.updateRule(code, body),
    onSuccess: (rule) => {
      queryClient.setQueryData<RuleOut[]>(["admin", "rules"], (list) => list?.map((r) => (r.code === rule.code ? rule : r)));
      showToast("Правило сохранено", "ok");
    },
    onError: (error) => {
      showToast(errorMessage(error), "error");
      void queryClient.invalidateQueries({ queryKey: ["admin", "rules"] });
    },
  });

  if (rules.isLoading) return <SkeletonRows rows={8} height={52} />;
  if (rules.isError || !rules.data) {
    return (
      <div className="panel">
        <ErrorState error={rules.error ?? undefined} onRetry={() => void rules.refetch()} />
      </div>
    );
  }

  return (
    <section aria-labelledby="rules-title">
      <div className="page-head">
        <div>
          <h2 id="rules-title">Правила совместимости</h2>
          <p className="muted">
            Изменения сразу действуют на все проверки. Ошибка делает сборку несовместимой, предупреждение только
            обращает внимание.
          </p>
        </div>
      </div>
      <div className="panel" style={{ overflow: "hidden" }}>
        <table className="table adm-rules" data-testid="admin-rules">
          <thead>
            <tr>
              <th scope="col">Правило</th>
              <th scope="col">Параметры</th>
              <th scope="col">Важность</th>
              <th scope="col">Включено</th>
              <th scope="col">
                <span className="sr-only">Сброс</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rules.data.map((rule) => (
              <RuleRow
                key={rule.code}
                rule={rule}
                busy={update.isPending && update.variables?.code === rule.code}
                onChange={(body) => update.mutate({ code: rule.code, body })}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RuleRow({ rule, busy, onChange }: { rule: RuleOut; busy: boolean; onChange: (body: RuleUpdateIn) => void }) {
  const effective = { ...rule.default_params, ...rule.params };
  const isDefault = rule.enabled && rule.severity === rule.default_severity && sameJson(effective, rule.default_params);
  const keys = Object.keys(rule.default_params);

  function setParam(key: string, value: unknown) {
    onChange({ params: { ...effective, [key]: value } });
  }

  return (
    <tr data-testid={`rule-${rule.code}`} className={rule.enabled ? undefined : "adm-rule-off"}>
      <th scope="row" className="adm-rule-name">
        {rule.description}
      </th>
      <td>
        {keys.length === 0 ? (
          <span className="faint">нет</span>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {keys.map((key) => (
              <ParamEditor
                key={key}
                id={`${rule.code}-${key}`}
                label={paramLabel(key)}
                value={effective[key]}
                defaultValue={rule.default_params[key]}
                disabled={busy}
                onCommit={(value) => setParam(key, value)}
              />
            ))}
          </div>
        )}
      </td>
      <td>
        <select
          className="select adm-select"
          value={rule.severity}
          disabled={busy}
          onChange={(e) => onChange({ severity: e.target.value as Severity })}
          aria-label={`Важность: ${rule.description}`}
          data-testid={`rule-${rule.code}-severity`}
        >
          <option value="error">ошибка</option>
          <option value="warning">предупреждение</option>
        </select>
      </td>
      <td>
        <label className="switch">
          <input
            type="checkbox"
            role="switch"
            checked={rule.enabled}
            disabled={busy}
            onChange={(e) => onChange({ enabled: e.target.checked })}
            aria-label={`Включено: ${rule.description}`}
            data-testid={`rule-${rule.code}-enabled`}
          />
          <span className="faint">{rule.enabled ? "да" : "нет"}</span>
        </label>
      </td>
      <td className="num">
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={isDefault || busy}
          onClick={() => onChange({ enabled: true, severity: rule.default_severity, params: rule.default_params })}
          aria-label={`Сбросить к исходным настройкам: ${rule.description}`}
          data-testid={`rule-${rule.code}-reset`}
        >
          Сбросить
        </button>
      </td>
    </tr>
  );
}

interface ParamProps {
  id: string;
  label: string;
  value: unknown;
  defaultValue: unknown;
  disabled: boolean;
  onCommit: (value: unknown) => void;
}

function ParamEditor({ id, label, value, defaultValue, disabled, onCommit }: ParamProps) {
  if (Array.isArray(defaultValue)) {
    const list = Array.isArray(value) ? (value as unknown[]).map(String) : [];
    const categoryList = [...defaultValue, ...list].every(isCategory);
    if (categoryList) {
      return (
        <fieldset className="adm-param">
          <legend>{label}</legend>
          <div className="adm-param-cats">
            {CATEGORIES.map((category) => (
              <label key={category} className="check">
                <input
                  type="checkbox"
                  checked={list.includes(category)}
                  disabled={disabled}
                  onChange={(e) =>
                    onCommit(e.target.checked ? CATEGORIES.filter((c) => c === category || list.includes(c)) : list.filter((c) => c !== category))
                  }
                />
                {CATEGORY_LABEL[category]}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    return (
      <TextParam
        id={id}
        label={`${label} (через запятую)`}
        initial={list.join(", ")}
        disabled={disabled}
        parse={(text) =>
          text
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        }
        onCommit={onCommit}
      />
    );
  }
  if (typeof defaultValue === "number") {
    return (
      <TextParam
        id={id}
        label={label}
        initial={String(value ?? defaultValue).replace(".", ",")}
        numeric
        disabled={disabled}
        parse={(text) => {
          const n = Number(text.replace(",", ".").trim());
          return text.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : undefined;
        }}
        onCommit={onCommit}
      />
    );
  }
  if (typeof defaultValue === "boolean") {
    return (
      <label className="switch">
        <input type="checkbox" role="switch" checked={Boolean(value)} disabled={disabled} onChange={(e) => onCommit(e.target.checked)} />
        {label}
      </label>
    );
  }
  return (
    <TextParam id={id} label={label} initial={String(value ?? "")} disabled={disabled} parse={(text) => text.trim() || undefined} onCommit={onCommit} />
  );
}

interface TextParamProps {
  id: string;
  label: string;
  initial: string;
  numeric?: boolean;
  disabled: boolean;
  /** Returns undefined for invalid input. */
  parse: (text: string) => unknown;
  onCommit: (value: unknown) => void;
}

/** Text/number parameter: saved on blur or Enter, only when valid and changed. */
function TextParam({ id, label, initial, numeric, disabled, parse, onCommit }: TextParamProps) {
  const [text, setText] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    setText(initial);
    setInvalid(false);
  }, [initial]);

  function commit() {
    if (text.trim() === initial.trim()) {
      setInvalid(false);
      return;
    }
    const value = parse(text);
    if (value === undefined) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onCommit(value);
  }

  return (
    <div className="adm-param">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className={`input ${numeric ? "adm-num" : ""}`}
        inputMode={numeric ? "decimal" : undefined}
        value={text}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
        data-testid={`param-${id}`}
      />
      {invalid ? (
        <span className="field-error" role="alert">
          {numeric ? "Введите неотрицательное число" : "Значение не может быть пустым"}
        </span>
      ) : null}
    </div>
  );
}
