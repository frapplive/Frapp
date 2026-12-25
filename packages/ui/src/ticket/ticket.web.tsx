import { drawArt } from "@repo/theme/drawing";
import { PICTURE_SIZE, PICTURES } from "@repo/theme/pictures";
import { useId, useMemo } from "react";
import { Drawing } from "../drawing/drawing.web";
import { webLook } from "../look/web";
import type { TicketLook } from "./ticket.look";
import { TEAR, ticketPicks, type TicketProps } from "./ticket.model";

const uiClass = webLook<TicketLook>("ticket");

/** An event as a ticket. What a press does is the caller's, around it. */
export function Ticket(props: TicketProps) {
  const { title, place, until, picture, next, stamp } = props;
  const { hour, under, stub, cut, size, state, name, ink } = ticketPicks(props);
  const id = useId();
  const art = useMemo(
    () => drawArt(PICTURES[picture], id, false),
    [picture, id],
  );
  return (
    <span className={uiClass("frame", { size }, "fr:@container/ticket")}>
      <span className={uiClass("stub", { ...stub, size })}>
        {hour ? (
          <span className={uiClass("hour", { size, state })}>{hour}</span>
        ) : null}
        {under ? (
          <span className={uiClass("under", { size, state })}>{under}</span>
        ) : null}
      </span>
      <span aria-hidden="true" className={uiClass("tear", { size })}>
        <svg viewBox={TEAR.box} className={uiClass("bite", { size })}>
          <path d={TEAR.stub} className={uiClass("tearStub", stub)} />
          <path d={TEAR.body} className={uiClass("tearBody", { cut })} />
        </svg>
        <span className={uiClass("seam")}>
          <svg className={uiClass("line")}>
            <rect
              width="50%"
              height="100%"
              className={uiClass("tearStub", stub)}
            />
            <rect
              x="50%"
              width="50%"
              height="100%"
              className={uiClass("tearBody", { cut })}
            />
            <line
              x1="50%"
              x2="50%"
              y2="100%"
              strokeWidth={2}
              strokeDasharray={TEAR.holes}
              className={uiClass("holes")}
            />
          </svg>
        </span>
        <svg viewBox={TEAR.box} className={uiClass("bite", { size })}>
          <path d={TEAR.stubBottom} className={uiClass("tearStub", stub)} />
          <path d={TEAR.bodyBottom} className={uiClass("tearBody", { cut })} />
        </svg>
      </span>
      <span
        className={uiClass(
          "body",
          { cut, size, name },
          "fr:@ticket-wide/ticket:min-h-0",
        )}
      >
        <span className={uiClass("picture", { size, state })}>
          <svg
            viewBox={`0 0 ${PICTURE_SIZE} ${PICTURE_SIZE}`}
            fill="none"
            aria-hidden="true"
            className={uiClass("art")}
          >
            <Drawing art={art} />
          </svg>
        </span>
        <span className={uiClass("title", { size }, "fr:line-clamp-2")}>
          {title}
        </span>
        {place ? (
          <span
            className={uiClass(
              "place",
              { size },
              next ? "fr:line-clamp-3" : "fr:line-clamp-2",
            )}
          >
            {place}
          </span>
        ) : null}
        {next && until ? (
          <span className={uiClass("until")}>{until}</span>
        ) : null}
        {stamp ? (
          <span className={uiClass("stamp", { ink })}>
            <span className={uiClass("stampWord", { ink })}>{stamp.word}</span>
          </span>
        ) : null}
      </span>
    </span>
  );
}
