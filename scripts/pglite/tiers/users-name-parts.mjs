import { db, miss } from "../harness.mjs";

// ─── Functional: first and last name beside display_name (2026-12-07) ───────
//
// `users_keep_name_parts` splits display_name into first_name and last_name
// for every writer that sets the name alone, and leaves a write that sets the
// parts itself as it is. Rolled back, so the schema stays untouched.

console.log(
  "\n=== Functional: first and last name (users_keep_name_parts) ===",
);
{
  const U = "5a5a5a5a-5a5a-5a5a-5a5a-5a5a5a5a5a5a";
  const read = async () =>
    (
      await db.query(
        `select first_name, last_name, display_name from users where id = $1`,
        [U],
      )
    ).rows[0];
  const expect = (label, got, first, last) => {
    if (got?.first_name === first && got?.last_name === last) {
      console.log(`OK    ${label}`);
    } else {
      console.log(`MISS  ${label}: got ${JSON.stringify(got)}`);
      miss();
    }
  };
  try {
    await db.exec("begin");
    await db.query(
      `insert into users (id, supabase_auth_id, email, display_name)
         values ($1, gen_random_uuid(), 'parts@example.com', 'Jordan  Lee Ellis')`,
      [U],
    );
    expect(
      "insert splits on the last word",
      await read(),
      "Jordan Lee",
      "Ellis",
    );

    await db.query(
      `update users set display_name = 'Sam Whitlock' where id = $1`,
      [U],
    );
    expect("a name-only write re-splits", await read(), "Sam", "Whitlock");

    await db.query(
      `update users set first_name = 'Martin', last_name = 'Van Buren',
              display_name = 'Martin Van Buren' where id = $1`,
      [U],
    );
    expect(
      "a write that sets the parts keeps them",
      await read(),
      "Martin",
      "Van Buren",
    );

    await db.query(`update users set bio = 'x' where id = $1`, [U]);
    expect(
      "an unrelated write leaves them",
      await read(),
      "Martin",
      "Van Buren",
    );

    await db.query(`update users set display_name = 'Cher' where id = $1`, [U]);
    expect("one word is a first name only", await read(), "Cher", null);

    await db.query(
      `update users set deleted_at = now(), display_name = 'Deleted User' where id = $1`,
      [U],
    );
    expect("a deleted account holds neither", await read(), null, null);
  } catch (error) {
    console.log(`MISS  users_keep_name_parts tier threw: ${error.message}`);
    miss();
  } finally {
    await db.exec("rollback");
  }
}
