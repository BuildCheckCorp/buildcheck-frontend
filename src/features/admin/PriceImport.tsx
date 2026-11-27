import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import type { ParserRunDetail, Store } from "../../api/types";
import { STORE_LABEL, STORES } from "../../lib/catalog";
import { formatNumber } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { Spinner } from "../../ui/States";
import { RunBadge, RunErrorList } from "./RunParts";

/** Errors shown right in the result; the rest is behind «Показать все». */
const INLINE_ERRORS = 20;

function isStore(value: string): value is Store {
  return (STORES as readonly string[]).includes(value);
}

interface Props {
  /** Opens the regular run detail dialog for the run created by the import. */
  onOpenRun: (runId: number) => void;
}

/**
 * «Загрузка цен из файла»: the way to load DNS / Ozon prices, whose sites do
 * not allow automated collection. The backend answers with the finished run.
 */
export function PriceImport({ onOpenRun }: Props) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [store, setStore] = useState<Store | "">("");
  const [file, setFile] = useState<File | null>(null);
  const [showAll, setShowAll] = useState(false);

  const upload = useMutation({
    mutationFn: (input: { store: Store; file: File }) => api.importPrices(input.store, input.file),
    onSuccess: () => {
      // The same file can be fixed and chosen again: reset the input.
      setFile(null);
      setShowAll(false);
      if (fileInput.current) fileInput.current.value = "";
    },
    // Store cards (offer counts, last run) and the journal change after an import, also a failed one.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!store || !file || upload.isPending) return;
    upload.mutate({ store, file });
  }

  const ready = store !== "" && file !== null;
  const result: ParserRunDetail | undefined = upload.data;

  return (
    <section aria-labelledby="import-title" className="adm-import">
      <h2 id="import-title">Загрузка цен из файла</h2>
      <form className="panel adm-import-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="import-store">Магазин</label>
          <select
            id="import-store"
            className="select adm-select"
            value={store}
            onChange={(e) => setStore(isStore(e.target.value) ? e.target.value : "")}
            disabled={upload.isPending}
            data-testid="import-store"
          >
            <option value="">Выберите магазин</option>
            {STORES.map((s) => (
              <option key={s} value={s}>
                {STORE_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="field grow">
          <span className="field-label" id="import-file-label">
            Файл с ценами
          </span>
          {/* The native control prints its texts in the browser's language, so it is
              visually hidden (still focusable) behind our own Russian button and file name. */}
          <label className={`adm-file${upload.isPending ? " adm-file-disabled" : ""}`}>
            <input
              id="import-file"
              ref={fileInput}
              className="adm-file-input"
              type="file"
              accept=".csv,.xml,.yml"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              disabled={upload.isPending}
              aria-labelledby="import-file-label import-file-name"
              data-testid="import-file"
            />
            <span className="adm-file-btn">Выбрать файл</span>
            <span className={`adm-file-name${file ? "" : " faint"}`} id="import-file-name" data-testid="import-file-name">
              {file ? file.name : "Файл не выбран"}
            </span>
          </label>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!ready || upload.isPending} data-testid="import-submit">
          {upload.isPending ? <Spinner label="Загружаем файл" /> : <Icon name="plus" />}
          {upload.isPending ? "Загружаем…" : "Загрузить"}
        </button>
      </form>

      <div className="adm-import-help muted">
        <p>
          Подходит CSV-таблица с заголовком или YML-фид. Колонки CSV: артикул (mpn), бренд, модель, название, цена
          (обязательно), наличие, ссылка, продавец. Размер файла до 10 МБ.
        </p>
        <p>
          Строки сопоставляются с каталогом по артикулу производителя, а если его нет, по бренду и модели. Для Ozon
          принимаются только новые товары от доверенных продавцов.
        </p>
        <p>Загрузка предназначена для прайс-листов, полученных от самого магазина или от лицензированного поставщика данных.</p>
      </div>

      {upload.isPending ? (
        <p className="alert" role="status">
          <Spinner />
          <span>Файл обрабатывается. Для больших прайс-листов это занимает до минуты, не закрывайте страницу.</span>
        </p>
      ) : null}

      {upload.isError ? (
        <p className="alert alert-err" role="alert" data-testid="import-error">
          <Icon name="error" />
          <span>{errorMessage(upload.error)}</span>
        </p>
      ) : null}

      {result && !upload.isPending ? (
        <div className="panel adm-import-result" role="status" data-testid="import-result" data-status={result.status}>
          <div className="adm-import-summary">
            <RunBadge status={result.status} />
            <span>
              {STORE_LABEL[result.store]}, запуск №{result.id}
            </span>
            <span>
              Обновлено цен: <strong data-testid="import-updated">{formatNumber(result.items_processed)}</strong>
            </span>
            <span>
              Строк с проблемами: <strong data-testid="import-problems">{formatNumber(result.errors_count)}</strong>
            </span>
          </div>
          {result.errors.length > 0 ? (
            <>
              <RunErrorList errors={showAll ? result.errors : result.errors.slice(0, INLINE_ERRORS)} />
              <div className="row">
                {!showAll && result.errors.length > INLINE_ERRORS ? (
                  <button type="button" className="btn btn-sm" onClick={() => setShowAll(true)} data-testid="import-show-all">
                    Показать все ({result.errors.length})
                  </button>
                ) : null}
                <button type="button" className="link-btn" onClick={() => onOpenRun(result.id)}>
                  Открыть запуск в журнале
                </button>
              </div>
            </>
          ) : (
            <p className="muted">Все строки файла обработаны без замечаний.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
