import { Picture } from "../drawing/drawing.web";
import { Label } from "../label/label.web";
import { webLook } from "../look/web";
import type { TicketLook } from "./ticket.look";
import { TEAR, ticketPicks, type TicketProps } from "./ticket.model";

const uiClass = webLook<TicketLook>("ticket");
/** With no room for the picture, the words have its place. */
const NARROW_CLASS = "fr:@max-ticket-narrow/ticket:pr-0";

/** An event as a ticket. What a press does is the caller's, around it. */
export function Ticket(props: TicketProps) {
  const { title, place, until, picture, next, label } = props;
  const { hour, under, stub, cut, size, state, name } = ticketPicks(props);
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
        {/* A pixel under each bite, so no line shows between them. */}
        <span className={uiClass("seam", {}, "fr:-my-px")}>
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
          "fr:@ticket-wide/ticket:min-h-0 fr:@max-ticket-narrow/ticket:pr-3",
        )}
      >
        {size === "small" ? null : (
          <span
            className={uiClass(
              "picture",
              { size, state },
              "fr:@max-ticket-narrow/ticket:hidden",
            )}
          >
            <Picture name={picture} className={uiClass("art")} />
          </span>
        )}
        <span
          className={uiClass(
            "title",
            { size },
            `fr:line-clamp-2 ${NARROW_CLASS}`,
          )}
        >
          {title}
        </span>
        {place ? (
          <span
            className={uiClass(
              "place",
              { size },
              `${next ? "fr:line-clamp-3" : "fr:line-clamp-2"} ${NARROW_CLASS}`,
            )}
          >
            {place}
          </span>
        ) : null}
        {next && until ? (
          <span className={uiClass("until", {}, NARROW_CLASS)}>{until}</span>
        ) : null}
        {label ? (
          <span className={uiClass("label")}>
            <Label {...label} on={next ? undefined : "ticket"} />
          </span>
        ) : null}
      </span>
    </span>
  );
}
