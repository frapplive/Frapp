import { Details } from "../detail/detail.web";
import { Picture } from "../drawing/drawing.web";
import { Label } from "../label/label.web";
import { webLook } from "../look/web";
import { Tear } from "../tear/tear.web";
import type { TicketLook } from "./ticket.look";
import { ticketPicks, type TicketProps } from "./ticket.model";

const uiClass = webLook<TicketLook>("ticket");
/** With no room for the picture, the words have its place. */
const NARROW_CLASS = "fr:@max-ticket-narrow/ticket:pr-0";

/** And the one coming up is every other ticket's size. */
const NARROW_STUB_CLASS = "fr:@max-ticket-narrow/ticket:w-ticket-stub";
const NARROW_HOUR_CLASS = "fr:@max-ticket-narrow/ticket:text-hour";
const NARROW_TITLE_CLASS =
  "fr:@max-ticket-narrow/ticket:line-clamp-3 fr:@max-ticket-narrow/ticket:text-title fr:@max-ticket-narrow/ticket:font-bold";

/**
 * In a conversation in a phone's window the stub gives its width to the
 * words: beside the wide one a word was cut in two.
 */
const THIN_STUB_CLASS = "fr:@max-ticket-thin/ticket:w-ticket-stub-small";
const THIN_HOUR_CLASS =
  "fr:@max-ticket-thin/ticket:text-title fr:@max-ticket-thin/ticket:font-bold";

/** A name of one long word goes on to another line rather than past the edge. */
const WORDS_CLASS = "fr:break-words";

/** An event as a ticket. What a press does is the caller's, around it. */
export function Ticket(props: TicketProps) {
  const { title, day, place, until, picture, next, label, details } = props;
  const { hour, under, stub, cut, size, state, name } = ticketPicks(props);
  const drawn = size === "small" ? undefined : picture;
  const fit = drawn ? undefined : "narrow";
  return (
    <span className={uiClass("frame", { size }, "fr:@container/ticket")}>
      {/* The stub and the body each run a pixel under the tear, so no line shows
          beside it where the ticket stands between two pixels. */}
      <span
        className={uiClass(
          "stub",
          { ...stub, size },
          `fr:-mr-px ${THIN_STUB_CLASS} ${next ? NARROW_STUB_CLASS : ""}`,
        )}
      >
        {hour ? (
          <span
            className={uiClass(
              "hour",
              { size, state },
              `${THIN_HOUR_CLASS} ${next ? NARROW_HOUR_CLASS : ""}`,
            )}
          >
            {hour}
          </span>
        ) : null}
        {under ? (
          <span className={uiClass("under", { size, state })}>{under}</span>
        ) : null}
      </span>
      <Tear stub={stub} body={cut} size={size} />
      <span
        className={uiClass(
          "body",
          { cut, size, name },
          "fr:-ml-px fr:@ticket-wide/ticket:min-h-0 fr:@max-ticket-narrow/ticket:pr-3",
        )}
      >
        {drawn ? (
          <span
            className={uiClass(
              "picture",
              { size, state },
              "fr:@max-ticket-narrow/ticket:hidden",
            )}
          >
            <Picture name={drawn} className={uiClass("art")} />
          </span>
        ) : null}
        <span
          className={uiClass(
            "title",
            { size, fit },
            `fr:line-clamp-2 ${WORDS_CLASS} ${NARROW_CLASS} ${next ? NARROW_TITLE_CLASS : ""}`,
          )}
        >
          {title}
        </span>
        {day ? (
          <span className={uiClass("place", { size, fit }, NARROW_CLASS)}>
            {day}
          </span>
        ) : null}
        {place ? (
          <span
            className={uiClass(
              "place",
              { size, fit },
              `${next ? "fr:line-clamp-3" : "fr:line-clamp-2"} ${WORDS_CLASS} ${NARROW_CLASS}`,
            )}
          >
            {place}
          </span>
        ) : null}
        {next && until ? (
          <span className={uiClass("until", { fit }, NARROW_CLASS)}>
            {until}
          </span>
        ) : null}
        {label ? (
          <span className={uiClass("label")}>
            <Label {...label} />
          </span>
        ) : null}
        {details?.length ? <Details details={details} on="ticket" /> : null}
      </span>
    </span>
  );
}
