import { db, miss } from "../harness.mjs";

// ─── Functional: reorder_roles (20261130200544, #4596) ──────────────────────
//
// `PUT /v1/roles/order` calls the function with the orders to write and the
// whole list as the API read it (each role's id, order, tier and
// self-assignable flag). It checks:
//
//   - the named roles take their new orders in one call, and nothing else
//     moves;
//   - a role named twice, without an order, or not in the list is refused;
//   - a list role another officer reordered, moved to another tier or
//     deleted since the read is refused, so a stale move is never written
//     over a newer one (the self-assignable flag is compared the same way; a
//     tiered role can't carry it, `roles_self_assignable_safe`);
//   - another chapter's role is refused, and its roles are untouched;
//   - members can't call it; only the service role can.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: reorder_roles (20261130200544) ===");
{
  const A = "a4596000-0000-4000-8000-00000000000a";
  const B = "b4596000-0000-4000-8000-00000000000b";
  const TIER = "a4596000-0000-4000-8000-0000000000b1";
  const OTHER_TIER = "a4596000-0000-4000-8000-0000000000b2";
  const R = {
    alpha: "a4596000-0000-4000-8000-0000000000c1",
    bravo: "a4596000-0000-4000-8000-0000000000c2",
    charlie: "a4596000-0000-4000-8000-0000000000c3",
    elsewhere: "b4596000-0000-4000-8000-0000000000c1",
  };
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const orders = async (chapter) =>
    Object.fromEntries(
      (
        await rows(
          `select name, display_order from roles where chapter_id = $1`,
          [chapter],
        )
      ).map((r) => [r.name, r.display_order]),
    );
  // The list as the API reads it right now.
  const snapshot = async () =>
    rows(
      `select id::text, display_order, tier_id::text, self_assignable
         from roles where chapter_id = $1 and tier_id = $2 order by display_order`,
      [A, TIER],
    );
  const call = (writes, list, chapter = A) =>
    db.query(
      `select id from reorder_roles($1::uuid, $2::uuid[], $3::int[],
         $4::uuid[], $5::int[], $6::uuid[], $7::boolean[])`,
      [
        chapter,
        writes.map((w) => w.id),
        writes.map((w) => w.display_order),
        list.map((r) => r.id),
        list.map((r) => r.display_order),
        list.map((r) => r.tier_id),
        list.map((r) => r.self_assignable),
      ],
    );
  const refused = async (run) => {
    await db.exec("savepoint expect_refusal");
    try {
      await run();
      await db.exec("release savepoint expect_refusal");
      return { refused: false };
    } catch (e) {
      await db.exec("rollback to savepoint expect_refusal");
      return { refused: true, code: e?.code };
    }
  };

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values
        ('${A}', 'A', 'U'), ('${B}', 'B', 'U');
      insert into role_tiers (id, chapter_id, position, name, permissions) values
        ('${TIER}', '${A}', 1, 'Board', '{members:view}'),
        ('${OTHER_TIER}', '${A}', 2, 'Chairs', '{members:view}');
      insert into roles (id, chapter_id, name, is_system, display_order, permissions, tier_id) values
        ('${R.alpha}', '${A}', 'Alpha', false, 1, '{members:view}', '${TIER}'),
        ('${R.bravo}', '${A}', 'Bravo', false, 2, '{members:view}', '${TIER}'),
        ('${R.charlie}', '${A}', 'Charlie', false, 3, '{members:view}', '${TIER}'),
        ('${R.elsewhere}', '${B}', 'Elsewhere', false, 1, '{members:view}', null);
    `);

    // Charlie up one: Charlie 2, Bravo 3.
    await call(
      [
        { id: R.charlie, display_order: 2 },
        { id: R.bravo, display_order: 3 },
      ],
      await snapshot(),
    );
    const after = await orders(A);
    check(
      "the named roles take their new orders in one call, and nothing else moves",
      after.Alpha === 1 && after.Charlie === 2 && after.Bravo === 3,
      after,
    );

    const list = await snapshot();
    const twice = await refused(() =>
      call(
        [
          { id: R.alpha, display_order: 2 },
          { id: R.alpha, display_order: 3 },
        ],
        list,
      ),
    );
    const noOrder = await refused(() =>
      call([{ id: R.alpha, display_order: null }], list),
    );
    const notListed = await refused(() =>
      call(
        [{ id: R.alpha, display_order: 5 }],
        list.filter((r) => r.id !== R.alpha),
      ),
    );
    check(
      "a role named twice, without an order, or not in the list is refused as check_violation",
      [twice, noOrder, notListed].every((r) => r.refused && r.code === "23514"),
      { twice, noOrder, notListed },
    );

    // Another officer acts between the API's read (`list`) and the write.
    const stale = async (change) => {
      await db.exec("savepoint other_officer");
      await db.query(change);
      const result = await refused(() =>
        call(
          [
            { id: R.alpha, display_order: 2 },
            { id: R.charlie, display_order: 1 },
          ],
          list,
        ),
      );
      await db.exec("rollback to savepoint other_officer");
      return result;
    };
    const reordered = await stale(
      `update roles set display_order = 9 where id = '${R.bravo}'`,
    );
    const retiered = await stale(
      `update roles set tier_id = '${OTHER_TIER}' where id = '${R.bravo}'`,
    );
    const deleted = await stale(`delete from roles where id = '${R.bravo}'`);
    check(
      "a list role reordered, moved to another tier or deleted since the read is refused",
      [reordered, retiered, deleted].every(
        (r) => r.refused && r.code === "23514",
      ),
      { reordered, retiered, deleted },
    );

    const foreign = await refused(() =>
      call(
        [{ id: R.elsewhere, display_order: 5 }],
        [
          {
            id: R.elsewhere,
            display_order: 1,
            tier_id: null,
            self_assignable: false,
          },
        ],
      ),
    );
    check(
      "another chapter's role is refused, and its roles are untouched",
      foreign.refused &&
        foreign.code === "23514" &&
        (await orders(B)).Elsewhere === 1,
      foreign,
    );

    const grants = (
      await rows(
        `select
           has_function_privilege('authenticated', p.oid, 'execute') as member,
           has_function_privilege('anon', p.oid, 'execute') as anon
         from pg_proc p where p.proname = 'reorder_roles'`,
      )
    )[0];
    check(
      "members and anonymous callers can't call it",
      grants && grants.member === false && grants.anon === false,
      grants,
    );
  } catch (e) {
    check("the tier ran to the end", false, {
      error: String(e?.message ?? e).split("\n")[0],
    });
  } finally {
    await db.exec("rollback");
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail).slice(0, 600)}`,
      );
    }
  }
}
