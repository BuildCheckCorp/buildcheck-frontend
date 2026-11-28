import { useMutation, useQueryClient } from "@tanstack/react-query";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import { Icon } from "../../ui/Icon";
import { Spinner } from "../../ui/States";
import { showToast } from "../../ui/toast";

/** New components from DNS into the catalogue; the parser worker runs it, the result is in the journal. */
export function CatalogImport({ dnsBusy }: { dnsBusy: boolean }) {
  const queryClient = useQueryClient();
  const start = useMutation({
    mutationFn: () => api.importCatalog(),
    onSuccess: () => showToast("Импорт каталога из DNS поставлен в очередь", "ok"),
    onError: (error) => showToast(errorMessage(error), "error"),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });

  return (
    <section aria-labelledby="catalog-import-title" className="adm-import">
      <h2 id="catalog-import-title">Импорт каталога из DNS</h2>
      <div className="panel adm-import-form" style={{ alignItems: "center", justifyContent: "space-between" }}>
        <p className="muted" style={{ margin: 0 }}>
          Добавляет в каталог комплектующие, которых в нём ещё нет: характеристики и цену берёт со страниц DNS.
          Товары без нужных для проверки совместимости характеристик пропускаются, причины видны в журнале.
          Повторный запуск открывает только новые товары. Импорт идёт один-два часа.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => start.mutate()}
          disabled={start.isPending || dnsBusy}
          data-testid="catalog-import-start"
        >
          {dnsBusy ? <Spinner label="DNS занят" /> : <Icon name="refresh" />}
          {dnsBusy ? "DNS занят" : "Запустить импорт"}
        </button>
      </div>
    </section>
  );
}
