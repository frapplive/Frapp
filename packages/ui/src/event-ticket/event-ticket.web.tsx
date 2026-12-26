import { Picture } from "../drawing/drawing.web";
import { Labels } from "../label/label.web";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import type { EventTicketLook } from "./event-ticket.look";
import {
  eventTicketPicks,
  TEAR_ACROSS,
  wide,
  type EventTicketProps,
} from "./event-ticket.model";

const uiClass = webLook<EventTicketLook>("event-ticket");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** An event's ticket, opened. What a press on a part does is the caller's. */
export function EventTicket(props: EventTicketProps<string>) {
  const { name, picture, menu, day, time, place, count, mark, labels } = props;
  const { about, foot, readers, children, around = {} } = props;
  const { color, corner, field } = eventTicketPicks(props);
  const said = count === "coming" ? null : count;
  const nameClass = uiClass("name", {}, WORDS_CLASS);
  const placeClass = uiClass("place", {}, WORDS_CLASS);
  const aboutClass = uiClass(
    "about",
    {},
    `${WORDS_CLASS} fr:whitespace-pre-line`,
  );
  return (
    <div className={uiClass("frame")}>
      <div className={uiClass("top")}>
        <div className={uiClass("end", { color, corner })}>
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
                className={uiClass("tearSheet")}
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
          <div className={uiClass("picture", { corner })}>
            <Picture name={picture} className={uiClass("art")} />
          </div>
        ) : null}
        {menu ? <div className={uiClass("menu")}>{menu}</div> : null}
      </div>
      <div className={uiClass("sheet")}>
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
            {count === "coming" ? <Hold /> : null}
            {said || mark ? (
              <div className={uiClass("countLine")}>
                {said ? (
                  <p className={uiClass("countWords")}>{said.words}</p>
                ) : null}
                {mark ? (
                  <p className={uiClass("mark")}>
                    <span aria-hidden="true" className={uiClass("markDot")} />
                    <span className={uiClass("markWord")}>{mark}</span>
                  </p>
                ) : null}
              </div>
            ) : null}
            {said && typeof said.share === "number" ? (
              <div aria-hidden="true" className={uiClass("track")}>
                <div
                  className={uiClass("fill")}
                  style={{ width: wide(said.share) }}
                />
              </div>
            ) : null}
          </div>
        ) : null}
        {labels && labels.length > 0 ? <Labels labels={labels} /> : null}
        {typeof about === "string" ? (
          <p className={aboutClass}>{about}</p>
        ) : (
          about?.(aboutClass)
        )}
        {children}
        {foot || readers ? (
          <div className={uiClass("foot")}>
            {foot === "coming" ? (
              <Hold lines="two" />
            ) : foot ? (
              <p className={uiClass("footWords")}>{foot}</p>
            ) : null}
            {readers}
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
      <path d={TEAR_ACROSS[side].sheet} className={uiClass("tearSheet")} />
    </svg>
  );
}

function Hold({ lines }: { lines?: "two" }) {
  return (
    <div aria-hidden="true" className={uiClass("hold", { lines })}>
      <div className={uiClass("holdBar")} />
    </div>
  );
}
