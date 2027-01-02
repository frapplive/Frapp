import type { MouseEvent, ReactNode } from "react";
import { webLook } from "../look/web";
import { ContextMenu, type MenuEntries } from "../menu/menu.web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { RowLook } from "./row.look";
import { rowPicks, type RowSaid } from "./row.model";
import { Link, type OpensAt } from "../page-move/page-move.web";

export type { RowEmphasis, RowSaid, RowSize } from "./row.model";

const uiClass = webLook<RowLook>("row");

/** As its words can take: one line, or two with `wrap`. */
const LINE_CLASS = "fr:truncate";
const WHOLE_CLASS = "fr:break-words";
const LINES_CLASS = `fr:line-clamp-2 ${WHOLE_CLASS}`;

/**
 * The title as the row's control, stretched over the row by its `after`, so
 * the row has one name and a trailing button is never nested inside another.
 * Its focus ring is drawn just inside the row's edge, its corners rounded to
 * sit inside a group's: a square ring was cut off by the group's corners on a
 * first or last row (Paul, 2026-12-16, "Change which events?").
 */
export const ROW_TARGET_CLASS =
  "fr:w-full fr:cursor-pointer fr:text-left fr:outline-none fr:after:absolute fr:after:inset-0 fr:focus-visible:after:outline-3 fr:focus-visible:after:-outline-offset-3 fr:focus-visible:after:rounded-tile fr:focus-visible:after:outline-focus";

/** What a row's title wears, whatever draws it. */
export const rowTitleClass = (
  said: Pick<RowSaid, "emphasis" | "danger" | "wrap">,
  place = "",
) =>
  uiClass(
    "title",
    rowPicks(said).title,
    `fr:block ${said.wrap ? "" : LINE_CLASS} ${place}`,
  );

/** The arrow at the end of a row that opens a page, or unfolds more under it. */
export const RowArrow = ({ unfolded = false }: { unfolded?: boolean }) => (
  <span className={uiClass("arrow")}>
    <Symbol name={unfolded ? "expand" : "open"} size="small" />
  </span>
);

/** What a row is set to, in a word at its end. */
export const RowValue = ({ children }: { children: ReactNode }) => (
  <span className={uiClass("value", {}, "fr:shrink fr:truncate")}>
    {children}
  </span>
);

/** Where a row's own line of words sits, as its `wrap` says. */
const linesClass = (wrap: RowSaid["wrap"]) =>
  wrap === "whole" ? WHOLE_CLASS : wrap ? LINES_CLASS : LINE_CLASS;

/** Beside buttons that fold: room for its name, or to read its whole line. */
const foldsClass = (wrap: RowSaid["wrap"]) =>
  wrap === "whole"
    ? "fr:min-w-0 fr:grow fr:basis-row-reads"
    : "fr:min-w-pane-title-floor fr:flex-1";

const FRAME_CLASS =
  "fr:relative fr:gap-x-3.5 fr:pr-control-inset fr:transition-colors";
/** In a group's box, which rules its rows apart. */
const RULED_CLASS = "fr:border-t fr:border-line fr:first:border-t-0";
const PAD_CLASSES = {
  large: "fr:py-2",
  base: "fr:py-2",
  compact: "fr:py-1",
} as const;

const END_CLASS = "fr:relative fr:ml-auto fr:flex fr:items-center fr:gap-2";
const GIVES_CLASS = "fr:min-w-row-value fr:flex-1 fr:justify-end";
const HALF_CLASS = "fr:min-w-0 fr:max-w-1/2";
const HOLDS_CLASS = "fr:max-w-full fr:shrink-0";
/** A press on a value or a mark is the row's, not its own. */
const PASSES_CLASS =
  "fr:[&:not(:has(a,button,input,label,[tabindex]))]:pointer-events-none";

/** What every row draws around its title: the lead, the facts, and its end. */
export function RowFrame({
  lead,
  target,
  meta,
  metaId,
  metaTone,
  detail,
  trailing,
  under,
  underLead = false,
  size = "base",
  pressable,
  current,
  radio = false,
  plain = false,
  wrap = false,
  trailingFolds = false,
  trailingGives = false,
  valued = false,
  nested = false,
  menu,
  setting,
  member,
}: {
  /** The title, as plain words or as the row's control. */
  target: ReactNode;
  metaId?: string;
  /** A press anywhere on the row does something, so it shows hover and press. */
  pressable: boolean;
  /** On the held grey: the open thing, or the checked radio. */
  current: boolean;
  /** A radio says it is checked itself, so its row isn't also "current". */
  radio?: boolean;
  /** Outside a group's box, where rows aren't ruled (`RadioGroup`'s `plain`). */
  plain?: boolean;
  /**
   * What is at its end says what the row is set to, or will once it is read:
   * its place is held, so the arrow stays put as the value lands.
   */
  valued?: boolean;
  menu?: { entries: MenuEntries; label: string };
} & Pick<RowSaid, "size" | "metaTone" | "wrap" | "setting"> &
  Around) {
  const row = rowPicks({ size, metaTone });
  const live = pressable && !current;
  // As on the phone: the name takes the width it needs, and its value is cut
  // to what is left. A line under the name may run to any length, so there
  // the value has its own width instead, up to half the row.
  const gives = trailingGives || (valued && !meta && !detail);
  const endClass = gives
    ? GIVES_CLASS
    : valued && !trailingFolds
      ? HALF_CLASS
      : HOLDS_CLASS;
  const words = (
    <>
      <div
        className={
          gives
            ? "fr:min-w-0"
            : trailingFolds
              ? foldsClass(wrap)
              : "fr:min-w-0 fr:flex-1"
        }
      >
        {target}
        {meta ? (
          <div
            id={metaId}
            className={uiClass("meta", row.meta, linesClass(wrap))}
          >
            {meta}
          </div>
        ) : null}
        {detail ? (
          <div className={uiClass("detail", {}, LINE_CLASS)}>{detail}</div>
        ) : null}
      </div>
      {trailing ? (
        // A press on a value or a mark is the row's. Beside something that can
        // be pressed the slot keeps its own, so a press just off a button, or a
        // drag over an address, doesn't open the row.
        <div
          className={`${END_CLASS} ${pressable ? PASSES_CLASS : ""} ${endClass}`}
        >
          {trailing}
        </div>
      ) : null}
    </>
  );
  const leading = lead ? (
    <div className="fr:flex fr:shrink-0 fr:items-center">{lead}</div>
  ) : null;
  const frame = (
    <div
      role="listitem"
      data-setting={setting}
      data-member={member}
      aria-current={current && !radio ? "true" : undefined}
      className={uiClass(
        "row",
        {
          ...row.row,
          stands: plain ? "float" : undefined,
          current: current && !plain ? "row" : undefined,
          hover: live ? "row" : undefined,
          press: live ? "row" : undefined,
          open: menu ? "row" : undefined,
        },
        [
          FRAME_CLASS,
          PAD_CLASSES[size],
          under ? "fr:items-start" : "fr:items-center",
          plain ? "" : RULED_CLASS,
          trailingFolds ? "fr:flex-wrap fr:gap-y-2" : "",
          nested ? "fr:pl-10" : "fr:pl-control-inset",
          member === undefined ? "" : "fr:group/member",
        ].join(" "),
      )}
    >
      {under && underLead ? null : leading}
      {under ? (
        <div className="fr:min-w-0 fr:flex-1">
          <div className="fr:flex fr:items-center fr:gap-x-3.5">
            {underLead ? leading : null}
            {words}
          </div>
          <div className="fr:pt-1.5 fr:pb-0.5">{under}</div>
        </div>
      ) : (
        words
      )}
    </div>
  );
  const hasMenu =
    menu && (typeof menu.entries === "function" || menu.entries.length > 0);
  return hasMenu ? (
    <ContextMenu entries={menu.entries} label={menu.label}>
      {frame}
    </ContextMenu>
  ) : (
    frame
  );
}

/** What stands around a row's title. */
type Around = {
  /** A face, a symbol on a tile, a time. */
  lead?: ReactNode;
  /** One line: the facts people decide by, in the same order on both apps. */
  meta?: ReactNode;
  /**
   * A planned second line under the facts, cut to one line: whose suggestion
   * it is. A line of its own, never wrapped facts, so a long name never breaks
   * the row. Most rows have none.
   */
  detail?: ReactNode;
  /**
   * At its end: a count, a mark, or a control of its own. A control inside it
   * takes its own press; anywhere else on the row opens the thing.
   */
  trailing?: ReactNode;
  /**
   * Controls or a line of their own under the title and what trails it, from
   * the title's own edge: a vote's answers in a narrow window (#7674). Only
   * for a row that opens nothing.
   */
  under?: ReactNode;
  /** `under` starts under the lead: what it holds needs the row's whole width. */
  underLead?: boolean;
  /**
   * In a phone's window what trails drops to a line of its own rather than
   * squeeze the title out: a row whose buttons answer for the thing it names
   * (a council's Accept, #8570), which must never lose that name. With
   * `wrap="whole"` it drops sooner, while the line still has room to be read.
   */
  trailingFolds?: boolean;
  /**
   * Short of room, what trails is cut and the title reads whole, as a row's
   * `value` is: a choice with a control of its own in its row.
   */
  trailingGives?: boolean;
  /** It belongs to the row over it, a step in from the list's edge. */
  nested?: boolean;
  /**
   * The member this row opens, as its `data-member`: what a member's card
   * hangs from when a link opens it rather than a press (the Directory). What
   * is in the row can show for a pointer on it, as `group-hover/member`.
   */
  member?: string;
};

/**
 * The compact list row: a lead, a title, one line of facts, and an end. A row
 * only opens its thing; every other action lives on the thing's own page.
 *
 * Give it `onOpen` (or `href`) and the whole row is the target, while a
 * control at its end stays its own. The title and its line each stay on one
 * line: a long name never breaks the row.
 */
export function Row({
  title,
  trailing,
  value,
  emphasis,
  danger,
  onOpen,
  href,
  at,
  newTab = false,
  current = false,
  expanded,
  wrap = false,
  menu,
  menuLabel,
  setting,
  label,
  track,
  ...around
}: RowSaid &
  Around & {
    title: ReactNode;
    /** Opens the row's thing. The whole row takes the press. */
    onOpen?: (event: MouseEvent<HTMLButtonElement>) => void;
    /** Or the address it opens. */
    href?: string;
    /** Where `href` opens, when the press says. */
    at?: OpensAt;
    /** With `href`: another site's address, which opens in its own tab. */
    newTab?: boolean;
    /** With `onOpen`, for a row that lists more under itself: whether it does. */
    expanded?: boolean;
    /**
     * The thing's menu, opened by a right click anywhere on the row: the same
     * entries as the ⋯ the caller draws in `trailing` (`MoreMenu`), which
     * stays the visible way in. Empty, the row has none.
     */
    menu?: MenuEntries;
    /** What the menu is for: `moreLabel(name)`. */
    menuLabel?: string;
  }) {
  const titleClass = rowTitleClass({ emphasis, danger, wrap });
  const targetClass = `${titleClass} ${ROW_TARGET_CLASS}`;
  const recorded = pressAttributes(track ?? setting);
  const pressable = Boolean(onOpen ?? href);
  // Lines of its own, in a box of its own: a button never clamps its own words.
  const words = wrap ? (
    <span className={linesClass(wrap)}>{title}</span>
  ) : (
    title
  );
  return (
    <RowFrame
      {...around}
      menu={menu ? { entries: menu, label: menuLabel ?? "" } : undefined}
      pressable={pressable}
      current={current}
      valued={value !== undefined}
      wrap={wrap}
      setting={setting}
      trailing={
        value === undefined ? (
          trailing
        ) : (
          <>
            {value ? <RowValue>{value}</RowValue> : null}
            {pressable ? <RowArrow /> : null}
            {trailing}
          </>
        )
      }
      target={
        href && newTab ? (
          <a
            {...recorded}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            className={targetClass}
          >
            {words}
          </a>
        ) : href ? (
          // A client navigation, as the sidebar's rows are: the window, the
          // cache and a showing toast all stay.
          <Link
            {...recorded}
            href={href}
            at={at}
            aria-label={label}
            className={targetClass}
          >
            {words}
          </Link>
        ) : onOpen ? (
          <button
            {...recorded}
            type="button"
            onClick={onOpen}
            aria-label={label}
            aria-expanded={expanded}
            className={targetClass}
          >
            {words}
          </button>
        ) : (
          <div className={titleClass}>
            {label ? (
              <>
                <span className="fr:sr-only">{label}</span>
                <span aria-hidden="true">{words}</span>
              </>
            ) : (
              words
            )}
          </div>
        )
      }
    />
  );
}
