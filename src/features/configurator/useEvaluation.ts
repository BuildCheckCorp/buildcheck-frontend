import { useCallback, useEffect, useState } from "react";

import { api } from "../../api/endpoints";
import type { EvaluationOut, ItemIn } from "../../api/types";

export const EVALUATE_DEBOUNCE_MS = 150;

interface State {
  data: EvaluationOut | null;
  /** Serialized item list the current `data` was computed for. */
  dataKey: string | null;
  error: unknown;
  loading: boolean;
}

export interface Evaluation {
  /** Last successful result; stays visible while a newer one is loading. */
  data: EvaluationOut | null;
  /** True when `data` matches the current item list. */
  fresh: boolean;
  loading: boolean;
  error: unknown;
  retry: () => void;
}

/**
 * Live compatibility + price check. Every change of the item list schedules a
 * debounced POST /configurator/evaluate; a newer change aborts the stale one.
 */
export function useEvaluation(items: ItemIn[]): Evaluation {
  const key = JSON.stringify(items);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ data: null, dataKey: null, error: null, loading: items.length > 0 });

  useEffect(() => {
    const parsed = JSON.parse(key) as ItemIn[];
    if (parsed.length === 0) {
      setState({ data: null, dataKey: key, error: null, loading: false });
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .evaluate(parsed, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setState({ data, dataKey: key, error: null, loading: false });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setState((s) => ({ ...s, error, loading: false }));
        });
    }, EVALUATE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    data: state.data,
    fresh: state.dataKey === key && !state.loading,
    loading: state.loading,
    error: state.error,
    retry,
  };
}
