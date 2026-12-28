import type { BrandMarkName } from "../brand-mark/brand-mark.model";
import type { ControlSize } from "../control-size/control-size";
import type { SymbolName } from "../symbol/symbol.model";

/**
 * What a button is for:
 *
 * - `main`: the one white action on a surface.
 * - `accent`: the same in the chapter's color: what Frapp Intelligence offers
 *   to make, and a bid vote's next step.
 * - `quiet`: everything else that is worded: Cancel, Edit, Send back.
 * - `danger`: the confirming press of something that destroys ("Delete"),
 *   inside the dialog that asked. Never on a page.
 * - `quietOn`: a quiet button whose thing is on (Filter, with filters on).
 * - `quietOk`: a quiet button that already holds a yes (the hours beside
 *   someone marked here).
 * - `quietDanger`: a quiet button that throws work away ("Discard"), beside
 *   the one that keeps it.
 * - `plain`: words alone, for the quiet way on under a stack of buttons
 *   (sign-in's "Have a password?").
 */
export type ButtonVariant =
  | "main"
  | "accent"
  | "quiet"
  | "danger"
  | "quietOn"
  | "quietOk"
  | "quietDanger"
  | "plain";

/**
 * `stage` (56) is one of the two or three a page asks its question with, and
 * `answer` one of its answers, which share a line: it gives up the room at its
 * ends before its word is cut.
 */
export type ButtonSize = Exclude<ControlSize, "chip"> | "stage" | "answer";

export type ButtonProps = {
  /** A verb and its thing: "Mark done", "New event". */
  label: string;
  /** What a screen reader hears, when it is more than the words. */
  says?: string;
  variant?: ButtonVariant;
  symbol?: SymbolName;
  /** An outside account's mark before the words: "Continue with Google". */
  brand?: BrandMarkName;
  /** After the words: how many filters are on. */
  count?: number;
  /** A press opens a menu, which an arrow after the words says. */
  opensMenu?: boolean;
  /**
   * Why it can't be pressed yet ("Add a title first"), said by a press, on
   * hover and to a screen reader. The button is greyed and stays pressable.
   * `null` once it is met, so it keeps its place and its focus.
   */
  unmet?: string | null;
  /** Its work is in flight: dimmed in place, and a press does nothing. */
  pending?: boolean;
  /** Fills its column, as the steps before the app do. */
  wide?: boolean;
  /** One of a few answers, and whether it is the one given. */
  picked?: boolean;
  /**
   * The name its presses are recorded under (#8313), when its words are built
   * at runtime and could carry a member's name or a title. Fixed wording is
   * its own name.
   */
  track?: string;
};

/** Where a button stands, which can change how it is drawn. */
export type ButtonStands = {
  /** Over the drawn house, where a quiet button has a floor of its own. */
  onHouse?: boolean;
  /** In the phone's bar, whose main button is in the chapter's color. */
  inBar?: boolean;
};

const FILLED: readonly ButtonVariant[] = ["main", "accent", "danger"];
/** The press that does the thing the surface is for, which a finger feels. */
export const isCommit = (variant: ButtonVariant) => FILLED.includes(variant);

/** What each answers a pointer and a press in. */
type Answers = Extract<
  ButtonVariant,
  "main" | "accent" | "danger" | "plain" | "quiet"
>;
const answers = (kind: ButtonVariant): Answers =>
  kind === "main" || kind === "accent" || kind === "danger" || kind === "plain"
    ? kind
    : "quiet";

/** What a button wears, worked out once for both drawings. */
export function buttonPicks(
  { variant = "quiet", unmet, pending }: Partial<ButtonProps>,
  { onHouse, inBar }: ButtonStands = {},
) {
  const kind = variant === "main" && inBar ? "accent" : variant;
  const held = Boolean(unmet) || Boolean(pending);
  const heldAs =
    kind === "plain"
      ? "plain"
      : kind === "main" || (kind === "danger" && !inBar)
        ? "filled"
        : "quiet";
  const live = answers(kind);
  // A color that says its thing is on, or the fill of an answer that was
  // picked, stays as it is.
  const hover = kind === "quietOn" ? undefined : live;
  const open = hover === "quiet" || hover === "plain" ? hover : undefined;
  return {
    held,
    rest: {
      kind: kind === "quiet" ? undefined : kind,
      held: held ? heldAs : undefined,
      floor: onHouse && kind === "quiet" ? "house" : undefined,
    },
    /** What it wears while it is used. One held back answers nothing. */
    live: held ? {} : { hover, press: live, open },
  } as const;
}
