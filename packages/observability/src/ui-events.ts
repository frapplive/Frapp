/**
 * What the apps record about a member's own use of the interface (#8313):
 * which control was pressed, which sheet opened and closed, which toast
 * showed, whether a copy reached the clipboard, which request failed. Paul,
 * 2026-12-19: "every event should be collected. we NEED data and context
 * around it."
 *
 * The rule that keeps it private: **a control is recorded by a name written
 * in code, never by what it shows.** A kit control's name is its `track`
 * prop, or else its label when the label is fixed wording in code. Each
 * app's `ui/press-name-coverage.spec.ts` fails a label built at runtime that
 * has no `track`, so a member's name, a document title or a message can
 * never become a name. Typed text, element text and element attributes are
 * never sent (`spec/behavior/observability.md` § Interaction events).
 *
 * Browser-safe and DOM-free: the phone and web share it.
 */

/**
 * The prop a phone control carries its name in. PostHog's React Native touch
 * capture reads it off the pressed component or the nearest one above it
 * (`customLabelProp`), whether or not the component passes it on.
 */
export const PHONE_PRESS_NAME_PROP = "ph-label";

/**
 * The name PostHog's own provider puts on the view it wraps the app in. It
 * names no control, so a press that reaches only it stays unnamed.
 */
const PHONE_PROVIDER_NAME = "PostHogProvider";

/** The phone prop that says a control was held back when pressed. */
export const PHONE_PRESS_STATE_PROP = "ph-state";

/**
 * The attribute a web control carries its name in. posthog-js copies every
 * `data-ph-capture-attribute-<key>` on the clicked element and its parents
 * into the click event as `<key>`, the clicked element's first.
 */
export const WEB_PRESS_NAME_ATTRIBUTE = "data-ph-capture-attribute-target";

/** The web attribute that says a control was held back when clicked. */
export const WEB_PRESS_STATE_ATTRIBUTE =
  "data-ph-capture-attribute-target_state";

/** Why a pressed control did not act: greyed until something is done, or busy. */
export type PressState = "greyed" | "busy";

/** The longest name kept; a longer one is cut, never sent whole. */
const NAME_MAX = 60;

/**
 * A press name as it is sent: one line, trimmed, at most {@link NAME_MAX}
 * characters. Anything that reads as an address, a link, a long number or a
 * record id (a UUID, a run of hex) is dropped rather than cut, because no
 * fixed wording looks like one.
 */
export function pressName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const line = value.replace(/\s+/g, " ").trim();
  if (!line) return undefined;
  if (/@|:\/\/|\d{4,}/.test(line)) return undefined;
  if (/[0-9a-f]{8}-[0-9a-f]{4}|[0-9a-f]{12,}/i.test(line)) return undefined;
  return line.length > NAME_MAX ? line.slice(0, NAME_MAX) : line;
}

/**
 * A value written in code as a word (`weekly`, `all-members`), usable as a
 * press name; `undefined` for anything else, such as a record id or an
 * option id (`opt_3`), which is data. Lets a choice be named by its value
 * only when the value can't be data.
 */
export function codeWordName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return /^[a-z][a-z-]{0,39}$/.test(value) ? value : undefined;
}

/**
 * Element-level properties the SDKs attach to an autocaptured press. They
 * hold the element's text, its attributes and the link it opens, so none of
 * them leaves; the press keeps only the name the control carried.
 */
export const AUTOCAPTURE_ELEMENT_KEYS = [
  "$elements",
  "$elements_chain",
  "$el_text",
  "$external_click_url",
  "$element_selectors",
] as const;

/**
 * Fold a phone press's element list into the press's own `target` (and
 * `target_state`), from the innermost element that carries a name, then drop
 * the list. The web press already arrives with `target` from its attribute,
 * the clicked element's first; this only drops its element list there.
 *
 * Innermost wins because a named button inside a named row is the button's
 * press, not the row's.
 */
export function foldPressTarget(
  properties: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...properties };
  const elements = properties.$elements;
  if (Array.isArray(elements)) {
    const named = elements.find(
      (element): element is Record<string, unknown> =>
        element !== null &&
        typeof element === "object" &&
        typeof (element as Record<string, unknown>)[
          `attr__${PHONE_PRESS_NAME_PROP}`
        ] === "string" &&
        (element as Record<string, unknown>)[
          `attr__${PHONE_PRESS_NAME_PROP}`
        ] !== PHONE_PROVIDER_NAME,
    );
    const name = pressName(named?.[`attr__${PHONE_PRESS_NAME_PROP}`]);
    if (name) next.target = name;
    const state = named?.[`attr__${PHONE_PRESS_STATE_PROP}`];
    if (state === "greyed" || state === "busy") next.target_state = state;
  }
  if ("target" in next) {
    const name = pressName(next.target);
    if (name) next.target = name;
    else delete next.target;
  }
  for (const key of AUTOCAPTURE_ELEMENT_KEYS) delete next[key];
  return next;
}

/**
 * The interface events the apps send themselves, beside PostHog's own press
 * capture, and the only properties each may carry. A property not listed is
 * dropped, so a caller can't widen what leaves by passing more.
 */
export const UI_EVENTS = {
  /** A sheet or dialog came up. `sheet` is its name. */
  "sheet-opened": ["sheet"],
  /**
   * A sheet or dialog went away, and how: `drag`, `x`, `cancel` (a phone
   * form sheet's Cancel), `outside`, `back` (the phone's back or Escape),
   * or `app` (its own button, or the screen closed it).
   */
  "sheet-closed": ["sheet", "how"],
  /**
   * The menu of a message held down on the phone came up. `ms` runs from the
   * tap felt under the finger to the menu starting to show; `keyboard` is
   * whether the keyboard was up, which the menu waits for.
   */
  "message-menu-shown": ["ms", "keyboard"],
  /** A toast showed. `toast` is its fixed line or name; `tone` plain or action. */
  "toast-shown": ["toast", "tone"],
  /**
   * A row of a list, or a heading with the rows under it, was moved to another
   * place. `list` is the list's name in code, `what` is `row` or `group`, and
   * `how` is `drag`, `keys` (the arrows on its grip) or `step` (a screen
   * reader's Move up and Move down). `outcome` is `moved`, `same-place`,
   * `cancelled`, `refused` (the list doesn't take it there) or `list-changed`
   * (someone else changed the list while it was held, so it was let go).
   * Whether the new order saved is on `request-failed`.
   */
  "reorder-ended": ["list", "what", "how", "outcome"],
  /**
   * A copy to the clipboard, and whether the clipboard took it. A picture
   * that didn't get there says `why` (#8634): `download` (its file couldn't
   * be read), `convert` (it couldn't be made into a picture the clipboard
   * takes), `refused` (the clipboard said no) or `replaced` (something
   * copied after it came first, so it was dropped). A copy of many things at
   * once (Copy emails, #8922) says how many it held (`count`) and how many it
   * left out (`left_out`).
   */
  copied: ["target", "ok", "why", "count", "left_out"],
  /**
   * The emails a member shares (#8944): `action` is `send` (a code went out),
   * `confirm` (the code was checked), `prefer` or `remove`, and `ok` whether
   * it worked. Never the address; a refusal's code is on `request-failed`.
   */
  "contact-email": ["action", "ok"],
  /**
   * The email a role keeps (#6598): `action` is `send`, `confirm` or `remove`,
   * as for a member's own. Never the address or the role.
   */
  "role-email": ["action", "ok"],
  /**
   * Access in Google Drive following Frapp (#6598): `action` is `review` (asked
   * who would lose access), `on` or `off`. Who they were is never sent.
   */
  "drive-access": ["action", "ok"],
  /**
   * A school email being proved: `action` is `send` or `confirm` for its code,
   * or `sign-in` when the address they signed in with proved it. Never the
   * address.
   */
  "school-email": ["action", "ok"],
  /**
   * A step on a chapter's link to a council (#8916), by whose space took it
   * (`side`): `action` is `ask`, `invite`, `invite-email` or `cancel-email` for
   * a chapter that isn't on Frapp yet (#9071), or the status it moved to
   * (`accepted`, `declined`, `suspended`, `ended`), and `ok` whether it saved.
   */
  "council-link": ["side", "action", "ok"],
  /**
   * A request to Frapp's API failed. `route` is its pattern as the contract
   * writes it, less `/v1/` (`channels/{id}`), `status` the answer's status, or
   * `none` when no answer came (offline, timed out, cut off), and `code`
   * the API's error code or what the call failed with. Reads that got no
   * answer, and what the app sends by itself (`SENT_BY_ITSELF`), are one event
   * for each time the connection dropped, and none while the app was away
   * (`recordCall`).
   */
  "request-failed": ["route", "method", "status", "code"],
  /**
   * The phone's photo library or camera came back to a box that takes
   * photos. `box` is `chat`, `thread` or `ask`; `source` is `library` or
   * `camera`; `outcome` is `picked`, `cancelled`, `refused` or `blocked`;
   * `count` is how many photos and videos came back, and `videos` how many of
   * them were videos; `ms` runs from opening the picker to its photos
   * reaching the box, so it holds the time spent choosing and the phone's
   * copy of the photos after the picker closed.
   *
   * `inline` is true for the library that stands where the keyboard was
   * (#9544), told once as it closes: its `count` is what was still picked by
   * then, and `ms` how long it stood open.
   */
  "photos-picked": [
    "box",
    "source",
    "inline",
    "outcome",
    "count",
    "videos",
    "ms",
  ],
  /**
   * The library that stands where the keyboard was couldn't be shown (#9544),
   * so for the rest of this run the plus opens the phone's full-screen one.
   * `box` as above; `reason` is the phone's own word for it. Told once a run.
   */
  "photo-library-unavailable": ["box", "reason"],
  /**
   * How the phone made a video ready to send (#9544): made smaller, or only
   * cleaned of where it was filmed. `outcome` is `prepared`, `refused` (it
   * won't be sent; `reason` is `unprepared`, `too-large`, `unreadable` or
   * `no-module`), `failed` (another try may work; `reason` is the native
   * call's error code) or `cancelled` (removed first). `way` is `shrunk` or
   * `cleaned`; `ms` is how long it took, `bytes_before` and `bytes_after` the
   * file's size, `seconds` its length.
   */
  "video-prepared": [
    "outcome",
    "reason",
    "way",
    "ms",
    "bytes_before",
    "bytes_after",
    "seconds",
  ],
  /**
   * One file didn't upload, whatever the reason (#8706); an upload its member
   * stopped is not one. On the phone it is also a picker or camera that threw,
   * once however many files were chosen, and a photo that couldn't be
   * re-encoded (#9010). `kind` is `network` (no answer came), `refused` (the
   * API or the storage bucket said no) or `error` (anything else, a crash in
   * our own code included); `status` is the answer's, or `none`; `code` is the
   * API's error code, the phone module's (`ERR_…`), or the error's name.
   */
  "upload-failed": ["kind", "status", "code"],
  /**
   * A chat message the device had no room to save (#9462). `change` is what it
   * refused: `new` (it has no copy of the message), `update` (it has an older
   * one) or `removal` (it still has one of a message that is gone). Told once
   * a message for each, not at every try.
   */
  "message-unsaved": ["change"],
  /**
   * How opening a chapter's file went (#9236). `way` is `viewer` (drawn in
   * the app) or `share` (handed to the phone's share sheet), and `from`
   * where it was opened. `outcome` is `shown`, `failed`, `left` (the member
   * went on before it came) or `lost` (it was showing, and then its rest or
   * its viewer failed). `type` is the file's extension, `mb` its size, and
   * `code` what went wrong. `ms` is how long since its link was asked for, or,
   * for a `viewer` that got its link, since then. Never the file's name or id.
   */
  "file-opened": ["way", "from", "outcome", "type", "mb", "ms", "code"],
  /**
   * A search answered before it had looked everywhere (#8591). `sources` is
   * what ran out of time, comma-joined: `messages`, `members`, `events`,
   * `backwork`. Never what was searched for.
   */
  "search-cut-short": ["sources"],
  /**
   * A link to the web app opened the phone app instead (#6050). `page` is the
   * page's name in code (`suggestions`, `other` for one the app doesn't
   * claim); `opened` is `asked` (the screen the link names), `nearest` (no
   * screen reads the whole link, so its record or its page) or `unread`
   * (not found); `cold` is whether the link started the app.
   */
  "app-link-opened": ["page", "opened", "cold"],
  /**
   * The web app opened after its start got stuck on the empty frame. It is
   * told once the app runs, because a stuck page runs nothing that could. `cause` is `unreachable` (a file of the app's didn't arrive),
   * `missing` (the server had no such file) or `silent` (all of them were
   * there); `itself` is whether the page got going with nobody's help, and
   * `ms` how long that took, or until the member opened Frapp again.
   */
  "start-stuck": ["cause", "reloads", "itself", "ms"],
  /**
   * The web app loaded itself whole again, told by the page that came up
   * after. `how` is `away` (it took a new version while nobody was using it),
   * `press` (a move did it, in front of the member), `ring` (it opened on the
   * other ring's build) or `error` (Reload on the error page); `updated` is whether
   * a new version came with it. `ms` is how long it took, from the press or
   * from the page going, until the app ran; `away_ms` how long they had been away.
   */
  "app-reloaded": ["how", "updated", "ms", "away_ms"],
  /**
   * The phone reached a moment to ask for a store rating (#9409): a message
   * sent, then the chat list left alone. `result` is `asked` (the store was
   * asked to show its prompt, which never says whether it did), `failed`, what
   * the build can't do (`no-prompt`, `test-build`), `unread` (the phone
   * couldn't read what it remembers), `touched` (they went on before the store
   * answered), or the rule that held it back (`RatingHold` in the phone's
   * `rating-rule.ts`). `covered` says something was over the list, once a
   * moment, which goes on when that is closed. `days` and `messages` are how
   * far toward being asked they are, and stop at what the rule needs.
   */
  "rating-moment": ["result", "days", "messages"],
} as const;

export type UiEventName = keyof typeof UI_EVENTS;

export type UiEventProperties = Record<
  string,
  string | number | boolean | null | undefined
>;

/** Keep only the event's own keys, as strings, numbers or booleans, names cleaned. */
export function pickUiEventProperties(
  event: UiEventName,
  properties: UiEventProperties,
): Record<string, string | number | boolean> {
  const picked: Record<string, string | number | boolean> = {};
  for (const key of UI_EVENTS[event] as readonly string[]) {
    const value = properties[key];
    if (typeof value === "boolean") picked[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) {
      picked[key] = value;
    } else if (typeof value === "string") {
      const clean =
        key === "sheet" || key === "toast" || key === "target" || key === "list"
          ? pressName(value)
          : value.slice(0, NAME_MAX);
      if (clean) picked[key] = clean;
    }
  }
  return picked;
}
