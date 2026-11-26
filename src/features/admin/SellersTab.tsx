import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { errorMessage } from "../../api/client";
import { api } from "../../api/endpoints";
import type { TrustedSellerOut } from "../../api/types";
import { formatDate } from "../../lib/format";
import { Icon } from "../../ui/Icon";
import { EmptyState, ErrorState, SkeletonRows } from "../../ui/States";
import { showToast } from "../../ui/toast";

export function SellersTab() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const sellers = useQuery({ queryKey: ["admin", "sellers"], queryFn: ({ signal }) => api.trustedSellers(signal) });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "sellers"] });

  const add = useMutation({
    mutationFn: (sellerName: string) => api.addTrustedSeller({ name: sellerName }),
    onSuccess: (seller) => {
      setName("");
      showToast(`Продавец «${seller.name}» добавлен`, "ok");
      refresh();
    },
    onError: (error) => showToast(errorMessage(error), "error"),
  });
  const remove = useMutation({
    mutationFn: (seller: TrustedSellerOut) => api.removeTrustedSeller(seller.id),
    onSuccess: (_, seller) => {
      showToast(`Продавец «${seller.name}» удалён из списка`, "ok");
      refresh();
    },
    onError: (error) => showToast(errorMessage(error), "error"),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = name.trim();
    if (value) add.mutate(value);
  }

  return (
    <section aria-labelledby="sellers-title" className="adm-sellers">
      <div>
        <h2 id="sellers-title">Доверенные продавцы Ozon</h2>
        <p className="muted">
          На Ozon один товар продают разные продавцы. В сравнение цен попадают только предложения продавцов из этого
          списка.
        </p>
      </div>
      <form className="row" onSubmit={submit}>
        <label htmlFor="seller-name" className="sr-only">
          Название продавца
        </label>
        <input
          id="seller-name"
          className="input"
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
          placeholder="Название продавца, как на Ozon"
          data-testid="seller-name"
        />
        <button type="submit" className="btn btn-primary" disabled={!name.trim() || add.isPending} data-testid="seller-add">
          <Icon name="plus" />
          Добавить продавца
        </button>
      </form>

      {sellers.isLoading ? (
        <SkeletonRows rows={4} height={36} />
      ) : sellers.isError || !sellers.data ? (
        <div className="panel">
          <ErrorState error={sellers.error ?? undefined} onRetry={() => void sellers.refetch()} />
        </div>
      ) : sellers.data.length === 0 ? (
        <div className="panel">
          <EmptyState title="Список пуст" compact>
            <p>Пока в списке никого нет, предложения с Ozon в сравнение цен не попадают.</p>
          </EmptyState>
        </div>
      ) : (
        <div className="panel" style={{ overflow: "hidden" }}>
          <table className="table" data-testid="admin-sellers">
            <thead>
              <tr>
                <th scope="col">Продавец</th>
                <th scope="col">Добавлен</th>
                <th scope="col">
                  <span className="sr-only">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sellers.data.map((seller) => (
                <tr key={seller.id}>
                  <td>
                    <strong>{seller.name}</strong>
                  </td>
                  <td>{formatDate(seller.created_at)}</td>
                  <td className="num">
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => remove.mutate(seller)}
                      disabled={remove.isPending}
                      aria-label={`Удалить продавца «${seller.name}»`}
                    >
                      <Icon name="trash" size={14} />
                      Удалить
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
