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

function extractTableBody(schemaSql, tableName) {
  const escaped = tableName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?"public"\\."${escaped}"\\s*\\(([\\s\\S]*?)\\n\\);`,
    "i"
  );
  const m = schemaSql.match(re);
  return m ? m[1] : null;
}

function extractAlterAddedColumns(migrationSql) {
  const added = [];
  const alterBlockRe =
    /ALTER\s+TABLE\s+(?:ONLY\s+)?"public"\."([a-z0-9_]+)"([\s\S]*?);/gi;
  for (const m of migrationSql.matchAll(alterBlockRe)) {
    const table = m[1];
    const body = m[2];
    for (const colMatch of body.matchAll(
      /ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"([a-z0-9_]+)"/gi
    )) {
      added.push({ table, column: colMatch[1] });
    }
  }
  return added;
}

test("db-schema/schema.sql maintains full parity with migrations 002-004 (tables, columns, functions, triggers, and security policies)", () => {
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

  // 1. All tables created in migrations exist in schema.sql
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

  // 2. All columns added via ALTER TABLE ... ADD COLUMN appear in the target CREATE TABLE definition
  const addedColumns = extractAlterAddedColumns(migrationSql);
  assert.ok(addedColumns.length >= 15, "Expected >= 15 ALTER TABLE ADD COLUMN entries across migrations");
  const missingColumns = [];
  for (const { table, column } of addedColumns) {
    const body = extractTableBody(schemaSql, table);
    if (!body || !body.includes(`"${column}"`)) {
      missingColumns.push(`${table}.${column}`);
    }
  }
  assert.deepEqual(
    missingColumns,
    [],
    `schema.sql is missing migration columns: ${missingColumns.join(", ")}`
  );

  // 3. All functions created in migrations exist in schema.sql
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

  // 4. All triggers created in migrations are actually bound via CREATE [OR REPLACE] TRIGGER in schema.sql
  const migrationTriggers = extractMatches(
    migrationSql,
    /CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\s+"([a-z0-9_]+)"/gi
  );
  const schemaTriggers = extractMatches(
    schemaSql,
    /CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\s+"([a-z0-9_]+)"/gi
  );
  assert.ok(migrationTriggers.size >= 2, "Expected security triggers from migration 004");
  const missingTriggers = [...migrationTriggers].filter(
    (trg) => !schemaTriggers.has(trg)
  );
  assert.deepEqual(
    missingTriggers,
    [],
    `schema.sql is missing migration triggers: ${missingTriggers.join(", ")}`
  );

  // 5. Security policy & grant hardening from migration 004:
  //    required policies present, dropped insecure policies absent.
  const schemaPolicies = extractMatches(
    schemaSql,
    /CREATE\s+POLICY\s+"([^"]+)"/gi
  );
  for (const requiredPolicy of [
    "USER_ROLES_SELF_UPDATE_PROFILE",
    "USER_ROLES_SELF_SELECT_BY_ID",
  ]) {
    assert.ok(
      schemaPolicies.has(requiredPolicy),
      `schema.sql is missing hardened policy: ${requiredPolicy}`
    );
  }
  for (const forbiddenPolicy of [
    "USER_ROLES_SELF_UPDATE",
    "REPORTS_PUBLIC_ANON_SELECT",
  ]) {
    assert.ok(
      !schemaPolicies.has(forbiddenPolicy),
      `schema.sql must not recreate dropped insecure policy: ${forbiddenPolicy}`
    );
  }

  for (const requiredGrant of [
    'REVOKE ALL ON TABLE "public"."user_roles" FROM "authenticated"',
    'GRANT UPDATE ("name", "organization") ON TABLE "public"."user_roles" TO "authenticated"',
  ]) {
    assert.ok(
      schemaSql.includes(requiredGrant),
      `schema.sql is missing privilege guard: ${requiredGrant}`
    );
  }
});
