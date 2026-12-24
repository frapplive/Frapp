import { isBetaOffModule, SLASH_WORDS } from "@repo/validation";
import { eventFormDraftFrom, type EventFormDraft } from "./event-form";
import type {
  DispatchChoices,
  DispatchResult,
  ResolveMember,
} from "./dispatch";
import {
  eventFormPrefill,
  filterSlashCommands,
  getSlashCommand,
  parseEventArgs,
  parsePollArgs,
  parseSlashInput,
  parseTaskArgs,
  taskFormPrefill,
  titleCommandLevel,
  type SlashCommand,
} from "./integrations";
import type { PlusMenuModuleStatus } from "./plus-menu";
import { pollDraftFromArgs, type PollDraft } from "./poll-draft";
import { taskFormDraftFrom, type TaskFormDraft } from "./task-form";

/**
 * The new chat's slash commands (#7873): what a typed `/command` does in a
 * channel's own box, and what the `/` list offers. Today's web chat runs the
 * same commands through the same dispatch (`dispatchSlashCommand`), with the
 * same refusals in the same order; this module is the new composer's copy of
 * those rules, kept apart from the shell so it can be read and tested alone.
 *
 * Left out on purpose: `/dues` (dues are tabled, Paul 2026-12-14), which
 * no chat runs, so a typed one is words as it is today, and the recruitment
 * command (recruitment waits until after the flip, 12-09), which today's
 * chat runs, so a typed `/rush` (or one of its fixed aliases) is held with
 * why rather than posted as words.
 */

/** The commands the new chat runs. Titles are words, not a dispatch. */
const RUNS: ReadonlySet<string> = new Set([
  "event",
  "task",
  "poll",
  "points",
  "hours",
  "announce",
]);

/** The `/` list's rows, in the catalog's order: the sizes of title fold into `/title`. */
const LISTED: ReadonlySet<string> = new Set([...RUNS, "title"]);

/**
 * Commands that post through `sendMessage`, and so queue in the outbox like
 * a message offline. Every other one POSTs straight to its controller.
 * Today's web composer reads the same set.
 */
export const SLASH_QUEUED_COMMANDS: ReadonlySet<string> = new Set([
  "poll",
  "announce",
]);
const QUEUED = SLASH_QUEUED_COMMANDS;

/** A plus form a command can open: the plus's Poll, Event and Task. */
export type SlashForm = "poll" | "event" | "task";

/** What the gate knows about the chapter and the member right now. */
export interface SlashGate {
  offline: boolean;
  moduleStatus: PlusMenuModuleStatus;
  isModuleEnabled: (moduleKey: string) => boolean;
  /** `false` only when the announcements channel says this member can't post. */
  canAnnounce: boolean;
  permissions?: readonly string[];
}

/** What the composer holds besides the words. */
export interface SlashComposerState {
  files: number;
  replying: boolean;
}

/**
 * What the plus offers for each form here: `null` when it opens, the reason
 * when it is greyed, or `undefined` when the plus doesn't offer it.
 */
export type SlashFormWhy = (form: SlashForm) => string | null | undefined;

export type SlashStep =
  /** Not a command the new chat knows: send the words (a `/title` is). */
  | { kind: "words" }
  /** Held over the box with why; the words stay. */
  | { kind: "held"; line: string }
  /** Its form opens, filled with what was typed when anything was. */
  | { kind: "form"; form: SlashForm; seed: SlashSeed | null }
  /** Run through dispatch. */
  | { kind: "run"; command: SlashCommand; args: string };

export type SlashSeed = PollDraft | EventFormDraft | TaskFormDraft;

/** The `/` list's query while the member types the command word, else `null`. */
export function slashListQuery(text: string): string | null {
  const match = /^\/([a-z0-9-]*)$/i.exec(text);
  return match ? match[1]!.toLowerCase() : null;
}

/** The `/` list: what this member may run here, matching what follows the `/`. */
export function slashListRows(
  query: string,
  gate: Pick<SlashGate, "isModuleEnabled" | "canAnnounce" | "permissions">,
): SlashCommand[] {
  return filterSlashCommands(query, gate.isModuleEnabled, {
    canAnnounce: gate.canAnnounce,
    permissions: gate.permissions,
  }).filter((command) => LISTED.has(command.name));
}

/**
 * A send that is only a slash, or a title command with nothing to title:
 * neither is a message. A lone `/` is dropped, as today's composer drops it
 * (files staged with it still go), and a bare `/title` says how to write it.
 */
export function slashBareStep(
  text: string,
): { kind: "drop" } | { kind: "held"; line: string } | null {
  const trimmed = text.trim();
  if (trimmed === "/") return { kind: "drop" };
  const parsed = parseSlashInput(trimmed);
  if (
    parsed.isSlash &&
    parsed.command &&
    titleCommandLevel(parsed.command) !== null &&
    !parsed.args
  ) {
    return {
      kind: "held",
      line: SLASH_WORDS.writeAs(parsed.command, "<text>"),
    };
  }
  return null;
}

/** Whether `text` is a command the new chat would hold or run (not words). */
export function slashCommandOf(text: string): SlashCommand | null {
  const parsed = parseSlashInput(text.trim());
  if (!parsed.isSlash || !parsed.command) return null;
  const command = getSlashCommand(parsed.command);
  if (!command?.implemented || titleCommandLevel(command.name) !== null) {
    return null;
  }
  return command;
}

/**
 * Why a command can't run in a composer that runs none (a thread's reply,
 * a forward's note, New message), or `null` for words.
 */
export function slashElsewhereLine(text: string): string | null {
  const command = slashCommandOf(text);
  if (!command) return null;
  const token = command.displayName ?? command.name;
  return RUNS.has(command.name)
    ? SLASH_WORDS.cantRunHere(token)
    : SLASH_WORDS.notHere(token);
}

/**
 * What a send of `text` does in a channel's own box, in today's order:
 * offline, then the chapter's modules, then who may announce, then the
 * files and the reply the composer holds. Then a command typed with
 * nothing usable opens its form, and anything else runs.
 */
export function slashStep({
  text,
  gate,
  composer,
  formWhy,
  resolveMember,
  now = new Date(),
}: {
  text: string;
  gate: SlashGate;
  composer: SlashComposerState;
  formWhy: SlashFormWhy;
  resolveMember: ResolveMember;
  now?: Date;
}): SlashStep {
  const command = slashCommandOf(text);
  if (!command) return { kind: "words" };
  const token = command.displayName ?? command.name;
  if (!RUNS.has(command.name)) {
    return { kind: "held", line: SLASH_WORDS.notHere(token) };
  }
  const args = parseSlashInput(text.trim()).args;
  const refusal = slashRefusal(command, gate, composer);
  if (refusal) return { kind: "held", line: refusal };

  const blank = args.trim().length === 0;
  const form = (name: SlashForm, seed: () => SlashSeed): SlashStep => {
    const why = formWhy(name);
    if (why === undefined) {
      return { kind: "held", line: SLASH_WORDS.cantMake(token) };
    }
    if (why !== null) return { kind: "held", line: why };
    return { kind: "form", form: name, seed: blank ? null : seed() };
  };
  switch (command.name) {
    case "poll":
      if (parsePollArgs(args).ok) break;
      return form("poll", () => pollDraftFromArgs(args));
    case "event":
      if (parseEventArgs(args).ok) break;
      return form("event", () =>
        eventFormDraftFrom(eventFormPrefill(args), now),
      );
    case "task": {
      const isMember = (name: string) => resolveMember(name) !== null;
      if (parseTaskArgs(args, now, isMember).ok) break;
      return form("task", () => {
        const { assigneeToken, title, dueDate, pointReward } = taskFormPrefill(
          args,
          now,
          isMember,
        );
        const assignee = assigneeToken ? resolveMember(assigneeToken) : null;
        return {
          ...taskFormDraftFrom({
            title,
            assigneeIds: assignee ? [assignee.user_id] : [],
            due: dueDate ?? null,
          }),
          pointsInput: pointReward === undefined ? "" : String(pointReward),
        };
      });
    }
    case "hours":
    case "points":
      // No form for these in the new chat: a bare one says how to write it,
      // and a half-typed one keeps the parser's own refusal.
      if (blank) {
        return {
          kind: "held",
          line: SLASH_WORDS.writeAs(token, command.usage ?? ""),
        };
      }
      break;
    default:
      break;
  }
  return { kind: "run", command, args };
}

/**
 * Why `command` can't run here now, or `null`: offline, the chapter's
 * modules, who may announce, then the files and the reply the box holds.
 * A typed command passes it in `slashStep`; a choice picked passes it again.
 */
export function slashRefusal(
  command: SlashCommand,
  gate: SlashGate,
  composer: SlashComposerState,
): string | null {
  const token = command.displayName ?? command.name;
  if (gate.offline && !QUEUED.has(command.name)) {
    return SLASH_WORDS.needsConnection(token);
  }
  const moduleKey = command.requiredModule;
  if (moduleKey) {
    switch (gate.moduleStatus) {
      case "loading":
        return SLASH_WORDS.checking(token);
      case "offline":
        return SLASH_WORDS.needsConnection(token);
      case "error":
        return SLASH_WORDS.couldntCheck(token);
      case "ready":
        if (!gate.isModuleEnabled(moduleKey)) {
          return isBetaOffModule(moduleKey)
            ? SLASH_WORDS.offBeta(token)
            : SLASH_WORDS.off(token);
        }
    }
  }
  if (command.name === "announce" && !gate.canAnnounce) {
    return SLASH_WORDS.cantAnnounce;
  }
  if (composer.files > 0) return SLASH_WORDS.noFiles(token);
  if (composer.replying) return SLASH_WORDS.noReply(token);
  return null;
}

/**
 * A run that didn't go: why, said over the box with the words put back, and,
 * when the command named several things (`/rush bid <name>` matching two
 * prospects), the ones to pick from, each run again by its own `args`.
 */
export interface SlashRunFailure {
  failure: string;
  choices?: DispatchChoices;
}

/**
 * What a run's answer leaves to say, as today's chat reads it: a refusal
 * (`failure`, with any `choices` to pick from), or a line that stays until
 * closed for a write that committed with something lost around it, or whose
 * answer was lost, so nobody runs it twice. A lost answer whose row says so
 * leaves nothing more to say while that row's conversation is open
 * (`rowShown`).
 */
export function slashRunOutcome(
  result: DispatchResult,
  command: Pick<SlashCommand, "name" | "displayName">,
  rowShown = true,
): SlashRunFailure | { failure: null; lasting: string | null } {
  const token = command.displayName ?? command.name;
  if (!result.ok) {
    const failure = result.error || SLASH_WORDS.didntRun(token);
    return result.choices?.options.length
      ? { failure, choices: result.choices }
      : { failure };
  }
  if (result.unconfirmed) {
    if (result.onRow && rowShown) return { failure: null, lasting: null };
    return {
      failure: null,
      lasting: result.warning ?? SLASH_WORDS.unconfirmed(token),
    };
  }
  return { failure: null, lasting: result.resolved ?? result.warning ?? null };
}
