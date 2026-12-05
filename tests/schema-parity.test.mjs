import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function extractMatches(sql, regex) {
  return new Set(Array.from(sql.matchAll(regex), (m) => m[1]));
}

test("db-schema/schema.sql contains all tables and functions introduced by migrations 002-004", () => {
  const schemaSql = fs.readFileSync(
    path.join(REPO_ROOT, "db-schema", "schema.sql"),
    "utf8"
  );
  const migrationsDir = path.join(REPO_ROOT, "db-schema", "migrations");
  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const migrationSql = migrationFiles
    .map((f) => fs.readFileSync(path.join(migrationsDir, f), "utf8"))
    .join("\n");

  const migrationFunctions = extractMatches(
    migrationSql,
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+"public"\."([a-z0-9_]+)"/gi
  );
  const schemaFunctions = extractMatches(
    schemaSql,
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+"public"\."([a-z0-9_]+)"/gi
  );

  const missingFunctions = [...migrationFunctions].filter(
    (fn) => !schemaFunctions.has(fn)
  );
  assert.deepEqual(
    missingFunctions,
    [],
    `schema.sql is missing migration functions: ${missingFunctions.join(", ")}`
  );

  const migrationTables = extractMatches(
    migrationSql,
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"public"\."([a-z0-9_]+)"/gi
  );
  const schemaTables = extractMatches(
    schemaSql,
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"public"\."([a-z0-9_]+)"/gi
  );

  const missingTables = [...migrationTables].filter(
    (tbl) => !schemaTables.has(tbl)
  );
  assert.deepEqual(
    missingTables,
    [],
    `schema.sql is missing migration tables: ${missingTables.join(", ")}`
  );

  // Critical security hardening invariants from migration 004
  for (const requiredGuard of [
    'REVOKE ALL ON TABLE "public"."user_roles" FROM "authenticated"',
    'GRANT UPDATE ("name", "organization") ON TABLE "public"."user_roles" TO "authenticated"',
    "protect_user_roles_privileged_columns",
    "protect_user_usage_billing_columns",
    "get_shared_report_by_slug",
  ]) {
    assert.ok(
      schemaSql.includes(requiredGuard),
      `schema.sql is missing security hardening guard: ${requiredGuard}`
    );
  }
});
