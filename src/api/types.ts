// Short aliases for the generated OpenAPI types. Nothing here is hand-typed:
// every shape comes from src/api/schema.d.ts (npm run gen:api).
import type { components } from "./schema";

type S = components["schemas"];

export type Category = S["CategoryOut"]["code"];
export type Store = S["OfferOut"]["store"];
export type Severity = S["IssueOut"]["severity"];

export type AuthOut = S["AuthOut"];
export type UserOut = S["UserOut"];
export type CategoryOut = S["CategoryOut"];
export type ComponentOut = S["ComponentOut"];
export type ComponentPage = S["ComponentPage"];
export type FacetsOut = S["FacetsOut"];
export type SpecFacet = S["SpecFacet"];
export type OfferOut = S["OfferOut"];
export type ItemIn = S["ItemIn"];
export type BuildItemOut = S["BuildItemOut"];
export type CompatOut = S["CompatOut"];
export type IssueOut = S["IssueOut"];
export type PricingOut = S["PricingOut"];
export type PriceLine = S["PriceLine"];
export type StoreTotal = S["StoreTotal"];
export type EvaluationOut = S["EvaluationOut"];
export type RecommendationIn = S["RecommendationIn"];
export type RecommendationOut = S["RecommendationOut"];
export type RecommendationItem = S["RecommendationItem"];
export type BuildSummary = S["BuildSummary"];
export type BuildOut = S["BuildOut"];
export type SharedBuildOut = S["SharedBuildOut"];
export type ShareOut = S["ShareOut"];
export type StoreStatus = S["StoreStatus"];
export type ParserRunOut = S["ParserRunOut"];
export type ParserRunPage = S["ParserRunPage"];
export type ParserRunDetail = S["ParserRunDetail"];
export type ParserRunReport = S["ParserRunReport"];
export type RunReportItem = S["RunReportItem"];
export type RunStatus = S["ParserRunOut"]["status"];
export type RunTrigger = S["ParserRunOut"]["trigger"];
export type SnapshotOut = S["SnapshotOut"];
export type RuleOut = S["RuleOut"];
export type RuleUpdateIn = S["RuleUpdateIn"];
export type HealthOut = S["HealthOut"];

export type ComponentSort = "price_asc" | "price_desc" | "name";
