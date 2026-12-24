import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, miss, REPO_ROOT } from "../harness.mjs";

console.log("\n=== Functional: the emails a member shares (#8944) ===");
{
  // The unit suite mocks the repository, so this is the CI-run proof of what
  // only the database holds: the ceilings, the try count, that a match and
  // nothing else adds to `users.contact_emails`, that only one of those can be
  // preferred, and that deleting the account clears them and the codes.
  const U1 = "a8922000-0000-4000-8000-0000000000a1";
  const U2 = "a8922000-0000-4000-8000-0000000000a2";
  const U3 = "a8922000-0000-4000-8000-0000000000a3";
  const U4 = "a8922000-0000-4000-8000-0000000000a4";
  const CHAPTER = "a8922000-0000-4000-8000-0000000000c1";
  const ALUMNI = "a8922000-0000-4000-8000-0000000000d1";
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
        `select start_contact_email_code($1, $2, 'salt', $3, $4, $5, 3600, $6, $7, $8, $9) as r`,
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
  const confirm = async (user, id, hash, max = 2, most = 2) =>
    (
      await one(`select confirm_contact_email_code($1, $2, $3, $4, $5) as r`, [
        user,
        id,
        hash,
        max,
        most,
      ])
    ).r;
  const stored = async (user) => {
    const row = await one(
      `select contact_email as preferred, contact_emails as added from users where id = $1`,
      [user],
    );
    return `${row.preferred} [${row.added}]`;
  };
  const NONE = "null []";
  const change = async (fn, user, email) =>
    (await db.query(`select * from ${fn}($1, $2)`, [user, email])).rows.length;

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
      first.ok === true && unconfirmed === NONE && other.reason === "no_code",
      { first, unconfirmed, other },
    );
    check(
      "the last wrong try closes the code, even to the right digits",
      wrong.reason === "wrong_code" &&
        spent.reason === "too_many_attempts" &&
        afterSpent.reason === "too_many_attempts" &&
        (await stored(U1)) === NONE,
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
      "the right code adds the address in lower case, once, and prefers nothing",
      matched.ok === true &&
        matched.contact_email === null &&
        String(matched.contact_emails) === "later@example.test" &&
        (await stored(U1)) === "null [later@example.test]" &&
        again.reason === "no_code",
      { matched, again },
    );

    // One transaction is one moment, so the spent code's own wait is put behind.
    await db.query(
      `update contact_email_codes set created_at = now() - interval '2 minutes' where id = $1`,
      [first.id],
    );
    const next = await start(U1, "next@example.test", "h", { wait: 60 });
    check("a code that was used starts no wait", next.ok === true, { next });
    await db.query(`delete from contact_email_codes where id = $1`, [next.id]);

    const late = await start(U2, "late@example.test", "h", { ttl: 0 });
    const expired = await confirm(U2, late.id, "h");
    check(
      "an expired code stores nothing",
      expired.reason === "expired" && (await stored(U2)) === NONE,
      { expired },
    );

    const two = await start(U1, "two@example.test", "h4");
    await confirm(U1, two.id, "h4");
    const over = await start(U1, "over@example.test", "h5");
    const full = await confirm(U1, over.id, "h5");
    check(
      "an account at its most takes no more",
      full.reason === "limit" &&
        (await stored(U1)) === "null [later@example.test,two@example.test]",
      { full, stored: await stored(U1) },
    );

    // How the API proves an address without adding it (alumni-email.service.ts).
    const guessed = await confirm(U1, over.id, "wrong", 2, 0);
    const proved = await confirm(U1, over.id, "h5", 2, 0);
    check(
      "with no room at all, only the right code answers limit",
      guessed.reason === "wrong_code" && proved.reason === "limit",
      { guessed, proved },
    );

    const notTheirs = await change(
      "prefer_contact_email",
      U1,
      "someone@example.test",
    );
    const picked = await change(
      "prefer_contact_email",
      U1,
      "later@example.test",
    );
    const afterPick = await stored(U1);
    await change("remove_contact_email", U1, "later@example.test");
    const afterRemove = await stored(U1);
    await change("prefer_contact_email", U1, "two@example.test");
    await change("prefer_contact_email", U1, null);
    check(
      "only an added address can be preferred, and removing it or picking the sign-in email clears the choice",
      notTheirs === 0 &&
        picked === 1 &&
        afterPick ===
          "later@example.test [later@example.test,two@example.test]" &&
        afterRemove === "null [two@example.test]" &&
        (await stored(U1)) === "null [two@example.test]",
      { notTheirs, picked, afterPick, afterRemove },
    );

    await change("prefer_contact_email", U1, "two@example.test");
    const open = await start(U1, "third@example.test", "h3");
    await db.query(`select anonymize_user($1)`, [U1]);
    const codes = (
      await one(
        `select count(*)::int as n from contact_email_codes where user_id = $1`,
        [U1],
      )
    ).n;
    const afterDelete = await confirm(U1, open.id, "h3");
    check(
      "deleting the account clears the addresses, the choice and the codes",
      (await stored(U1)) === NONE && codes === 0 && afterDelete.ok === false,
      { codes, afterDelete },
    );

    // The one-time move ran on an empty table during replay, so run it again
    // over an alumnus and an active member who each gave an address for later.
    const move = readFileSync(
      join(REPO_ROOT, "supabase/migrations/20261224022932_contact_emails.sql"),
      "utf8",
    ).match(/^update public\.users u$[\s\S]*?;$/m)[0];
    await db.exec(`
      insert into chapters (id, name, university) values
        ('${CHAPTER}', 'Move', 'Move U');
      insert into roles (id, chapter_id, name, system_key) values
        ('${ALUMNI}', '${CHAPTER}', 'Alumni', 'ALUMNI')
        on conflict do nothing;
      insert into users (id, supabase_auth_id, email, display_name, alumni_email) values
        ('${U3}', gen_random_uuid(), 'a8922c@example.test', 'Alum Three', 'three@example.test'),
        ('${U4}', gen_random_uuid(), 'a8922d@example.test', 'Active Four', 'four@example.test');
      insert into members (user_id, chapter_id, role_ids)
        select '${U3}', '${CHAPTER}', array[id::text] from roles
         where chapter_id = '${CHAPTER}' and system_key = 'ALUMNI';
      insert into members (user_id, chapter_id, role_ids) values
        ('${U4}', '${CHAPTER}', '{}');
    `);
    await db.exec(move);
    const left = async (user) =>
      (await one(`select alumni_email as a from users where id = $1`, [user]))
        .a;
    check(
      "an alumnus's email for after graduation becomes their preferred one, and an active member's stays unseen",
      (await stored(U3)) === "three@example.test [three@example.test]" &&
        (await left(U3)) === null &&
        (await stored(U4)) === NONE &&
        (await left(U4)) === "four@example.test",
      { alumnus: await stored(U3), active: await stored(U4) },
    );

    const grants = await one(`
      select bool_or(has_function_privilege(r, f, 'execute')) as run,
             bool_or(has_table_privilege(r, 'contact_email_codes', 'select')) as read,
             (select relrowsecurity from pg_class where relname = 'contact_email_codes') as rls
        from unnest(array['anon', 'authenticated']) r
        cross join unnest(array[
          'start_contact_email_code(uuid, text, text, text, text, integer, integer, integer, integer, integer, integer)',
          'confirm_contact_email_code(uuid, uuid, text, integer, integer)',
          'remove_contact_email(uuid, text)',
          'prefer_contact_email(uuid, text)']) f`);
    check(
      "only the service role reaches the codes",
      grants.run === false && grants.read === false && grants.rls === true,
      grants,
    );
  } catch (e) {
    check("contact email scenario ran", false, String(e?.message ?? e));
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
