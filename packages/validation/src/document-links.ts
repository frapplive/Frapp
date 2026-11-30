/**
 * Links into Documents that open it on a filter (#5949), one param and value
 * for web (`/documents?type=minutes`) and the phone (`documents` with
 * `{ type: "minutes" }`).
 *
 * Documents opened on the Minutes file type lists the chapter's posted
 * minutes, which are filed as documents (`spec/behavior/chapter-docs.md`
 * § Minutes). It is where the retired Meetings and Minutes lists land, and
 * what a meeting's minutes go back to. On the web it is a live view in the
 * address (`web-addresses.ts`): picking Minutes pushes it and Back leaves it.
 * The phone reads it once, into its Type filter.
 */
export const DOCUMENTS_TYPE_PARAM = "type";
export const MINUTES_TYPE_PARAM_VALUE = "minutes";

/**
 * What Documents says opened on the Minutes file type with none posted yet
 * (#6281): the phone's `PlaceEmptyState` draws the title over the body, and
 * web's one line reads them as two sentences, so both apps say the same.
 */
export const MINUTES_EMPTY_COPY = {
  title: "No minutes yet",
  body: "Posted minutes are filed here.",
} as const;
