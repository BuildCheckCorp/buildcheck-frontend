// Generates src/api/schema.d.ts from the backend OpenAPI schema.
// The schema path defaults to the sibling infra repo and can be overridden
// with the OPENAPI_SCHEMA environment variable (file path or URL).
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = process.env.OPENAPI_SCHEMA || "../buildcheck-infra/docs/openapi.json";
const cli = resolve(root, "node_modules/openapi-typescript/bin/cli.js");

const result = spawnSync(process.execPath, [cli, source, "-o", "src/api/schema.d.ts"], {
  cwd: root,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
