import { codeWordName } from "@repo/observability";
import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useId,
} from "react";
import { FOCUS_CLASS } from "../focus/focus.web";
import { Group } from "../group/group.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { movedToRadio } from "../roving/roving.web";
import {
  ROW_TARGET_CLASS,
  RowFrame,
  type RowSize,
  rowTitleClass,
} from "../row/row.web";
import { Symbol } from "../symbol/symbol.web";
import type { RadioLook } from "./radio.look";

const uiClass = webLook<RadioLook>("radio");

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
          className={rowTitleClass({}, ROW_TARGET_CLASS)}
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
      className={uiClass(
        "picture",
        {},
        `fr:group fr:min-w-0 fr:max-w-row-picker fr:cursor-pointer fr:rounded-group ${FOCUS_CLASS}`,
      )}
    >
      <span
        className={uiClass("ring", { picked: checked ? "ring" : undefined })}
      >
        {picture}
      </span>
      <span
        className={uiClass(
          "name",
          { picked: checked ? "name" : undefined },
          "fr:group-hover:text-text",
        )}
      >
        {title}
      </span>
    </button>
  );
}
