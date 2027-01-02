import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: what makes a chapter's Drive access due, and who proves an address (#6598) ===",
);
{
  // The unit suite mocks the repository, so this is the CI-run proof of what
  // only the database holds: that a save which can change who opens a folder
  // marks the chapter, that one which can't doesn't, that a chapter with it
  // off is never touched, whose Google account is read from where, and that a
  // code sent for a role can't be spent on anything else.
  const C = "a6598000-0000-4000-8000-0000000000c1";
  const OFF = "a6598000-0000-4000-8000-0000000000c2";
  const OFFICER = "a6598000-0000-4000-8000-0000000000a1";
  const GOOGLE = "a6598000-0000-4000-8000-0000000000a2";
  const GMAIL = "a6598000-0000-4000-8000-0000000000a3";
  const SCHOOL = "a6598000-0000-4000-8000-0000000000a4";
  const ROLE = "a6598000-0000-4000-8000-0000000000b1";
  const OTHER = "a6598000-0000-4000-8000-0000000000b2";
  const TIER = "a6598000-0000-4000-8000-0000000000b3";
  const CLASS = "a6598000-0000-4000-8000-0000000000b4";
  const auth = (id) => id.replace("a6598000", "a6598001");
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (sql, args = []) => (await db.query(sql, args)).rows;
  const one = async (sql, args = []) => (await rows(sql, args))[0];

  const person = (id, email, confirmed = "now()") => `
    insert into auth.users (id, email, email_confirmed_at) values ('${auth(id)}', '${email}', ${confirmed});
    insert into users (id, supabase_auth_id, email) values ('${id}', '${auth(id)}', '${email}');
    insert into members (user_id, chapter_id, role_ids) values ('${id}', '${C}', '{}');`;
  const identity = (id, provider, email) => `
    insert into auth.identities (provider_id, user_id, provider, identity_data)
      values ('${provider}:${email}', '${auth(id)}', '${provider}', jsonb_build_object('email', '${email}'));`;

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${C}', 'On', 'U'), ('${OFF}', 'Off', 'U');
      ${person(OFFICER, "officer@school.test")}
      ${person(GOOGLE, "two@school.test")}
      ${identity(GOOGLE, "google", "Two.Personal@gmail.com")}
      ${identity(GOOGLE, "email", "two@school.test")}
      ${person(GMAIL, "Three@gmail.com")}
      ${person(SCHOOL, "four@school.test")}
      insert into roles (id, chapter_id, name, permissions)
        values ('${ROLE}', '${C}', 'President here', '{}'), ('${OTHER}', '${C}', 'Treasurer here', '{}');
      insert into role_tiers (id, chapter_id, position, name)
        values ('${TIER}', '${C}', 1, 'Officers');
      update roles set tier_id = '${TIER}' where id = '${OTHER}';
      insert into chapter_pledge_classes (id, chapter_id, name, position)
        values ('${CLASS}', '${C}', 'Fall 2026', 0);
      update members set role_ids = '{${OTHER}}' where chapter_id = '${C}' and user_id = '${GOOGLE}';
      insert into chapter_drive_connections (chapter_id, folder_id, folder_name, connected_by, status)
        values ('${C}', 'top', 'Top', '${OFFICER}', 'active');
      insert into chapter_document_folders (chapter_id, name, drive_folder_id)
        values ('${C}', 'Top', 'top'), ('${C}', 'Made here', null);
      set constraints all immediate;
      set constraints all deferred;
    `);

    const accounts = await rows(
      `select user_id, email from chapter_google_accounts('${C}') order by email`,
    );
    check(
      "a member's Google sign-in is their account, a Gmail sign-in address is one too, and a school address is not",
      JSON.stringify(accounts) ===
        JSON.stringify([
          { user_id: GMAIL, email: "three@gmail.com" },
          { user_id: GOOGLE, email: "two.personal@gmail.com" },
        ]),
      accounts,
    );

    await db.exec(`
      insert into chapter_drive_access (chapter_id, folder_id, state, requested_by, due_at, check_due_at)
        values ('${C}', 'top', 'on', '${OFFICER}', null, now() + interval '1 day');`);
    const marks = async (sql, { state = "on", atOnce = false } = {}) => {
      await db.exec("savepoint c;");
      try {
        await db.exec(
          `update chapter_drive_access set state = '${state}' where chapter_id = '${C}';`,
        );
        await db.exec(sql);
        const read = async () => {
          const row = await one(
            `select due_at is not null as due, revision::int as revision from chapter_drive_access where chapter_id = '${C}'`,
          );
          return row ? (row.due ? row.revision : 0) : "gone";
        };
        if (atOnce) return await read();
        // As the save commits.
        await db.exec("set constraints all immediate;");
        return await read();
      } finally {
        await db.exec("rollback to savepoint c;");
      }
    };
    const SAVES = [
      [
        "a role given to a member",
        `update members set role_ids = '{${ROLE}}' where chapter_id = '${C}' and user_id = '${GMAIL}'`,
      ],
      [
        "roles given to everyone, once",
        `update members set role_ids = '{${ROLE}}' where chapter_id = '${C}'`,
      ],
      [
        "a member leaving",
        `delete from members where chapter_id = '${C}' and user_id = '${GMAIL}'`,
      ],
      [
        "a role's permissions",
        `update roles set permissions = '{members:view}' where id = '${ROLE}'`,
      ],
      [
        "a permission turned on for one role",
        `update roles set permission_overrides = '{"chapter_docs:manage": true}' where id = '${ROLE}'`,
      ],
      [
        "a tier's permissions",
        `update role_tiers set permissions = '{chapter_docs:manage}' where id = '${TIER}'`,
      ],
      [
        "a role moved to a tier",
        `update roles set tier_id = '${TIER}' where id = '${ROLE}'`,
      ],
      ["a deleted role", `select delete_role('${C}', '${OTHER}')`],
      [
        "a member's pledge class",
        `update members set pledge_class_id = '${CLASS}' where chapter_id = '${C}' and user_id = '${GMAIL}'`,
      ],
      [
        "a synced folder's list",
        `update chapter_document_folders set who_can_see = '{role:${ROLE}}' where chapter_id = '${C}' and drive_folder_id = 'top'`,
      ],
      [
        "a new synced folder",
        `select create_drive_folder_inside('${C}', (select id from chapter_document_folders where chapter_id = '${C}' and drive_folder_id = 'top'), 'Top / In', 1, 'in')`,
      ],
      [
        "a synced folder moved in Drive",
        `update chapter_document_folders set drive_parent_id = 'elsewhere' where chapter_id = '${C}' and drive_folder_id = 'top'`,
      ],
      [
        "a synced folder that left the connected one",
        `select delete_document_folder('${C}', (select id from chapter_document_folders where chapter_id = '${C}' and drive_folder_id = 'top'))`,
      ],
      [
        "a role's email",
        `insert into role_emails (role_id, chapter_id, email, set_by) values ('${ROLE}', '${C}', 'president@school.test', '${OFFICER}')`,
      ],
      [
        "a member signing in with Google",
        identity(SCHOOL, "google", "four@school.test"),
      ],
      [
        "a member's Google account changing its address",
        `update auth.identities set identity_data = '{"email": "new@gmail.com"}' where user_id = '${auth(GOOGLE)}' and provider = 'google'`,
      ],
      [
        "a member unlinking Google",
        `delete from auth.identities where user_id = '${auth(GOOGLE)}' and provider = 'google'`,
      ],
      [
        "the folder shared with Frapp again",
        `update chapter_drive_connections set status = 'no_access' where chapter_id = '${C}';
         update chapter_drive_access set due_at = null, revision = 0 where chapter_id = '${C}';
         update chapter_drive_connections set status = 'active' where chapter_id = '${C}'`,
      ],
    ];
    for (const [name, sql] of SAVES) {
      const got = await marks(sql);
      check(`${name} makes it due`, got === 1, got);
    }
    const QUIET = [
      [
        "a member's other details",
        `update members set chat_timeout_until = now() where chapter_id = '${C}'`,
      ],
      [
        "a role's name",
        `update roles set name = 'Prytanis' where id = '${ROLE}'`,
      ],
      [
        "a folder made in Frapp",
        `update chapter_document_folders set who_can_see = '{}' where chapter_id = '${C}' and drive_folder_id is null`,
      ],
      [
        "a synced folder's new name",
        `update chapter_document_folders set name = 'Renamed' where chapter_id = '${C}' and drive_folder_id = 'top'`,
      ],
      [
        "another chapter's members",
        `insert into members (user_id, chapter_id, role_ids) values ('${GMAIL}', '${OFF}', '{}')`,
      ],
    ];
    for (const [name, sql] of QUIET) {
      const got = await marks(sql);
      check(`${name} doesn't`, got === 0, got);
    }
    const early = [];
    for (const [name, sql] of SAVES) {
      if ((await marks(sql, { atOnce: true })) !== 0) early.push(name);
    }
    check(
      "none of them holds the chapter's row before the save is done, so two saves can't wait on each other",
      early.length === 0,
      early,
    );
    const reviewing = await marks(SAVES[0][1], { state: "review" });
    check("a review isn't marked", reviewing === 0, reviewing);
    const gone = await marks(
      `update chapter_drive_connections set status = 'disconnecting' where chapter_id = '${C}'`,
    );
    check("disconnecting the folder ends it", gone === "gone", gone);

    const deleted = await marks(`delete from chapters where id = '${C}'`);
    check("the chapter can still be deleted", deleted === "gone", deleted);

    await db.exec("savepoint claim;");
    const claim = async (now) =>
      (
        await rows(
          `select state, lease_token, read_since = (${now}) as reads_again,
                  extract(epoch from check_due_at - (${now})) / 3600 as next_check
             from claim_chapter_drive_access(${now}, 5, 60)`,
        )
      )[0];
    const T = "timestamptz '2091-03-04 12:00:00+00'";
    const checking = await claim(T);
    const held = await claim(`${T} + interval '30 seconds'`);
    const lapsed = await claim(`${T} + interval '2 minutes'`);
    check(
      "the daily check reads every folder again and sets the next one 18 to 30 hours on",
      checking.reads_again === true &&
        Number(checking.next_check) >= 18 &&
        Number(checking.next_check) <= 30,
      checking,
    );
    check(
      "a held chapter isn't taken twice, and a lapsed lease is taken under a new token",
      held === undefined &&
        lapsed !== undefined &&
        lapsed.lease_token !== checking.lease_token &&
        lapsed.reads_again === false,
      { held, lapsed },
    );
    // The reading began at T. Each claim is past the lease before it.
    const readAt = (at) =>
      db.exec(`
        insert into chapter_drive_access_folders (chapter_id, drive_folder_id, limited, entries, read_at)
          values ('${C}', 'top', false, '[]', ${at})
        on conflict (chapter_id, drive_folder_id) do update set read_at = excluded.read_at;`);
    await readAt(`${T} + interval '11 minutes'`);
    const goesOn = await claim(`${T} + interval '20 minutes'`);
    const startsOver = await claim(`${T} + interval '22 minutes'`);
    check(
      "a reading too long for one run goes on, and starts again once none was read for ten minutes",
      goesOn?.reads_again === false && startsOver?.reads_again === true,
      { goesOn, startsOver },
    );
    await db.exec("rollback to savepoint claim;");

    const [inside] = await rows(
      `select drive_parent_id from create_drive_folder_inside('${C}',
         (select id from chapter_document_folders where chapter_id = '${C}' and drive_folder_id = 'top'),
         'Top / In', 1, 'in')`,
    );
    check(
      "a synced folder made inside another is placed in that one's Drive folder",
      inside?.drive_parent_id === "top",
      inside,
    );

    // A role's code.
    const start = async (email, role, hash) =>
      (
        await one(
          `select start_contact_email_code('${OFFICER}', $1, 'salt', $2, null, 600, 3600, 5, 20, 10, 0, $3) as r`,
          [email, hash, role],
        )
      ).r;
    const confirmRole = async (role, id, hash) =>
      (
        await one(
          `select confirm_role_email_code('${OFFICER}', $1, $2, $3, 3, 'president@school.test') as r`,
          [role, id, hash],
        )
      ).r;
    const sent = await start(" President@School.test ", ROLE, "h1");
    const asOwn = (
      await one(
        `select confirm_contact_email_code('${OFFICER}', $1, 'h1', 3, 5) as r`,
        [sent.id],
      )
    ).r;
    const asOther = await confirmRole(OTHER, sent.id, "h1");
    await db.exec(`
      insert into chapter_drive_access_accounts (chapter_id, email, permission_id, refused_at)
        values ('${C}', 'president@school.test', null, now()), ('${C}', 'other@school.test', null, now());`);
    const refusals = async () =>
      (
        await rows(
          `select email from chapter_drive_access_accounts where refused_at is not null order by email`,
        )
      ).map((each) => each.email);
    const wrong = await confirmRole(ROLE, sent.id, "nope");
    const beforeRight = await refusals();
    const right = await confirmRole(ROLE, sent.id, "h1");
    const again = await confirmRole(ROLE, sent.id, "h1");
    const own = await start("mine@school.test", null, "h2");
    const ownAsRole = await confirmRole(ROLE, own.id, "h2");
    const stored = await one(
      `select email, chapter_id, set_by from role_emails where role_id = '${ROLE}'`,
    );
    const added = await one(
      `select contact_emails from users where id = '${OFFICER}'`,
    );
    check(
      "a role's code opens that role only, never a contact email or another role",
      asOwn.reason === "no_code" &&
        asOther.reason === "no_code" &&
        wrong.reason === "wrong_code" &&
        right.ok === true &&
        right.email === "president@school.test" &&
        again.reason === "no_code" &&
        ownAsRole.reason === "no_code" &&
        added.contact_emails.length === 0,
      { asOwn, asOther, wrong, right, again, ownAsRole, added },
    );
    check(
      "the address is the role's, in its chapter",
      stored.email === "president@school.test" &&
        stored.chapter_id === C &&
        stored.set_by === OFFICER,
      stored,
    );
    const afterRight = await refusals();
    check(
      "Google is asked about the address again once it is proved, and about no other",
      beforeRight.length === 2 &&
        JSON.stringify(afterRight) === '["other@school.test"]',
      { beforeRight, afterRight },
    );
    await db.exec(`delete from roles where id = '${ROLE}';`);
    const left = await one(
      `select (select count(*)::int from role_emails where chapter_id = '${C}') as emails,
              (select count(*)::int from contact_email_codes where role_id is not null) as codes`,
    );
    check("both go with the role", left.emails === 0 && left.codes === 0, left);

    const grants = await rows(`
      select f from unnest(array['anon', 'authenticated']) r
        cross join unnest(array[
          'check_email_code(uuid, uuid, uuid, text, integer)',
          'close_email_codes(uuid, uuid, uuid)',
          'confirm_role_email_code(uuid, uuid, uuid, text, integer, text)',
          'mark_drive_access_due(uuid)',
          'chapter_google_accounts(uuid)',
          'claim_chapter_drive_access(timestamptz, integer, integer)']) f
       where has_function_privilege(r, f, 'execute')`);
    const readable = await rows(`
      select t from unnest(array['anon', 'authenticated']) r
        cross join unnest(array['role_emails', 'chapter_drive_access',
          'chapter_drive_access_folders', 'chapter_drive_access_accounts']) t
       where has_table_privilege(r, t, 'select')`);
    check(
      "only the service role reaches any of it",
      grants.length === 0 && readable.length === 0,
      { grants, readable },
    );
  } catch (e) {
    check("drive access scenario ran", false, String(e?.message ?? e));
  } finally {
    await db.exec("rollback;");
  }

  for (const { name, ok, detail } of results) {
    if (ok) console.log(`OK    ${name}`);
    else {
      miss();
      console.log(`MISS  ${name}\n        ↳ ${JSON.stringify(detail)}`);
    }
  }
}
