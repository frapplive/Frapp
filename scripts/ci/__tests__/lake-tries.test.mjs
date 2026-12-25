import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

import { MEMBER_CAUSED_ERROR_CODES } from "../../../packages/observability/src/api-error-codes.ts";

// CI runs this with no packages installed, and this one file is all that the role preview takes from ours.
const readMethods = new URL("../../../packages/validation/src/read-methods.ts", import.meta.url).href;
registerHooks({ resolve: (name, context, next) => next(name === "@repo/validation" ? readMethods : name, context) });
const { isPreviewBlockedWrite } = await import("../../../packages/hooks/src/role-preview.ts");

// The lists in lake/tries.sql, against the code they are about. What the SQL makes of them is
// tested by lake/check/tries.sql, which only BigQuery can run.
const read = (file) => readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
const sql = read("lake/tries.sql").replace(/ *--.*/g, "");

/** The words in quotes between the brackets that `before` opens. */
const listAfter = (before) => {
  const [, list] = sql.split(before);
  assert.ok(list, `tries.sql has no "${before}"`);
  return [...list.slice(0, list.search(/[)\]]/)).matchAll(/'([^']+)'/g)].map(([, word]) => word);
};

const writes = Object.entries(JSON.parse(read("apps/api/openapi.json")).paths).flatMap(([route, methods]) =>
  Object.keys(methods)
    .map((method) => `${method.toUpperCase()} ${route}`)
    .filter((name) => /^(POST|PUT|PATCH|DELETE) /.test(name)),
);

test("a refusal that isn't counted is one the API gives for something a member did", () => {
  const codes = listAfter("OR code IN (");
  assert.ok(codes.length > 0);
  // A form's own refusals are written beside its words.
  const forms = ["contact-email", "school-verification", "interest-form"].map((form) => read(`packages/validation/src/${form}.ts`)).join();
  assert.deepEqual(codes.filter((code) => !MEMBER_CAUSED_ERROR_CODES.includes(code) && !forms.includes(`"${code}"`)), []);
});

test("both ways to add a file, which are one thing here, are routes", () => {
  const ways = [...sql.matchAll(/'(POST \/v1\/documents\/[^']+)'/g)].map(([, name]) => name);
  assert.equal(new Set(ways).size, 2);
  assert.deepEqual(ways.filter((name) => !writes.includes(name)), []);
});

test("what the apps send by themselves is a route, and has every one the role preview lets through", () => {
  const own = listAfter("by_themselves ARRAY<STRING> DEFAULT [");
  assert.deepEqual(own.filter((name) => !writes.includes(name)), []);
  const letThrough = writes.filter((name) => !isPreviewBlockedWrite(...name.split(" ")));
  assert.ok(letThrough.length > 5);
  // Two leave no row: they carry the others.
  const carriers = ["POST /v1/analytics/events", "POST /v1/rows"];
  assert.deepEqual(letThrough.filter((name) => ![...own, ...carriers].includes(name)), []);
});

test("what tries.sql knows by its name in the API's code still has that name", () => {
  for (const [name, file, said] of [
    ["'SupabaseAuthGuard.'", "interface/guards/supabase-auth.guard.ts", "class SupabaseAuthGuard "],
    ["'CustomThrottlerGuard.'", "interface/guards/custom-throttler.guard.ts", "class CustomThrottlerGuard "],
    ["'ai-run-execute'", "application/workers/ai-run-worker.service.ts", "site: 'ai-run-execute'"],
  ]) {
    assert.ok(sql.includes(name), `tries.sql has no ${name}`);
    assert.ok(read(`apps/api/src/${file}`).includes(said), `${file} has no ${said}`);
  }
});

test("the AI runs are the kinds that somebody asks for, and none that a timer starts", () => {
  const services = "apps/api/src/application/services";
  const kinds = readdirSync(new URL(`../../../${services}`, import.meta.url), { recursive: true })
    .filter((file) => /(?<!\.spec)\.ts$/.test(file))
    .map((file) => read(`${services}/${file}`))
    .flatMap((code) => [...code.matchAll(/_RUN_KIND = '(\w+)'/g)].map(([, kind]) => [`ai-run-${kind.replaceAll("_", "-")}`, !code.includes("requestedBy: null")]));
  assert.ok(kinds.some(([, asked]) => !asked));
  assert.deepEqual(listAfter("OR name IN (").sort(), kinds.filter(([, asked]) => asked).map(([name]) => name).sort());
});

test("every write that gets 90 seconds is never called slow", () => {
  const patient = [...read("packages/api-sdk/src/client.ts").matchAll(/"(\w+ \/v1\/[^"]+)": REQUEST_TIMEOUT_MS\.model/g)].map(([, name]) => name);
  assert.ok(patient.length > 0);
  const given = new RegExp(sql.match(/NOT REGEXP_CONTAINS\(name, r'([^']+)'\)/)[1]);
  assert.deepEqual(patient.filter((name) => !given.test(name)), []);
});

test("only the last days are read from the lake, because Google bills for each", () => {
  const reads = sql.match(/FROM lake\.events\s+WHERE [^\n]+/g);
  assert.equal(reads.length, sql.match(/\blake\.events\b/g).length);
  assert.deepEqual(reads.filter((read) => !/WHERE arrived_on >= first_day$/.test(read)), []);
});
