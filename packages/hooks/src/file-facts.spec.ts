import { describe, expect, it } from "vitest";
import { fileFacts, fileReaders, type FileNames } from "./file-facts";
import { documentRow, driveCopy, folderRow } from "./resources-fixtures";
import { buildResourceIndex } from "./resources-browse";

/**
 * What a file says about itself (#7974): its event or folder, who added it,
 * and who can see it by role and name, never a guess.
 */

type Folder = ReturnType<typeof folderRow>;
const NOW = new Date(2026, 11, 8, 12);
const NAMES: Record<string, string> = {
  "tier:exec": "Exec",
  "tier:officers": "Officers",
  "role:active": "Active Member",
  active: "Active Member",
  advisor: "Advisor",
};
const names: FileNames = {
  entry: (entry) => NAMES[entry] ?? null,
  person: (id) => (id === "alex" ? "Alex Rivera" : "Morgan Ellis"),
  look: () => ({ src: null, tint: null, color: null, title: null }),
};
const event = {
  id: "e1",
  name: "Chapter meeting",
  is_mandatory: false,
  others_invited: false,
  required_role_ids: ["active"],
  optional_role_ids: ["advisor"],
  excluded_role_ids: null,
  required_user_ids: ["alex"],
  optional_user_ids: [],
  excluded_user_ids: [],
  attendance_picks: null,
};
const readers = (
  doc: ReturnType<typeof documentRow>,
  folders: ReturnType<typeof folderRow>[] = [],
  invite: Parameters<typeof fileReaders>[2] = null,
) =>
  fileReaders(doc, buildResourceIndex(folders, [doc]), invite, names).map(
    (one) => one.name,
  );

describe("fileFacts", () => {
  it("says an event's file by its event, and links it", () => {
    const doc = documentRow("Room layout", {
      event_id: "e1",
      folder: "Event files",
      created_at: new Date(2026, 11, 8, 9).toISOString(),
    });
    const facts = fileFacts(
      doc,
      buildResourceIndex<Folder, typeof doc>([], [doc]),
      {
        now: NOW,
        event,
        person: names.person,
      },
    );
    expect(facts).toEqual([
      { label: "Event", value: "Chapter meeting", eventId: "e1" },
      { label: "Added by", value: "Morgan Ellis" },
      { label: "Added", value: "Today" },
    ]);
  });

  it("says a Drive copy's folder, that it changed since, and where it came from", () => {
    const folder = folderRow("Finance");
    const doc = driveCopy(
      "Budget",
      "Finance",
      new Date(2026, 11, 7, 12).toISOString(),
    );
    const facts = fileFacts(doc, buildResourceIndex([folder], [doc]), {
      now: NOW,
      event: null,
      person: names.person,
    });
    expect(facts.map((fact) => fact.label)).toEqual([
      "Folder",
      "Added",
      "Changed",
      "From",
    ]);
    expect(facts[0]!.value).toBe("Finance");
    expect(facts[2]!.value).toBe("Yesterday");
  });
});

describe("fileReaders", () => {
  const doc = documentRow("Room layout", { event_id: "e1" });

  it("names each role and person an event invites", () => {
    expect(readers(doc, [], event)).toEqual([
      "Active Member",
      "Advisor",
      "Alex Rivera",
    ]);
  });

  it("names a tier as it was picked", () => {
    expect(
      readers(doc, [], {
        ...event,
        required_user_ids: [],
        attendance_picks: {
          required: ["tier:exec"],
          optional: [],
          not_invited: [],
        },
      }),
    ).toEqual(["Exec"]);
  });

  it("says everyone only when the event leaves nobody out", () => {
    const open = { ...event, others_invited: true };
    expect(readers(doc, [], open)).toEqual(["Everyone in the chapter"]);
    expect(readers(doc, [], { ...open, excluded_user_ids: ["alex"] })).toEqual([
      "Everyone invited",
    ]);
    // Members with no base role are left out in a field of their own (#8816).
    expect(
      readers(doc, [], {
        ...open,
        no_base_role: "not_invited",
        base_role_ids: ["active"],
      }),
    ).toEqual(["Everyone invited"]);
    // Someone it leaves out can still be added to the file.
    expect(
      readers({ ...doc, also_seen_by: ["tier:exec"] }, [], {
        ...open,
        excluded_user_ids: ["alex"],
      }),
    ).toEqual(["Everyone invited", "Exec"]);
    // Nobody but members with no base role is left out: still not everyone.
    const base_role_ids = ["active"];
    expect(
      readers(doc, [], { ...open, no_base_role: "not_invited", base_role_ids }),
    ).toEqual(["Everyone invited"]);
  });

  it("names members with no base role where only some are invited", () => {
    const some = { ...event, required_user_ids: [], base_role_ids: ["active"] };
    expect(readers(doc, [], { ...some, no_base_role: "optional" })).toEqual([
      "Active Member",
      "Advisor",
      "No base role",
    ]);
    expect(readers(doc, [], { ...some, no_base_role: "not_invited" })).toEqual([
      "Active Member",
      "Advisor",
    ]);
  });

  it("says Limited for an event this member can't see", () => {
    expect(readers(doc)).toEqual(["Limited"]);
  });

  it("names a folder's list, the file's own, and the readers it adds", () => {
    const folder = folderRow("Exec", {
      who_can_see: ["tier:exec", "tier:officers"],
    });
    expect(readers(documentRow("A", { folder: "Exec" }), [folder])).toEqual([
      "Exec",
      "Officers",
    ]);
    // Its own list sits inside the folder's, so it is the one that decides.
    expect(
      readers(
        documentRow("B", {
          folder: "Exec",
          who_can_see: ["tier:exec"],
          also_seen_by: ["role:active"],
        }),
        [folder],
      ),
    ).toEqual(["Exec", "Active Member"]);
    expect(readers(documentRow("C"))).toEqual(["Everyone in the chapter"]);
  });

  it("says Limited where nothing true can be named", () => {
    const folder = folderRow("Exec", { who_can_see: ["tier:exec"] });
    // Two lists that share nobody by name: who passes both isn't on either.
    expect(
      readers(
        documentRow("A", { folder: "Exec", who_can_see: ["role:active"] }),
        [folder],
      ),
    ).toEqual(["Limited"]);
    // A folder out of this member's sight, and a role since deleted.
    expect(readers(documentRow("B", { folder: "Board" }))).toEqual(["Limited"]);
    expect(
      readers(documentRow("C", { who_can_see: ["tier:exec", "role:gone"] })),
    ).toEqual(["Exec", "Limited"]);
  });
});
