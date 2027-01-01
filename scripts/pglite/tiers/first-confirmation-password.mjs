import { db, miss } from "../harness.mjs";

console.log(
  "\n=== Functional: a first confirmation clears the sign-up's password ===",
);
{
  // PGlite has no GoTrue: `auth.users` is the bootstrap's stub, and each
  // update below is the one Auth makes (watched on a local Auth v2.196.0).
  const JOINING = "b0b00000-0000-4000-8000-0000000000a1";
  const MADE_BY_ADMIN = "b0b00000-0000-4000-8000-0000000000a2";
  const MEMBER = "b0b00000-0000-4000-8000-0000000000a3";

  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok, detail });
  const passwordOf = async (id) =>
    (
      await db.query(
        `select encrypted_password from auth.users where id = $1`,
        [id],
      )
    ).rows[0]?.encrypted_password;

  try {
    await db.exec(`
      begin;
      insert into auth.users (id, encrypted_password, email_confirmed_at, confirmation_sent_at) values
        ('${JOINING}', 'sent-with-the-sign-up', null, now()),
        ('${MADE_BY_ADMIN}', 'set-by-admin', null, null),
        ('${MEMBER}', 'set-while-signed-in', now() - interval '1 day', now() - interval '1 day');
    `);

    await db.exec(
      `update auth.users set confirmation_sent_at = now() where id = '${JOINING}'`,
    );
    const beforeConfirming = await passwordOf(JOINING);
    await db.exec(
      `update auth.users set email_confirmed_at = now() where id in ('${JOINING}', '${MADE_BY_ADMIN}')`,
    );
    const joining = await passwordOf(JOINING);
    check(
      "the first confirmation of an emailed sign-up clears its password, and nothing before it does",
      beforeConfirming === "sent-with-the-sign-up" && joining === null,
      { beforeConfirming, joining },
    );

    const admin = await passwordOf(MADE_BY_ADMIN);
    check(
      "an account the admin API made keeps its password",
      admin === "set-by-admin",
      { admin },
    );

    await db.exec(`
      update auth.users set encrypted_password = 'set-later' where id = '${JOINING}';
      update auth.users set email_confirmed_at = now() where id in ('${JOINING}', '${MEMBER}');
    `);
    const later = await passwordOf(JOINING);
    const member = await passwordOf(MEMBER);
    check(
      "a confirmed account keeps its password when it is confirmed again",
      later === "set-later" && member === "set-while-signed-in",
      { later, member },
    );
  } catch (e) {
    check(
      "first-confirmation scenario ran",
      false,
      String(e?.message ?? e).split("\n")[0],
    );
  } finally {
    await db.exec("rollback;").catch(() => {});
  }

  for (const r of results) {
    if (r.ok) {
      console.log(`OK    ${r.name}`);
    } else {
      miss();
      console.log(
        `MISS  ${r.name}\n        ↳ ${JSON.stringify(r.detail ?? null).slice(0, 300)}`,
      );
    }
  }
}
