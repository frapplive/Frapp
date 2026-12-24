import { db, miss } from "../harness.mjs";

console.log("\n=== Functional: an email for after graduation (#8922) ===");
{
  // The unit suite mocks the repository, so this is the CI-run proof of what
  // only the database holds: the ceilings, the try count, that a match and
  // nothing else writes `users.alumni_email`, and that deleting the account
  // clears it and the codes.
  const U1 = "a8922000-0000-4000-8000-0000000000a1";
  const U2 = "a8922000-0000-4000-8000-0000000000a2";
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  const start = async (user, email, hash, over = {}) => {
    const o = {
      ip: "ip",
      perAddress: 2,
      perIp: 20,
      perAccount: 10,
      wait: 0,
      ttl: 600,
      ...over,
    };
    return (
      await one(
        `select start_alumni_email_code($1, $2, 'salt', $3, $4, $5, 3600, $6, $7, $8, $9) as r`,
        [
          user,
          email,
          hash,
          o.ip,
          o.ttl,
          o.perAddress,
          o.perIp,
          o.perAccount,
          o.wait,
        ],
      )
    ).r;
  };
  const confirm = async (user, id, hash, max = 2) =>
    (
      await one(`select confirm_alumni_email_code($1, $2, $3, $4) as r`, [
        user,
        id,
        hash,
        max,
      ])
    ).r;
  const stored = async (user) =>
    (await one(`select alumni_email from users where id = $1`, [user]))
      .alumni_email;

  try {
    await db.exec(`
      begin;
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${U1}', gen_random_uuid(), 'a8922@example.test', 'Alum One'),
        ('${U2}', gen_random_uuid(), 'a8922b@example.test', 'Alum Two');
    `);

    const first = await start(U1, " Later@Example.test ", "h1");
    const unconfirmed = await stored(U1);
    const other = await confirm(U2, first.id, "h1");
    const wrong = await confirm(U1, first.id, "nope");
    const spent = await confirm(U1, first.id, "nope");
    const afterSpent = await confirm(U1, first.id, "h1");
    check(
      "asking for a code stores nothing on the account, and another account can't use it",
      first.ok === true && unconfirmed === null && other.reason === "no_code",
      { first, unconfirmed, other },
    );
    check(
      "the last wrong try closes the code, even to the right digits",
      wrong.reason === "wrong_code" &&
        spent.reason === "too_many_attempts" &&
        afterSpent.reason === "too_many_attempts" &&
        (await stored(U1)) === null,
      { wrong, spent, afterSpent },
    );

    const second = await start(U1, "later@example.test", "h2");
    const cooled = await start(U1, "other@example.test", "h", { wait: 60 });
    // A `+tag` is the same mailbox, so it can't dodge the address's ceiling.
    const address = await start(U2, "later+tag@example.test", "h");
    const ip = await start(U2, "x@example.test", "h", { perIp: 2 });
    const account = await start(U1, "x@example.test", "h", { perAccount: 2 });
    check(
      "the wait and each ceiling refuse, and say when to try again",
      cooled.reason === "cooldown" &&
        address.reason === "address_limit" &&
        ip.reason === "ip_limit" &&
        account.reason === "account_limit" &&
        [cooled, address, ip, account].every((r) => r.retry_after_seconds > 0),
      { cooled, address, ip, account },
    );

    const matched = await confirm(U1, second.id, "h2");
    const again = await confirm(U1, second.id, "h2");
    check(
      "the right code stores the address in lower case, once",
      matched.ok === true &&
        matched.email === "later@example.test" &&
        (await stored(U1)) === "later@example.test" &&
        again.reason === "no_code",
      { matched, again },
    );

    const late = await start(U2, "late@example.test", "h", { ttl: 0 });
    const expired = await confirm(U2, late.id, "h");
    check(
      "an expired code stores nothing",
      expired.reason === "expired" && (await stored(U2)) === null,
      { expired },
    );

    const open = await start(U1, "third@example.test", "h3");
    await db.query(`select anonymize_user($1)`, [U1]);
    const codes = (
      await one(
        `select count(*)::int as n from alumni_email_codes where user_id = $1`,
        [U1],
      )
    ).n;
    const afterDelete = await confirm(U1, open.id, "h3");
    check(
      "deleting the account clears the address and its codes",
      (await stored(U1)) === null && codes === 0 && afterDelete.ok === false,
      { codes, afterDelete },
    );

    const grants = await one(`
      select bool_or(has_function_privilege(r, f, 'execute')) as run,
             bool_or(has_table_privilege(r, 'alumni_email_codes', 'select')) as read,
             (select relrowsecurity from pg_class where relname = 'alumni_email_codes') as rls
        from unnest(array['anon', 'authenticated']) r
        cross join unnest(array[
          'start_alumni_email_code(uuid, text, text, text, text, integer, integer, integer, integer, integer, integer)',
          'confirm_alumni_email_code(uuid, uuid, text, integer)']) f`);
    check(
      "only the service role reaches the codes",
      grants.run === false && grants.read === false && grants.rls === true,
      grants,
    );
  } catch (e) {
    check("alumni email scenario ran", false, String(e?.message ?? e));
  } finally {
    await db.exec("rollback");
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(`MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail)}`);
    }
  }
}
