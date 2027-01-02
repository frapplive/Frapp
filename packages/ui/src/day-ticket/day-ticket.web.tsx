"use client";

import { moreLabel } from "@repo/validation";
import { Children, type ReactNode } from "react";
import { CardPress, CardRead } from "../card-press/card-press.web";
import { EmojiText } from "../emoji/emoji.web";
import { Glyph } from "../glyph/glyph.web";
import { Labels } from "../label/label.web";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import { ContextMenu, type MenuEntry, MoreMenu } from "../menu/menu.web";
import { Now } from "../now/now.web";
import { movedToRadio } from "../roving/roving.web";
import { type CardTake, Take, TakePress } from "../take/take.web";
import { Tear } from "../tear/tear.web";
import type { DayTicketLook } from "./day-ticket.look";
import {
  dayTicketPicks,
  openedDayPicks,
  type DayTicketProps,
  type OpenedDayProps,
} from "./day-ticket.model";

const uiClass = webLook<DayTicketLook>("day-ticket");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/**
 * Where it is very thin the stub gives its width to the words, as an event's
 * ticket does (`Ticket`).
 */
const STUB_CLASS = "fr:-mr-px fr:@max-ticket-thin/day:w-ticket-stub-small";

/** A meeting as a ticket. What a press does is the caller's, around it. */
export function DayTicket(props: DayTicketProps) {
  const { day, title, line, points = [], take } = props;
  const { color, tall, corner } = dayTicketPicks(props);
  return (
    <span className={uiClass("frame", {}, "fr:@container/day")}>
      <span className={uiClass("stub", { color, tall }, STUB_CLASS)}>
        <span className={uiClass("month")}>{day.month}</span>
        <span className={uiClass("date")}>{day.date}</span>
      </span>
      <Tear stub={{ color }} body={color} />
      <span
        className={uiClass(
          "body",
          { color },
          "fr:-ml-px fr:flex-wrap fr:@ticket-narrow/day:flex-nowrap",
        )}
      >
        <span className={uiClass("words")}>
          <span
            className={uiClass(
              "title",
              { corner },
              "fr:line-clamp-2 fr:break-words",
            )}
          >
            {title}
          </span>
          {line ? <span className={uiClass("line")}>{line}</span> : null}
          {points.length > 0 ? (
            <span className={uiClass("points")}>
              {points.map((point) => (
                <span key={point} className={uiClass("point")}>
                  <span aria-hidden="true" className={uiClass("mark")}>
                    <span className={uiClass("dot")} />
                  </span>
                  <span
                    className={uiClass(
                      "said",
                      {},
                      "fr:line-clamp-3 fr:break-words",
                    )}
                  >
                    {point}
                  </span>
                </span>
              ))}
            </span>
          ) : null}
        </span>
        {take ? (
          // With no room beside the title it goes under it, still at the end,
          // where the press over it is.
          <span className="fr:flex fr:w-full fr:justify-end fr:@ticket-narrow/day:w-auto">
            <Take word={take} held={props.held} quiet={props.quiet} />
          </span>
        ) : null}
        {props.picked ? (
          <span aria-hidden="true" className={uiClass("picked")}>
            <Glyph name="check" tone="ink" size="small" />
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** A meeting's ticket, opened. What a press on a part does is the caller's. */
export function OpenedDay(props: OpenedDayProps<string>) {
  const { day, name, when, place, faces, count, now, labels, about } = props;
  const { menu, children, around = {} } = props;
  const { color, corner } = openedDayPicks(props);
  const nameClass = uiClass("name", {}, WORDS_CLASS);
  const placeClass = uiClass("place", {}, WORDS_CLASS);
  const aboutClass = uiClass(
    "about",
    {},
    `${WORDS_CLASS} fr:whitespace-pre-wrap`,
  );
  return (
    <div className={uiClass("sheet", {}, "fr:@container/day")}>
      <div className={uiClass("side", { color }, STUB_CLASS)}>
        {"mark" in day ? (
          day.mark
        ) : (
          <>
            <span className={uiClass("month")}>{day.month}</span>
            <span className={uiClass("date")}>{day.date}</span>
          </>
        )}
      </div>
      <Tear stub={{ color }} body={color} />
      <div className={uiClass("main", { color }, "fr:-ml-px fr:min-w-0")}>
        <div className={uiClass("head", { corner })}>
          {typeof name === "string" ? (
            <p className={nameClass}>{name}</p>
          ) : (
            name(nameClass)
          )}
          {when
            ? (around.when ?? asDrawn)(
                <span className={uiClass("when", {}, "fr:block")}>{when}</span>,
              )
            : null}
          {typeof place === "function" ? (
            place(placeClass)
          ) : place ? (
            <p className={placeClass}>{place}</p>
          ) : null}
        </div>
        {count || now ? (
          <div className={uiClass("count")}>
            {count === "coming" ? (
              <span aria-hidden="true" className={uiClass("holdBar")} />
            ) : count ? (
              (around.count ?? asDrawn)(
                <>
                  {faces}
                  <span
                    className={uiClass(
                      "countWords",
                      {},
                      "fr:min-w-0 fr:shrink",
                    )}
                  >
                    {count}
                  </span>
                </>,
              )
            ) : null}
            {now ? <Now word={now} /> : null}
          </div>
        ) : null}
        {labels && labels.length > 0 ? <Labels labels={labels} /> : null}
        {typeof about === "function" ? (
          about(aboutClass)
        ) : about ? (
          <p className={aboutClass}>{about}</p>
        ) : null}
        {children}
      </div>
      {menu ? <div className={uiClass("menu")}>{menu}</div> : null}
    </div>
  );
}

/**
 * A meeting's ticket under the pointer: it goes to `href`, a right click is its
 * menu, and its button and its ⋯ are presses of their own beside it. One of a
 * few to pick from (`pick`, in a `MeetingPicks`) is a radio, ringed while it
 * is the one. With neither it is only read.
 */
export function PressedMeeting({
  track,
  title,
  named,
  label,
  take,
  menu = [],
  href,
  replace,
  current = false,
  pick,
  ...drawn
}: {
  track: string;
  title: string;
  /** What its ⋯ is said to be for: a name alone is every week's meeting. */
  named: string;
  /** All it says, in one line. */
  label: string;
  take?: CardTake | null;
  /** Its right click, and its ⋯. */
  menu?: readonly MenuEntry[];
  href?: string;
  /** It takes this page's place, which Back then never comes to again. */
  replace?: boolean;
  /** What it goes to is open beside it. */
  current?: boolean;
  pick?: {
    value: string;
    picked: boolean;
    /** Tab stops on it: the one picked, or each while none is. */
    stop: boolean;
    onPick: () => void;
  };
} & Pick<DayTicketProps, "day" | "line" | "points" | "color" | "quiet">) {
  const has = menu.length > 0;
  const ticket = (
    <DayTicket
      {...drawn}
      title={<EmojiText text={title} />}
      take={take?.word}
      held={take ? take.unmet !== null || take.pending : undefined}
      picked={pick?.picked}
      corner={has ? "menu" : undefined}
    />
  );
  const card = (
    <div className="fr:relative fr:min-w-0">
      {pick ? (
        <CardPress
          track={track}
          label={label}
          ring={pick.picked ? "picked" : undefined}
          role="radio"
          aria-checked={pick.picked}
          data-value={pick.value}
          tabIndex={pick.stop ? 0 : -1}
          onClick={pick.onPick}
        >
          {ticket}
        </CardPress>
      ) : href ? (
        <CardPress
          track={track}
          label={label}
          ring={current ? "current" : undefined}
          href={href}
          replace={replace}
        >
          {ticket}
        </CardPress>
      ) : (
        <CardRead label={label}>{ticket}</CardRead>
      )}
      {take ? <TakePress take={take} /> : null}
      {has ? (
        <span className="fr:absolute fr:top-1.5 fr:right-2">
          <MoreMenu size="small" label={moreLabel(named)} entries={menu} />
        </span>
      ) : null}
    </div>
  );
  return has ? (
    <ContextMenu entries={menu} label={moreLabel(named)}>
      {card}
    </ContextMenu>
  ) : (
    card
  );
}

const STACK_CLASS = "fr:flex fr:max-w-ticket-column fr:flex-col fr:gap-2.5";

/** Tickets, one under another, no wider than their words need. */
export function MeetingStack({ children }: { children: ReactNode }) {
  return (
    <div role="list" className={STACK_CLASS}>
      {Children.map(children, (child) => (
        <div role="listitem" className="fr:min-w-0">
          {child}
        </div>
      ))}
    </div>
  );
}

/** Tickets to pick one from: the arrow keys move the pick, as in any radio group. */
export function MeetingPicks({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(event) => {
        const picked = movedToRadio(event);
        if (picked !== undefined && picked !== value) onChange(picked);
      }}
      className={STACK_CLASS}
    >
      {children}
    </div>
  );
}
