import {
  apiTextLength,
  askElsewhereRefusal,
  type AskAccess,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  readChannelAsk,
  tooLongRefusal,
} from "@repo/validation";
import { type ComposerTarget, editUnchanged } from "./composer-target";
import type { ResolveMember } from "./dispatch";
import { type SlashCommand, titleCommandText } from "./integrations";
import {
  slashBareStep,
  slashElsewhereLine,
  type SlashForm,
  type SlashFormWhy,
  type SlashGate,
  type SlashSeed,
  slashStep,
} from "./slash-step";

/** `@Frapp` where a composer writes (#4713, #7370). */
export type ComposerSendAsk = {
  access: AskAccess;
  /** Whether Send asks here. Otherwise a question is held with where to ask. */
  asks: boolean;
  /** A question is already being answered. */
  busy: boolean;
  /** What this box writes, for the line that says where to ask instead. */
  where: "reply" | "new";
};

/**
 * A box that reads `/` as commands (#7873), which web's does and the phone's
 * doesn't. `slash` is set in a channel's own box, which runs them; elsewhere
 * a command is held with why.
 */
export type ComposerCommands = {
  slash: { gate: SlashGate; resolveMember: ResolveMember } | null;
  formWhy: SlashFormWhy;
};

export type ComposerSendInput = {
  /** What the field holds, as typed. */
  text: string;
  target: ComposerTarget | null;
  /** The words as the edit under way opened, once they are read. */
  editOpened: string | null;
  /** Words as they go out: each `+` label picked as its record's token. */
  bodyFor: (words: string) => string;
  /** The photos and files waiting in the box. */
  files: number;
  /** The chapter's spaced names (`spacedMentionNames`). */
  names: readonly string[];
  /** Without it, `@Frapp` is ordinary words. */
  ask: ComposerSendAsk | null;
  commands?: ComposerCommands | null;
  /**
   * Whether an edit past the limit is held here, as a note is. Otherwise it
   * goes, and the API's refusal is said when it answers.
   */
  holdsLongEdit?: boolean;
};

/** Words on their way: `words` names who is picked in them, `body` is sent. */
type Going = { words: string; body: string };

export type ComposerSendStep =
  | { kind: "nothing" }
  /** Said over the box; everything in it stays. */
  | { kind: "hold"; line: string }
  /** An edit that changes nothing: it closes without a request. */
  | { kind: "close" }
  | ({ kind: "save"; messageId: string } & Going)
  /** Post Frapp's answer for everyone here, these words after it. */
  | ({ kind: "post" } & Going)
  | { kind: "ask"; question: string }
  | { kind: "form"; form: SlashForm; seed: SlashSeed | null }
  | { kind: "run"; command: SlashCommand; args: string }
  /** The waiting card, these words as its note. */
  | ({ kind: "card" } & Going)
  | ({ kind: "forward"; messageId: string } & Going)
  | ({ kind: "send" } & Going);

const hold = (line: string): ComposerSendStep => ({ kind: "hold", line });

/**
 * What a composer's words go out as: trimmed, and where the box reads
 * commands, `/title Rush week` as the message `# Rush week` (#6415).
 */
export function composerWords(text: string, commands: boolean): string {
  const shown = text.trim();
  return commands ? (titleCommandText(shown) ?? shown) : shown;
}

/**
 * Why a send is held: a slash command where none runs (a thread's reply, a
 * forward's note, New message), or a question for Frapp where it can't be
 * asked. Never posted as words, since the channel would see them as a
 * message.
 *
 * `asks` says this composer asks a question itself (a channel's, which reads
 * it first); elsewhere (`where`: a thread's reply, a forward's or a card's
 * note, New message) there is nowhere to draw the answer, so a member with
 * Ask, or one not known yet, is told where to ask instead
 * (`askElsewhereRefusal`).
 */
export function heldReason(
  text: string,
  access: AskAccess = "no",
  names: readonly string[] = [],
  asks = false,
  where: "reply" | "note" | "new" = "reply",
): string | null {
  const command = slashElsewhereLine(text);
  if (command) return command;
  if (asks) return null;
  return askElsewhereRefusal(text, names, access, where);
}

/**
 * A note is held here, in the API's own words for a field past its limit: its
 * refusal would read as the message itself being unforwardable.
 */
function tooLong(body: string): ComposerSendStep | null {
  return apiTextLength(body) > CHAT_MESSAGE_CONTENT_MAX_LENGTH
    ? hold(tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH))
    : null;
}

/**
 * What a press on a ready Send does with what the box holds, on web and the
 * phone (#8837). What waits comes first: an edit saves, an answer posts.
 * Then a question for Frapp is asked and never posted (#4713), a command
 * runs or opens its form, and whatever can't go from here is held with why.
 * What is left goes with the card or the forward waiting, or as a message.
 */
export function composerSendStep(input: ComposerSendInput): ComposerSendStep {
  const { text, target, ask, names } = input;
  const commands = input.commands ?? null;
  const shown = text.trim();

  if (target?.kind === "edit") {
    if (input.editOpened === null) return { kind: "nothing" };
    if (editUnchanged(input.editOpened, shown)) return { kind: "close" };
    const body = input.bodyFor(shown);
    return (
      (input.holdsLongEdit ? tooLong(body) : null) ?? {
        kind: "save",
        messageId: target.messageId,
        words: shown,
        body,
      }
    );
  }

  if (target?.kind === "ask") {
    // Words posted with it are for everyone: never a question for Frapp.
    const refusal = askElsewhereRefusal(
      text,
      names,
      ask?.access ?? "no",
      "note",
    );
    if (refusal) return hold(refusal);
    const words = composerWords(text, commands !== null);
    const body = input.bodyFor(words);
    return tooLong(body) ?? { kind: "post", words, body };
  }

  // The words go as a note with what waits: never a command or a question.
  const noting = target?.kind === "forward" || target?.kind === "card";
  // A lone `/` is no message, and a bare `/title` has nothing to title.
  const bare = commands && !noting ? slashBareStep(shown) : null;
  if (bare?.kind === "held") return hold(bare.line);
  if (bare?.kind === "drop" && input.files === 0) return { kind: "nothing" };

  const asks = Boolean(ask?.asks) && !noting;
  if (ask && asks) {
    const reading = readChannelAsk({
      text,
      names,
      access: ask.access,
      attachments: input.files,
      busy: ask.busy,
    });
    if (reading.kind === "refused") return hold(reading.reason);
    if (reading.kind === "ask") {
      return { kind: "ask", question: reading.question };
    }
  }
  if (commands?.slash && !noting) {
    const step = slashStep({
      text: shown,
      gate: commands.slash.gate,
      composer: { files: input.files, replying: target?.kind === "reply" },
      formWhy: commands.formWhy,
      resolveMember: commands.slash.resolveMember,
    });
    if (step.kind === "held") return hold(step.line);
    if (step.kind !== "words") return step;
  }
  const where = noting ? "note" : (ask?.where ?? "reply");
  const access = ask?.access ?? "no";
  const why = commands
    ? heldReason(text, access, names, asks, where)
    : asks
      ? null
      : askElsewhereRefusal(text, names, access, where);
  if (why) return hold(why);

  const words =
    bare?.kind === "drop" ? "" : composerWords(text, commands !== null);
  const body = input.bodyFor(words);
  if (target?.kind === "card") {
    return tooLong(body) ?? { kind: "card", words, body };
  }
  if (target?.kind === "forward") {
    return (
      tooLong(body) ?? {
        kind: "forward",
        messageId: target.messageId,
        words,
        body,
      }
    );
  }
  return { kind: "send", words, body };
}
