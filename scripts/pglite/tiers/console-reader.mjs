import { db, miss } from "../harness.mjs";

// ─── Functional: no console read role (20261214200518, #7943) ────────────────
//
// Paul, 2026-12-14: no console login reads the app's databases. The role
// `console_reader` (20261212003802) and its schema of statistics functions
// (20261213234541) were dropped. This holds them gone, so a later migration
// that grants to the role, or makes it again, fails here first.
console.log("\n=== Functional: no console read role (20261214200518) ===");
{
  const role = await db.query("select count(*)::int as n from pg_roles where rolname = 'console_reader'");
  const schema = await db.query("select count(*)::int as n from pg_namespace where nspname = 'console_reader'");
  const checks = [
    ["the console_reader role is gone", role.rows[0].n === 0],
    ["the console_reader schema and its functions are gone", schema.rows[0].n === 0],
  ];
  for (const [name, ok] of checks) {
    if (ok) {
      console.log(`OK    ${name}`);
    } else {
      miss();
      console.log(`MISS  ${name}`);
    }
  }
}
