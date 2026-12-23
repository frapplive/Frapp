import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The API emits nothing to Supabase Realtime Broadcast (#472).
 *
 * `ChatSendService.sendMessage` used to publish a `new_message` broadcast to a
 * bespoke `chapter:<channel_id>` topic, left over from the retired `chat-send`
 * Edge Function. It was dead on both halves: clients join `chat:channel:<id>`
 * (`realtime-manager.ts`) and read messages through Postgres Changes, and
 * nothing outside `apps/api` ever handled `new_message`. It was removed on
 * 2026-09-02.
 *
 * What this file pins:
 *
 * - **How a message reaches an open thread.** Its row comes from the Postgres
 *   Changes subscription on `chat_messages`, with polling behind it
 *   (`spec/ui/resilience/message-delivery.md#receiving-messages-realtime`).
 *   This is how it works today, not a ban on a faster path. One would be a
 *   new design decision (#1613). It needs a client handler, and it must not
 *   show a message twice when the Postgres Changes row for it arrives. If you
 *   fail the broadcast check below, you are making that decision, so make it on
 *   purpose.
 * - **The chat topic stays `chat:channel:<id>`.** Clients publish who has the
 *   channel open there, and `chat-push-worker` joins the same topic to read
 *   it. Give either side another topic and the worker sees an empty channel,
 *   so everyone reading it gets a push for each message.
 *
 * Broadcast itself is in wide use, and nothing here is about the others:
 *
 * - Clients send `typing` on `chat:channel:<id>`
 *   (`packages/chat-core/src/realtime-manager.ts`).
 * - The database sends each member's chat signals to `inbox:<user id>`, since
 *   2026-12-23 (#5754, `20261223042534_chat_signals_broadcast.sql`): ids and
 *   times for a message, never its text, and the row for a reaction or vote.
 *   So a broadcast does say that a message exists. It comes from a trigger,
 *   which works out who may read the channel as the row is written.
 * - The database sends change pings, which carry no row, on `notif:<id>`,
 *   `events:<id>`, `attendance:<id>` and `house:<id>`, and the vote on bids
 *   sends its own.
 *   The pings replaced table changes that no client could receive (#867), so
 *   don't delete them on the strength of a test that only looks at
 *   `apps/api/src`. All these topics: `spec/architecture/README.md` § 8.
 *
 * Subscribing must stay allowed. `chat-push-worker` listens to Postgres
 * Changes and reads Presence, and `ChapterPresenceReader` reads Presence too.
 * Only *emitting* a broadcast from the API is what this catches.
 *
 * Scope note, so the next reader does not overestimate this: it is a source
 * grep over `apps/api/src`, not a structural check. It scans every non-spec
 * `.ts` in the tree, so relocating code does not evade it, but an emit
 * written through an indirection — a constant holding `'broadcast'`, a
 * payload built by a helper, anything in another package — will slip past.
 *
 * The two assertions are deliberately shaped differently, because the two
 * hazards are. An **emit** is local — the `type: 'broadcast'` and the
 * `.send(` sit in one file — so that check requires both and stays quiet on
 * a listener's payload type annotation. A **topic re-key** is not local: the
 * literal and the `.channel(` call routinely live in different modules, so
 * that check matches the bare literal and uses a ledger for exceptions.
 *
 * Comments are stripped before matching. Not for this file's sake — it is a
 * `.spec.ts` and `sourceFiles` never scans it — but for the scanned files
 * that discuss the rule, `chat-send.service.ts` above all: its `sendMessage`
 * docstring explains the removed emit and is one placeholder edit
 * (`chapter:<id>` → `chapter:${channelId}`) away from failing the topic
 * assertion on a comment-only change.
 */
describe('API Realtime carrier', () => {
  const API_SRC = join(__dirname, '..', '..');

  /** Every non-spec `.ts` under apps/api/src, so a moved emit is still caught. */
  function sourceFiles(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...sourceFiles(full));
      } else if (
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.spec.ts')
      ) {
        out.push(full);
      }
    }
    return out;
  }

  const files = sourceFiles(API_SRC);

  /**
   * Drop block comments and whole-line `//` comments. Deliberately does not
   * touch trailing `//` — that would need real tokenizing to avoid mangling a
   * `https://` inside a string literal, and prose long enough to spell out a
   * banned shape lives in block or full-line comments anyway.
   */
  function stripComments(text: string): string {
    return text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .filter((line) => !/^\s*(\/\/|\*)/.test(line))
      .join('\n');
  }

  const sources = files.map((f) => ({
    rel: f.slice(API_SRC.length + 1),
    code: stripComments(readFileSync(f, 'utf8')),
  }));

  /**
   * Files that legitimately build a `chapter:<id>` string that is NOT a
   * Realtime topic — a cache key, a throttle bucket, a log tag. Empty today.
   *
   * If a change of yours lands here, that is the intended escape hatch: add
   * the path with a one-line reason. Do **not** loosen the assertion instead
   * — it matches the bare literal on purpose (see the test below).
   */
  const CHAPTER_KEYS_THAT_ARE_NOT_TOPICS: string[] = [];

  it('is reading the real tree, not an empty one', () => {
    // Anchors the two greps below: a rename, a move, or a bad path would
    // otherwise make every `not.toMatch` pass vacuously.
    expect(files.length).toBeGreaterThan(100);
    const chatSend = files.find((f) => f.endsWith('chat-send.service.ts'));
    expect(chatSend).toBeDefined();
    expect(readFileSync(chatSend as string, 'utf8')).toMatch(
      /export class ChatSendService/,
    );
  });

  it('emits no Realtime broadcast — delivery is Postgres Changes (#1613)', () => {
    // `.send(` is what makes this an emit. Subscribing stays allowed, so a
    // listener's `type: 'broadcast'` payload annotation must not fail here.
    const hits = sources.filter(
      ({ code }) =>
        /type:\s*(['"]broadcast['"]|REALTIME_LISTEN_TYPES\.BROADCAST)/.test(
          code,
        ) && /\.send\s*\(/.test(code),
    );
    expect(hits.map(({ rel }) => rel)).toEqual([]);
  });

  it('mints no bespoke chapter:<id> realtime topic (the push worker reads presence on chat:channel:<id>)', () => {
    // Deliberately NOT conjoined with `.channel(` in the same file. The
    // hazard here is a topic re-key, and re-keys split across files: a
    // restored `realtimeTopicForChannel` helper in its own module has the
    // literal but no `.channel(`, while its caller has `.channel(` but no
    // literal, so a same-file conjunction passes both halves of the exact
    // bug it is named for. The cost of matching the bare literal is that a
    // `chapter:<id>` cache or throttle key would fail a Realtime test, so
    // the escape hatch is this ledger rather than a weaker assertion.
    const hits = sources
      .filter(({ code }) => /(`chapter:\$\{|['"]chapter:['"]\s*\+)/.test(code))
      .map(({ rel }) => rel)
      .filter((rel) => !CHAPTER_KEYS_THAT_ARE_NOT_TOPICS.includes(rel));
    expect(hits).toEqual([]);
  });
});
