import { Picture } from "../drawing/drawing.web";
import { Labels } from "../label/label.web";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import type { EventTicketLook } from "./event-ticket.look";
import {
  countRead,
  eventTicketPicks,
  TEAR_ACROSS,
  wide,
  type EventTicketProps,
} from "./event-ticket.model";

const uiClass = webLook<EventTicketLook>("event-ticket");
/** With no room for the picture, the name has its place. */
const NARROW_CLASS = "fr:@max-ticket-narrow/opened:pr-4";
const NARROW_MENU_CLASS = "fr:@max-ticket-narrow/opened:pr-12";
/** Wide enough, the foot's words are on one line. */
const HOLD_CLASS = "fr:@ticket-wide/opened:h-5";
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** An event's ticket, opened. What a press on a part does is the caller's. */
export function EventTicket(props: EventTicketProps<string>) {
  const { name, picture, menu, day, time, place, count, mark, labels } = props;
  const { about, foot, readers, children, around = {} } = props;
  const { color, corner, field } = eventTicketPicks(props);
  const { coming, said, share } = countRead(count);
  const nameClass = uiClass("name", {}, WORDS_CLASS);
  const placeClass = uiClass("place", {}, WORDS_CLASS);
  const aboutClass = uiClass(
    "about",
    {},
    `${WORDS_CLASS} fr:whitespace-pre-wrap`,
  );
  return (
    <div className={uiClass("frame", {}, "fr:@container/opened")}>
      <div className={uiClass("top")}>
        <div
          className={uiClass(
            "end",
            { color, corner },
            // It and the rest run a pixel under the strip, so no line shows
            // beside it where the ticket stands between two pixels.
            `fr:-mb-px ${menu ? NARROW_MENU_CLASS : NARROW_CLASS}`,
          )}
        >
          <div className={uiClass("nameBox", { field })}>
            {typeof name === "string" ? (
              <p className={nameClass}>{name}</p>
            ) : (
              name(nameClass)
            )}
          </div>
        </div>
        <div aria-hidden="true" className={uiClass("tear")}>
          <Bite side="left" color={color} />
          {/* A pixel under each bite, so no line shows between them. */}
          <div className={uiClass("seam", {}, "fr:-mx-px")}>
            <svg className={uiClass("line")}>
              <rect
                width="100%"
                height="50%"
                className={uiClass("tearEnd", { color })}
              />
              <rect
                y="50%"
                width="100%"
                height="50%"
                className={uiClass("tearRest", { color })}
              />
              <line
                y1="50%"
                y2="50%"
                x2="100%"
                strokeWidth={2}
                strokeDasharray={TEAR_ACROSS.holes}
                className={uiClass("holes")}
              />
            </svg>
          </div>
          <Bite side="right" color={color} />
        </div>
        {picture ? (
          <div
            className={uiClass(
              "picture",
              { corner },
              "fr:@max-ticket-narrow/opened:hidden",
            )}
          >
            <Picture name={picture} className={uiClass("art")} />
          </div>
        ) : null}
        {menu ? <div className={uiClass("menu")}>{menu}</div> : null}
      </div>
      <div className={uiClass("rest", { color }, "fr:-mt-px")}>
        {day || time || place ? (
          <div className={uiClass("at")}>
            {day || time
              ? (around.when ?? asDrawn)(
                  <>
                    {day ? (
                      <span className={uiClass("day", {}, "fr:block")}>
                        {day}
                      </span>
                    ) : null}
                    {time ? (
                      <span className={uiClass("time", {}, "fr:block")}>
                        {time}
                      </span>
                    ) : null}
                  </>,
                )
              : null}
            {typeof place === "string" ? (
              <p className={placeClass}>{place}</p>
            ) : (
              place?.(placeClass)
            )}
          </div>
        ) : null}
        {count || mark ? (
          <div className={uiClass("count")}>
            <div className={uiClass("countLine")}>
              {coming ? (
                <div aria-hidden="true" className={uiClass("holdBar")} />
              ) : null}
              {said ? <p className={uiClass("countWords")}>{said}</p> : null}
              {mark ? (
                <p className={uiClass("mark")}>
                  <span aria-hidden="true" className={uiClass("markDot")} />
                  <span className={uiClass("markWord")}>{mark}</span>
                </p>
              ) : null}
            </div>
            {share !== null ? (
              <div aria-hidden="true" className={uiClass("track")}>
                <div
                  className={uiClass("fill")}
                  style={{ width: wide(share) }}
                />
              </div>
            ) : null}
          </div>
        ) : null}
        {labels && labels.length > 0 ? (
          <Labels labels={labels} on="ticket" />
        ) : null}
        {typeof about === "string" ? (
          <p className={aboutClass}>{about}</p>
        ) : (
          about?.(aboutClass)
        )}
        {children}
        {foot || readers ? (
          <div className={uiClass("foot")}>
            {foot === "coming" ? (
              <div
                aria-hidden="true"
                className={uiClass("hold", {}, HOLD_CLASS)}
              >
                <div className={uiClass("holdBar")} />
              </div>
            ) : foot ? (
              <p className={uiClass("footWords")}>{foot}</p>
            ) : null}
            {readers === "coming" ? (
              <div aria-hidden="true" className={uiClass("holdPill")} />
            ) : (
              readers
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Bite({
  side,
  color,
}: {
  side: "left" | "right";
  color: EventTicketProps<string>["color"];
}) {
  return (
    <svg viewBox={TEAR_ACROSS.box} className={uiClass("bite")}>
      <path
        d={TEAR_ACROSS[side].end}
        className={uiClass("tearEnd", { color })}
      />
      <path
        d={TEAR_ACROSS[side].rest}
        className={uiClass("tearRest", { color })}
      />
    </svg>
  );
}
