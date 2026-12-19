import { z } from "zod";
import { formatAiAnswerDate } from "./ai-copy";
import { askMentionQuestion } from "./mentions";
import { DEFAULT_POINT_WORDS, raised, type PointWords } from "./point-words";

/**
 * Frapp Intelligence (#450, #451, `spec/behavior/ai.md`): the request, the streamed
 * answer's event format and the words both clients show.
 *
 * The format is versioned and defined once, here, for the API that writes it
 * and for web and mobile that read it (ADR-28, Consequences). The rules that
 * let an installed mobile build keep working when the format grows:
 *
 * - Every event carries `v`. A reader takes events whose `v` it knows and
 *   ignores the rest.
 * - A reader ignores an event `type` it does not know, and a key it does not
 *   know on an event it does. So adding an event type or a key is not a new
 *   version; changing what an existing key means is.
 * - A source's `kind` and `target.type` are open strings. A reader shows a
 *   source of a kind it does not know as plain text with no link.
 * - The answer is whatever `done` carries. Text deltas are a preview of
 *   `done.answer.text`: citations, and whether the answer stands at all, are
 *   decided by the server after the model stops writing, so a reader replaces
 *   what it streamed with `done`.
 */

export const ASK_STREAM_VERSION = 1;

/** The stream is Server-Sent Events over the POST's response body. */
export const ASK_STREAM_CONTENT_TYPE = "text/event-stream";

export const ASK_QUESTION_MAX_LENGTH = 1000;

/** The earlier turns of a conversation a client sends with a question. */
export const ASK_HISTORY_MAX_TURNS = 6;
/** An earlier answer is cut to this before it is sent back. */
export const ASK_HISTORY_ANSWER_MAX_LENGTH = 2000;

/** The most cards one answer can come with (Paul, 2026-11-25, #6099). */
export const ASK_PROPOSALS_MAX = 10;

/**
 * The most a client that does not send `card_shapes` gets: builds from
 * before #6099 refuse an answer with more (their `proposals` check).
 */
export const ASK_PROPOSALS_LEGACY_MAX = 5;

/**
 * One earlier turn of the conversation: what the member typed, and what
 * Frapp answered. `answer` is empty when the turn had no answer to carry (a
 * proposal, "couldn't find that") or one that must not be sent again (it
 * drew on channel messages; see `askHistory`).
 */
export const AskHistoryTurnSchema = z.object({
  question: z.string().trim().min(1).max(ASK_QUESTION_MAX_LENGTH),
  answer: z.string().max(ASK_HISTORY_ANSWER_MAX_LENGTH),
  /**
   * True when the member did not type this turn's question: they tapped an
   * opening suggestion that names a record someone else may have written
   * (#4700). The answer call still reads the turn; the request reading, which
   * is shown only what the member typed, does not.
   */
  suggested: z.boolean().optional(),
  /**
   * How many cards this turn's answer came with (`AskAnswer.proposals`), so
   * a follow-up such as "make it 10 instead" is read knowing cards are
   * already in front of the member. A count and nothing a card says: the
   * server writes the line the model reads.
   */
  cards: z.number().int().min(1).max(ASK_PROPOSALS_MAX).optional(),
});
export type AskHistoryTurn = z.infer<typeof AskHistoryTurnSchema>;

/**
 * The doors a question can come through (#4713): Ask's own screen (`ask`),
 * or `@Frapp` typed in a chat composer and answered to the asker alone
 * (`chat_private`). A closed set, so it can be counted without saying
 * anything about the question.
 */
export const ASK_DOORS = ["ask", "chat_private"] as const;
export type AskDoor = (typeof ASK_DOORS)[number];

/**
 * How hard Frapp should work on a question: `default`, or `more` when the
 * member asked it to think harder. Open to more levels later.
 */
export const ASK_EFFORTS = ["default", "more"] as const;
export type AskEffort = (typeof ASK_EFFORTS)[number];

/**
 * What the member had open when they asked: a channel, an event or a task.
 * At most one is expected. The server looks each up as the asker and drops
 * one they cannot open, so an id here can show nothing they could not see.
 */
export const AskFromSchema = z.object({
  channel_id: z.string().uuid().optional(),
  event_id: z.string().uuid().optional(),
  task_id: z.string().uuid().optional(),
});
export type AskFrom = z.infer<typeof AskFromSchema>;

/**
 * What a member can attach to a question with the field's + (Paul,
 * 2026-12-19: "attach chats or events as they want"), and the record a
 * screen opened Ask with, which rides as the first attachment.
 */
export const ASK_ATTACHED_KINDS = ["channel", "event", "task"] as const;
export type AskAttachedKind = (typeof ASK_ATTACHED_KINDS)[number];
/** The most records one question carries. */
export const ASK_ATTACHED_MAX = 5;

/**
 * One record attached to a question. The server looks each up as the asker,
 * as it does `from`, and drops one they cannot open.
 */
export const AskAttachedSchema = z.object({
  kind: z.enum(ASK_ATTACHED_KINDS),
  id: z.string().uuid(),
});
export type AskAttached = z.infer<typeof AskAttachedSchema>;

/** An attached record as a question's chip names it: its name as the server read it. */
export const AskAttachedShownSchema = AskAttachedSchema.extend({
  name: z.string(),
});
export type AskAttachedShown = z.infer<typeof AskAttachedShownSchema>;

/**
 * Photos attached to a question (Paul, 2026-12-19: "let user send images"):
 * each is uploaded first (`POST /v1/ai/ask/photos`), then named here by the
 * path the upload returned. The model sees them with the question, and a
 * saved chat keeps them until it is deleted (his pick: "Keep it with the
 * saved chat").
 */
export const ASK_PHOTOS_MAX = 4;
/**
 * The most one attached photo may weigh (#8327): the model's own limit for
 * one image, and the `ask-photos` bucket's. Both apps shrink a photo well
 * under it.
 */
export const ASK_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
/**
 * A photo's upload path, as `POST /v1/ai/ask/photos` returned it: the
 * chapter's id, the member's id, the photo's own id and its type.
 */
export const ASK_PHOTO_PATH_PATTERN =
  /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;
export const AskPhotoPathSchema = z
  .string()
  .max(200)
  .regex(ASK_PHOTO_PATH_PATTERN);
/** The photo types Ask takes; every client sends a JPEG it made itself. */
export const ASK_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;
export type AskPhotoType = (typeof ASK_PHOTO_TYPES)[number];

/**
 * The words of the field's + and its pickers, web's and the phone's (Paul's
 * pick on the Voice in Ask canvas, 2026-12-19).
 */
export const ASK_ATTACH_COPY = {
  /** The + itself, for a screen reader and its hover label. */
  attach: "Attach",
  /** The chips a field or a question holds, for a screen reader. */
  attached: "Attached",
  /** The menu's rows. A channel reads as a chat, as the canvas has it. */
  kind: { channel: "Chat", event: "Event", task: "Task" },
  /** The menu's photo rows; the camera is the phone's only. */
  photo: "Photo",
  takePhoto: "Take a photo",
  /** A photo's chip, for a screen reader, and its X. */
  photoName: "Photo",
  removePhoto: "Remove photo",
  /** A photo that didn't go up, said under the photos; the API's refusal too. */
  photoFailed: `That photo didn't upload. Remove it and try again.`,
  /** Send's hover label while a photo is still going up. */
  photoUploading: "Photo uploading",
  /** Send's hover label while a photo that didn't go up is on the field. */
  photoNotUp: "Photo didn't upload",
  /** A pick or paste held a file Ask doesn't take as a photo. */
  photoRefused: "Use a JPEG, PNG, GIF or WebP photo.",
  /** Why the photo rows are greyed: the question holds its most. */
  photosFull: `Up to ${ASK_PHOTOS_MAX} photos on one question.`,
  /** Each picker's title. */
  title: {
    channel: "Attach a chat",
    event: "Attach an event",
    task: "Attach a task",
  },
  /** Each picker's search field. */
  search: {
    channel: "Search chats",
    event: "Search events",
    task: "Search tasks",
  },
  /** The event picker's two groups. */
  coming: "Coming up",
  earlier: "Earlier",
  /** A kind with nothing in it yet. */
  empty: {
    channel: "No chats yet.",
    event: "No events yet.",
    task: "No tasks yet.",
  },
  /** Why the + is greyed: the field holds as many as one question carries. */
  full: `That's all one question can carry.`,
  /** A chip's X, the opened record's chip too. */
  remove: (name: string) => `Remove ${name}`,
} as const satisfies {
  kind: Record<AskAttachedKind, string>;
  title: Record<AskAttachedKind, string>;
  search: Record<AskAttachedKind, string>;
  empty: Record<AskAttachedKind, string>;
  [key: string]: unknown;
};

/** `POST /v1/ai/ask`. */
export const AskRequestSchema = z.object({
  question: z.string().trim().min(1).max(ASK_QUESTION_MAX_LENGTH),
  /**
   * The conversation so far, oldest first, so "and the one after that?"
   * means something. Nothing is kept on the server between questions: the
   * client holds the conversation and sends it (`ai.md` § One conversation).
   */
  history: z.array(AskHistoryTurnSchema).max(ASK_HISTORY_MAX_TURNS).optional(),
  /**
   * The client can show a proposal card. With it, a member who may have
   * Frapp act gets a `proposal` event instead of an answer when what they
   * typed asks for something to be done. Without it the stream only ever
   * answers, which is what every build before the conversation expects.
   */
  actions: z.boolean().optional(),
  /**
   * The client draws the cards an answer comes with (`AskAnswer.proposals`),
   * so one turn can be an answer with cards under it, or several cards.
   * Read only with `actions`, and only by a server that answers through the
   * tool loop (#4899). Without it a turn comes with at most one card, sent
   * as a `proposal` event in place of the answer, which is all a build from
   * before this can draw.
   */
  answer_cards: z.boolean().optional(),
  /**
   * With `answer_cards`: the client draws up to {@link ASK_PROPOSALS_MAX}
   * cards and the event shapes of #6099 (all day, time TBD, tentative, on
   * the calendar only, a guessed end). Without it a turn comes with at most
   * {@link ASK_PROPOSALS_LEGACY_MAX} and only timed event cards.
   */
  card_shapes: z.boolean().optional(),
  /**
   * With `card_shapes`: the client draws Ask's edits to an existing event
   * (#7997: `agenda_items` and `event_change`). Without it Ask is not
   * offered them, so a build that can't draw one is never sent one.
   */
  card_edits: z.boolean().optional(),
  /**
   * The client showed the "answers are being saved" line before this
   * question was sent. An exchange is kept by the beta diagnostics window
   * only when this is true, so a client that does not know about the window
   * never has an answer saved (`ai.md` § Stored AI text).
   */
  saved_notice_shown: z.boolean().optional(),
  /**
   * Where the member asked from ({@link ASK_DOORS}). Counted, never read:
   * the answer is the same from every door. Left out by builds before #4713,
   * which only have the Ask screen.
   */
  door: z.enum(ASK_DOORS).optional(),
  /**
   * What the member had open ({@link AskFromSchema}), so "this channel" and
   * "this event" mean something. Unlike `door` it is read, by a server that
   * answers through the tool loop (#4899, `AskFromService`). A channel's
   * `@Frapp` sends it; Ask's page and panel sent it for the record beside
   * them until `attached` (2026-12-19), so builds from before then still do.
   */
  from: AskFromSchema.nullish(),
  /**
   * Records attached to the question ({@link AskAttachedSchema}): the field's
   * chips, the record a screen opened Ask with first. Read like `from`, and
   * kept with the turn in History. A build that sends these sends no `from`.
   */
  attached: z.array(AskAttachedSchema).max(ASK_ATTACHED_MAX).optional(),
  /**
   * Photos attached to the question ({@link AskPhotoPathSchema}), uploaded
   * first. The model sees them with this question only; a saved turn keeps
   * them with its chat.
   */
  photos: z.array(AskPhotoPathSchema).max(ASK_PHOTOS_MAX).optional(),
  /** {@link ASK_EFFORTS}. Left out means `default`. */
  effort: z.enum(ASK_EFFORTS).optional(),
});
export type AskRequest = z.infer<typeof AskRequestSchema>;

/**
 * Dictation in Ask's field (#5276, `ai.md` § Frapp Intelligence, Dictation): the
 * phone's own recogniser turns speech into raw words, and
 * `POST /v1/ai/ask/dictation` hands them back tidied (fillers and false
 * starts out, punctuation in). As long as a question, since it becomes one.
 */
export const ASK_DICTATION_MAX_LENGTH = ASK_QUESTION_MAX_LENGTH;

/**
 * What the server is doing while a turn works, each named when it happens
 * (`ai.md` § Frapp Intelligence, #4701):
 *
 * - `searching`: the index is being searched and the question read for which
 *   live records it needs.
 * - `reading`: something was found, or a live read was picked, and it is
 *   being read. Carries which reads (`reads`) and how many sources the
 *   search found (`found`). Not sent when there is nothing to read.
 * - `writing`: the first word of the answer has been written.
 * - `proposing`: the member's words were read as something to do, and the
 *   card's details are being looked up.
 *
 * Open on the wire: a build leaves the steps it draws as they were for a step
 * it does not know. Each becomes a row of the turn's step list
 * (`askStepsOn`, #5427).
 */
export const ASK_STEPS = [
  "searching",
  "reading",
  "writing",
  "proposing",
] as const;
export type AskStep = (typeof ASK_STEPS)[number];

/**
 * How an ask ended.
 *
 * - `answered`: `text` stands, and every citation in it was checked.
 * - `not_found`: nothing in the chapter's sources answers it, or the model
 *   wrote something no source backs. `text` is empty; show the "couldn't
 *   find that" line.
 * - `refused`: the model provider declined the question.
 * - `unavailable`: no answer was attempted; `reason` says why.
 */
export const ASK_ANSWER_STATUSES = [
  "answered",
  "not_found",
  "refused",
  "unavailable",
] as const;
export type AskAnswerStatus = (typeof ASK_ANSWER_STATUSES)[number];

export const ASK_UNAVAILABLE_REASONS = [
  /** The member has not turned Frapp Intelligence on. Show Meet Frapp Intelligence. */
  "consent_required",
  /** The president turned Ask off. Hide the entry point. */
  "chapter_off",
  /** The chapter used its AI allowance for the month. */
  "chapter_limit",
  /** The member used their AI allowance for the day. */
  "member_limit",
  /**
   * Something on Frapp's side: AI is off on this server, no provider is set
   * up, Frapp's own ceiling for the month, or a turn cut off before it wrote
   * anything. A client offers Try again (`askUnavailableOffersRetry`).
   */
  "not_available",
] as const;
export type AskUnavailableReason = (typeof ASK_UNAVAILABLE_REASONS)[number];

/** The kinds of source this version of the server sends. Open on the wire. */
export const ASK_SOURCE_KINDS = [
  "document",
  "minutes",
  "chat",
  "roster",
  "events",
  "points",
  "dues",
  "tasks",
  /**
   * One backwork file's catalog entry (#5209): its course, type, term and
   * professor, never the file's contents. A tap downloads the file.
   */
  "backwork",
] as const;
export type AskSourceKind = (typeof ASK_SOURCE_KINDS)[number];

/**
 * The live-data pages a source can open. `points` is the asker's own points;
 * `standings` is the chapter ranked by points (#5950: the two were one page
 * until standings moved into the Directory). A build that predates a page
 * shows its source without a link (`askSourceTarget`).
 */
export const ASK_SOURCE_PAGES = [
  "members",
  "events",
  "points",
  "standings",
  "dues",
  "tasks",
] as const;
export type AskSourcePage = (typeof ASK_SOURCE_PAGES)[number];

/**
 * Where a source opens. Open on the wire (`type` is any string), so a newer
 * server can add a target an older client shows without a link.
 */
export type AskSourceTarget =
  | { type: "document"; document_id: string; page: number | null }
  | { type: "meeting"; meeting_id: string }
  | { type: "message"; channel_id: string; message_id: string }
  | { type: "page"; page: AskSourcePage }
  /**
   * A backwork file. The client fetches `GET /v1/backwork/:id`'s signed
   * `downloadUrl` when the member taps it, so no link is ever in an answer.
   */
  | { type: "backwork"; backwork_id: string };

const AskSourceSchema = z.object({
  /** Stable within one answer; what a citation points at. */
  id: z.string(),
  kind: z.string(),
  /** A document's name, "Chapter meeting minutes", "#general", "Roster". */
  title: z.string(),
  /** The section or page inside the source, when it has one. */
  detail: z.string().nullable(),
  /** When the source is from (ISO), or null for live data read just now. */
  date: z.string().nullable(),
  target: z.looseObject({ type: z.string() }).nullable(),
  /**
   * Chat: the display name of whose message it is, for a chip that says
   * whose and when. Absent from older servers and on every other kind.
   */
  author: z.string().nullish(),
});
export type AskSource = z.infer<typeof AskSourceSchema>;

const AskCitationSchema = z.object({
  /** Index into `sources`. */
  source: z.number().int().min(0),
  /**
   * Offset into `text` (UTF-16 code units, as a JavaScript string counts)
   * where the citation's marker goes: the end of the sentence it backs.
   */
  at: z.number().int().min(0),
  /** The words quoted, which the server found in the source word for word. */
  quote: z.string(),
});
export type AskCitation = z.infer<typeof AskCitationSchema>;

/**
 * A member or a channel the answer names. The text carries the plain name
 * after `@` or `#`; a client links a name only when it is listed here, so a
 * name a model made up is never a link.
 */
export const AskEntitySchema = z.object({
  type: z.enum(["member", "channel"]),
  id: z.string(),
  /** Exactly as it follows the `@` or `#` in `text`. */
  name: z.string(),
});
export type AskEntity = z.infer<typeof AskEntitySchema>;

/**
 * One thing a card under an answer says beside it (`AskAnswer.proposal_notes`):
 * the shape of `ActNoteDto`. `type` is open: a client ignores one it does
 * not know.
 */
const AskCardNoteSchema = z.object({
  type: z.string(),
  name: z.string().optional(),
  user_ids: z.array(z.string()).optional(),
  count: z.number().int().optional(),
});

/**
 * A contact card under an answer (Paul, 2026-12-03): one member's email and
 * phone, as their profile shows them, filled in by the server. The model
 * that wrote the answer never sees either, so no contact detail is sent to
 * an AI provider. A client draws it under the answer's text, each value with
 * a copy glyph, as the profile does (`MEMBER_CONTACT_COPY`).
 */
export const AskContactSchema = z.object({
  user_id: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
});
export type AskContact = z.infer<typeof AskContactSchema>;

/** The most contact cards one answer carries. */
export const ASK_CONTACTS_MAX = 3;

export const AskAnswerSchema = z.object({
  status: z.enum(ASK_ANSWER_STATUSES),
  reason: z.string().nullable(),
  text: z.string(),
  /** Ordered by `at`. Only sources a citation names are in `sources`. */
  citations: z.array(AskCitationSchema),
  sources: z.array(AskSourceSchema),
  /**
   * Channel messages left out because their authors have not said yes to
   * AI reading them, or were imported from Discord and never linked
   * (`unlinked_messages`). A count, never whose.
   */
  left_out_messages: z.number().int().min(0),
  /**
   * Of `left_out_messages`, those imported from Discord whose author nobody
   * has linked to a member (#8000): never asked, so not "opted out".
   * Missing on an answer stored before it existed, which reads as 0.
   */
  unlinked_messages: z.number().int().min(0).optional(),
  /**
   * Quotes the model gave that the server could not find in their source
   * and dropped. Above zero, part of the answer may rest on nothing shown.
   */
  unverified_citations: z.number().int().min(0),
  /** The answer hit the length limit and stops early. */
  truncated: z.boolean(),
  /** This exchange was kept by the beta diagnostics window. */
  saved: z.boolean(),
  /**
   * Channel messages were among what the model was given for this answer,
   * whether or not the answer cites one. A client never sends such an answer
   * back as `history` (`askHistory`). Absent from servers before
   * conversations existed.
   */
  read_chat: z.boolean().nullish(),
  /**
   * What "Report this" sends back (#4315): the exchange as the model saw it
   * and as the member was shown it, sealed by the server so only the server
   * can open it. Nothing is stored until the member reports. Null when the
   * server cannot keep reported text (no sealing key) or there is nothing
   * AI-made to report; absent from servers before reports existed.
   */
  report_receipt: z.string().nullish(),
  /**
   * The members and channels `text` names ({@link AskEntitySchema}). Absent
   * from servers before the tool loop.
   */
  entities: z.array(AskEntitySchema).nullish(),
  /**
   * Cards that came with this answer: the ids of suggestions waiting for
   * the asker's Confirm, at most {@link ASK_PROPOSALS_MAX}. There is no
   * read by id: a client lists the asker's waiting requests
   * (`GET /v1/ai/suggestions?source_type=request&source_id=<asker>`) and
   * keeps these ids. Nothing has been changed by any of them.
   * Sent only to a client that asked with `answer_cards`. An answer that is
   * cards and nothing else is `answered` with empty `text`: draw the cards.
   */
  proposals: z.array(z.string()).max(ASK_PROPOSALS_MAX).nullish(),
  /**
   * What each card in `proposals` says beside it, by suggestion id: the
   * `notes` a typed request's card has (`ActNoteDto`), such as a name that
   * was left off or that could be two members. On a tool-loop card the name
   * is the propose call's argument, written by the model. Only cards with a
   * note are in it. Live only: a card read back later has none. Absent from
   * servers before #6645.
   */
  proposal_notes: z.record(z.string(), z.array(AskCardNoteSchema)).nullish(),
  /**
   * Contact cards under the answer ({@link AskContactSchema}). Absent from
   * servers before them, and on every answer that asked for none. Never kept
   * by diagnostics or a report, and never posted to a channel.
   */
  contacts: z.array(AskContactSchema).max(ASK_CONTACTS_MAX).nullish(),
  /**
   * This ask's id, on an answer whose turn the server kept a record of, so
   * feedback can name it (`ask-feedback.ts`). Absent when there is no
   * record: a client offers no thumbs then.
   */
  ask_id: z.string().nullish(),
  /**
   * `text` is one sentence in Frapp's own words that rests on no source: a
   * greeting back, what Frapp can do, why it will not answer, or which of
   * two members the asker means (Paul, 2026-11-16). It has no citations, and
   * a client shows it as Frapp's own words, not as an answer from the
   * chapter's records. Absent on every other answer.
   */
  own_words: z.boolean().nullish(),
});
export type AskAnswer = z.infer<typeof AskAnswerSchema>;

const version = z.literal(ASK_STREAM_VERSION);

export const AskStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ v: version, type: z.literal("start"), ask_id: z.string() }),
  z.object({
    v: version,
    type: z.literal("status"),
    step: z.string(),
    /** With `reading`: the live reads being made, by name (`ASK_COPY.reads`). */
    reads: z.array(z.string()).optional(),
    /** With `reading`: how many sources the search found. */
    found: z.number().int().nonnegative().optional(),
    /** With `reading`, from the tool loop: the read that just started. */
    tool: z.string().optional(),
    /** With `tool`: the server's words for the read ("Searching #general"). */
    label: z.string().optional(),
    /**
     * With `tool`: the read's place in the turn, from 1, which the `step`
     * that ends it repeats (#5427). Reads of one round run together and end
     * in any order.
     */
    call: z.number().int().positive().optional(),
    /** With `tool`: what kind of thing it reads (`AskStepKind`), for its icon. */
    kind: z.string().optional(),
  }),
  /**
   * A read the tool loop announced (`status` with `call`) ended, and what it
   * found (#5427, `ask-steps.ts`). `outcome` is `found`, `nothing` or
   * `failed`, open on the wire. `found` counts what it returned, after the
   * consent filter and the size cap. `names` are the chips of up to
   * `ASK_STEP_NAMES_MAX` distinct things it returned, as the answer's source
   * chips name them: every one is something the asker can open, never text
   * from inside a source. A build from before #5427 skips the event.
   */
  z.object({
    v: version,
    type: z.literal("step"),
    call: z.number().int().positive(),
    tool: z.string(),
    kind: z.string().optional(),
    outcome: z.string(),
    found: z.number().int().nonnegative(),
    names: z.array(z.string()),
  }),
  z.object({ v: version, type: z.literal("text"), delta: z.string() }),
  z.object({ v: version, type: z.literal("done"), answer: AskAnswerSchema }),
  /**
   * The member asked for something to be done. Ends the stream in place of
   * `done`, and only for a request sent with `actions`. `act` is the answer
   * `POST /v1/ai/act` gives (`ActResponseDto`): a card to confirm, a choice
   * of event, or what was left unsaid. Nothing has been changed.
   */
  z.object({
    v: version,
    type: z.literal("proposal"),
    act: z.looseObject({ status: z.string() }),
  }),
  /**
   * The turn was saved to the member's History (#7363): `id` is the chat it
   * was saved in, to send back as `conversation_id` with the next question,
   * and `title` its name. Comes just before `done` or `proposal`, and only
   * for a request that asked to save (`save_history` or `conversation_id`).
   * A build from before History skips the event.
   */
  z.object({
    v: version,
    type: z.literal("conversation"),
    id: z.string(),
    title: z.string(),
  }),
  /** The stream broke after it began. Nothing shown so far stands. */
  z.object({
    v: version,
    type: z.literal("error"),
    code: z.string(),
    retryable: z.boolean(),
  }),
]);
export type AskStreamEvent = z.infer<typeof AskStreamEventSchema>;

/** One event as its Server-Sent Events frame. */
export function encodeAskStreamEvent(event: AskStreamEvent): string {
  // One `data:` line: JSON.stringify never emits a raw newline.
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** A comment frame, sent while nothing else is, so a proxy keeps the stream open. */
export const ASK_STREAM_KEEPALIVE = ": keepalive\n\n";

/**
 * An event from one frame's JSON, or null for anything this reader should
 * skip: another version, an unknown type, a frame that is not an event.
 */
export function parseAskStreamEvent(json: string): AskStreamEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = AskStreamEventSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Reads the stream as it arrives. Feed it each decoded chunk of the response
 * body; it returns the events completed by that chunk. A frame split across
 * chunks is held until its blank line arrives.
 */
export function createAskStreamReader(): {
  feed(chunk: string): AskStreamEvent[];
} {
  let buffer = "";
  return {
    feed(chunk: string): AskStreamEvent[] {
      buffer += chunk.replace(/\r\n/g, "\n");
      const events: AskStreamEvent[] = [];
      let end = buffer.indexOf("\n\n");
      while (end !== -1) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = frame
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (data) {
          const event = parseAskStreamEvent(data);
          if (event) events.push(event);
        }
        end = buffer.indexOf("\n\n");
      }
      return events;
    },
  };
}

/**
 * `text` cut to `max` UTF-16 units without leaving half of a two-unit
 * character at the end. A lone half is not valid text to a provider, and a
 * turn carrying one would fail every question after it.
 */
function cutWhole(text: string, max: number): string {
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/**
 * What a client sends as `history`: the last few finished turns, oldest
 * first. An answer the model wrote with channel messages in front of it is
 * sent as its question only, cited or not (`read_chat`; a cited chat source
 * says the same for a server that sends no flag). Chat is checked against
 * each author's AI choice at the moment it is shown to a model (`ai.md`
 * § Chat as a source), and an answer already on screen cannot be checked
 * again, so its words are not sent a second time.
 */
export function askHistory(
  turns: readonly {
    question: string;
    answer: AskAnswer | null;
    /** The question was a tapped suggestion, not typed. */
    suggested?: boolean;
  }[],
): AskHistoryTurn[] {
  return turns
    .slice(-ASK_HISTORY_MAX_TURNS)
    .map(({ question, answer, suggested }) => {
      const carried =
        answer !== null &&
        answer.status === "answered" &&
        answer.read_chat !== true &&
        !answer.sources.some((source) => source.kind === "chat");
      const cards = Math.min(answer?.proposals?.length ?? 0, ASK_PROPOSALS_MAX);
      return {
        question: cutWhole(question.trim(), ASK_QUESTION_MAX_LENGTH),
        answer: carried
          ? cutWhole(answer.text, ASK_HISTORY_ANSWER_MAX_LENGTH)
          : "",
        ...(suggested ? { suggested: true } : {}),
        ...(cards > 0 ? { cards } : {}),
      };
    });
}

/** A source's target as a known shape, or null when this build has no page for it. */
export function askSourceTarget(source: AskSource): AskSourceTarget | null {
  const target = source.target as Record<string, unknown> | null;
  if (!target) return null;
  const text = (key: string): string | null =>
    typeof target[key] === "string" ? target[key] : null;
  switch (target.type) {
    case "document": {
      const id = text("document_id");
      const page = typeof target.page === "number" ? target.page : null;
      return id ? { type: "document", document_id: id, page } : null;
    }
    case "meeting": {
      const id = text("meeting_id");
      return id ? { type: "meeting", meeting_id: id } : null;
    }
    case "message": {
      const channel = text("channel_id");
      const message = text("message_id");
      return channel && message
        ? { type: "message", channel_id: channel, message_id: message }
        : null;
    }
    case "page": {
      const page = text("page");
      return (ASK_SOURCE_PAGES as readonly string[]).includes(page ?? "")
        ? { type: "page", page: page as AskSourcePage }
        : null;
    }
    case "backwork": {
      const id = text("backwork_id");
      return id ? { type: "backwork", backwork_id: id } : null;
    }
    default:
      return null;
  }
}

/**
 * What Ask opens on (#4700): a few things to ask, each built by the server
 * from what the member's own account holds at that moment (their next event,
 * their open tasks, their dues, minutes they can read, their points). There
 * is no fixed list: a member whose account holds nothing gets none.
 *
 * `request` is true for the one suggestion that asks for something to be
 * done. Its words hold nothing anyone else wrote (only days), so a tap sends
 * it as the member's own request. Every other suggestion names a record
 * another member may have written, so a tap sends it as a question only, and
 * it is never among the earlier messages the request reading is shown
 * (`docs/security/ai-prompt-injection.md` C3).
 */
export const ASK_SUGGESTION_KINDS = [
  "event",
  "tasks",
  "dues",
  "minutes",
  "points",
  "request",
] as const;
export type AskSuggestionKind = (typeof ASK_SUGGESTION_KINDS)[number];

/** At most this many questions, and one request after them. */
export const ASK_SUGGESTED_QUESTIONS_MAX = 3;

/**
 * A record's name is put in a suggestion only when it is this short. A
 * longer one is left out whole: cut, it would no longer name the record.
 */
export const ASK_SUGGESTION_NAME_MAX = 60;

export const AskSuggestionSchema = z.object({
  /** Open: a client shows a kind it does not know like any other. */
  kind: z.string(),
  /** What a tap sends, as the member would type it. */
  text: z.string(),
  request: z.boolean(),
});
export type AskSuggestion = z.infer<typeof AskSuggestionSchema>;

/**
 * A record's name as it goes into a suggestion: on one line, or null when it
 * is empty or too long to put in a sentence.
 */
export function askSuggestionName(
  name: string | null | undefined,
): string | null {
  const flat = (name ?? "").replace(/\s+/g, " ").trim();
  return flat.length > 0 && flat.length <= ASK_SUGGESTION_NAME_MAX
    ? flat
    : null;
}

/**
 * The words of each suggestion. One place, so web and the phone show the
 * same ones and the server that builds them is tested against the same text.
 * `day` and `date` are written out in full by the caller ("Saturday",
 * "November 9"), never abbreviated. An event's `when` is how a member would
 * say its day ("today", "tomorrow", "on Sunday", "on November 22"), so a
 * meeting that repeats is asked about on the right day.
 */
export const askSuggestionText = {
  event: (name: string, when: string) => `When and where is ${name} ${when}?`,
  task: (title: string) => `When is my task "${title}" due?`,
  tasks: (count: number) => `Which of my ${count} open tasks is due first?`,
  dues: (title: string) => `How much do I owe for ${title}?`,
  minutes: (name: string, date: string) =>
    `What was decided at ${name} on ${date}?`,
  points: () => "How many points do I have this semester?",
  request: (eventDay: string, dueDay: string) =>
    `Make a task for me to get ready for ${eventDay}'s event, due ${dueDay}`,
} as const;

/**
 * How many source numbers lead the folded sources button (`sources_count`)
 * before its count, on web and the phone alike.
 */
export const ASK_SOURCE_NUMBERS_SHOWN = 3;

/** The words Ask shows, shared so web and mobile cannot drift. */
export const ASK_COPY = {
  name: "Frapp Intelligence",
  /** A long question's bubble, folded and open (`askQuestionShown`). */
  question_more: "Show more",
  question_less: "Show less",
  close: "Close Frapp Intelligence",
  placeholder: "What do you need?",
  /** The muted line under the field (#7739), as ChatGPT, Claude and Gemini each put under theirs. */
  disclaimer: "Frapp Intelligence is AI and can make mistakes.",
  /** A kind whose every read failed (`askReadRows`). Says no more: why is the server's to log. */
  step_failed: "Couldn't read this",
  /** The line above a working answer, before it is timed (`askThinkingLine`). */
  thinking: "Thinking",
  /** The thinking line's caret, spoken, open and closed (`askReadRows`). */
  steps_show: "Show what it read",
  steps_hide: "Hide what it read",
  steps: {
    searching: "Searching your chapter's sources",
    reading: "Reading what it found",
    writing: "Writing",
    proposing: "Working out what that would change",
  } satisfies Record<AskStep, string>,
  /**
   * What each live read of the one-shot path is called in its step
   * ("Reading the roster", `askStepsOn`), by the read's name. `ask-tools.spec.ts` in the API holds every class in
   * `ASK_TOOL_CLASSES`, the list the server offers from, to an entry here.
   */
  reads: {
    roster: "the roster",
    events: "the events calendar",
    my_points: "your points",
    points_leaderboard: "the points standings",
    my_tasks: "your tasks",
  } as Record<string, string>,
  not_found:
    "I couldn't find that in your chapter's documents, minutes or records.",
  not_found_hint:
    "Frapp Intelligence can only answer from what your chapter has uploaded or posted in Frapp.",
  /** Under an answer in Frapp's own words (`AskAnswer.own_words`). */
  own_words: "Frapp's own words, not from your chapter's records.",
  refused: "Frapp Intelligence can't help with that question.",
  failed: "That didn't go through. Try again.",
  truncated: "This answer was cut short. Ask a narrower question for the rest.",
  unverified:
    "Part of this answer could not be matched to a source. Check the sources before you rely on it.",
  sources: "Sources",
  /**
   * The button under an answer its sources fold into (Paul, 2026-12-15),
   * as ChatGPT's and Perplexity's "10 sources": "1 source", "4 sources".
   */
  sources_count: (count: number) =>
    count === 1 ? "1 source" : `${count} sources`,
  unavailable: {
    consent_required: "Turn on Frapp Intelligence to ask questions.",
    chapter_off:
      "Your chapter's president has turned off questions and requests.",
    chapter_limit:
      "Your chapter has used its AI allowance for this month. It comes back on the 1st.",
    member_limit:
      "You've reached today's limit for questions. You can ask again tomorrow.",
    // Frapp's side, not the question's, and with no date a member could be
    // told: the turn offers Try again in its place, as ChatGPT's and
    // Claude's apps do, rather than "later" (#5082).
    not_available: "Frapp couldn't answer because of a problem on its end.",
  } satisfies Record<AskUnavailableReason, string>,
  /** Live data is read at the moment of the answer, so it has no date. */
  live: "Read just now",
  /** What kind of source a row is, under its title. */
  kinds: {
    document: "Document",
    minutes: "Minutes",
    chat: "Channel message",
    roster: "Members",
    events: "Events",
    points: "Points",
    dues: "Dues",
    tasks: "Tasks",
    backwork: "Backwork",
  } satisfies Record<AskSourceKind, string>,
  send: "Send",
  try_again: "Try again",
  /** Clears the thread: the next question starts with nothing before it. */
  new_conversation: "New conversation",
  /** The panel beside a page (#7997): the same thread as its own page. */
  full_page: "Full page",
  /** An event's, task's or channel's ⋯ on the phone: Ask with it attached. */
  ask_here: "Ask Frapp Intelligence",
  consent_action: "Turn on Frapp Intelligence",
  /** Under a finished answer: copies its words, without the markers. */
  copy_answer: "Copy answer",
  copied_answer: "Copied",
  /** Under Frapp's name in a composer's mention list (#4713). */
  mention_hint: "Only you see the answer",
  /**
   * By the composer while its draft names `@Frapp`: what Send will do, said
   * before it does it.
   */
  only_you_hint: "Only you will see this question and Frapp's answer.",
  /**
   * The phone's send button while the draft names `@Frapp`: what pressing it
   * does, in place of "Send message". A verb, because the product's name
   * alone tells a screen-reader user nothing about the button.
   */
  send_from_channel: "Send to Frapp Intelligence",
  /** The same, where there is room for two words beside the private mark. */
  only_you_short: "Only you",
  /** On an answer drawn in a channel for the asker alone. */
  only_you: "Only you can see this",
  dismiss: "Dismiss",
  /** A second `@Frapp` question while the first is still being answered. */
  still_answering: "Frapp is still answering your last question.",
  /** The same, as Send's hover word on the Ask page. */
  still_answering_word: "Still answering",
  /** `@Frapp` with files staged: a question carries words only. */
  no_attachments:
    "Frapp can't read attachments. Remove them, or take @Frapp out to post this.",
  /** `@Frapp` on a message longer than a question may be. */
  too_long: "That's too long for a question. Keep it under 1,000 characters.",
  /** `@Frapp` and nothing else. */
  no_question: "Type your question after @Frapp.",
  /** `@Frapp` in a reply inside a thread, where there is nowhere to answer. */
  not_in_reply: "Ask @Frapp from the channel, not from a reply.",
  /**
   * `@Frapp` in the words sent with something else (a forward, minutes, an
   * answer being posted, #7370): those words are posted for everyone.
   */
  not_in_note: "Take @Frapp out to send this. Ask Frapp on its own.",
  /** `@Frapp` in New message, before there is a conversation to answer in. */
  not_in_new:
    "Ask @Frapp once the conversation has started, or take @Frapp out to send this.",
  /**
   * `@Frapp` sent before the app knows whether this member has Ask (the
   * reads are in flight, or failed). Posting it could put a question meant
   * for Frapp in front of the channel, so it waits.
   */
  ask_unknown:
    "Still checking Frapp Intelligence. Try again in a moment, or take @Frapp out to post this.",
} as const;

/**
 * Whether this member has Ask, as a composer needs it: `unknown` while the
 * reads behind the answer are in flight or failed.
 */
export type AskAccess = "yes" | "no" | "unknown";

/** What Send does with a channel composer's text (#4713). */
export type ChannelAskReading =
  /** Not a question for Frapp: it is sent as a message. */
  | { kind: "post" }
  /** A question that can't be asked as it stands. The text is kept. */
  | { kind: "refused"; reason: string }
  | { kind: "ask"; question: string };

/**
 * What a channel's Send does with `text`, for both clients: post it, ask
 * Frapp, or refuse and say why. One reading, so web and the phone refuse the
 * same things in the same order.
 *
 * A message that names `@Frapp` is never posted by a member who has Ask, or
 * who might: while that is `unknown` the send is refused, because the two
 * ways to be wrong are not equal. A member without Ask posts it as ordinary
 * text, which pings nobody.
 */
export function readChannelAsk(input: {
  text: string;
  /** The chapter's spaced names (`spacedMentionNames`). */
  names: readonly string[];
  access: AskAccess;
  /** Files or photos staged on the message. */
  attachments: number;
  /** A question is already being answered. */
  busy: boolean;
}): ChannelAskReading {
  if (input.access === "no") return { kind: "post" };
  const question = askMentionQuestion(input.text, input.names);
  if (question === null) return { kind: "post" };
  const reason =
    input.access === "unknown"
      ? ASK_COPY.ask_unknown
      : input.attachments > 0
        ? ASK_COPY.no_attachments
        : question.length === 0
          ? ASK_COPY.no_question
          : question.length > ASK_QUESTION_MAX_LENGTH
            ? ASK_COPY.too_long
            : input.busy
              ? ASK_COPY.still_answering
              : null;
  return reason === null
    ? { kind: "ask", question }
    : { kind: "refused", reason };
}

/**
 * Why a thread's reply box refuses `text`, or `null` to send it. A thread
 * has nowhere private to draw an answer, so a reply naming `@Frapp` is
 * refused for a member with Ask, and while that is unknown.
 */
export function replyAskRefusal(
  text: string,
  names: readonly string[],
  access: AskAccess,
): string | null {
  return askElsewhereRefusal(text, names, access, "reply");
}

/**
 * Why a message box that can't ask Frapp refuses `text`, or `null` to send
 * it (#7370): a thread's reply, the note sent with a forward, minutes or an
 * answer being posted, or New message. Each has nowhere private to draw an
 * answer, so `@Frapp` is refused for a member with Ask, and while that is
 * unknown, with where to ask instead.
 */
export function askElsewhereRefusal(
  text: string,
  names: readonly string[],
  access: AskAccess,
  where: "reply" | "note" | "new",
): string | null {
  if (access === "no") return null;
  if (askMentionQuestion(text, names) === null) return null;
  if (access === "unknown") return ASK_COPY.ask_unknown;
  return where === "reply"
    ? ASK_COPY.not_in_reply
    : where === "note"
      ? ASK_COPY.not_in_note
      : ASK_COPY.not_in_new;
}

/**
 * A source kind's label, or null for a kind this build does not know. Points
 * are named in the chapter's own word ("Merits", #7551).
 */
export function askSourceKindLabel(
  kind: string,
  words: PointWords = DEFAULT_POINT_WORDS,
): string | null {
  if (kind === "points") return raised(words.points);
  return (ASK_COPY.kinds as Record<string, string>)[kind] ?? null;
}

/**
 * The beta diagnostics window's words in Chapter settings (`ai.md` § Stored
 * AI text). Shown only to the one chapter the server offers it to.
 */
export const ASK_DIAGNOSTICS_COPY = {
  label: "Save questions for the Frapp team",
  /** The group's heading on Chapter settings → AI (#6028). */
  heading: "Diagnostics",
  /** Under the group: what every saved question shares. */
  footnote:
    "For 14 days, encrypted, then deleted. Answers that used channel messages are never saved.",
  start: "Start saving",
  stop: "Stop and delete",
  on: (endsOn: string) => `Saving until ${endsOn}.`,
  off: "Not saving.",
  presidentOnly: "Only the chapter president can turn this on or off.",
  confirmStartTitle: "Save questions for 14 days?",
  confirmStartBody: (endsOn: string) =>
    `Until ${endsOn}, each member sees a line in Frapp Intelligence saying their questions and answers are saved for the Frapp team. You can stop it sooner, which deletes everything saved. Your yes is recorded in the chapter's audit log.`,
  confirmStart: "Start saving",
  confirmStopTitle: "Stop saving and delete?",
  confirmStopBody:
    "Every saved question and answer is deleted now. This can't be undone.",
  confirmStop: "Stop and delete",
  cancel: "Cancel",
  started: "Questions are being saved",
  stopped: "Saving stopped and everything saved was deleted",
  failed: "That didn't save. Try again.",
} as const;

/** How long the window runs, for the confirm's end date before the server sets it. */
export const ASK_DIAGNOSTICS_DAYS = 14;

/** A run of an answer's text, or the marker of one citation inside it. */
export type AskAnswerSegment =
  | { type: "text"; text: string }
  | { type: "citation"; citation: AskCitation; index: number };

/**
 * An answer's text cut at its citations, in reading order, so a client draws
 * each marker where the server placed it. A citation past the end of the text
 * lands at the end; two of the same source at one place are one marker.
 * `index` is the citation's place in `answer.citations`.
 */
export function askAnswerSegments(
  answer: Pick<AskAnswer, "text" | "citations">,
): AskAnswerSegment[] {
  const text = answer.text;
  const placed = answer.citations
    .map((citation, index) => ({
      citation,
      index,
      at: Math.min(Math.max(citation.at, 0), text.length),
    }))
    .sort((a, b) => a.at - b.at || a.index - b.index);
  const segments: AskAnswerSegment[] = [];
  let cursor = 0;
  let seenHere = new Set<number>();
  for (const { citation, index, at } of placed) {
    if (at > cursor) {
      segments.push({ type: "text", text: text.slice(cursor, at) });
      cursor = at;
      seenHere = new Set();
    }
    if (seenHere.has(citation.source)) continue;
    seenHere.add(citation.source);
    segments.push({ type: "citation", citation, index });
  }
  if (cursor < text.length) {
    segments.push({ type: "text", text: text.slice(cursor) });
  }
  return segments;
}

/**
 * The lines under an answer, or a summary, that drew on channels holding
 * left-out messages, one note each. `count` is all of them; `unlinked` is how
 * many of those were imported from Discord by an author nobody has linked to
 * a member (#8000). Those authors never saw a choice, and a member who never
 * answered the consent sheet never said no, so neither is called someone who
 * "opted out". Never whose.
 */
export function askLeftOutLines(count: number, unlinked = 0): string[] {
  const notLinked = Math.min(Math.max(unlinked, 0), Math.max(count, 0));
  const notOn = Math.max(count, 0) - notLinked;
  const lines: string[] = [];
  if (notOn > 0) {
    lines.push(
      notOn === 1
        ? "1 message from a member who hasn't turned on Frapp Intelligence isn't included."
        : `${notOn} messages from members who haven't turned on Frapp Intelligence aren't included.`,
    );
  }
  if (notLinked > 0) {
    lines.push(
      notLinked === 1
        ? "1 message imported from Discord isn't included because its author hasn't linked Discord."
        : `${notLinked} messages imported from Discord aren't included because their authors haven't linked Discord.`,
    );
  }
  return lines;
}

/** The line Ask shows while the beta diagnostics window is on. */
export function askSavedLine(endsOn: string): string {
  return `Questions and answers here are saved for the Frapp team until ${endsOn}, to fix problems during the beta.`;
}

/**
 * "Minutes · Budget · November 9, 2026": a source's kind, the place inside
 * it, and its date written out, as web and mobile both list it.
 */
export function askSourceMetaLine(
  source: AskSource,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  const kind = askSourceKindLabel(source.kind, words);
  return [
    // Live data's title is already its kind ("Events"), so it is said once.
    kind === source.title ? null : kind,
    source.detail,
    source.date ? formatAiAnswerDate(source.date) : ASK_COPY.live,
  ]
    .filter((part): part is string => !!part)
    .join(" · ");
}

/** What an unavailable answer says, with a fallback for a reason this build does not know. */
export function askUnavailableLine(reason: string | null): string {
  return (
    (ASK_COPY.unavailable as Record<string, string>)[reason ?? ""] ??
    ASK_COPY.unavailable.not_available
  );
}

/**
 * Whether an unavailable answer offers Try again (#5082): every reason that
 * reads `not_available`'s words, so one this build does not know too. The
 * four that say what to do, or when Ask is back, do not: asking again would
 * be refused the same way.
 */
export function askUnavailableOffersRetry(reason: string | null): boolean {
  return askUnavailableLine(reason) === ASK_COPY.unavailable.not_available;
}

/**
 * A question as its bubble draws it (Paul, 2026-11-22: a pasted email filled
 * the whole conversation in one block). Runs of blank lines a paste brings
 * become one, and a question longer than `ASK_QUESTION_FOLD_LINES` lines or
 * `ASK_QUESTION_FOLD_CHARS` characters is folded behind Show more on both
 * apps. What is sent is the member's text as typed.
 */
export const ASK_QUESTION_FOLD_LINES = 6;
export const ASK_QUESTION_FOLD_CHARS = 420;

export function askQuestionShown(text: string): {
  text: string;
  long: boolean;
} {
  const shown = text
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const lines = shown.split("\n").length;
  return {
    text: shown,
    long:
      lines > ASK_QUESTION_FOLD_LINES || shown.length > ASK_QUESTION_FOLD_CHARS,
  };
}
