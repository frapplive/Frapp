"use client";
import { codeWordName } from "@repo/observability";

import Link from "next/link";
import {
  createContext,
  useContext,
  useId,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "./cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { ContextMenu, type MenuEntries } from "@repo/ui/web/menu";
import { pressAttributes } from "@repo/ui/web/press-name";
import { movedToRadio } from "./roving";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * A group: rows on one raised, edged surface, ruled apart by a line. A list
 * is rows in a group, never a card around every row. *
 * It never shrinks. A pane's body is a flex column that scrolls, and the
 * group clips its rows to round its corners, so a group that could shrink
 * was squeezed to the pane's height and its rows cut off with nothing left
 * to scroll (the Directory, 12-17).
 */
export function Group({ className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div
      role="list"
      className={cn(
        "fr:shrink-0 fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised",
        className,
      )}
      {...props}
    />
  );
}

/**
 * The compact list row: a lead (a face, a symbol, a time), a title, one meta
 * line, and a trailing thing (a status symbol, a count, the one action done
 * most). A row only opens its thing; every other action lives on the thing's
 * own page.
 *
 * Give it `onOpen` (or `href`) and the whole row is the target, while a
 * trailing control stays its own. `emphasis` is for a list that marks what
 * is new: unread is white and bold, read is grey. The title
 * and the meta line each stay on one line and truncate: a long name never
 * breaks the row.
 */
const ROW_SIZE_CLASSES = {
  base: "fr:min-h-row fr:py-2",
  compact: "fr:min-h-row-compact fr:py-1",
} as const;

const ROW_TITLE_CLASSES = {
  normal: "fr:font-semibold fr:text-text",
  unread: "fr:font-bold fr:text-text",
  read: "fr:font-regular fr:text-text-muted",
} as const;

export type RowSize = keyof typeof ROW_SIZE_CLASSES;
export type RowEmphasis = keyof typeof ROW_TITLE_CLASSES;

/** The title's classes, as plain words. */
const rowTitleClass = (emphasis: RowEmphasis, wrap = false) =>
  cn(
    "fr:block fr:text-left fr:text-body",
    !wrap && "fr:truncate",
    ROW_TITLE_CLASSES[emphasis],
  );

/**
 * The title as the row's control, stretched over the row by its `after`, so
 * the row has one name and a trailing button is never nested inside
 * another. Its focus ring is drawn just inside the row's edge, its corners
 * rounded to sit inside a group's: a square ring was cut off by the group's
 * corners on a first or last row (Paul, 2026-12-16, "Change which events?").
 */
const rowTargetClass = (emphasis: RowEmphasis, wrap = false) =>
  cn(
    rowTitleClass(emphasis, wrap),
    "fr:w-full fr:cursor-pointer fr:rounded-none fr:border-0 fr:bg-transparent fr:p-0 fr:outline-none fr:after:absolute fr:after:inset-0 fr:focus-visible:after:outline-3 fr:focus-visible:after:-outline-offset-3 fr:focus-visible:after:rounded-tile fr:focus-visible:after:outline-focus",
  );

/** What every row draws around its title: the lead, the meta line, the trailing slot. */
function RowFrame({
  lead,
  target,
  meta,
  metaId,
  detail,
  trailing,
  under,
  underLead = false,
  size,
  pressable,
  current,
  radio = false,
  plain = false,
  wrap = false,
  trailingFolds = false,
  trailingGives = false,
  menu,
  setting,
  member,
  className,
}: {
  lead?: ReactNode;
  /** The title, as plain words or as the row's control. */
  target: ReactNode;
  meta?: ReactNode;
  metaId?: string;
  /** A second muted line under the meta (`Row`'s `detail`). */
  detail?: ReactNode;
  trailing?: ReactNode;
  /** Controls or a line of their own under the title (`Row`'s `under`). */
  under?: ReactNode;
  /** `under` starts under the lead (`Row`'s `underLead`). */
  underLead?: boolean;
  size: RowSize;
  /** A press anywhere on the row does something, so it shows hover and press. */
  pressable: boolean;
  /** On the held grey: the open thing, or the checked radio. */
  current: boolean;
  /** A radio says it is checked itself, so its row isn't also "current". */
  radio?: boolean;
  /** Outside a group's box, where rows aren't ruled (`RadioGroup`'s `plain`). */
  plain?: boolean;
  /** The meta line may take two lines (`Row`'s `wrap`). */
  wrap?: boolean;
  /** The trailing slot drops under the title (`Row`'s `trailingFolds`). */
  trailingFolds?: boolean;
  /** Short of room, the trailing slot is cut, not the title (`Row`'s `trailingGives`, `RadioRow`'s `control`). */
  trailingGives?: boolean;
  /** A right click on the row opens this menu (`Row`'s `menu`). */
  menu?: { entries: MenuEntries; label: string };
  /** The Settings entry this row draws (`settingMark`, #7900). */
  setting?: string;
  /** The member this row opens (`Row`'s `member`). */
  member?: string;
  className?: string;
}) {
  const words = (
    <>
      <div
        className={
          trailingGives
            ? "fr:grow"
            : cn(
                "fr:flex-1",
                trailingFolds ? "fr:min-w-pane-title-floor" : "fr:min-w-0",
              )
        }
      >
        {target}
        {meta ? (
          <div
            id={metaId}
            className={cn(
              "fr:text-meta fr:text-text-muted",
              wrap ? "fr:line-clamp-2" : "fr:truncate",
            )}
          >
            {meta}
          </div>
        ) : null}
        {detail ? (
          <div className="fr:truncate fr:text-meta fr:text-text-muted">
            {detail}
          </div>
        ) : null}
      </div>
      {trailing ? (
        // A press on a value or a mark is the row's. Beside something that can
        // be pressed the slot keeps its own, so a press just off a button, or a
        // drag over an address, doesn't open the row.
        <div
          className={cn(
            "fr:relative fr:ml-auto fr:flex fr:items-center fr:gap-2",
            pressable &&
              "fr:[&:not(:has(a,button,input,label,[tabindex]))]:pointer-events-none",
            trailingGives ? "fr:min-w-0" : "fr:max-w-full fr:shrink-0",
          )}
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
      className={cn(
        "fr:relative fr:flex fr:gap-x-3.5 fr:px-control-inset fr:transition-colors",
        under ? "fr:items-start" : "fr:items-center",
        plain
          ? "fr:rounded-tile"
          : "fr:border-t fr:border-line fr:first:border-t-0",
        ROW_SIZE_CLASSES[size],
        trailingFolds && "fr:flex-wrap fr:gap-y-1",
        current
          ? !plain && "fr:bg-held"
          : pressable &&
              "fr:hover:bg-fill-hover fr:has-[:active]:bg-fill-active",
        className,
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

export function Row({
  lead,
  title,
  meta,
  detail,
  trailing,
  under,
  underLead = false,
  size = "base",
  emphasis = "normal",
  onOpen,
  href,
  onFollow,
  newTab = false,
  current = false,
  wrap = false,
  trailingFolds = false,
  trailingGives = false,
  menu,
  menuLabel,
  setting,
  member,
  label,
  track,
  className,
}: {
  lead?: ReactNode;
  title: ReactNode;
  /** One line: the facts people decide by, in the same order on both apps. */
  meta?: ReactNode;
  /**
   * A planned second line under the meta, cut to one line: whose
   * suggestion it is. It is a line of its own, never a wrapped meta, so a
   * long name never breaks the row. Most rows have none.
   */
  detail?: ReactNode;
  trailing?: ReactNode;
  /**
   * Controls or a line of their own under the title and what trails it, from
   * the title's own edge: a vote's answers in a narrow window (#7674). Only
   * for a row that opens nothing.
   */
  under?: ReactNode;
  /** `under` starts under the lead: what it holds needs the row's whole width. */
  underLead?: boolean;
  size?: RowSize;
  emphasis?: RowEmphasis;
  /** Opens the row's thing. The whole row takes the press. */
  onOpen?: () => void;
  /** Or the address it opens. */
  href?: string;
  /** With `href`: as the row's link is followed in this window. */
  onFollow?: () => void;
  /** With `href`: another site's address, which opens in its own tab. */
  newTab?: boolean;
  /** This row's thing is the one open beside the list. */
  current?: boolean;
  /**
   * The title and the meta line may each take two lines, pressable or not:
   * a settings row whose title is a sentence beside a number box at its
   * end, in a column of a two-up page (#7573), as the phone's `Row` has; a
   * row of the sign-ups card in chat, whose referrer has to read whole
   * (#5985); or a name whose end is what tells it from the next row (Find
   * your chapter's results, #8311). Every other row keeps one line.
   */
  wrap?: boolean;
  /**
   * In a phone's window the trailing slot drops to a line of its own rather
   * than squeeze the title out: a row whose buttons answer for the thing it
   * names (a council's Accept, #8570), which must never lose that name.
   */
  trailingFolds?: boolean;
  /**
   * Short of room, what trails is cut and the title reads whole: a row whose
   * title is one of a few fixed names and whose end lists who or what it is
   * set to (Who can).
   */
  trailingGives?: boolean;
  /**
   * The thing's menu, opened by a right click anywhere on the row: the same
   * entries as the ⋯ the caller draws in `trailing` (`MoreMenu`), which
   * stays the visible way in. Empty, the row has none.
   */
  menu?: MenuEntries;
  /** What the menu is for: `moreLabel(name)`. */
  menuLabel?: string;
  /**
   * The Settings entry this row draws, as its `data-setting` (`settingMark`
   * in `@repo/hooks`, #7900): the window's `settings-drawn.spec.ts` holds
   * every entry to one on its page.
   */
  setting?: string;
  /**
   * The member this row opens, as its `data-member`: what a member's card
   * hangs from when a link opens it rather than a press (the Directory).
   */
  member?: string;
  /**
   * What a screen reader says in the title's place, when the title alone
   * leaves out what the eye gets from the rest of the row (the day drawn
   * beside it) or from what a press does: the phone's `Row` `label`.
   */
  label?: string;
  /**
   * The name its presses are recorded under (#8313). A row's words are a
   * member's name, a title or a message, so they never are: a row is named
   * by this, or by its Settings entry, or it is recorded unnamed.
   */
  track?: string;
  className?: string;
}) {
  const targetClass = rowTargetClass(emphasis, wrap);
  const recorded = pressAttributes(track ?? setting);
  // Cut to two lines by a box of its own: a button never clamps its own words.
  const words = wrap ? (
    <span className="fr:line-clamp-2 fr:break-words">{title}</span>
  ) : (
    title
  );
  return (
    <RowFrame
      menu={menu ? { entries: menu, label: menuLabel ?? "" } : undefined}
      lead={lead}
      meta={meta}
      detail={detail}
      trailing={trailing}
      under={under}
      underLead={underLead}
      size={size}
      pressable={Boolean(onOpen ?? href)}
      current={current}
      wrap={wrap}
      trailingFolds={trailingFolds}
      trailingGives={trailingGives}
      setting={setting}
      member={member}
      className={className}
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
            onNavigate={onFollow}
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
            className={targetClass}
          >
            {words}
          </button>
        ) : (
          <div className={rowTitleClass(emphasis, wrap)}>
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

type RadioGroupState = {
  value: string | null;
  onChange: (value: string) => void;
  disabled: boolean;
  plain: boolean;
};

const RadioGroupContext = createContext<RadioGroupState | null>(null);

/**
 * A set of `RadioRow`s: pick one of a few, each with its line (Appearance's
 * density; "This event" or "All upcoming events"). The rows sit
 * in one `Group` and are one radio group and one Tab stop: Tab reaches the
 * checked row, the arrow keys, Home and End move between the rows, and a
 * press, Space or Enter picks.
 *
 * An arrow picks the row it moves to, as WAI-ARIA's radio group does. Where
 * a pick is costly to pass through (it saves to the account and redraws the
 * app, as Appearance's does), `arrowsPick={false}` leaves the arrows to move
 * the focus only. A key held with a modifier is the browser's (Alt and Left
 * is Back).
 *
 * `value` is one of its rows' values: that row is the Tab stop. `null`
 * while nothing is picked yet (a form's question not answered), when every
 * row is a Tab stop until one is. `disabled` shows the pick without letting
 * it change: a closed form's answers.
 */
export function RadioGroup<T extends string>({
  label,
  value,
  onChange,
  arrowsPick = true,
  disabled = false,
  plain = false,
  pictures = false,
  className,
  children,
}: {
  /** What is being picked, for a screen reader: "Density". */
  label: string;
  value: T | null;
  disabled?: boolean;
  /** Called with a row that is not already the checked one. */
  onChange: (value: T) => void;
  arrowsPick?: boolean;
  /**
   * The rows without a group's box round them, in a popover, which is one
   * already: no rules between them, and the check alone marks the picked one.
   */
  plain?: boolean;
  /** `RadioPicture`s side by side, in place of rows. */
  pictures?: boolean;
  className?: string;
  /** `RadioRow`s, or `RadioPicture`s. */
  children: ReactNode;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const picked = movedToRadio(event) as T | undefined;
    if (arrowsPick && picked !== undefined && picked !== value) {
      onChange(picked);
    }
  };
  return (
    <RadioGroupContext
      value={{
        value,
        onChange: onChange as (value: string) => void,
        disabled,
        plain,
      }}
    >
      <div
        role="radiogroup"
        aria-label={label}
        aria-disabled={disabled || undefined}
        onKeyDown={onKeyDown}
        className={className}
      >
        {pictures ? (
          <div className="fr:flex fr:gap-3">{children}</div>
        ) : plain ? (
          <div role="list">{children}</div>
        ) : (
          <Group>{children}</Group>
        )}
      </div>
    </RadioGroupContext>
  );
}

/**
 * One choice in a `RadioGroup`: a row whose title is a radio, on the held
 * grey with a check at its trailing edge while it is the picked one. The
 * whole row takes the press, and a screen reader hears its meta line with
 * it.
 */
export function RadioRow({
  value,
  title,
  meta,
  lead,
  control,
  under,
  size = "base",
}: {
  value: string;
  title: ReactNode;
  /** One line under the title: a date, a note. */
  meta?: ReactNode;
  /** A drawing, a symbol: for the eye, the title and meta say it. */
  lead?: ReactNode;
  /** What the choice holds, set in its row: the time "Open until" is until. */
  control?: ReactNode;
  /** The same under its title, in a window with no room for it beside that. */
  under?: ReactNode;
  size?: RowSize;
}) {
  const group = useContext(RadioGroupContext);
  const metaId = useId();
  if (!group) throw new Error("A RadioRow sits inside a RadioGroup.");
  const checked = group.value === value;
  return (
    <RowFrame
      lead={lead}
      meta={meta}
      metaId={meta ? metaId : undefined}
      under={
        under ? (
          // Over the row's own press, and no wider than what it holds.
          <div className="fr:relative fr:w-fit fr:max-w-full">{under}</div>
        ) : undefined
      }
      size={size}
      pressable={!checked && !group.disabled}
      current={checked}
      radio
      plain={group.plain}
      trailingGives={control !== undefined}
      trailing={
        checked || control ? (
          <>
            {control ? (
              <span className="fr:flex fr:min-w-0">{control}</span>
            ) : null}
            {checked ? (
              <Symbol name="check" size="regular" />
            ) : (
              // The check's room, so picking the row moves nothing in it.
              <span className="fr:size-icon fr:shrink-0" />
            )}
          </>
        ) : null
      }
      target={
        <button
          // Named by its value only where that is a word written in code:
          // some groups hold record ids, and a title may be a member's words.
          {...pressAttributes(codeWordName(value) ?? "Radio option")}
          type="button"
          role="radio"
          aria-checked={checked}
          aria-describedby={meta ? metaId : undefined}
          data-value={value}
          disabled={group.disabled}
          tabIndex={checked || group.value === null ? 0 : -1}
          onClick={() => {
            if (!checked) group.onChange(value);
          }}
          className={rowTargetClass("normal")}
        >
          {title}
        </button>
      }
    />
  );
}

/**
 * One choice in a `RadioGroup` of `pictures`: what it looks like, and its name
 * under it. The picked one has a ring in the chapter's color.
 */
export function RadioPicture({
  value,
  title,
  picture,
}: {
  value: string;
  title: string;
  /** For the eye: the name says it. */
  picture: ReactNode;
}) {
  const group = useContext(RadioGroupContext);
  if (!group) throw new Error("A RadioPicture sits inside a RadioGroup.");
  const checked = group.value === value;
  return (
    <button
      {...pressAttributes(codeWordName(value) ?? "Radio option")}
      type="button"
      role="radio"
      aria-checked={checked}
      data-value={value}
      disabled={group.disabled}
      tabIndex={checked || group.value === null ? 0 : -1}
      onClick={() => {
        if (!checked) group.onChange(value);
      }}
      className={cn(
        "fr:flex fr:min-w-0 fr:max-w-row-picker fr:flex-1 fr:cursor-pointer fr:flex-col fr:items-center fr:gap-2 fr:rounded-group fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-label",
        checked
          ? "fr:font-semibold fr:text-text"
          : "fr:text-text-muted fr:hover:text-text",
        FOCUS_CLASS,
      )}
    >
      <span
        className={cn(
          "fr:block fr:w-full fr:rounded-group",
          checked && "fr:ring-2 fr:ring-accent-primary",
        )}
      >
        {picture}
      </span>
      {title}
    </button>
  );
}
