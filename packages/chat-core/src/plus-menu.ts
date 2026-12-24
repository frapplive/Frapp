import { MODULE_CATALOG } from "@repo/org-archetypes";
import {
  COMPOSER_CARD_WORDS,
  LOCKED_WORDS,
  canAll,
  EVENT_CREATE_PERMISSIONS,
  TASK_CREATE_PERMISSIONS,
} from "@repo/validation";
import { getSlashCommand } from "./integrations";
import { listOr } from "./list-words";

/**
 * The composer's **+** (#3865): one menu for what a message can carry besides
 * text. The attachment rows (web's Attach a file, the phone's Photo and GIF),
 * Title (#6415), then a short row per thing members post most: Poll, Event,
 * Find a time,
 * Task.
 *
 * Paul cut it to that on 2026-11-20 (#5772): "most of the time I want to add
 * a photo or a GIF", and the rest was "a little overwhelming". Service hours
 * and Points left the menu but keep their forms, which a bare `/hours` or
 * `/points` still opens. Sign-up sheets, forms and role pickers left
 * altogether; the cards already posted keep working. Find a time (#6335,
 * Winston, 2026-11-30) came back in after Event, since planning an event is
 * what the menu is for and its card has nowhere else to start from in chat.
 *
 * Web and the phone draw it differently (a card, a bottom sheet) but offer,
 * grey and explain the form rows by this one model, so the two can't drift.
 * What a row does with the member's role, the chapter's modules and the moment
 * follows `spec/ui/design-system/README.md` §5, entitlement gating. The
 * attachment rows and Title are each host's own: nothing about the role or the
 * chapter gates them.
 */

/**
 * Every form the **+** card can show: a menu row's, or one a bare slash
 * command opens (`/hours`, `/points`).
 */
export const PLUS_MENU_COMMANDS = [
  "poll",
  "event",
  "find_time",
  "task",
  "hours",
  "points",
] as const;
export type PlusMenuCommand = (typeof PLUS_MENU_COMMANDS)[number];

/** The menu's rows, in order (#5772, #6335). */
export const PLUS_MENU_ROWS = [
  "poll",
  "event",
  "find_time",
  "task",
] as const satisfies readonly PlusMenuCommand[];
export type PlusMenuRowCommand = (typeof PLUS_MENU_ROWS)[number];

/**
 * The new look's rows (R6Composer, #6450 step 3c): Paul's five, "Photo, GIF,
 * Poll, Event, Task and nothing else" (November 20, kept on the board he
 * picked November 29), so Find a time stays in today's chat only. Task here
 * makes a new task: linking one that exists is the composer's `+` (R6Composer,
 * "+ links an event, task or document", November 22).
 */
export const PLUS_MENU_CREATE_ROWS = [
  "poll",
  "event",
  "task",
] as const satisfies readonly PlusMenuRowCommand[];

/** A form the new look's plus opens: Poll, Event or Task. */
export type PlusCreateCommand = (typeof PLUS_MENU_CREATE_ROWS)[number];

/** Each row's label, and the plural the footer names it by. */
const PLUS_MENU_ROW_COPY: Record<
  PlusMenuCommand,
  { label: string; noun: string }
> = {
  poll: { label: "Poll", noun: "polls" },
  event: { label: "Event", noun: "events" },
  find_time: { label: "Find a time", noun: "Find a time polls" },
  task: { label: "Task", noun: "tasks" },
  hours: { label: "Service hours", noun: "service hours" },
  points: { label: "Points", noun: "points" },
};

/**
 * The grant each form needs to open. Three are their routes' guards: `POST
 * /v1/events` is `EVENT_CREATE_PERMISSIONS`; `POST /v1/service-entries` is
 * `service:log`; `POST /v1/points/adjust` is `points:adjust` under
 * `members:view`.
 *
 * Task is the read (#5772): the row opens a picker of the tasks the member can
 * already see, to link one into chat (`POST /v1/tasks/:id/share`, under the
 * task controller's `members:view`). Making a new one from there needs
 * {@link TASK_CREATE_PERMISSIONS}, as typing `/task` with details does.
 *
 * Poll is not a route's guard: a poll card goes through the chat send route
 * like a message, which doesn't check `polls:create` (web's `/poll` posts for
 * anyone), so this is a client-side offer, the phone's rule since #3701.
 * Whether the server should enforce it is #3007's open decision.
 */
export const PLUS_MENU_PERMISSIONS: Record<PlusMenuCommand, readonly string[]> =
  {
    poll: ["polls:create"],
    event: EVENT_CREATE_PERMISSIONS,
    // Find a time ends in an event its organizer makes, so it's offered to
    // the roles that can make one. Like a poll, the card itself goes through
    // the chat send route, which doesn't check it.
    find_time: EVENT_CREATE_PERMISSIONS,
    task: ["members:view"],
    hours: ["service:log"],
    points: ["points:adjust", "members:view"],
  };

/**
 * What `POST /v1/tasks` needs. Defined in `@repo/validation` beside the
 * event rule (`permissions.ts`); re-exported here for the + menu's readers.
 */
export { TASK_CREATE_PERMISSIONS };

/**
 * The `enabled_modules` key a command's form needs: its `SLASH_COMMANDS`
 * entry's, or Events for Find a time, which has no slash command and whose
 * card the send route gates on that module.
 */
function rowModule(command: PlusMenuCommand): string | null {
  if (command === "find_time") return "events";
  return getSlashCommand(command)?.requiredModule ?? null;
}

/** The forms that post through the outbox like a message, so work offline. */
const QUEUED_COMMANDS: ReadonlySet<PlusMenuCommand> = new Set([
  "poll",
  "find_time",
]);

/**
 * One form the host can open, and whether the member's role may use it:
 * `"loading"` while their permissions load, which hides the row without
 * blaming the role, and `"unknown"` when that read failed, which hides it and
 * says the role couldn't be checked (README.md §5: say so, don't just hide,
 * while the check can't be made).
 */
export interface PlusMenuForm {
  command: PlusMenuCommand;
  roleAllows: boolean | "loading" | "unknown";
}

/**
 * The forms a surface offers, each with its role check from
 * `PLUS_MENU_PERMISSIONS`. `granted` is the member's permission list, or
 * `undefined` while it hasn't been read; `failed` says that read failed.
 */
export function plusMenuForms(
  commands: readonly PlusMenuCommand[],
  granted: readonly string[] | undefined,
  failed: boolean,
): PlusMenuForm[] {
  return commands.map((command) => ({
    command,
    roleAllows: granted
      ? canAll(PLUS_MENU_PERMISSIONS[command], granted)
      : failed
        ? "unknown"
        : "loading",
  }));
}

/**
 * The forms the new look's plus offers ({@link PLUS_MENU_CREATE_ROWS}), each
 * with its role check: Poll and Event as {@link plusMenuForms} checks them,
 * and Task by {@link TASK_CREATE_PERMISSIONS}, since its row makes a task
 * rather than linking one. A chat only chapter keeps Poll, which is chat's
 * own; an event and a task aren't (#8877).
 */
export function plusCreateForms(
  granted: readonly string[] | undefined,
  failed: boolean,
  chatOnly = false,
): PlusMenuForm[] {
  return PLUS_MENU_CREATE_ROWS.filter(
    (command) => !chatOnly || command === "poll",
  ).map((command) => {
    const needs =
      command === "task"
        ? TASK_CREATE_PERMISSIONS
        : PLUS_MENU_PERMISSIONS[command];
    return {
      command,
      roleAllows: granted
        ? canAll(needs, granted)
        : failed
          ? "unknown"
          : "loading",
    };
  });
}

/** Where the chapter's module read stands. */
export type PlusMenuModuleStatus = "loading" | "offline" | "error" | "ready";

export interface PlusMenuContext {
  forms: readonly PlusMenuForm[];
  moduleStatus: PlusMenuModuleStatus;
  /** Meaningful only when `moduleStatus` is `"ready"`. */
  isModuleEnabled: (moduleKey: string) => boolean;
  replying: boolean;
  /** What the attachment row stages: web's files, the phone's photos. */
  attachmentNoun: "file" | "photo";
  attachmentsStaged: number;
  attachmentLimit: number;
  offline: boolean;
  /**
   * What the member does when the permissions read failed: web's "Reload to
   * try again.", the phone's "Close this and try again."
   */
  roleRetryHint: string;
  /** The rows to offer, in order: {@link PLUS_MENU_ROWS} unless given. */
  rows?: readonly PlusMenuRowCommand[];
}

interface PlusMenuRow {
  command: PlusMenuRowCommand;
  label: string;
  /** Why the row can't be used this second, shown beside it; else `null`. */
  disabledReason: string | null;
}

export interface PlusMenuModel {
  /** Why the attachment row can't take another one, or `null`. */
  attachDisabledReason: string | null;
  rows: PlusMenuRow[];
  /** One line per kind of absence, each naming what is missing and why. */
  footer: string[];
  /**
   * The same absences, in the same order, as a held control's hover word:
   * each named in a few words, never the line's explanation.
   */
  footerWords: string[];
}

/** What a form's held commit says when its kind is switched off. */
export const PLUS_SWITCHED_OFF_WORD = "Off in Settings";

function listLabels(labels: string[]): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

// Every module a row needs has a plural label ("Polls", "Service hours"),
// so the footer can always say "are".
function moduleLabel(key: string): string {
  return MODULE_CATALOG.find((entry) => entry.key === key)?.label ?? key;
}

/**
 * Which rows the menu shows, which are greyed and why, and the footer lines
 * that account for the rest (`spec/ui/design-system/README.md` §5):
 *
 * - **The role can't:** left out, and one line names what ("Your role can't
 *   create events or points."). The role, never a permission key.
 * - **The chapter turned it off:** left out, with "Polls are turned off in
 *   this chapter's Settings."
 * - **It can't work this second:** shown greyed with the reason, the same
 *   refusals web's typed command gives (`slashRefusal` in `slash-step.ts`):
 *   offline, an attachment staged, a reply staged. A poll queues like a
 *   message, so offline doesn't grey it. While the module read is still
 *   loading or failed, the row is greyed too rather than offered or hidden on
 *   a guess.
 */
export function plusMenuModel(ctx: PlusMenuContext): PlusMenuModel {
  const rows: PlusMenuRow[] = [];
  const roleHidden: string[] = [];
  const roleUnknown: string[] = [];
  const switchedOff: string[] = [];
  for (const command of ctx.rows ?? PLUS_MENU_ROWS) {
    const form = ctx.forms.find((each) => each.command === command);
    if (!form || form.roleAllows === "loading") continue;
    const moduleKey = rowModule(command);
    if (
      moduleKey &&
      ctx.moduleStatus === "ready" &&
      !ctx.isModuleEnabled(moduleKey)
    ) {
      // No row's module is beta-off (`BETA_OFF_MODULES` is Dues alone), so
      // "turned off in Settings" is always the true reason here.
      // Event and Find a time share Events: name it once.
      if (!switchedOff.includes(moduleLabel(moduleKey))) {
        switchedOff.push(moduleLabel(moduleKey));
      }
      continue;
    }
    if (form.roleAllows === "unknown") {
      roleUnknown.push(PLUS_MENU_ROW_COPY[command].noun);
      continue;
    }
    if (!form.roleAllows) {
      roleHidden.push(PLUS_MENU_ROW_COPY[command].noun);
      continue;
    }
    rows.push({
      command,
      label: PLUS_MENU_ROW_COPY[command].label,
      disabledReason: rowDisabledReason(command, ctx),
    });
  }
  const footer: string[] = [];
  const footerWords: string[] = [];
  if (roleHidden.length > 0) {
    footer.push(`Your role can't create ${listOr(roleHidden)}.`);
    footerWords.push(LOCKED_WORDS.why);
  }
  if (roleUnknown.length > 0) {
    footer.push(
      `Couldn't check whether your role can create ${listOr(roleUnknown)}. ${ctx.roleRetryHint}`,
    );
    footerWords.push(LOCKED_WORDS.checking);
  }
  if (switchedOff.length > 0) {
    footer.push(
      `${listLabels(switchedOff)} are turned off in this chapter's Settings.`,
    );
    footerWords.push(PLUS_SWITCHED_OFF_WORD);
  }
  return {
    attachDisabledReason:
      ctx.attachmentsStaged >= ctx.attachmentLimit
        ? `Up to ${ctx.attachmentLimit} ${ctx.attachmentNoun}s`
        : null,
    rows,
    footer,
    footerWords,
  };
}

/**
 * Beside a row that needs the network while there is none: a form with no
 * outbox behind it, or the phone's Photo and GIF (photos upload live, and
 * GIF search needs the network).
 */
export const PLUS_MENU_RECONNECT = "Reconnect first";

function rowDisabledReason(
  command: PlusMenuCommand,
  ctx: PlusMenuContext,
): string | null {
  // A poll or a Find a time goes through the outbox, so it works offline.
  if (ctx.offline && !QUEUED_COMMANDS.has(command)) return PLUS_MENU_RECONNECT;
  // The module read only holds back a form that needs a module.
  if (rowModule(command)) {
    if (ctx.moduleStatus === "offline") return PLUS_MENU_RECONNECT;
    if (ctx.moduleStatus === "loading") return "Still loading";
    if (ctx.moduleStatus === "error") return "Couldn't check Settings";
  }
  if (ctx.attachmentsStaged > 0) return `Send the ${ctx.attachmentNoun} first`;
  if (ctx.replying) return "Not while replying";
  return null;
}

/**
 * What a host passes for the new plus's form rows (#6450 step 3c on web,
 * #7037 on the phone): everything {@link plusMenuModel} reads except what
 * the composer itself knows, a reply staged and the photos waiting.
 */
export type PlusCreateContext = Omit<
  PlusMenuContext,
  "replying" | "attachmentNoun" | "attachmentsStaged" | "attachmentLimit"
>;

/**
 * What the composer's Poll, Event and Task rows read, on web and the phone:
 * the board's rows, what the member's role may make, whether the chapter is
 * chat only, its modules and the connection. `roleRetryHint` is what to do when the role couldn't
 * be read, where a form says so.
 */
export function plusCreateContext(input: {
  role: { data?: { permissions?: unknown }; isError: boolean };
  modules: {
    status: PlusMenuModuleStatus;
    isEnabled: (moduleKey: string) => boolean;
  };
  offline: boolean;
  /** The chapter stopped paying, so it makes only what chat holds. */
  chatOnly: boolean;
  roleRetryHint: string;
}): PlusCreateContext {
  const permissions = input.role.data?.permissions as
    readonly string[] | undefined;
  return {
    rows: PLUS_MENU_CREATE_ROWS,
    forms: plusCreateForms(permissions, input.role.isError, input.chatOnly),
    moduleStatus: input.modules.status,
    isModuleEnabled: input.modules.isEnabled,
    offline: input.offline,
    roleRetryHint: input.roleRetryHint,
  };
}

/**
 * The new plus's form rows, as both apps' composers list them after Photo
 * and GIF: each row {@link plusMenuModel} offers, with why it is greyed
 * (`null` when it can be used). Photo's own limit isn't read here; each
 * composer counts it.
 */
export function plusCreateRows(
  context: PlusCreateContext,
  composer: {
    replying: boolean;
    photosStaged: number;
    /**
     * The card waiting in the box, by what it is called ("poll", "GIF"):
     * one card per message, so every form row is greyed until it is sent
     * or removed (#8187).
     */
    cardWaiting?: string | null;
  },
): { kind: PlusCreateCommand; label: string; why: string | null }[] {
  const waiting = composer.cardWaiting
    ? COMPOSER_CARD_WORDS.sendFirst(composer.cardWaiting)
    : null;
  return plusMenuModel({
    ...context,
    replying: composer.replying,
    attachmentNoun: "photo",
    attachmentsStaged: composer.photosStaged,
    attachmentLimit: Number.MAX_SAFE_INTEGER,
  }).rows.flatMap((row) =>
    row.command === "poll" || row.command === "event" || row.command === "task"
      ? [
          {
            kind: row.command,
            label: row.label,
            why: row.disabledReason ?? waiting,
          },
        ]
      : [],
  );
}

/**
 * Whether one of the new plus's forms may post right now, for a form
 * reached without its row (a link straight to it): `loading` while the
 * member's role is still being read, else why it can't (its row's greyed
 * reason, or the footer line naming why the row is left out), or `null`.
 * The form stays open with its draft; only its commit is held.
 */
export function plusCreateHold(
  context: PlusCreateContext,
  kind: PlusCreateCommand,
): { loading: boolean; refused: string | null } {
  const form = context.forms.find((each) => each.command === kind);
  if (form?.roleAllows === "loading") return { loading: true, refused: null };
  const model = plusMenuModel({
    ...context,
    rows: [kind],
    replying: false,
    attachmentNoun: "photo",
    attachmentsStaged: 0,
    attachmentLimit: Number.MAX_SAFE_INTEGER,
  });
  const row = model.rows[0];
  if (row) return { loading: false, refused: row.disabledReason };
  return { loading: false, refused: model.footerWords[0] ?? null };
}
