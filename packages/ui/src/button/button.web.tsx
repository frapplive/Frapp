"use client";

import {
  type ComponentPropsWithRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useId,
} from "react";
import { BrandMark } from "../brand-mark/brand-mark.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { useGreyedReason } from "../greyed-reason/greyed-reason.web";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { usePaneHeaderFold } from "../pane-fold/pane-fold.web";
import { pressAttributes } from "../press-name/press-name.web";
import { useOnHouse } from "../stands-on/stands-on.web";
import { Symbol, type SymbolName } from "../symbol/symbol.web";
import type { ButtonLook } from "./button.look";
import {
  buttonPicks,
  type ButtonProps as Said,
  type ButtonSize,
} from "./button.model";

const uiClass = webLook<ButtonLook>("button");

const PLACE_CLASS = `fr:inline-flex fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled ${FOCUS_CLASS} ${REACH_CLASS}`;

type WebSaid = Said & {
  /** Left out, 36, or 44 over the house. */
  size?: ButtonSize;
  /**
   * The one symbol it is in a pane header folded tight (#7670): a main
   * action's own, a plus for New. Its words stay its name, and show on hover.
   */
  foldsTo?: SymbolName;
};

export type ButtonProps = WebSaid &
  Omit<
    ComponentPropsWithRef<"button">,
    keyof WebSaid | "aria-label" | "children" | "className"
  >;

/** What a button and a link drawn as one both wear and hold, and the rest. */
function useDrawn<Props extends WebSaid>({
  label,
  variant,
  size,
  symbol,
  brand,
  count,
  opensMenu,
  wide,
  foldsTo,
  ...rest
}: Props) {
  const onHouse = useOnHouse();
  const tight = usePaneHeaderFold() === "tight";
  const folded = tight && foldsTo !== undefined;
  const picks = buttonPicks({ variant, ...rest }, { onHouse });
  const step = folded ? "folded" : (size ?? (onHouse ? "large" : "base"));
  const text =
    step === "large" || step === "stage" || step === "answer"
      ? ({ size: step } as const)
      : {};
  const inside: ReactNode = folded ? (
    <>
      <Symbol name={foldsTo} size="regular" />
      <span className="fr:sr-only">{label}</span>
    </>
  ) : (
    <>
      {symbol ? <Symbol name={symbol} size="small" /> : null}
      {brand ? <BrandMark name={brand} /> : null}
      <span className={uiClass("label", text, "fr:truncate")}>{label}</span>
      {count === undefined ? null : (
        <span className={uiClass("count", text, "fr:tabular-nums")}>
          {count}
        </span>
      )}
      {opensMenu ? <Symbol name="expand" size="small" /> : null}
    </>
  );
  return {
    rest,
    folded,
    className: uiClass(
      "frame",
      {
        ...picks.rest,
        ...picks.live,
        size: step === "base" ? undefined : step,
      },
      [
        PLACE_CLASS,
        picks.held ? "fr:cursor-default" : "fr:cursor-pointer",
        wide ? "fr:w-full" : "",
        // Its words give way rather than run past a tight header.
        tight && !folded ? "fr:min-w-0 fr:shrink" : "fr:shrink-0",
      ].join(" "),
    ),
    inside,
  };
}

export function Button(props: ButtonProps) {
  const { className, folded, inside, rest: said } = useDrawn(props);
  const {
    says,
    picked,
    unmet,
    pending = false,
    track = props.label,
    onClick,
    onPointerDown,
    type,
    "aria-describedby": describedBy,
    ...rest
  } = said;
  const held = Boolean(unmet) || pending;
  // Folded, its words are the word on hover, unless a reason is showing.
  const word = folded ? props.label : undefined;
  const reasonId = useId();
  // Whether the word shows: on a press too (#6972). A folded button's own
  // word is shown on hover as an icon button's is, so it closes only when
  // its reason comes or goes.
  const saying = useGreyedReason(unmet, folded);
  // One description at a time: while the word shows, the tooltip names
  // itself as the description (Radix's Slot joins the two, which would read
  // the reason twice); while it doesn't, the hidden reason does. A caller's
  // own description takes the reason's place.
  const reason = unmet ? (describedBy ?? reasonId) : describedBy;
  return (
    <>
      <HoverWord
        word={unmet ?? word}
        open={saying.open}
        onOpenChange={saying.onOpenChange}
        // One that can be greyed, or fold, keeps one tree, so it keeps its
        // focus as that comes and goes; one that never can has no tooltip.
        steady={unmet !== undefined || props.foldsTo !== undefined}
      >
        <button
          {...pressAttributes(
            track,
            pending ? "busy" : unmet ? "greyed" : undefined,
          )}
          type={type ?? "button"}
          aria-label={says}
          aria-pressed={picked}
          aria-disabled={unmet ? true : undefined}
          // Not only while the word shows, so a screen reader moving by its
          // own cursor or by touch hears the reason too.
          aria-describedby={unmet && saying.open ? undefined : reason}
          aria-busy={pending ? true : undefined}
          className={className}
          onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
            onPointerDown?.(event);
            saying.pressed();
          }}
          onClick={(event: MouseEvent<HTMLButtonElement>) => {
            if (held) {
              event.preventDefault();
              saying.say();
              return;
            }
            onClick?.(event);
          }}
          {...rest}
        >
          {inside}
        </button>
      </HoverWord>
      {unmet && !describedBy ? (
        // Hidden, and still read as the description it is named by.
        <span id={reasonId} hidden>
          {unmet}
        </span>
      ) : null}
    </>
  );
}

/** A link drawn as a button: what it opens is an address. */
export function ButtonLink(
  props: Pick<
    WebSaid,
    "label" | "says" | "variant" | "size" | "symbol" | "wide" | "track"
  > &
    Omit<ComponentPropsWithRef<"a">, "aria-label" | "children" | "className">,
) {
  const { className, inside, rest: said } = useDrawn(props);
  const { says, track = props.label, ...rest } = said;
  return (
    <a
      {...pressAttributes(track)}
      aria-label={says}
      className={className}
      {...rest}
    >
      {inside}
    </a>
  );
}
