// One function per backend endpoint. Request/response shapes come from the
// generated OpenAPI types only.
import { request, requestBlob } from "./client";
import type { components, operations } from "./schema";
import type {
  AuthOut,
  BuildOut,
  BuildSummary,
  Category,
  CategoryOut,
  ComponentOut,
  ComponentPage,
  EvaluationOut,
  FacetsOut,
  HealthOut,
  ItemIn,
  ParserRunDetail,
  ParserRunOut,
  ParserRunPage,
  ParserRunReport,
  RecommendationIn,
  RecommendationOut,
  RuleOut,
  RuleUpdateIn,
  ShareOut,
  SharedBuildOut,
  SnapshotOut,
  Store,
  StoreStatus,
  UserOut,
} from "./types";

type S = components["schemas"];
export type ComponentsQuery = NonNullable<operations["list_components"]["parameters"]["query"]>;
export type FacetsQuery = NonNullable<operations["component_facets"]["parameters"]["query"]>;
export type RunsQuery = NonNullable<operations["list_parser_runs"]["parameters"]["query"]>;

export const api = {
  health: (signal?: AbortSignal) => request<HealthOut>("/health", { signal, auth: false }),

  // auth
  login: (body: S["LoginIn"]) => request<AuthOut>("/auth/login", { method: "POST", body, auth: false }),
  register: (body: S["RegisterIn"]) => request<AuthOut>("/auth/register", { method: "POST", body, auth: false }),
  logout: (body: S["RefreshIn"]) => request<void>("/auth/logout", { method: "POST", body, auth: false }),
  me: (signal?: AbortSignal) => request<UserOut>("/users/me", { signal }),
  deleteAccount: (body: S["DeleteAccountIn"]) => request<void>("/users/me/delete", { method: "POST", body }),

  // catalogue
  categories: (signal?: AbortSignal) => request<CategoryOut[]>("/categories", { signal }),
  components: (query: ComponentsQuery, signal?: AbortSignal) =>
    request<ComponentPage>("/components", { query, signal }),
  /** Filter values with counts; `filters` (the catalogue's current selection) narrows the counts. */
  facets: (category: Category | undefined, signal?: AbortSignal, filters?: Omit<FacetsQuery, "category">) =>
    request<FacetsOut>("/components/facets", { query: { ...filters, category }, signal }),
  component: (id: number, signal?: AbortSignal) => request<ComponentOut>(`/components/${id}`, { signal }),

  // configurator
  evaluate: (items: ItemIn[], signal?: AbortSignal) =>
    request<EvaluationOut>("/configurator/evaluate", { method: "POST", body: { items } satisfies S["ItemsIn"], signal }),
  recommendations: (body: RecommendationIn, signal?: AbortSignal) =>
    request<RecommendationOut>("/recommendations", { method: "POST", body, signal }),

  // builds
  builds: (signal?: AbortSignal) => request<BuildSummary[]>("/builds", { signal }),
  build: (id: number, signal?: AbortSignal) => request<BuildOut>(`/builds/${id}`, { signal }),
  createBuild: (body: S["BuildCreateIn"]) => request<BuildOut>("/builds", { method: "POST", body }),
  updateBuild: (id: number, body: S["BuildUpdateIn"]) => request<BuildOut>(`/builds/${id}`, { method: "PUT", body }),
  deleteBuild: (id: number) => request<void>(`/builds/${id}`, { method: "DELETE" }),
  shareBuild: (id: number, regenerate = false) =>
    request<ShareOut>(`/builds/${id}/share`, { method: "POST", query: { regenerate: regenerate || undefined } }),
  unshareBuild: (id: number) => request<void>(`/builds/${id}/share`, { method: "DELETE" }),
  sharedBuild: (token: string, signal?: AbortSignal) =>
    request<SharedBuildOut>(`/shared/${encodeURIComponent(token)}`, { signal, auth: false }),

  // admin
  parserStatus: (signal?: AbortSignal) => request<StoreStatus[]>("/admin/parsers/status", { signal }),
  runParsers: (store: Store | null) =>
    request<ParserRunOut[]>("/admin/parsers/run", { method: "POST", body: { store } satisfies S["RunRequestIn"] }),
  parserRuns: (query: RunsQuery, signal?: AbortSignal) =>
    request<ParserRunPage>("/admin/parsers/runs", { query, signal }),
  parserRun: (id: number, signal?: AbortSignal) => request<ParserRunDetail>(`/admin/parsers/runs/${id}`, { signal }),
  /** Parts a store update searched for: found (price, product link) or not (search link). */
  parserRunReport: (id: number, signal?: AbortSignal) =>
    request<ParserRunReport>(`/admin/parsers/runs/${id}/report`, { signal }),
  /** Queue an import of new components from DNS into the catalogue (a run with trigger "catalog"). */
  importCatalog: () => request<ParserRunOut>("/admin/catalog/import", { method: "POST" }),
  /** Upload a price list (CSV / YML feed) of one store; answers with the finished run and its problems. */
  importPrices: (store: S["Body_import_prices"]["store"], file: File) => {
    const body = new FormData();
    body.append("store", store);
    body.append("file", file, file.name);
    return request<ParserRunDetail>("/admin/prices/import", { method: "POST", body });
  },
  /** Unexpected store responses saved by the parsers (one per kind of problem), newest first. */
  snapshots: (signal?: AbortSignal) => request<SnapshotOut[]>("/admin/parsers/snapshots", { signal }),
  /** The saved page as the store sent it (an HTML file). */
  snapshotHtml: (id: string) => requestBlob(`/admin/parsers/snapshots/${encodeURIComponent(id)}/html`),
  deleteSnapshot: (id: string) =>
    request<void>(`/admin/parsers/snapshots/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Delete every saved unexpected response. */
  clearSnapshots: () => request<S["ClearedOut"]>("/admin/parsers/snapshots", { method: "DELETE" }),
  /** Forget the search journal: the next runs search every part again (prices are kept). */
  clearSearchJournal: () => request<S["ClearedOut"]>("/admin/parsers/searches", { method: "DELETE" }),
  rules: (signal?: AbortSignal) => request<RuleOut[]>("/admin/rules", { signal }),
  updateRule: (code: string, body: RuleUpdateIn) =>
    request<RuleOut>(`/admin/rules/${encodeURIComponent(code)}`, { method: "PATCH", body }),
};
