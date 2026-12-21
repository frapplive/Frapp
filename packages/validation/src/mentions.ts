/**
 * `@`-mention parsing, shared by every surface that needs to agree on who a
 * mention refers to.
 *
 * Resolution runs **server-side at send time** and the result is stored on the
 * message. That is a security boundary, not a convenience: mentions override a
 * per-channel mute in the push rules, so a client-supplied mention list would
 * let any member force a push to any other member in a channel they had
 * deliberately muted. This module is shared so the API's authoritative pass and
 * any client-side preview highlight cannot disagree about what an `@`-token
 * means — but only the API's result is ever persisted.
 */

/** The minimum a mention candidate needs to be resolvable against. */
export interface MentionCandidate {
  /** `users.id` — the application id, not `supabase_auth_id`. */
  user_id: string;
  display_name: string;
  /**
   * True for a member's nickname standing beside their real name
   * (`withNicknameAliases`, #8231). An alias is tried only when no real name
   * answers the token, so a nickname can't take a mention from the member
   * whose name it copies, and it never makes a role's name ambiguous.
   */
  alias?: boolean;
  /**
   * The member's real name where `display_name` shows their nickname (the
   * mention picker, #8231), so typing either finds them.
   */
  real_name?: string;
}

/**
 * Longest plausible mention token. Display names are the only thing a token can
 * resolve to, and a bound keeps a pathological message from turning into a
 * quadratic scan against the whole member list.
 */
const MAX_TOKEN_LENGTH = 64;

/** The longest label a mention pick may carry: the token bound (#3835). */
export const MAX_MENTION_LABEL_LENGTH = MAX_TOKEN_LENGTH;

/**
 * `@` followed by a run of name-ish characters.
 *
 * By itself it does not span whitespace: `@Jane Doe` yields the token `Jane`,
 * which the `firstWord` tier below resolves when it is unambiguous. Matching
 * across spaces blindly would make `@jane and bob` try to resolve "jane and
 * bob". A name with a space in it is read whole only when the caller says it
 * is a name someone holds ({@link MentionSpanOptions.names}).
 *
 * The lookbehind stops `email@example.com` from producing a token. It is
 * Unicode-aware rather than `\w`-based, or `josé@example.com` would slip
 * through: `é` is not `\w`, so it would read as a word boundary and hand back
 * `example.com`.
 *
 * The body is Unicode too, for the same reason in reverse — `\w` is ASCII, so
 * an ASCII-only pattern cannot match `@Ángela` at all, and a name like
 * `O'Brien` would tokenise as `O`. Apostrophes (both kinds), hyphens and dots
 * are allowed *inside* a token but the token must **end** on a letter or digit,
 * so `@jane.` at the end of a sentence yields `jane` rather than `jane.` —
 * which no tier would have matched, silently dropping the mention.
 *
 * The run is captured whole rather than capped at `MAX_TOKEN_LENGTH`, so that
 * an over-long run is *rejected* below instead of silently truncated to the
 * bound — a truncated token is still a valid prefix, and the prefix tier would
 * happily resolve it to a member the author never named. Message length is
 * already bounded upstream, so the open-ended run is safe.
 */
const MENTION_TOKEN =
  /(?<![\p{L}\p{N}\p{M}_@])@(\p{L}[\p{L}\p{M}\p{N}_'’.-]*[\p{L}\p{M}\p{N}]|\p{L}\p{M}*)/gu;

/**
 * Fold a name or token to its comparable core: lowercase, and everything that
 * is not a letter or digit removed.
 *
 * This is what lets `@obrien` reach "Sean O'Brien" and `@maryjane` reach
 * "Mary-Jane Watson". Comparing raw strings would make any name carrying an
 * apostrophe or hyphen reachable only by its first word.
 */
function fold(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");
}

/**
 * A name or token as the resolver compares it (`fold`), for a caller that has
 * to ask "does this token name that role" before it has a full candidate set:
 * the API, deciding whether a send needs the sender's permissions at all.
 */
export function foldMentionName(value: string): string {
  return fold(value);
}

/**
 * Shortest token allowed to resolve by *prefix*.
 *
 * A one-character prefix is not a mention, it is a coin flip: `@A` would match
 * whichever single member happens to start with A. The exact tiers above still
 * accept a one-character token, so a member genuinely named a single character
 * stays reachable — this only stops the loosest tier from guessing.
 */
const MIN_PREFIX_LENGTH = 2;

/** Where one `@`-token sits in a message body. */
export interface MentionSpan {
  /** Index of the `@` itself. */
  start: number;
  /** Index one past the token's last character. */
  end: number;
  /** The token, without the leading `@` — what the resolver matches on. */
  token: string;
}

/** What a caller knows that the bare tokenizer does not. */
export interface MentionSpanOptions {
  /**
   * Names with a space in them that someone can be mentioned by, from
   * {@link spacedMentionNames}: members' display names and role names
   * (2026-11-09, #3825: "Winston Hewitt" is mentionable as written). After an
   * `@`, text that spells one of them, ignoring case, is one token, tried in
   * the order given: longest first, after any picked labels (#3835). Without the list every token stops at whitespace, as
   * all of them did before.
   */
  names?: readonly string[];
  /**
   * Which reading of an `@` to keep when a spaced name and the bare token both
   * fit: the first one this accepts, the spaced name tried first. A renderer
   * passes "did this ping someone", so a body written before spaced names
   * (`@Jane Doe`, which pinged a member named "Jane") keeps its `@Jane` chip.
   * Left out, the spaced name wins, which is the resolver's reading.
   */
  accept?: (token: string) => boolean;
}

/** What may not follow a spaced name: more of a word. */
const WORD_CONTINUES = /^[\p{L}\p{N}\p{M}_]/u;

/**
 * The spaced name `content` spells at `from` (just past an `@`), as written
 * there, or `null`. `names` is longest first, so "Sam Abernathy Jr" is tried
 * before "Sam Abernathy".
 */
function spacedNameAt(
  content: string,
  from: number,
  names: readonly string[],
): string | null {
  for (const name of names) {
    const written = content.slice(from, from + name.length);
    if (written.length !== name.length) continue;
    if (written.toLowerCase() !== name.toLowerCase()) continue;
    if (WORD_CONTINUES.test(content.slice(from + name.length))) continue;
    return written;
  }
  return null;
}

/**
 * Every `@`-token in a message body **with its position**, in source order.
 *
 * The positional twin of `extractMentionTokens`, and the reason this module is
 * shared at all: a surface that highlights mentions in rendered text needs to
 * know which characters to wrap, and re-deriving that from its own regex is how
 * a highlight starts disagreeing with the resolution that actually sent the
 * notification — a message that paints `@Sam` as a mention nobody was notified
 * about, or the reverse. Both functions walk `MENTION_TOKEN`, so they cannot,
 * provided the caller passes the same `names` the send was read with (the
 * roster's and roles', {@link spacedMentionNames}).
 *
 * Unlike `extractMentionTokens` this does **not** deduplicate: three `@jane`s
 * in a sentence are three spans, because all three are on screen. It applies
 * the same `MAX_TOKEN_LENGTH` rejection, so a run the resolver refuses to
 * resolve is also a run nothing highlights.
 *
 * A span says only "this is a mention-shaped token". Whether it resolves to a
 * member needs `matchMentionCandidate` and a roster, which a renderer holding
 * nothing but `content` does not have — see `resolveMentions` for that half.
 */
export function findMentionSpans(
  content: string,
  options: MentionSpanOptions = {},
): MentionSpan[] {
  const names = options.names ?? [];
  const spans: MentionSpan[] = [];
  // A spaced name can run past a later `@` only if a name holds one; skipping
  // any match inside the last span keeps spans from overlapping regardless.
  let floor = 0;
  for (const match of content.matchAll(MENTION_TOKEN)) {
    // `match.index` is the `@`: the lookbehind is zero-width, so it does not
    // move the match start.
    const start = match.index;
    if (start < floor) continue;
    const bare = match[1];
    const readings: string[] = [];
    const spaced =
      names.length > 0 ? spacedNameAt(content, start + 1, names) : null;
    if (spaced !== null) readings.push(spaced);
    if (bare && bare.length <= MAX_TOKEN_LENGTH) readings.push(bare);
    const token = options.accept ? readings.find(options.accept) : readings[0];
    if (token === undefined) continue;
    const end = start + 1 + token.length;
    spans.push({ start, end, token });
    floor = end;
  }
  return spans;
}

/** Every distinct `@`-token in a message body, in order of first appearance. */
export function extractMentionTokens(
  content: string,
  options: MentionSpanOptions = {},
): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const { token } of findMentionSpans(content, options)) {
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push(token);
  }
  return tokens;
}

/**
 * A name as a spaced mention spells it: trimmed, runs of whitespace as one
 * space. `null` when the name has no space (the bare tokenizer reads it), or
 * when it could not be read back whole: every word must be made of the
 * characters a token may hold, the first opening on a letter and the last
 * ending on a letter or digit, within `MAX_TOKEN_LENGTH`. "Sam (VP)" is not
 * one, and a picker inserts its reduced label instead ({@link mentionLabelFor}).
 *
 * The word rule also keeps CommonMark out of it: no `*`, `[` or backtick can
 * be in a spaced name, so the text a renderer sees is the text that was sent.
 */
function spacedMentionName(displayName: string): string | null {
  const name = displayName.trim().replace(/\s+/g, " ");
  if (!name.includes(" ") || name.length > MAX_TOKEN_LENGTH) return null;
  return SPACED_NAME.test(name) ? name : null;
}

const SPACED_NAME =
  /^\p{L}[\p{L}\p{M}\p{N}_'’.-]*(?: [\p{L}\p{M}\p{N}_'’.-]+)*(?<=[\p{L}\p{M}\p{N}])$/u;

/**
 * The names a chapter's members and roles can be mentioned by with a space in
 * them, for {@link MentionSpanOptions.names}: longest first, one per spelling.
 *
 * Both sides build it from the same roster and roles, the API to resolve a
 * send and each client to chip what was sent, so "is `@Winston Hewitt` one
 * mention" has one answer.
 */
export function spacedMentionNames(
  members: readonly Pick<MentionCandidate, "display_name">[] = [],
  roleNames: readonly string[] = [],
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  const add = (raw: string) => {
    const name = spacedMentionName(raw);
    if (name === null) return;
    // `@Frapp` is the assistant's (#4713), so no name may read on past it:
    // "Frapp What" must not take `@Frapp what do I owe` from Ask and post it.
    if (opensOnAskHandle(name)) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    names.push(name);
  };
  for (const member of members) add(member.display_name);
  for (const role of roleNames) add(role);
  return names.sort((a, b) => b.length - a.length);
}

/**
 * Resolve one token to a member, fail-closed.
 *
 * Tiers, most specific first: exact user id → exact display name → name without
 * spaces → first word → unique prefix. **Ambiguity at any tier returns `null`**
 * rather than falling through to a looser one — if two members share a first
 * name, `@jane` resolves to neither, because silently picking one would send a
 * notification to the wrong person and, worse, look correct to the sender.
 *
 * Mirrors the tiering the web slash-command dispatcher already uses, so a
 * mention and a `/`-command addressed the same way reach the same member.
 */
export function matchMentionCandidate<T extends MentionCandidate>(
  candidates: readonly T[],
  token: string,
): T | null {
  return matchTiers(candidates, token, Number.POSITIVE_INFINITY);
}

/**
 * How many of {@link matchMentionCandidate}'s tiers name a member *exactly*:
 * their id, their display name, or their display name folded. The rest (first
 * word, prefix) are shorthand, which a role named in full outranks.
 */
const EXACT_TIERS = 3;

/**
 * The resolver's tiers for `token`, most specific first. Empty for a token
 * that is blank once trimmed.
 */
function tierPredicates<T extends MentionCandidate>(
  token: string,
): Array<(m: T) => boolean> {
  const needle = token.trim().toLowerCase();
  if (needle.length === 0) return [];
  const folded = fold(token);

  const lower = (s: string) => s.toLowerCase();
  const firstWord = (s: string) => s.toLowerCase().split(/\s+/)[0] ?? "";

  return [
    (m) => m.user_id.toLowerCase() === needle,
    (m) => lower(m.display_name) === needle,
    // Folded comparison, so punctuation in a name is not a barrier to naming
    // them: `@obrien` → "Sean O'Brien", `@maryjane` → "Mary-Jane Watson".
    (m) => folded.length > 0 && fold(m.display_name) === folded,
    (m) => firstWord(m.display_name) === needle,
    (m) => folded.length > 0 && fold(firstWord(m.display_name)) === folded,
    // Prefix is the only guessing tier, so it carries the length floor. Without
    // it, any token that folds to a single character — which a truncated or
    // single-letter mention does — resolves to whichever member happens to
    // start that way, and a mention overrides an explicit mute.
    (m) =>
      folded.length >= MIN_PREFIX_LENGTH &&
      fold(m.display_name).startsWith(folded),
  ];
}

function matchTiers<T extends MentionCandidate>(
  candidates: readonly T[],
  token: string,
  tierLimit: number,
): T | null {
  const tiers = tierPredicates<T>(token).slice(0, tierLimit);
  // Real names first, through every tier; nicknames (#8231) only when no real
  // name answers at all. So "Jordan" as one member's nickname can't take
  // `@Jordan` from Jordan Reyes, and "Chris Lee" can't tie with Chris Lee.
  const real = candidates.filter((m) => !m.alias);
  const aliases = candidates.filter((m) => m.alias);
  for (const pool of [real, aliases]) {
    for (const pred of tiers) {
      const hits = pool.filter(pred);
      // One member can stand under two names: hits that are all the same
      // member are that member, not a tie.
      if (hits.length > 0 && new Set(hits.map((m) => m.user_id)).size === 1)
        return hits[0]!;
      // A tie reaches nobody, and never falls through to a nickname.
      if (hits.length > 1) return null;
    }
  }
  return null;
}

/**
 * A member a mention picker wrote into a body (#3835, Shawn 2026-11-13): who
 * was picked, and the label it wrote after the `@` ({@link mentionPickLabel}).
 *
 * The body stays `@Jane Doe`, which every reader already draws (both clients,
 * every shipped mobile build, push text, search); the id rides beside it on
 * the send (`mention_picks`). Without it the server had only the name, and a
 * name the roster no longer holds (she left, or renamed, after the picker's
 * roster loaded) was read as `@Jane`, which the first-word tier could hand to
 * another member: a push past her mute, to the wrong person.
 */
export interface MentionPick {
  /** `users.id` of the member picked. */
  user_id: string;
  /** What the picker wrote after the `@`, exactly. */
  label: string;
}

/** Most picks one message carries; more is not a message, it is a list. */
export const MAX_MENTION_PICKS = 50;

/**
 * The picks a draft holds after one more: the newest pick of a label wins,
 * newest first, up to {@link MAX_MENTION_PICKS}. Every field that keeps `@`
 * picks (the composer, the Forward comment) adds them through this, so a
 * comment and a post resolve the same picks the same way (#4907).
 */
export function withMentionPick(
  held: readonly MentionPick[],
  pick: MentionPick,
): MentionPick[] {
  return withLabelPick(held, pick);
}

/**
 * The one rule behind {@link withMentionPick} and {@link withRolePick}: a
 * pick of a label replaces the one held, newest first, up to
 * {@link MAX_MENTION_PICKS}.
 */
function withLabelPick<T extends { label: string }>(
  held: readonly T[],
  pick: T,
): T[] {
  return [pick, ...held.filter((kept) => kept.label !== pick.label)].slice(
    0,
    MAX_MENTION_PICKS,
  );
}

/**
 * The one rule behind {@link mentionPicksIn} and {@link rolePicksIn}: each
 * pick whose label `content` still writes as a whole `@` token, the first
 * for a label winning, at most {@link MAX_MENTION_PICKS}, each copied by
 * `copy` so nothing but the pick's own fields goes out.
 */
function labelPicksIn<T extends { label: string }>(
  content: string,
  picks: readonly T[],
  copy: (pick: T) => T,
): T[] {
  const written = labelsWrittenIn(
    content,
    picks.map((pick) => pick.label),
  );
  const seen = new Set<string>();
  const kept: T[] = [];
  for (const pick of picks) {
    if (kept.length >= MAX_MENTION_PICKS) break;
    if (!written.has(pick.label) || seen.has(pick.label)) continue;
    seen.add(pick.label);
    kept.push(copy(pick));
  }
  return kept;
}

/** A pick's label as a spaced name, or `null` when it has no space or can't be one. */
function spacedPickLabel(label: string): string | null {
  // A label that opens on `@Frapp` is read as the handle, never as a pick.
  if (opensOnAskHandle(label)) return null;
  return spacedMentionName(label) === label ? label : null;
}

/**
 * The picks `content` still writes: each whose label is read as a token there,
 * one per label, at most {@link MAX_MENTION_PICKS}. What a send stores
 * (`metadata.mention_picks`) so a later edit reads the same `@`s the same
 * way, and what a client sends: picks made in a draft whose text has since
 * been deleted are dropped here, not resolved.
 *
 * **One label is one member: the first pick for it in `picks` wins.** So a
 * caller lists the picks it trusts most first: the newest (a member who
 * deleted `@Chris Lee` and picked the other Chris Lee meant the second), and
 * an edit's own picks ahead of the stored ones. Two members sharing a name
 * can't both be reached by one label, since the text can't say which `@` was
 * which; the one picked last is.
 */
export function mentionPicksIn(
  content: string,
  picks: readonly MentionPick[],
): MentionPick[] {
  return labelPicksIn(content, picks, (pick) => ({
    user_id: pick.user_id,
    label: pick.label,
  }));
}

/**
 * The picks' labels that hold a space, longest first, so a draft's read
 * takes "@Jane Doe" whole before "@Jane". The one list behind a send's read
 * of its picks ({@link labelsWrittenIn}) and a field's ({@link pickedMentionSpans}).
 */
function spacedPickNames(labels: Iterable<string>): string[] {
  return [...labels]
    .map(spacedPickLabel)
    .filter((name): name is string => name !== null)
    .sort((a, b) => b.length - a.length);
}

/** Which of `labels` `content` still writes as a whole `@` token. */
function labelsWrittenIn(
  content: string,
  labels: readonly string[],
): Set<string> {
  if (labels.length === 0) return new Set();
  const wanted = new Set(labels);
  return new Set(
    findMentionSpans(content, {
      names: spacedPickNames(wanted),
      accept: (token) => !token.includes(" ") || wanted.has(token),
    }).map((span) => span.token),
  );
}

/**
 * The picks a message row stores (`metadata.mention_picks`), read
 * defensively: anything that isn't a list of `{ user_id, label }` strings
 * reads as no picks, which resolves the body by name as before.
 */
export function readMentionPicks(value: unknown): MentionPick[] {
  return readPickEntries(value, "user_id")
    .slice(0, MAX_MENTION_PICKS)
    .map(({ id, label }) => ({ user_id: id, label }));
}

/**
 * A stored list of picks read defensively, for any kind of pick: every entry
 * that is an object with a non-empty string under `idKey` and a non-empty
 * string `label`, in order, and nothing else. Not a list reads as none. The
 * one reader behind {@link readMentionPicks} and a draft's stored task picks
 * (`draftPicksFrom`), so the two can't come to read the same shape two ways.
 */
export function readPickEntries(
  value: unknown,
  idKey: string,
): { id: string; label: string }[] {
  if (!Array.isArray(value)) return [];
  const entries: { id: string; label: string }[] = [];
  for (const entry of value as unknown[]) {
    if (!entry || typeof entry !== "object") continue;
    const { [idKey]: id, label } = entry as Record<string, unknown>;
    if (typeof id !== "string" || typeof label !== "string") continue;
    if (!id || !label) continue;
    entries.push({ id, label });
  }
  return entries;
}

/**
 * Who each picked label reaches: for every label, the picked members still in
 * the chapter under the name it was written from. A label whose member left,
 * or renamed so the label no longer spells them, reaches nobody (an empty
 * list), and never falls through to the name tiers: a wrong recipient is
 * worse than none (`spec/behavior/chat/README.md` § Mentions).
 *
 * The name check is what keeps a pick honest. Without it a sender could
 * write `@pizza` with anyone's id beside it and ping them under a word that
 * names nobody; with it, a pick reaches only someone the text already names.
 */
function pickedTargets(
  candidates: readonly MentionCandidate[],
  picks: readonly MentionPick[],
): Map<string, string[]> {
  const byId = new Map(candidates.map((member) => [member.user_id, member]));
  const targets = new Map<string, string[]>();
  // One label, one member: the first pick for it (`mentionPicksIn`).
  for (const pick of picks) {
    if (targets.has(pick.label)) continue;
    const ids: string[] = [];
    targets.set(pick.label, ids);
    const member = byId.get(pick.user_id);
    if (!member) continue;
    const folded = fold(pick.label);
    if (folded.length === 0 || fold(member.display_name) !== folded) continue;
    // `@Frapp` is the assistant's for every sender (#4713), a pick included:
    // a label that is the handle, or opens on it, is claimed, so it reaches
    // nobody, as the name tiers have it.
    if (opensOnAskHandle(pick.label)) continue;
    ids.push(member.user_id);
  }
  return targets;
}

/**
 * A role, tier or group a message's `@Name` reached, saved by id beside the
 * text (#7612, `metadata.role_picks`), as {@link MentionPick} saves a member.
 * The text stays `@Name`; the id is what still points at the set after it is
 * renamed, so a later reader can draw the mention right.
 *
 * Only the server writes them, from what its own resolve reached
 * ({@link resolveMentionTargets}), so a stored pick never names a set the
 * message did not ping.
 */
export interface MentionRolePick {
  kind: (typeof ROLE_PICK_KINDS)[number];
  /** The role's, tier's or group's id (`MentionRole.role_id`). */
  id: string;
  /** The token as written after the `@`. */
  label: string;
}

/**
 * The kinds of set a role pick names (#7612), the one list behind
 * {@link MentionRolePick}'s `kind`, the API's `RolePickDto` and
 * {@link readRolePicks}, so a new kind can't be written by one and dropped
 * by another.
 */
export const ROLE_PICK_KINDS = ["role", "tier", "group"] as const;

/**
 * Stored role picks (`metadata.role_picks`, #7612) read defensively: every
 * entry with a known `kind` that {@link readPickEntries} reads (a non-empty
 * string `id` and `label`), in order, at most {@link MAX_MENTION_PICKS}.
 * Anything else reads as none, which a reader treats as a message from
 * before picks: matched by name.
 */
export function readRolePicks(value: unknown): MentionRolePick[] {
  if (!Array.isArray(value)) return [];
  const picks: MentionRolePick[] = [];
  for (const entry of value as unknown[]) {
    if (picks.length >= MAX_MENTION_PICKS) break;
    const kind = (entry as { kind?: unknown } | null)?.kind;
    if (!isRolePickKind(kind)) continue;
    const [read] = readPickEntries([entry], "id");
    if (read) picks.push({ kind, id: read.id, label: read.label });
  }
  return picks;
}

function isRolePickKind(value: unknown): value is MentionRolePick["kind"] {
  return (ROLE_PICK_KINDS as readonly unknown[]).includes(value);
}

/**
 * An edit's role picks (#7612): the new body's own, plus each stored pick
 * whose label the new body still writes and the new resolve gave no pick, so
 * an edit made after the role was renamed, or while the roster couldn't be
 * read, keeps the id the send saved. A label the edit took out takes its
 * pick with it. At most {@link MAX_MENTION_PICKS}.
 */
export function editedRolePicks(
  content: string,
  resolved: readonly MentionRolePick[],
  stored: readonly MentionRolePick[],
): MentionRolePick[] {
  const reached = new Set(resolved.map((pick) => pick.label));
  const written = labelsWrittenIn(
    content,
    stored.map((pick) => pick.label),
  );
  return [
    ...resolved,
    ...stored.filter(
      (pick) => written.has(pick.label) && !reached.has(pick.label),
    ),
  ].slice(0, MAX_MENTION_PICKS);
}

/** A role pick's id: the API takes a UUID only (`RolePickDto`). */
const ROLE_PICK_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The pick a composer holds when a role, tier or group is picked from its
 * `@` list (#7614): its saved id beside the label the pick wrote, so a send
 * can carry it as `role_picks`. `null` for a row that has no id of its own
 * to send (`@here`, whose row id is the Everyone role's with a suffix), which
 * the server saves no pick for either.
 */
export function rolePickFor(
  role: { role_id: string; kind?: MentionRolePick["kind"] | string },
  label: string,
): MentionRolePick | null {
  if (!ROLE_PICK_ID.test(role.role_id) || !label) return null;
  const kind = isRolePickKind(role.kind) ? role.kind : "role";
  return { kind, id: role.role_id, label };
}

/**
 * The role picks a draft holds after one more: the newest pick of a label
 * wins, newest first, up to {@link MAX_MENTION_PICKS}, as
 * {@link withMentionPick} keeps a member's.
 */
export function withRolePick(
  held: readonly MentionRolePick[],
  pick: MentionRolePick,
): MentionRolePick[] {
  return withLabelPick(held, pick);
}

/**
 * The role picks `content` still writes (#7614): each whose label is read
 * as a whole `@` token there, one per label (the first in `picks` wins), at
 * most {@link MAX_MENTION_PICKS}. What a composer sends as `role_picks`, as
 * {@link mentionPicksIn} is for a member's: a pick whose words were since
 * deleted is dropped here.
 */
export function rolePicksIn(
  content: string,
  picks: readonly MentionRolePick[],
): MentionRolePick[] {
  return labelPicksIn(content, picks, (pick) => ({
    kind: pick.kind,
    id: pick.id,
    label: pick.label,
  }));
}

/** Where a picked `@` stands in a draft, and what it picked. */
export interface PickedMentionSpan extends MentionSpan {
  /** A person (`MentionPick`) or a role, tier or group (`MentionRolePick`). */
  pick: "person" | "role";
  /** The person's `users.id`, or the role's, tier's or group's id. */
  id: string;
}

/**
 * Each `@` in `content` that writes one of the draft's picks whole, with its
 * place, so a field can draw it as the chip the sent message will draw. Read
 * the way {@link mentionPicksIn} and {@link rolePicksIn} read the draft for
 * its send: a pick whose words were changed or cut is no longer a chip, and
 * a typed `@` that was never picked stays words. A label a person and a role
 * share is the role's, as the message draws it (chat-core's
 * markdown-mentions looks a token up among the role chips first).
 */
export function pickedMentionSpans(
  content: string,
  people: readonly MentionPick[],
  roles: readonly MentionRolePick[],
): PickedMentionSpan[] {
  if (people.length === 0 && roles.length === 0) return [];
  const byLabel = new Map<string, { pick: "person" | "role"; id: string }>();
  for (const person of people) {
    byLabel.set(person.label, { pick: "person", id: person.user_id });
  }
  // The role's after the person's, so it wins a shared label.
  for (const role of roles) {
    byLabel.set(role.label, { pick: "role", id: role.id });
  }
  return findMentionSpans(content, {
    names: spacedPickNames(byLabel.keys()),
    accept: (token) => byLabel.has(token),
  }).map((span) => ({ ...span, ...byLabel.get(span.token)! }));
}

/**
 * The picks an edit of a saved message starts from, so the `@`s it already
 * wrote draw as chips and stay picks (#8371). People: its stored picks, and
 * each member it reached (`mentioned`, the server's resolve) by the label a
 * pick writes for them (`mentionPickLabel`). Roles: its saved role picks, or,
 * where none were saved (a scheduled message keeps none), each role the
 * viewer may ping by the label a pick writes for it, as its send reaches it
 * by name. Only what the words still write whole is kept.
 */
export function editMentionPicks(
  content: string,
  saved: {
    people?: readonly MentionPick[] | null;
    mentioned?: readonly string[] | null;
    rolePicks?: readonly MentionRolePick[] | null;
  },
  roster: {
    members: readonly MentionCandidate[];
    roles: readonly {
      role_id: string;
      name: string;
      mentionable: boolean;
      kind?: string;
    }[];
  },
): { people: MentionPick[]; roles: MentionRolePick[] } {
  const reached = new Set(saved.mentioned ?? []);
  // A label two members share can't say which one was picked (`mentioned`
  // also holds a reply's quoted author and whom a role reached), so it stays
  // the server's: the message's own stored pick keeps it.
  const named = roster.members
    .filter((member) => !member.alias)
    .map((member) => ({
      user_id: member.user_id,
      label: mentionPickLabel(member.display_name),
    }));
  const shared = new Set(
    named
      .map((pick) => pick.label)
      .filter((label, at, all) => all.indexOf(label) !== at),
  );
  const people = mentionPicksIn(content, [
    ...(saved.people ?? []),
    ...named.filter(
      (pick) => reached.has(pick.user_id) && !shared.has(pick.label),
    ),
  ]);
  const rolePicks = saved.rolePicks?.length
    ? saved.rolePicks
    : roster.roles
        .filter((role) => role.mentionable)
        .map((role) => rolePickFor(role, mentionPickLabel(role.name)))
        .filter((pick): pick is MentionRolePick => pick !== null);
  return { people, roles: rolePicksIn(content, rolePicks) };
}

/** A message's resolve: who it pings, and the sets it reached by name. */
export interface MentionTargets {
  /** Every `users.id` mentioned, exactly as {@link resolveMentions} returns. */
  mentions: string[];
  /**
   * One entry per role, tier or group a token reached that this sender may
   * ping, once each, at most {@link MAX_MENTION_PICKS}. None for `@here` (no
   * id of its own), for a name two roles or two tiers share (it reaches
   * nobody), or for a set the sender may not ping (consumed, reaches nobody).
   */
  rolePicks: MentionRolePick[];
}

/**
 * Every `users.id` mentioned in `content`, resolved against `candidates`.
 *
 * Unresolvable tokens are dropped silently — an `@` in prose is not an error,
 * and a message that fails to send because someone wrote "email me @ noon"
 * would be a worse bug than a missed highlight. Order follows first appearance;
 * duplicates collapse.
 *
 * `picks` are the members a picker wrote into the body ({@link MentionPick}):
 * a token spelling a picked label exactly reaches that member or nobody, ahead
 * of every role and name tier. Every other token, a hand-typed `@Jane` and
 * any body from a client that sends no picks, resolves by name as before.
 *
 * `candidates` MUST be scoped to the chapter (and ideally the channel) the
 * message is being sent to. Passing a wider set would let a member mention
 * someone they cannot see, which the push tier would then act on.
 */
export function resolveMentions(
  content: string,
  candidates: readonly MentionCandidate[],
  roles: readonly MentionRole[] = [],
  picks: readonly MentionPick[] = [],
): string[] {
  return resolveMentionTargets(content, candidates, roles, picks).mentions;
}

/**
 * {@link resolveMentions}, plus the roles, tiers and groups its tokens reached
 * ({@link MentionRolePick}, #7612). One walk for both, so the picks a message
 * stores can't disagree with who it pinged.
 */
export function resolveMentionTargets(
  content: string,
  candidates: readonly MentionCandidate[],
  roles: readonly MentionRole[] = [],
  picks: readonly MentionPick[] = [],
): MentionTargets {
  if (candidates.length === 0) return { mentions: [], rolePicks: [] };

  const inChapter = new Set(candidates.map((member) => member.user_id));
  const resolved: string[] = [];
  const seen = new Set<string>();
  const add = (userId: string) => {
    if (seen.has(userId) || !inChapter.has(userId)) return;
    seen.add(userId);
    resolved.push(userId);
  };
  const rolePicks: MentionRolePick[] = [];
  const pickKeys = new Set<string>();
  const addRolePick = (role: MentionRole, label: string) => {
    if (rolePicks.length >= MAX_MENTION_PICKS) return;
    const kind = role.kind ?? "role";
    const key = `${kind}\u0000${role.role_id}\u0000${label}`;
    if (pickKeys.has(key)) return;
    pickKeys.add(key);
    rolePicks.push({ kind, id: role.role_id, label });
  };
  const picked = pickedTargets(candidates, picks);

  for (const token of extractMentionTokens(
    content,
    sendMentionReading(candidates, roles, picks),
  )) {
    const pickedIds = picked.get(token);
    if (pickedIds !== undefined) {
      pickedIds.forEach(add);
      continue;
    }
    const { target: role, hits } = matchMentionRole(candidates, roles, token);
    if (role !== undefined) {
      // A role token is consumed even when it reaches nobody, so a role this
      // sender may not ping never falls through to a member who happens to
      // share a prefix with it.
      if (role?.mentionable) {
        role.member_ids.forEach(add);
        for (const hit of hits) if (hit.mentionable) addRolePick(hit, token);
      }
      continue;
    }
    const member = matchMentionCandidate(candidates, token);
    if (member) add(member.user_id);
  }
  return { mentions: resolved, rolePicks };
}

/**
 * How a send reads its `@`s: the spaced names this chapter has, and which
 * reading wins where a spaced name and the bare token both fit. One function
 * for the resolver and for the API's "does this name a switched-off role"
 * pre-read, so the two can't read one body differently.
 *
 * - **A picked label is read as written** ({@link MentionPick}), whether or
 *   not the roster still holds it.
 * - **A role nobody holds lends no name.** It is no target
 *   (`matchMentionRole`), so it must not claim `@Vice President` from a member
 *   or a held role named "Vice".
 * - **A spaced name does not take a mention from someone the bare token names
 *   exactly, unless it is written as the name is.** With members "Jordan" and
 *   "Jordan Will", `@Jordan will you come` is Jordan: the words after the name
 *   are prose. `@Jordan Will`, capitalised as the picker writes it, is Jordan
 *   Will. Without this rule a member could rename themselves "Officers
 *   meeting" and take `@Officers meeting at 7` from the role; a wrong
 *   recipient is worse than none (§ Mentions), and a mention overrides a mute.
 *   Where the bare token names nobody exactly, case is ignored as before:
 *   `@winston hewitt` is Winston Hewitt.
 */
export function sendMentionReading(
  candidates: readonly MentionCandidate[],
  roles: readonly MentionRole[],
  picks: readonly MentionPick[] = [],
): MentionSpanOptions {
  const held = roles.filter((role) => role.member_ids.length > 0);
  const pickedLabels = new Set(picks.map((pick) => pick.label));
  const roster = spacedMentionNames(
    candidates,
    held.map((role) => role.name),
  );
  // A picked label is read whole even when the roster no longer has the
  // name (#3835): that is the stale case, and reading it as `@Jane` is how
  // it reached someone else.
  //
  // Picked labels come first, ahead of longer roster names: the picker wrote
  // `@Jane Doe`, so `@Jane Doe Smith` after it is Jane Doe and prose, not a
  // roster "Jane Doe Smith" the member never picked.
  const pickedSpaced = [...pickedLabels]
    .map(spacedPickLabel)
    .filter((name): name is string => name !== null)
    .sort((a, b) => b.length - a.length);
  const firsts = new Set(pickedSpaced.map((name) => name.toLowerCase()));
  const names = [
    ...pickedSpaced,
    ...roster.filter((name) => !firsts.has(name.toLowerCase())),
  ];
  if (names.length === 0) return {};
  const asWritten = new Set([...roster, ...pickedLabels]);
  const namesSomeoneExactly = (bare: string): boolean => {
    const folded = fold(bare);
    if (held.some((role) => fold(role.name) === folded)) return true;
    return tierPredicates<MentionCandidate>(bare)
      .slice(0, EXACT_TIERS)
      .some((pred) => candidates.some(pred));
  };
  return {
    names,
    accept: (token) => {
      const space = token.indexOf(" ");
      if (space === -1) return true;
      if (pickedLabels.has(token)) return true;
      // A one-word pick (`@Jane`) followed by more words stays the pick, as
      // a spaced one does: a roster "Jane Doe" doesn't take it.
      if (pickedLabels.has(token.slice(0, space))) return false;
      if (asWritten.has(token)) return true;
      return !namesSomeoneExactly(token.slice(0, space));
    },
  };
}

/**
 * A chip test with the spaced names a token may be, riding on the function
 * (`remarkMentionChips` in `@repo/chat-core` reads them, `useMentionChips` in
 * `@repo/hooks` sets them). Declared here, the one package both depend on, so
 * the two ends can't drift on the property's name.
 */
export type MentionChipTest = ((token: string) => boolean) & {
  names?: readonly string[];
  /**
   * The role chips a message's saved role picks draw (#7614), by the pick's
   * label as `foldMentionName` folds it: the role's name now and the colour
   * it paints. Absent, every chip draws its words as written.
   */
  roles?: ReadonlyMap<string, MentionRoleChip>;
};

/**
 * How a role pick's chip draws (#7614): the role's current name, looked up
 * by the pick's id so a rename reaches old messages, and its colour when it
 * paints one (`roleColorOrNull`). A role since deleted draws the saved label,
 * uncoloured.
 */
export interface MentionRoleChip {
  name: string;
  color: string | null;
}

/**
 * A chapter role as `@`-resolution sees it (2026-11-06, owner direction:
 * "roles should be attable"). `@Officers` reaches every member holding the
 * role, so it overrides their mutes exactly as naming each of them would.
 *
 * A tier and a group are mentioned the same way (#4076, Paul 2026-11-11:
 * "that tier name is pingable"), so they ride this shape too: `role_id` is
 * then the tier's or group's id, and `member_ids` everyone holding a role in
 * the tier, or in the group.
 */
export interface MentionRole {
  role_id: string;
  name: string;
  /** `users.id` of every member holding the role. */
  member_ids: readonly string[];
  /** `role` (the default), `tier` or `group`. */
  kind?: "role" | "tier" | "group";
  /**
   * Whether this sender may ping it. The API decides (`spec/behavior/chat/
   * README.md` § Role mentions): `true` when the role's "anyone can @" switch
   * is on, or the sender can manage channels or roles.
   */
  mentionable: boolean;
}

/** `@everyone` and `@here`, folded; `EVERYONE_MENTION_NAME` and
 * `HERE_MENTION_NAME` in `everyone-role.ts`, which imports this module, so
 * they are spelled here rather than imported. */
const EVERYONE_FOLDED = "everyone";
const HERE_FOLDED = "here";

/**
 * `@Frapp`, as a picker writes it (#4713): the handle a member with Ask puts
 * in a chat message to ask Frapp from where they are. It names the assistant,
 * so it is reserved like `@here`: it reaches no member and no role, for every
 * sender, whether or not their chapter has Ask.
 */
export const ASK_MENTION_NAME = "Frapp";
const ASK_FOLDED = "frapp";

/**
 * Whether a token is the reserved `@Frapp`: one word that folds to it, so
 * `@frapp` and `@FRAPP` are the handle and a member named "F Rapp" is not.
 */
function isAskHandle(value: string): boolean {
  const word = value.trim();
  return !/\s/.test(word) && fold(word) === ASK_FOLDED;
}

/**
 * Whether a name is the handle or opens on it ("Frapp", "Frapp Fan"). Such a
 * name can't be mentioned, typed or picked: `@Frapp` followed by anything is
 * always the assistant's, or a member could rename themselves "Frapp What"
 * and have `@Frapp what do I owe` posted to the channel and pushed to them.
 */
export function opensOnAskHandle(name: string): boolean {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return isAskHandle(first);
}

/**
 * What a token reads as a role: `target` is the role it names, `null` when it
 * names one but resolves to nobody, or `undefined` when it names no role and
 * member matching should run. `hits` are the roles, tiers and groups behind
 * `target` (several where they share a name), each saved as a pick when the
 * sender may ping it (#7612).
 */
interface RoleMatch {
  target: MentionRole | null | undefined;
  hits: readonly MentionRole[];
}
const NO_ROLE: RoleMatch = { target: undefined, hits: [] };
const NOBODY: RoleMatch = { target: null, hits: [] };

/**
 * The role `token` names ({@link RoleMatch}).
 *
 * Only a role's whole name matches, folded as a member's is, so `@VicePresident`
 * and `@vice-president` both reach "Vice President" and `@Off` reaches no role.
 * A role named in full outranks a member's shorthand (first word, prefix), but
 * not a member's own exact name: when "Rush" is both a role and a member, the
 * token is ambiguous and, like every ambiguity here, reaches nobody. Tiers
 * and groups (#4076) ride the same list as roles, and when several of them
 * share the name they are one target ({@link sharedName}), except two roles
 * or two tiers, which stay ambiguous.
 * `@everyone` and `@here` are the exceptions below.
 */
function matchMentionRole(
  candidates: readonly MentionCandidate[],
  roles: readonly MentionRole[],
  token: string,
): RoleMatch {
  const folded = fold(token);
  if (folded.length === 0) return NO_ROLE;
  // `@here` is reserved (2026-11-12): it is the online members the caller's
  // `here` entry holds (the API adds the sender), and it reaches nobody when
  // there is no entry. It never falls through to a member, or an empty room would page
  // whoever's name starts with "here" past their mute.
  if (folded === HERE_FOLDED) {
    // No pick: its `role_id` is the Everyone role's, not its own.
    return {
      target: roles.find((role) => fold(role.name) === HERE_FOLDED) ?? null,
      hits: [],
    };
  }
  // `@Frapp` is the assistant's (#4713) and reaches nobody: a member whose
  // name is or opens on "Frapp" must not be paged, past their mute, by a
  // question someone meant for Ask.
  if (opensOnAskHandle(token)) return NOBODY;
  if (roles.length === 0) return NO_ROLE;
  // A role nobody holds is not a target: it would reach nobody, and letting
  // it claim the token would take the name from a member it collides with.
  const hits = roles.filter(
    (role) => role.member_ids.length > 0 && fold(role.name) === folded,
  );
  if (hits.length === 0) return NO_ROLE;
  // `@everyone` is the chapter's (#4191): only its Everyone role may carry
  // the name, and a member whose display name reads the same must not be
  // able to silence every announcement by making it ambiguous.
  if (folded === EVERYONE_FOLDED) return { target: hits[0]!, hits: [hits[0]!] };
  // Any exact member hit, one or several, makes the token ambiguous.
  // `matchTiers` reads several as "no match", which would hand the role a
  // token that should reach nobody.
  // A nickname (#8231) is no member hit here: any member could otherwise
  // silence `@Exec` for the chapter by taking "Exec" as their nickname.
  const exact = tierPredicates<MentionCandidate>(token).slice(0, EXACT_TIERS);
  const named = candidates.filter((member) => !member.alias);
  if (exact.some((pred) => named.some(pred))) return NOBODY;
  if (hits.length === 1) return { target: hits[0]!, hits };
  // Two roles or two tiers folding to one name stay ambiguous: the picker
  // offered one of them and the token can't say which. Two groups don't: a
  // pledge class or class year can take a hand-made group's name (the
  // database makes them), and each is plainly the set the sender named, so
  // they reach together like a tier and role sharing a name.
  const kinds = hits.map((role) => role.kind ?? "role");
  if (kinds.some((kind, i) => kind !== "group" && kinds.indexOf(kind) !== i)) {
    return NOBODY;
  }
  return { target: sharedName(hits), hits };
}

/**
 * One tier, role and group sharing a name (#4076): a "Members" tier and a
 * "Members" role, or a group named like a role. Unlike two members sharing a
 * name, no reading of the token is the wrong set: the sender wrote the name
 * each carries, and the picker showed every one of them, labelled by kind. So
 * it reaches the members of each one this sender may ping; one they may not
 * adds nobody, as it would alone.
 */
function sharedName(hits: readonly MentionRole[]): MentionRole {
  const allowed = hits.filter((role) => role.mentionable);
  return {
    role_id: hits[0]!.role_id,
    name: hits[0]!.name,
    member_ids: [...new Set(allowed.flatMap((role) => role.member_ids))],
    mentionable: allowed.length > 0,
  };
}

/**
 * A name reduced to what the bare tokenizer always reads whole: every
 * character that isn't a Unicode letter, digit, or mark removed. What a picker
 * inserts for a name that can't be mentioned as written
 * ({@link mentionPickLabel}), and what every picker inserted before 2026-11-09.
 *
 * Stripping *only* whitespace is not enough. `MENTION_TOKEN` allows a narrow
 * set of mid-token punctuation (`'’.-_`) but **truncates the match** at the
 * first character outside it: it does not reject the token, it silently
 * shortens it. "Sam (VP)" stripped of spaces is `Sam(VP)`, which tokenizes as
 * just `Sam`, and if another member is named exactly "Sam" the exact-name tier
 * resolves to *that* member: a message that looks like it mentions "Sam (VP)"
 * mentions the wrong person.
 *
 * Every character kept here is one the tokenizer always accepts through to the
 * end, so the label round-trips intact, and it is `fold()`'s own character
 * class, so it resolves through the "name without spaces" tier: the member
 * picked is the member that resolves. What it cannot prevent is the resolver's
 * accepted ambiguity, two members whose names fold to the same string, which
 * fails closed (nobody mentioned, not the wrong person).
 */
export function mentionLabelFor(displayName: string): string {
  return displayName.replace(/[^\p{L}\p{N}\p{M}]/gu, "");
}

/**
 * The text a mention picker inserts after the `@` for a member or a role
 * (2026-11-09, #3825): the name as written, "Winston Hewitt", when it can be
 * read back whole ({@link spacedMentionNames}), and otherwise the reduced
 * label ({@link mentionLabelFor}), as for a one-word name or "Sam (VP)".
 *
 * The name as written resolves through the exact-name tier, since the
 * resolver builds the same name list from the same roster. Shared by both
 * composers' pickers (web's tiptap suggestion, mobile's `ChatComposer`), so a
 * member picked on either sends the same body.
 */
export function mentionPickLabel(displayName: string): string {
  return spacedMentionName(displayName) ?? mentionLabelFor(displayName);
}

/**
 * The draft with `@Name ` added at its end: a message menu's Mention (mobile's
 * long-press, as Discord's), which writes the same body the picker would.
 * A space separates it from text already there, and the trailing space lets
 * the member keep typing. `null` when the name leaves no label the picker
 * would write.
 */
export function draftWithMention(
  draft: string,
  displayName: string,
): string | null {
  const label = mentionPickLabel(displayName);
  // The picker's own refusals (`mentionSuggestions`): a label the tokenizer
  // wouldn't read as a mention reaches nobody.
  if (!/^\p{L}/u.test(label) || label.length > MAX_TOKEN_LENGTH) return null;
  // `@Frapp` is the assistant's (#4713): it would reach nobody, or be asked.
  if (opensOnAskHandle(label)) return null;
  const gap = draft.length === 0 || /\s$/.test(draft) ? "" : " ";
  return `${draft}${gap}@${label} `;
}

/** One member as a mention picker offers them. */
export interface MentionSuggestion<T extends MentionCandidate> {
  member: T;
  /** What picking them inserts after the `@` (`mentionPickLabel`). */
  label: string;
}

/**
 * A name or query as the picker compares it: lower case, with the curly
 * apostrophe read as the straight one. iOS swaps `'` for `’` as it is typed,
 * so without this `@O'Br` from an iPhone would match no "O'Brien".
 */
function matchable(value: string): string {
  return value.toLowerCase().replace(/’/g, "'");
}

/** Web's popup cap, and mobile's. */
const MAX_MENTION_SUGGESTIONS = 8;

/**
 * The members a picker offers for `query` (the text typed after `@`), in
 * roster order: those whose display name contains it, ignoring case.
 *
 * A member with no display name is left out, and so is one whose label opens
 * on a digit: every token must open on a letter, so a label like `123Squad`
 * would never be read as a mention at all (`spec/behavior/chat/README.md`
 * § Mentions: "Autocomplete SHOULD NOT present a digit-led display name as
 * reachable by typing").
 */
export function mentionSuggestions<T extends MentionCandidate>(
  roster: readonly T[],
  query: string,
  limit: number = MAX_MENTION_SUGGESTIONS,
): MentionSuggestion<T>[] {
  const needle = matchable(query.trim());
  const offered: MentionSuggestion<T>[] = [];
  for (const member of roster) {
    if (offered.length >= limit) break;
    if (member.display_name.length === 0) continue;
    const label = mentionPickLabel(member.display_name);
    if (!/^\p{L}/u.test(label)) continue;
    // The tokenizer drops a longer token, so the pick would reach nobody.
    if (label.length > MAX_TOKEN_LENGTH) continue;
    // `@Frapp` is the assistant's, so this pick would reach nobody either.
    if (opensOnAskHandle(label)) continue;
    // A member shown by their nickname is found by their real name too.
    if (
      needle &&
      !matchable(member.display_name).includes(needle) &&
      !(member.real_name && matchable(member.real_name).includes(needle))
    )
      continue;
    offered.push({ member, label });
  }
  return offered;
}

/** A role as a picker can offer it. */
export interface MentionRoleOption {
  name: string;
  /** Whether the viewer may ping it; a role they may not is never offered. */
  mentionable: boolean;
}

/** One row of a mention picker: a member, or a role. */
export type MentionPickerEntry<
  M extends MentionCandidate,
  R extends MentionRoleOption,
> =
  | { kind: "member"; member: M; label: string }
  | { kind: "role"; role: R; label: string };

/**
 * At most this many of a picker's rows are roles, so on a bare `@` at least
 * five of the eight rows are still members.
 */
const MAX_ROLE_SUGGESTIONS = 3;

/**
 * Every row a mention picker offers for `query`: matching members first, in
 * roster order, then the matching roles the viewer may ping, in the order
 * given (the chapter's role order). Both pickers draw this list, so web and
 * mobile offer the same rows for the same text.
 *
 * Roles take at most three rows of the eight, and the members fill the rest;
 * `@everyone` and `@here` sit between them, outside the three, matched by
 * prefix only. A role matches as a member does (its name contains the query) and is left
 * out under the same rule: its label must open on a letter to be typeable.
 */
export function mentionPickerEntries<
  M extends MentionCandidate,
  R extends MentionRoleOption,
>(
  roster: readonly M[],
  roles: readonly R[],
  query: string,
  limit: number = MAX_MENTION_SUGGESTIONS,
): MentionPickerEntry<M, R>[] {
  const needle = matchable(query.trim());
  // `@everyone` and `@here` (2026-11-12): offered once a letter is typed and
  // only by the start of their name, as Slack offers them, and outside the
  // three role rows, so `@er` still lists the chapter's roles.
  const reservedRows: MentionPickerEntry<M, R>[] = [];
  const roleRows: MentionPickerEntry<M, R>[] = [];
  for (const role of roles) {
    if (!role.mentionable) continue;
    const folded = fold(role.name);
    if (folded === EVERYONE_FOLDED || folded === HERE_FOLDED) {
      if (needle && folded.startsWith(fold(needle))) {
        reservedRows.push({ kind: "role", role, label: folded });
      }
      continue;
    }
    if (roleRows.length >= Math.min(MAX_ROLE_SUGGESTIONS, limit)) continue;
    const label = mentionPickLabel(role.name);
    if (!/^\p{L}/u.test(label)) continue;
    if (label.length > MAX_TOKEN_LENGTH) continue;
    if (opensOnAskHandle(label)) continue;
    if (needle && !matchable(role.name).includes(needle)) continue;
    roleRows.push({ kind: "role", role, label });
  }
  const special = reservedRows.slice(0, Math.max(0, limit - roleRows.length));
  const memberRows = mentionSuggestions(
    roster,
    query,
    limit - roleRows.length - special.length,
  ).map(({ member, label }): MentionPickerEntry<M, R> => ({
    kind: "member",
    member,
    label,
  }));
  const rows = [...memberRows, ...special, ...roleRows];
  // A name typed out in full is the row Enter or return picks, even when
  // a longer one ("New members" for "New member") comes first by order.
  const exact = needle
    ? rows.filter((row) => matchable(row.label) === needle)
    : [];
  return exact.length === 0
    ? rows
    : [...exact, ...rows.filter((row) => !exact.includes(row))];
}

/** A picker's row for Frapp itself, beside its members and roles. */
export interface MentionAskEntry {
  kind: "ask";
  /** What picking it inserts after the `@`: {@link ASK_MENTION_NAME}. */
  label: string;
}

/** One row of a picker that may also offer Frapp. */
export type MentionPickerRow<
  M extends MentionCandidate,
  R extends MentionRoleOption,
> = MentionPickerEntry<M, R> | MentionAskEntry;

/**
 * {@link mentionPickerEntries}, with a row for Frapp when this member has Ask
 * and this composer can ask from where it is (#4713).
 *
 * It is the first row: on a bare `@`, so a member who never knew they could
 * ask in a channel finds Frapp the first time they mention anyone (#5476),
 * and once a letter is typed, by the start of its name only, as Slack lists
 * an app above people once its name is being typed. Enter straight after
 * `@` picks Frapp, which still sends nothing: the composer says the draft is
 * a question before it is sent, and taking `@Frapp` out undoes it. The row
 * takes one of the eight, never a ninth.
 */
export function mentionPickerRows<
  M extends MentionCandidate,
  R extends MentionRoleOption,
>(
  roster: readonly M[],
  roles: readonly R[],
  query: string,
  options: { ask: boolean },
  limit: number = MAX_MENTION_SUGGESTIONS,
): MentionPickerRow<M, R>[] {
  const needle = fold(query);
  const typed = query.trim().length > 0;
  const offered =
    options.ask &&
    limit > 0 &&
    (typed
      ? needle.length > 0 &&
        !/\s/.test(query.trim()) &&
        ASK_FOLDED.startsWith(needle)
      : true);
  if (!offered) return mentionPickerEntries(roster, roles, query, limit);
  const rest = mentionPickerEntries(roster, roles, query, limit - 1);
  const ask: MentionAskEntry = { kind: "ask", label: ASK_MENTION_NAME };
  return [ask, ...rest];
}

/**
 * The question a message asks Frapp, or `null` when it does not name
 * `@Frapp` (#4713).
 *
 * `@Frapp` anywhere in the text makes the whole message a question: the
 * words with the handle taken out. Anywhere, not only at the start, because
 * the two ways to be wrong are not equal: a question that was meant for
 * Frapp and is posted to a channel can't be taken back, and a message that
 * was meant for the channel and is asked instead is still in the member's
 * hands. The composer says which will happen before anything is sent.
 *
 * It is read from the text, not from a picked chip, so a draft restored as
 * plain text, a pasted handle and a typed one all behave the same.
 * `names` are the chapter's spaced names ({@link spacedMentionNames}), so
 * `@Jordan Frapp` is the member and not the handle. No name reads on past
 * the handle itself: with a member named "Frapp Fan", `@Frapp Fan are you
 * in?` is still a question ("Fan are you in?"), as a send reads it too.
 * The question is empty when the handle is all there is.
 */
export function askMentionQuestion(
  content: string,
  names: readonly string[] = [],
): string | null {
  const spans = findMentionSpans(content, {
    names: names.filter((name) => !opensOnAskHandle(name)),
  }).filter((span) => isAskHandle(span.token));
  if (spans.length === 0) return null;
  let rest = "";
  let from = 0;
  for (const span of spans) {
    rest += content.slice(from, span.start);
    // The comma or colon written after the handle goes with it: "@Frapp,
    // what's quorum?" asks "what's quorum?".
    from = /[,:]/.test(content.charAt(span.end)) ? span.end + 1 : span.end;
  }
  rest += content.slice(from);
  return rest.replace(/[ \t]{2,}/g, " ").trim();
}

/** The `@`-query a caret sits in: where its `@` is, and what follows it. */
export interface ActiveMentionQuery {
  /** Index of the `@`. */
  start: number;
  /** The text between the `@` and the caret. Empty right after typing `@`. */
  query: string;
  /**
   * Index one past the whole handle, which runs on past the caret when the
   * caret sits inside it. A pick replaces `start` to `end`.
   */
  end: number;
}

/**
 * An `@` the tokenizer would accept, then nothing yet or a run that opens on a
 * letter, up to the end of the string. Anchored at the end because it is run
 * over the text *before the caret*, so a space typed after a name, or a caret
 * moved out of it, closes the picker.
 *
 * The lookbehind and the opening letter are `MENTION_TOKEN`'s, so the picker
 * opens only where the handle being typed could be read as a mention: not
 * inside `email@example.com` or `@jane@`, and not on `@1` or `@.`. A bare `@`
 * opens it too, since that is where every handle starts.
 */
const ACTIVE_MENTION =
  /(?<![\p{L}\p{N}\p{M}_@])@((?:\p{L}[\p{L}\p{M}\p{N}_'’.-]*)?)$/u;

/**
 * An `@` the tokenizer would accept, then a run of words with a space in it,
 * up to the end of the string: "@New m" on the way to "@New members".
 */
const ACTIVE_SPACED_MENTION =
  /(?<![\p{L}\p{N}\p{M}_@])@(\p{L}[\p{L}\p{M}\p{N}_'’.-]*(?: [\p{L}\p{M}\p{N}_'’.-]+)+)$/u;

/**
 * The `@`-query being typed into a name with a space in it (#3825), as
 * `ACTIVE_MENTION` would match it: `null` unless what follows the `@` opens
 * one of `names` ("@New m" for "New members"). Without it the list closed at
 * the space, so the plural of "New member" could only be picked by scrolling
 * for it, and a return typed to pick it wrote a new line instead. A space
 * just typed keeps it closed until the next letter, and words that stop
 * spelling a name close it again: "@Paul can" is past "Paul Carlson".
 */
function spacedMentionQuery(
  before: string,
  names: readonly string[],
  picked: readonly string[],
): RegExpExecArray | null {
  if (names.length === 0) return null;
  const match = ACTIVE_SPACED_MENTION.exec(before);
  if (!match) return null;
  const typed = matchable(match[1] ?? "");
  // A name already picked ends at its space: the words after it are the
  // message, not more of a name ("@Paul ok" beside "Paul Okafor").
  if (picked.some((label) => typed.startsWith(`${matchable(label)} `))) {
    return null;
  }
  return names.some((name) => matchable(name).startsWith(typed)) ? match : null;
}

/** The rest of a handle after the caret: what a token's body can hold. */
const HANDLE_TAIL = /^[\p{L}\p{M}\p{N}_'’.-]*/u;

/**
 * The mention being typed at `caret`, or `null` when the caret is not in one.
 *
 * A plain text input has no editor plugin to say this (web's tiptap
 * suggestion does), so mobile's composer asks here on every change of text or
 * selection. The query spans a space only while it still opens one of
 * `names` (`spacedMentionNames`), which also widen what a pick replaces,
 * and never past a label in `picked`, the draft's picks so far.
 */
export function activeMentionQuery(
  text: string,
  caret: number,
  names: readonly string[] = [],
  picked: readonly string[] = [],
): ActiveMentionQuery | null {
  if (caret < 1 || caret > text.length) return null;
  const match =
    ACTIVE_MENTION.exec(text.slice(0, caret)) ??
    spacedMentionQuery(text.slice(0, caret), names, picked);
  if (!match) return null;
  const query = match[1] ?? "";
  if (query.length > MAX_TOKEN_LENGTH) return null;
  const tail =
    query.length > 0 ? (HANDLE_TAIL.exec(text.slice(caret))?.[0] ?? "") : "";
  // A handle already written with its space ("@Jane Doe", #3825) is replaced
  // whole: ending it at "Jane" would leave a pick as "@Jane Doe Doe".
  const spaced =
    query.length > 0 ? spacedNameAt(text, match.index + 1, names) : null;
  const end = Math.max(
    caret + tail.length,
    spaced === null ? 0 : match.index + 1 + spaced.length,
  );
  return { start: match.index, query, end };
}

/**
 * The draft after a pick from the `@` list: the whole handle being typed
 * (`active`, from {@link activeMentionQuery}) replaced by `@` and `label`,
 * the part after the caret too, so a caret dropped into a finished
 * `@JaneDoe` doesn't leave `@JaneDoe Doe`. One space follows, reusing one
 * already there, and `caret` lands after it. Both composers' lists write
 * through this, so a pick on either sends the same body.
 */
export function draftWithMentionPick(
  text: string,
  active: ActiveMentionQuery,
  label: string,
): { text: string; caret: number } {
  const after = text.slice(active.end);
  const spaced = after.startsWith(" ");
  const inserted = `@${label}${spaced ? "" : " "}`;
  return {
    text: text.slice(0, active.start) + inserted + after,
    caret: active.start + inserted.length + (spaced ? 1 : 0),
  };
}

/**
 * What a reader knows about who a message could have addressed: the chapter
 * roster and the names of its roles. Either half may still be loading.
 */
export interface MentionChipTargets {
  members?: readonly MentionCandidate[];
  roleNames?: readonly string[];
  /**
   * The roles by id, for a message's saved role picks (#7614). Given, a
   * message with picks chips each pick whole, by its role's name and colour;
   * left out, picks are ignored and every chip is matched by name.
   */
  roles?: readonly MentionChipRole[];
}

/** A role as a role chip reads it (`MentionChipTargets.roles`). */
export interface MentionChipRole {
  role_id: string;
  name: string;
  /** The stored colour, which may not paint (`roleColorOrNull`). */
  color?: string | null;
}

/**
 * Decides, per `@`-token, whether a message body should paint it as a mention
 * chip. Lowercase tokens in, `true` for "paint it".
 *
 * A chip says "this pinged someone", so it follows the server's own answer,
 * `chat_messages.mentions` (the `users.id`s the send resolved and notified):
 *
 * - A message that reached nobody chips nothing. `@bigsigma` in prose, a name
 *   nobody in the chapter has, used to chip anyway (tester report 2026-11-07).
 * - A token naming a role chips when the message reached someone. The client
 *   holds role names, not who holds each role, so it cannot say which mention
 *   a role token produced; a role that reached nobody leaves `mentions` empty.
 * - A token naming a member chips only when that member is in `mentions`, so
 *   `@President @bigsigma` chips the first and not the second.
 * - Before the roster has loaded, every token chips on a message that reached
 *   someone, rather than none: the common case is a real mention.
 *
 * Two kinds of row chip by token instead, decided by the caller
 * (`useMentionChips` in `@repo/hooks/mention-chips`): an imported archive
 * message, whose `mentions` the Discord import never resolves though it
 * rewrites names precisely so they chip, and the sender's own row before the
 * server confirms it.
 */
export function mentionChipFilter(
  mentionedIds: readonly string[],
  targets: MentionChipTargets | null,
): (token: string) => boolean {
  if (mentionedIds.length === 0) return () => false;
  const members = targets?.members;
  if (!members) return () => true;
  const mentioned = new Set(mentionedIds);
  const roles = new Set((targets?.roleNames ?? []).map(fold));
  return (token) => {
    const folded = fold(token);
    if (folded.length > 0 && roles.has(folded)) {
      // A role chips on trust (the client can't see who holds it). Where the
      // token's first word names a member this message did reach, that bare
      // reading is the one known to be true, so the spaced role stands down:
      // `@Vice President` that pinged the member "Vice" stays `@Vice`.
      const space = token.indexOf(" ");
      const bare =
        space === -1
          ? null
          : matchMentionCandidate(members, token.slice(0, space));
      return bare === null || !mentioned.has(bare.user_id);
    }
    const member = matchMentionCandidate(members, token);
    return member !== null && mentioned.has(member.user_id);
  };
}
