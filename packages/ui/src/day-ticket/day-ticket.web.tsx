import { Glyph } from "../glyph/glyph.web";
import { Labels } from "../label/label.web";
import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import { Now } from "../now/now.web";
import { Take } from "../take/take.web";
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

/** A meeting as a ticket. What a press does is the caller's, around it. */
export function DayTicket(props: DayTicketProps) {
  const { day, title, line, points = [], take } = props;
  const { color, tall, corner } = dayTicketPicks(props);
  return (
    <span className={uiClass("frame", {}, "fr:@container/day")}>
      <span className={uiClass("stub", { color, tall }, "fr:-mr-px")}>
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
          <span className={uiClass("title", { corner }, "fr:line-clamp-2")}>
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
                  <span className={uiClass("said", {}, "fr:line-clamp-3")}>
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
    <div className={uiClass("sheet")}>
      <div className={uiClass("side", { color }, "fr:-mr-px")}>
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
                  <span className={uiClass("countWords")}>{count}</span>
                </>,
              )
            ) : null}
            {now ? <Now word={now} /> : null}
          </div>
        ) : null}
        {labels && labels.length > 0 ? (
          <Labels labels={labels} on="ticket" />
        ) : null}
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
