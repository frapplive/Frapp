import { describe, expect, it } from "vitest";
import {
  BACKWORK_UPLOAD_WORDS,
  draftNeedsCopy,
  draftRowMeta,
  draftRowState,
  publishUnmet,
  queueRowState,
} from "./backwork-upload";
import type { BackworkDraft } from "./use-backwork";

function draft(
  fields: BackworkDraft["draft_fields"],
  isRedacted = true,
): BackworkDraft {
  return {
    id: "d1",
    storage_path: "chapters/c/backwork/d1/exam.pdf",
    is_redacted: isRedacted,
    created_at: "2026-12-01T00:00:00Z",
    draft_fields: fields,
  };
}

describe("a file not saved yet", () => {
  it("reads as the board's states", () => {
    expect(queueRowState("queued", null)).toEqual({
      meta: "Loading",
      symbol: "waiting",
    });
    expect(queueRowState("ready", null)).toEqual({
      meta: "Needs its details",
      symbol: "waiting",
    });
    expect(queueRowState("finishing", null).meta).toBe("Uploading");
    expect(queueRowState("failed", "finish")).toEqual({
      meta: "Upload failed",
      symbol: "absent",
    });
    expect(queueRowState("failed", "prepare").meta).toBe("Couldn't open it");
  });
});

describe("a saved draft", () => {
  it("says its course, type and term, as the board's done row does", () => {
    expect(
      draftRowMeta(
        draft({
          department_code: "CHEM",
          course_number: "101",
          assignment_type: "Exam",
          assignment_number: 2,
          semester: "Fall",
          year: 2025,
        }),
      ),
    ).toBe("CHEM 101 · Exam 2 · Fall 2025");
    expect(draftRowMeta(draft({}))).toBe("Needs its details");
  });

  it("waits for its page check, is held by a refusal, or is ready", () => {
    expect(draftRowState(draft({ pages_unchecked: true }), null).symbol).toBe(
      "waiting",
    );
    expect(
      draftRowState(draft({ document_variant: "Student Copy" }, false), null),
    ).toEqual({
      symbol: "absent",
      word: "Uploaded as-is, so it can't be a Student copy.",
      mark: "Can't publish",
    });
    expect(draftRowState(draft({}), "Already in the library.")).toEqual({
      symbol: "absent",
      word: "Already in the library.",
      mark: "Can't publish",
    });
    expect(draftRowState(draft({}), null)).toEqual({
      symbol: "done",
      word: "Ready to publish",
      mark: "Ready to publish",
    });
  });

  it("holds a draft saved as it is with no copy until one is picked (#7835)", () => {
    expect(draftNeedsCopy(draft({}, false))).toBe(true);
    expect(draftRowState(draft({}, false), null)).toEqual({
      symbol: "waiting",
      word: "Copy not picked",
      mark: "Copy not picked",
    });
    expect(
      draftNeedsCopy(draft({ document_variant: "Blank Copy" }, false)),
    ).toBe(false);
    // A flattened draft was redacted whatever its copy, so it isn't held.
    expect(draftNeedsCopy(draft({}))).toBe(false);
  });
});

describe("Publish", () => {
  it("is greyed with its reason until a draft can be published", () => {
    expect(publishUnmet(0, 0)).toBe(BACKWORK_UPLOAD_WORDS.nothingToPublish);
    expect(publishUnmet(3, 0)).toBe(BACKWORK_UPLOAD_WORDS.checkFirst);
    expect(publishUnmet(3, 2)).toBeNull();
    expect(BACKWORK_UPLOAD_WORDS.publish(5)).toBe("Publish 5 documents");
    expect(BACKWORK_UPLOAD_WORDS.publish(1)).toBe("Publish 1 document");
  });
});
