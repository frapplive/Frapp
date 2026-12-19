import { db, miss } from "../harness.mjs";
import { ANON_KEY, probeAs, signedIn } from "../probe.mjs";

// ─── Functional: Ask History (20261208180921, #7363, #7364) ──────────────────
//
// A member's kept chats with Frapp, sealed. It checks:
//
//   - a chat's name and a turn hold ciphertext only;
//   - a chat has one turn per position;
//   - a photo attached to a question is kept only with a chat, and goes
//     with it (20261219151213, #8327);
//   - a chat's turns go with it;
//   - a member who leaves the chapter takes their chats with them, and
//     `anonymize_user` (account deletion) does the same, leaving everyone
//     else's;
//   - RLS is on with no policies, and the owner signed in, another member
//     and the anon key all read no row of either table: only the API reads
//     them, for their owner.
//
// Everything runs inside one transaction and is rolled back.
console.log("\n=== Functional: Ask History (20261208180921) ===");
{
  const CH = "a7363000-0000-4000-8000-00000000000a";
  const U1 = "a7363000-0000-4000-8000-0000000000a1";
  const U2 = "a7363000-0000-4000-8000-0000000000a2";
  const U3 = "a7363000-0000-4000-8000-0000000000a3";
  const A1 = "a7363000-0000-4000-8000-0000000000b1";
  const C = (n) => `a7363000-0000-4000-8000-0000000000c${n}`;
  const SEALED = "v1.k.n.t.c";
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const rows = async (text, params = []) => (await db.query(text, params)).rows;
  const refused = async (fn) => {
    await db.exec("savepoint expect_refusal");
    try {
      await fn();
      await db.exec("release savepoint expect_refusal");
      return false;
    } catch {
      await db.exec("rollback to savepoint expect_refusal");
      return true;
    }
  };
  const chat = (id, user, title = SEALED) =>
    db.query(
      `insert into ai_ask_conversations (id, chapter_id, member_id, user_id, sealed_title)
       select $1, m.chapter_id, m.id, m.user_id, $3
         from members m where m.user_id = $2 and m.chapter_id = $4`,
      [id, user, title, CH],
    );
  const turn = (id, user, position, sealed = SEALED) =>
    db.query(
      `insert into ai_ask_conversation_turns
         (conversation_id, chapter_id, user_id, position, sealed, chat_author_ids)
       values ($1, $2, $3, $4, $5, $6)`,
      [id, CH, user, position, sealed, [A1]],
    );
  const photo = (id, user, name) =>
    db.query(
      `insert into ai_ask_photos (storage_path, conversation_id, chapter_id, user_id)
       values ($1, $2, $3, $4)`,
      [`${CH}/${user}/${name}.jpg`, id, CH, user],
    );
  const owners = async (table) =>
    (await rows(`select distinct user_id from ${table} order by 1`)).map(
      (r) => r.user_id,
    );

  try {
    await db.exec(`
      begin;
      insert into chapters (id, name, university) values ('${CH}', 'A', 'U');
      insert into users (id, supabase_auth_id, email, display_name) values
        ('${U1}', '${U1}', 'h1@example.com', 'One'),
        ('${U2}', '${U2}', 'h2@example.com', 'Two'),
        ('${U3}', '${U3}', 'h3@example.com', 'Three');
      insert into members (user_id, chapter_id) values
        ('${U1}', '${CH}'), ('${U2}', '${CH}'), ('${U3}', '${CH}');
    `);

    check(
      "a chat's name holds ciphertext only",
      await refused(() => chat(C(9), U1, "When are dues due?")),
      {},
    );
    await chat(C(1), U1);
    await chat(C(2), U2);
    await chat(C(3), U3);
    check(
      "a turn holds ciphertext only",
      await refused(() => turn(C(1), U1, 0, "Dues are due Friday.")),
      {},
    );
    await turn(C(1), U1, 0);
    await turn(C(1), U1, 1);
    await turn(C(2), U2, 0);
    await turn(C(3), U3, 0);
    await photo(C(1), U1, "p1");
    await photo(C(2), U2, "p2");
    await photo(C(3), U3, "p3");
    check(
      "a photo needs a chat to be kept with (#8327)",
      await refused(() => photo(C(8), U1, "p8")),
      {},
    );
    check(
      "a chat has one turn per position",
      await refused(() => turn(C(1), U1, 1)),
      {},
    );
    check(
      "a turn needs a chat to stand on",
      await refused(() => turn(C(8), U1, 0)),
      {},
    );

    // Signed in as the owner, as another member, and as the anon key.
    for (const [who, label] of [
      [signedIn(U1), "the owner"],
      [signedIn(U2), "another member"],
      [ANON_KEY, "the anon key"],
    ]) {
      for (const table of [
        "ai_ask_conversations",
        "ai_ask_conversation_turns",
        "ai_ask_photos",
      ]) {
        const probe = await probeAs(who, `select 1 from ${table}`);
        check(
          `${label} reads no row of ${table} (API only)`,
          probe.failure !== null || probe.rows.length === 0,
          { rows: probe.rows?.length, failure: probe.failure },
        );
      }
    }

    await db.query(
      `delete from members where user_id = $1 and chapter_id = $2`,
      [U2, CH],
    );
    check(
      "a member who leaves the chapter takes their chats, turns and photos with them",
      JSON.stringify({
        chats: await owners("ai_ask_conversations"),
        turns: await owners("ai_ask_conversation_turns"),
        photos: await owners("ai_ask_photos"),
      }) ===
        JSON.stringify({
          chats: [U1, U3],
          turns: [U1, U3],
          photos: [U1, U3],
        }),
      {},
    );

    await db.query(`select anonymize_user($1)`, [U3]);
    check(
      "deleting an account deletes the person's chats, turns and photos, and no one else's",
      JSON.stringify({
        chats: await owners("ai_ask_conversations"),
        turns: await owners("ai_ask_conversation_turns"),
        photos: await owners("ai_ask_photos"),
      }) === JSON.stringify({ chats: [U1], turns: [U1], photos: [U1] }),
      {},
    );

    await db.query(`delete from ai_ask_conversations where id = $1`, [C(1)]);
    check(
      "deleting a chat deletes its turns and the photos it kept",
      (await rows(`select id from ai_ask_conversation_turns`)).length === 0 &&
        (await rows(`select storage_path from ai_ask_photos`)).length === 0,
      {},
    );

    const security = await rows(
      `select c.relname, c.relrowsecurity,
              (select count(*)::int from pg_policies p where p.tablename = c.relname) as policies
         from pg_class c
        where c.relname in ('ai_ask_conversations', 'ai_ask_conversation_turns', 'ai_ask_photos')
        order by c.relname`,
    );
    check(
      "all three tables have RLS on and no policies",
      security.length === 3 &&
        security.every((r) => r.relrowsecurity === true && r.policies === 0),
      { security },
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
