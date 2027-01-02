// Locks LEGAL_POLICY_VERSION to the legal text it stamps (#2306).
//
// WHY THIS EXISTS. The constant is the consent record's answer to "which text
// did they agree to" (spec/behavior/legal.md § Acceptance record). It sat at
// "2026-03" while the Privacy Policy was rewritten and dated September 2026
// (#1797), so a chapter onboarded in that window carries a stamp naming a
// revision its officer never saw. Then #2480 rewrote the Privacy and FERPA text
// again without moving either date. Nothing read the constant, the dates or the
// text together, so every one of those drifts shipped green.
//
// THE RULES.
// - `LEGAL_POLICY_VERSION` is `YYYY-MM`, the month of the newer of the Terms
//   and Privacy `lastUpdated`. The acceptance checkbox covers both pages, so
//   either one moving moves the constant, which asks every member again.
// - The constant moves after the page is live, not with it. A merge puts the
//   API live for everyone, but frapp.live moves only at the owner's Promote,
//   so moving both at once would ask members to agree to words the site
//   doesn't show yet, and stamp them as having read them. Until then
//   `VERSION_DUE_ONCE_LIVE` names the version the page is waiting for, and the
//   change that moves the constant sets it back to null. This test reads one
//   commit, so it can't tell that change from one that moves the page and the
//   constant together, and it can't tell a due value that was dropped inside
//   the constant's own month. Whoever reviews a legal page checks both.
// - A second material revision inside a month whose version is already taken
//   can't move a truthful date, so it takes a revision suffix instead:
//   `2026-09.2`, then `2026-09.3`. Any other value asks nobody again, and the
//   members who accepted the earlier text would keep a stamp naming it.
// - FERPA is a notice nobody accepts, so it has a date but no constant.
// - The constant is pinned too (`PINNED_POLICY_VERSION`). The month rule
//   accepts `2026-09` and `2026-09.2` alike, so without the pin a merge that
//   brought back an older value would pass and ask nobody again (#2895).
// - Each page's text is pinned below with its date. Editing a page's text
//   fails until its pin is updated, which forces the call nothing else made:
//   a material change also moves the page's date (and, for Terms or Privacy,
//   the constant once the page is live); one that isn't (a typo fix) updates
//   only the pin, and the PR says so. This lock doesn't judge what is material. It makes someone
//   decide. A name-only change doesn't bump the constant: the owner ruled the
//   Signet-to-Frapp rename of Privacy and FERPA non-material on 2026-09-28
//   (#2580), so it moved only their pins. The owner ruled the
//   Privacy clause naming the chapter-logo photo pick non-material on
//   2026-11-04 (#3395), so it moved only the Privacy pin.
//   Naming the document-photo upload as a photo-library use was ruled
//   non-material on 2026-11-04 too (#3399), so it moved only the Privacy pin.
//   Naming the service-hour proof photo (s20, 2026-11-05) moved only the
//   Privacy pin as well, on that precedent. Naming the location of an
//   officer's phone showing a check-in code (#4532) was ruled non-material by
//   the owner on 2026-11-12, so it moved only the Privacy pin too. Naming the
//   meeting recorder's microphone in the permissions clause, and the camera
//   for s18's Scan code (#4763; the camera was dropped and restored the same
//   day, before any 0.13.0 build), moved only the Privacy pin on those
//   precedents. The 2026-11-16 privacy-copy pass (#5129 push-token device
//   label, #4611 task photos, #4530 the study zone map's providers, #4914
//   Ask's 90-day trace, #4787 groups, class year, service hours and study time in the AI data
//   list) moved only the Privacy pin on those precedents too,
//   pending the owner's ruling in its PR; whether each of these is material, and
//   what each ruling does, is spec/behavior/legal.md § Acceptance record's.
//   Nudge notes on by default (2026-11-17, #5309) is the owner's material
//   change: Privacy moved to November 2026 and the constant to 2026-11, so
//   every member accepts again once.
//   Every AI feature on by default (2026-11-17, #5294) was ruled non-material
//   by the owner the same day, so it moved only the Privacy pin.
//   Meeting audio kept until the minutes are posted (2026-11-17, #5381) is the
//   owner's material change, picked on his decision card: Privacy keeps
//   November 2026 and the constant takes the next suffix, 2026-11.2.
//   Naming the microphone and speech recognition for Ask's dictation in the
//   permissions clause, with Apple or Google as the recogniser where the
//   phone has none of its own (2026-11-17, #5276), was ruled non-material by
//   the owner the same day, in the wording he approved, so it moved only the
//   Privacy pin. Its added end, that Frapp AI then tidies the text before the
//   member chooses whether to send it (same day, from the PR's review), was
//   approved and ruled non-material by the owner too.
//   The read-receipts sentence in section 1 (2026-11-18, #5519, in the
//   wording Paul approved) was ruled non-material by the owner the same day,
//   so it moved only the Privacy pin.
//   The Terms' Eligibility section moving the minimum age to 17, with Frapp
//   AI for 18 and older (2026-11-19, #5627, Paul's pick of both ages) moved
//   only the Terms pin: ruled non-material by the owner on his decision card
//   (2026-11-20), since every member who accepted before it confirmed 18,
//   which covers both ages.
//   The dictation clause naming chat messages too, with Frapp AI tidying the
//   words for Ask Frapp and chapter channels, never direct messages
//   (2026-11-21, #5772), moved only the Privacy pin on the #5276 precedent,
//   pending the owner's material-or-not ruling in its PR.
//   The rename of Ask Frapp and Frapp AI to Frapp Intelligence (2026-11-24,
//   #5945, Paul's decision), with the name defined once in each page ("Frapp
//   Intelligence, Frapp's AI features" in the Terms; "Frapp Intelligence is
//   the name for Frapp's AI features" in Privacy section 4) and the chapter's
//   Ask switch named "questions and requests", moved only the Terms and
//   Privacy pins on the Signet rename precedent (#2580). Paul ruled it
//   non-material on 2026-11-24 (#5954): the version and the pages' dates
//   stay, and nobody is asked to accept again. Both pages also say the features were
//   "called Frapp AI in earlier versions of the app", because an installed
//   build's consent screen still says Frapp AI and links the policy, and two
//   Privacy sentences that named the two old names were reworded so they do
//   not repeat the one new name.
//   Saying that Frapp Intelligence's later suggestions in the same chapter
//   read the record of what members changed (2026-12-01, the wording Paul
//   approved on his decision card) was ruled non-material by the owner the
//   same day, so it moved only the Privacy pin.
//   Naming the camera for a photo sent in chat or added to an album, and the
//   library for album and document photos (2026-12-01, #6464, wording Paul
//   approved), moved only the Privacy pin on the #4763 camera precedent,
//   pending the owner's material-or-not ruling in its PR.
//   Naming the library for saving a chapter photo when the member taps Save
//   (2026-12-04, #6772) was ruled non-material by the owner on his decision
//   card that day, so it moved only the Privacy pin.
//   Saying that Frapp records which buttons, screens and menus a member uses
//   and what happened next (2026-12-19, #8313; wording Paul approved that
//   day) moved only the Privacy pin, pending his material-or-not ruling in
//   its PR.
//   Naming a photo attached to an Ask Frapp question (what Frapp sends, the
//   chats paragraph, and the camera and photo library uses; 2026-12-19,
//   #8327, wording the owner approved on his decision card) moved only the
//   Privacy pin on the #4914 and #6464 precedents, pending his ruling in its PR.
//   Removing the clause about the beta diagnostics window (2026-12-21, #8580,
//   the owner's pick on his decision card), because the window was deleted
//   and Frapp keeps less than the page said, moved only the Privacy pin,
//   pending his material-or-not ruling in its PR.
//   Saying who reads a suggestion and who sees the name on it (2026-12-23,
//   #8869, wording Paul approved on his decision card) moved only the
//   Privacy pin, pending his material-or-not ruling in its PR.
//   Naming the reason a member gives for more time on a task, and that the
//   request is kept with the task, in place of the two sentences about the
//   Activity notes that were removed (2026-12-22, #8272; wording the owner
//   approved), was ruled non-material by the owner on his decision card that
//   day, so it moved only the Privacy pin.
//   Naming the rest of what Frapp Intelligence stores and is sent: suggested
//   agenda items, waiting suggestions, officers' notes, the cost record, the
//   yes or no, wider reports, and backwork text (2026-12-22, #8686; wording
//   the owner approved), was ruled non-material by the owner on his decision
//   card that day, so it moved only the Privacy pin.
//   The Privacy Policy rewritten to match what Frapp does (2026-12-23) is the
//   owner's material change, picked on his decision card ("Yes, and everyone
//   agrees again"): Privacy moves to December 2026, and the constant to 2026-12
//   once the page is live. It settles every ruling still pending above, because
//   everyone is asked to agree to all of it (#8469). Paul then picked a shorter
//   version of the same page the same day ("Yes, use the shorter page"), before
//   any of it was live, so it is part of that one change.
//   Naming the web's microphone, used only when an officer records a meeting
//   (2026-12-23, #8011), was ruled non-material by the owner on his decision
//   card ("Add it, nobody accepts again").
//   Naming the files posted in chat among what Frapp Intelligence is sent
//   (2026-12-28, #9330), was ruled non-material by the owner on his decision
//   card ("Add the words, ask nobody again").
//   Saying what other chapters at a school see of someone, and that reports
//   from a conversation with another chapter come to Frapp (2026-12-29, #3740)
//   is the owner's material change to both pages, picked on his decision card
//   ("Yes, and everyone agrees again"). Terms moves to December 2026, Privacy
//   already names it, and the constant takes 2026-12.2 once both are live.
//   Naming the AI apps members connect themselves, in both pages (2026-12-29,
//   #9371), is the owner's material change too, picked on his decision card
//   the same day ("Yes, and everyone agrees again"). It joined the change
//   above before either was live, so one 2026-12.2 asks for both.
//   Saying that everyone in a conversation with other chapters sees a member's
//   name, photo, chapter and role (2026-12-30, #9344), was ruled non-material
//   by the owner on his decision card ("Add it, without asking again"), so it
//   moved only the Privacy pin.
//   Correcting what those apps get about recruitment (2026-12-30, #9456): nothing
//   on the Recruitment page, though minutes, tasks and events can mention it.
//   It is the owner's material change, picked on his decision card ("Yes, use
//   this wording", which said everyone agrees once more). The constant takes
//   2026-12.3 once the page is live.
//   Saying that a conversation with other chapters is deleted a year after
//   everyone in it has left (2026-12-30, #9443) was ruled non-material by the
//   owner on his decision card ("Add it, without asking again"), so it moved
//   only the Privacy pin.
//   Saying that Frapp Intelligence reads pictures of uploaded coursework pages
//   before the names on them are covered (2027-01-02, #9546) is put to the
//   owner as non-material, pending his ruling, so it moved only the Privacy
//   pin. If he rules it material, the page's date and VERSION_DUE_ONCE_LIVE
//   move too.
//
// SCOPE. Reads source files, never the module, so the API specs' mocks of
// `#domain/constants/legal` (`'test-version'`, `'current-version'`) can't
// satisfy it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

const POLICY_VERSION_SOURCE = "apps/api/src/domain/constants/legal.ts";

/** The pages the acceptance checkbox covers. The constant follows the newer. */
const ACCEPTED_PAGES = ["terms", "privacy"];

/**
 * `LEGAL_POLICY_VERSION` as last decided. It moves only for a material change
 * to Terms or Privacy, once the page that changed is live.
 */
export const PINNED_POLICY_VERSION = "2026-12.3";

/**
 * The version a merged page is waiting for, or null when none is. Set it in the
 * change that moves a page's date. Once that page is live on frapp.live, one
 * change moves `LEGAL_POLICY_VERSION` and `PINNED_POLICY_VERSION` to it and
 * sets this back to null, which asks every member to accept again.
 */
export const VERSION_DUE_ONCE_LIVE = null;

/**
 * Each legal page's served date and text fingerprint. Update a row only
 * together with the decision the header describes.
 */
export const PINNED_PAGES = {
  terms: {
    path: "apps/landing/app/terms/page.tsx",
    lastUpdated: "December 2026",
    fingerprint: "803ea6f6fe159add",
  },
  privacy: {
    path: "apps/landing/app/privacy/page.tsx",
    lastUpdated: "December 2026",
    fingerprint: "4bbfbf3fb6a361d7",
  },
  ferpa: {
    path: "apps/landing/app/ferpa/page.tsx",
    lastUpdated: "September 2026",
    fingerprint: "8e8caca0ed2896b1",
  },
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function readRepo(rel) {
  return readFileSync(join(REPO_ROOT, rel), "utf8");
}

/** The one `LEGAL_POLICY_VERSION` assignment's value. Throws on zero or several. */
export function readPolicyVersion(source) {
  const matches = [
    ...source.matchAll(
      /^export const LEGAL_POLICY_VERSION\s*=\s*(["'`])([^"'`]*)\1;?$/gm,
    ),
  ];
  const mentions = source.match(/\bLEGAL_POLICY_VERSION\s*=/g) ?? [];
  if (matches.length !== 1 || mentions.length !== 1) {
    throw new Error(
      `expected exactly one \`export const LEGAL_POLICY_VERSION = "YYYY-MM";\` line, found ${matches.length} (and ${mentions.length} assignments)`,
    );
  }
  return matches[0][2];
}

/** The one `lastUpdated="…"` prop's value. Throws on zero or several. */
export function readLastUpdated(source) {
  const matches = [
    ...source.matchAll(/\blastUpdated\s*=\s*(?:\{\s*)?(["'`])([^"'`]*)\1/g),
  ];
  const mentions = source.match(/\blastUpdated\s*=/g) ?? [];
  if (matches.length !== 1 || mentions.length !== 1) {
    throw new Error(
      `expected exactly one literal lastUpdated="<Month> <YYYY>" prop, found ${matches.length} (and ${mentions.length} assignments)`,
    );
  }
  return matches[0][2];
}

/** "September 2026" → "2026-09". Throws on anything else. */
export function monthOf(lastUpdated) {
  const match = /^([A-Z][a-z]+) (\d{4})$/.exec(lastUpdated);
  const index = match ? MONTHS.indexOf(match[1]) : -1;
  if (index === -1) {
    throw new Error(
      `lastUpdated must read "<Month> <YYYY>", got ${JSON.stringify(lastUpdated)}`,
    );
  }
  return `${match[2]}-${String(index + 1).padStart(2, "0")}`;
}

/**
 * A hash of what a reader is served: the `title` prop and the `sections`
 * array, with whitespace collapsed so reformatting doesn't count as an edit.
 * Comments and imports are outside it.
 */
export function textFingerprint(source) {
  const title = /\btitle\s*=\s*"([^"]*)"/.exec(source);
  const sections = /^const sections = (\[[\s\S]*?^\]);$/m.exec(source);
  if (!title || !sections) {
    throw new Error(
      'expected a literal title="…" prop and a top-level `const sections = [ … ];`',
    );
  }
  const served = `${title[1]}\n${sections[1]}`.replace(/\s+/g, " ");
  return createHash("sha256").update(served).digest("hex").slice(0, 16);
}

/** `2026-09` or `2026-09.2` → `{ month: "2026-09", revision: 2 }`; null otherwise. */
export function parsePolicyVersion(version) {
  const match = /^(\d{4}-(?:0[1-9]|1[0-2]))(?:\.([2-9]|[1-9]\d+))?$/.exec(
    version,
  );
  return match
    ? { month: match[1], revision: match[2] ? Number(match[2]) : 1 }
    : null;
}

/** Whether version `a` comes after version `b`: a later month, or a later revision of the same one. */
export function isLaterVersion(a, b) {
  const [left, right] = [parsePolicyVersion(a), parsePolicyVersion(b)];
  if (!left || !right) return false;
  return left.month === right.month
    ? left.revision > right.revision
    : left.month > right.month;
}

/** The month the pages' dates require of the version: the newer accepted page's. */
export function requiredPolicyVersion(datesByPage) {
  return ACCEPTED_PAGES.map((page) => monthOf(datesByPage[page]))
    .sort()
    .at(-1);
}

function readPages() {
  return Object.fromEntries(
    Object.entries(PINNED_PAGES).map(([page, pin]) => [
      page,
      readRepo(pin.path),
    ]),
  );
}

test("LEGAL_POLICY_VERSION, or the version due once live, is the month of the newer Terms or Privacy date", () => {
  const version = readPolicyVersion(readRepo(POLICY_VERSION_SOURCE));
  const parsed = parsePolicyVersion(version);
  assert.ok(
    parsed,
    `LEGAL_POLICY_VERSION must be YYYY-MM, or YYYY-MM.N (N ≥ 2) for a later revision in the same month; got ${JSON.stringify(version)}`,
  );
  const pages = readPages();
  const dates = Object.fromEntries(
    ACCEPTED_PAGES.map((page) => [page, readLastUpdated(pages[page])]),
  );
  if (VERSION_DUE_ONCE_LIVE !== null) {
    assert.ok(
      isLaterVersion(VERSION_DUE_ONCE_LIVE, version),
      `VERSION_DUE_ONCE_LIVE (${VERSION_DUE_ONCE_LIVE}) must be later than LEGAL_POLICY_VERSION (${version}). ` +
        "Once the constant has moved to it, set it back to null.",
    );
  }
  const stamped = VERSION_DUE_ONCE_LIVE ?? version;
  assert.equal(
    parsePolicyVersion(stamped).month,
    requiredPolicyVersion(dates),
    `The version (${stamped}) must be the month of the newer of Terms (${dates.terms}) and Privacy (${dates.privacy}). ` +
      "A page whose date moved needs its version named in VERSION_DUE_ONCE_LIVE, and the constant moved to it once " +
      "the page is live, which asks every member to accept again; a constant that moved needs the page date that " +
      "justifies it. A second material revision in the same month keeps the date and takes the next suffix " +
      "(2026-09 → 2026-09.2). spec/behavior/legal.md § Changing a page.",
  );
});

test("LEGAL_POLICY_VERSION matches its pin", () => {
  assert.equal(
    readPolicyVersion(readRepo(POLICY_VERSION_SOURCE)),
    PINNED_POLICY_VERSION,
    "LEGAL_POLICY_VERSION differs from PINNED_POLICY_VERSION. If the page it stamps is live, " +
      "move the pin with it and set VERSION_DUE_ONCE_LIVE back to null. If a merge brought back an older value, keep the pinned one: " +
      "an older value asks nobody again, and members who accepted the earlier text keep a stamp naming it.",
  );
});

for (const [page, pin] of Object.entries(PINNED_PAGES)) {
  test(`${page}: the served date and text match their pin`, () => {
    const source = readRepo(pin.path);
    const lastUpdated = readLastUpdated(source);
    monthOf(lastUpdated);
    const fingerprint = textFingerprint(source);
    const accepted = ACCEPTED_PAGES.includes(page);
    assert.equal(
      fingerprint,
      pin.fingerprint,
      `${pin.path}: the served text changed (fingerprint ${fingerprint}, pinned ${pin.fingerprint}). ` +
        "Decide whether the change is material. If it is, move lastUpdated" +
        (accepted
          ? " and name the new version in VERSION_DUE_ONCE_LIVE (LEGAL_POLICY_VERSION follows once the page is live, which asks every member to accept again); if lastUpdated already names this month, keep it and give the version the next suffix (2026-09 → 2026-09.2)"
          : "") +
        ". If it isn't, leave the date alone. Either way, update this page's row in PINNED_PAGES " +
        "(scripts/ci/__tests__/legal-policy-version.test.mjs) and say which you chose in the PR.",
    );
    assert.equal(
      lastUpdated,
      pin.lastUpdated,
      `${pin.path}: lastUpdated moved to "${lastUpdated}" (pinned "${pin.lastUpdated}"). ` +
        "Update this page's row in PINNED_PAGES with the date" +
        (accepted
          ? ", and name the new version in VERSION_DUE_ONCE_LIVE"
          : "") +
        ".",
    );
  });
}

test("the rules fail on the drifts they exist for", () => {
  // The #2306 case: Privacy dated September, the constant still March.
  assert.equal(
    requiredPolicyVersion({ terms: "March 2026", privacy: "September 2026" }),
    "2026-09",
  );
  assert.notEqual(
    requiredPolicyVersion({ terms: "March 2026", privacy: "September 2026" }),
    "2026-03",
  );
  // A year boundary compares by year first.
  assert.equal(
    requiredPolicyVersion({ terms: "December 2026", privacy: "January 2027" }),
    "2027-01",
  );
  assert.throws(() => monthOf("Sept 2026"), /<Month> <YYYY>/);

  // A second material revision in a month already used takes a suffix.
  assert.deepEqual(parsePolicyVersion("2026-09"), {
    month: "2026-09",
    revision: 1,
  });
  assert.deepEqual(parsePolicyVersion("2026-09.2"), {
    month: "2026-09",
    revision: 2,
  });
  assert.deepEqual(parsePolicyVersion("2026-09.10"), {
    month: "2026-09",
    revision: 10,
  });
  for (const bad of [
    "2026-09.1",
    "2026-09.0",
    "2026-09.02",
    "2026-09b",
    "2026-13",
    "2026-9",
    "2026-09-27",
  ]) {
    assert.equal(parsePolicyVersion(bad), null, bad);
  }
  assert.throws(() => monthOf("2026-09"), /<Month> <YYYY>/);

  // A version due once live has to be ahead of the one in force.
  assert.ok(isLaterVersion("2026-12", "2026-11.2"));
  assert.ok(isLaterVersion("2026-11.10", "2026-11.2"));
  assert.ok(isLaterVersion("2027-01", "2026-12.3"));
  for (const [due, inForce] of [
    ["2026-12", "2026-12"],
    ["2026-11", "2026-11.2"],
    ["2026-11.2", "2026-12"],
    ["December 2026", "2026-11.2"],
  ]) {
    assert.equal(isLaterVersion(due, inForce), false, `${due} ${inForce}`);
  }

  // The #2480 case: the text moves and the date doesn't.
  const page = (paragraph) =>
    `const sections = [\n  { heading: "1. A", paragraphs: ["${paragraph}"] },\n];\n` +
    `export default function P() { return <LegalDocument title="T" lastUpdated="March 2026" sections={sections} />; }\n`;
  assert.notEqual(
    textFingerprint(page("old wording")),
    textFingerprint(page("new wording")),
  );
  // Reformatting isn't an edit.
  assert.equal(
    textFingerprint(page("same")),
    textFingerprint(page("same").replace("{ heading", "{\n    heading")),
  );

  // A second or computed date can't slip past the reader.
  assert.throws(
    () => readLastUpdated(`lastUpdated="March 2026" lastUpdated="May 2026"`),
    /exactly one/,
  );
  assert.throws(() => readLastUpdated(`lastUpdated={DATE}`), /exactly one/);
  assert.equal(readLastUpdated(`lastUpdated={"May 2026"}`), "May 2026");
  assert.throws(
    () =>
      readPolicyVersion(
        `export const LEGAL_POLICY_VERSION = "2026-09";\nLEGAL_POLICY_VERSION = "x";`,
      ),
    /exactly one/,
  );
  assert.throws(
    () => readPolicyVersion(`export const LEGAL_POLICY_VERSION = VERSION;`),
    /exactly one/,
  );
});
