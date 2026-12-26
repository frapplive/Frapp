import { webLook } from "../look/web";
import { Take } from "../take/take.web";
import { Tear } from "../tear/tear.web";
import type { DayTicketLook } from "./day-ticket.look";
import { dayTicketPicks, type DayTicketProps } from "./day-ticket.model";

const uiClass = webLook<DayTicketLook>("day-ticket");

/** A meeting as a ticket. What a press does is the caller's, around it. */
export function DayTicket(props: DayTicketProps) {
  const { day, title, line, points = [], take } = props;
  const { color, tall, corner } = dayTicketPicks(props);
  return (
    <span className={uiClass("frame")}>
      <span className={uiClass("stub", { color, tall }, "fr:-mr-px")}>
        <span className={uiClass("month")}>{day.month}</span>
        <span className={uiClass("date")}>{day.date}</span>
      </span>
      <Tear stub={{ color }} body={color} />
      <span className={uiClass("body", { color }, "fr:-ml-px")}>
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
        {take ? <Take word={take} held={props.held} /> : null}
      </span>
    </span>
  );
}
