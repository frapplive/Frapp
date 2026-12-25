import {
  EMPTY_MEETING_CONTENT,
  MEETING_NOTES_MAX_LENGTH,
} from "@repo/validation";

/**
 * One officer's notes on one meeting's minutes (`m1`, on event `e1`), as the
 * API holds them, for specs that let two writers at them (#8475). Only the
 * client is faked: the queries, the mutations and their cache are the real
 * ones, so a spec reads what the server is left holding. Drafting from them
 * is refused, as it is before Frapp Intelligence is agreed to.
 */
const answer = (data: unknown) => ({
  data,
  error: undefined,
  response: { status: 200 },
});

export const notesServer = {
  /** The minutes exist: `POST /v1/meetings` makes them. */
  started: true,
  notes: "",
  /** Every text saved, in order. */
  puts: [] as string[],
  /** Counts the saves: the notes' `updated_at`. */
  version: 0,
  /** The next save lands and its answer is lost. */
  loseAnswer: false,
  /** The member's other device saves `notes`; nothing tells this one. */
  saveElsewhere(notes: string) {
    notesServer.notes = notes;
    notesServer.version += 1;
  },
  /** The notes and draft reads fail: the member's connection dropped. */
  readsFail: false,
  /** Only the notes read fails. */
  notesFail: false,

  reset(notes: string, started = true) {
    notesServer.started = started;
    notesServer.notes = notes;
    notesServer.puts = [];
    notesServer.readsFail = false;
    notesServer.notesFail = false;
    notesServer.version = notes ? 1 : 0;
    notesServer.loseAnswer = false;
  },

  GET: async (path: string) => {
    if (
      (notesServer.readsFail && /\/(notes|draft)$/.test(path)) ||
      (notesServer.notesFail && path.endsWith("/notes"))
    ) {
      return {
        data: undefined,
        error: { message: "no" },
        response: { status: 500 },
      };
    }
    if (path.endsWith("/notes")) return answer(state());
    if (path.endsWith("/draft")) {
      return answer({
        status: "none",
        notes: notesServer.notes,
        blocked: null,
      });
    }
    if (path.endsWith("/recording")) return answer(null);
    if (path === "/v1/meetings/{id}") return answer(meeting());
    if (path === "/v1/meetings") {
      return answer(notesServer.started ? [meeting()] : []);
    }
    return answer([]);
  },
  PUT: async (
    _path: string,
    init: { body: { notes: string; expected_updated_at?: string | null } },
  ) => {
    const expected = init.body.expected_updated_at;
    if (expected !== undefined && expected !== version()) {
      return {
        data: undefined,
        error: { code: "meeting.stale", message: "no" },
        response: { status: 409 },
      };
    }
    if (init.body.notes.length > MEETING_NOTES_MAX_LENGTH) {
      return {
        data: undefined,
        error: { statusCode: 400, message: "too long" },
        response: { status: 400 },
      };
    }
    // As the API keeps them: no blank space at the end.
    notesServer.notes = init.body.notes.replace(/\s+$/u, "");
    notesServer.version += 1;
    notesServer.puts.push(notesServer.notes);
    if (notesServer.loseAnswer) {
      notesServer.loseAnswer = false;
      throw new TypeError("Failed to fetch");
    }
    return answer(state());
  },
  POST: async (path: string) => {
    if (path === "/v1/meetings") {
      notesServer.started = true;
      return answer(meeting());
    }
    return {
      data: undefined,
      error: { code: "ai.consent.required", message: "no" },
      response: { status: 403 },
    };
  },
};

const version = () =>
  notesServer.version > 0 ? `v${notesServer.version}` : null;
const state = () => ({
  mine: { notes: notesServer.notes, updated_at: version(), held: null },
  takers: [],
  can_add: true,
});
const meeting = () => ({
  id: "m1",
  event_id: "e1",
  status: "draft",
  created_by: "me",
  recording_by: null,
  updated_at: "v1",
  content: EMPTY_MEETING_CONTENT,
});
