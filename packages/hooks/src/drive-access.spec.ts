import { describe, expect, it } from "vitest";
import {
  driveAccessLine,
  driveAccessProblemLine,
  driveAccessRows,
  driveAccessSearched,
  driveAccessWarns,
  driveFoldersDone,
  searchDriveAccessRows,
  type DriveAccess,
  type DriveAccessReview,
} from "./drive-access";

type Losing = DriveAccessReview["losing"][number];
type Getting = DriveAccessReview["getting"][number];
type NoAccount = DriveAccessReview["no_account"][number];

const NOW = new Date(2027, 0, 2, 15, 0);

const access = (over: Partial<DriveAccess> = {}): DriveAccess => ({
  state: "on",
  updating: false,
  folders_done: 54,
  folders_total: 54,
  checked_at: new Date(2027, 0, 2, 9, 4).toISOString(),
  problem: null,
  problem_folder: null,
  refused: [],
  ...over,
});

const folder = (
  name: string,
  can: "reader" | "writer" = "reader",
): Losing["folders"][number] => ({ id: `f-${name}`, name, can });

const losing = (over: Partial<Losing> = {}): Losing => ({
  kind: "account",
  user_id: null,
  role_id: null,
  role_name: null,
  address: "kai@example.com",
  every_folder: false,
  folders: [],
  view_only: [],
  ...over,
});

const getting = (over: Partial<Getting> = {}): Getting => ({
  kind: "role",
  id: "r-treasurer",
  name: "Treasurer",
  color: "#5B8DEF",
  user_ids: ["u-ana"],
  email: null,
  every_folder: false,
  folders: [folder("Dues", "writer")],
  ...over,
});

const noAccount = (over: Partial<NoAccount> = {}): NoAccount => ({
  user_id: "u-ana",
  role_id: null,
  role_name: null,
  address: null,
  ...over,
});

const NAMES: Record<string, string> = {
  "u-ana": "Ana Ortiz",
  "u-ben": "Ben Cho",
};
const nameOf = (userId: string) => NAMES[userId] ?? null;

const rowsOf = (
  over: Partial<Parameters<typeof driveAccessRows>[0]>,
): ReturnType<typeof driveAccessRows> =>
  driveAccessRows({ losing: [], getting: [], no_account: [], ...over }, nameOf);
const losingRow = (over: Partial<Losing>) =>
  rowsOf({ losing: [losing(over)] }).losing[0]!;
const gettingRow = (over: Partial<Getting>) =>
  rowsOf({ getting: [getting(over)] }).getting[0]!;

describe("the line under the switch (#6598)", () => {
  it("says nothing until it is on", () => {
    for (const state of ["off", "review"] as const) {
      const off = access({ state, problem: "make_editor" });
      expect(driveAccessLine(off, nameOf, NOW)).toBeNull();
      expect(driveAccessWarns(off)).toBe(false);
    }
  });

  it("counts the folders while Frapp changes them, once it knows how many", () => {
    const updating = { updating: true, checked_at: null };
    expect(
      driveAccessLine(access({ ...updating, folders_done: 18 }), nameOf, NOW),
    ).toBe("Updating access · 18 of 54 folders");
    expect(
      driveAccessLine(
        access({ ...updating, folders_done: 0, folders_total: 0 }),
        nameOf,
        NOW,
      ),
    ).toBe("Updating access");
  });

  it("says when every folder last matched", () => {
    expect(driveAccessLine(access(), nameOf, NOW)).toBe(
      "Checked today at 9:04 AM",
    );
    expect(
      driveAccessLine(
        access({ checked_at: new Date(2027, 0, 1, 20, 30).toISOString() }),
        nameOf,
        NOW,
      ),
    ).toBe("Checked yesterday at 8:30 PM");
  });

  it("says what stops Frapp before anything else", () => {
    expect(
      driveAccessLine(
        access({
          updating: true,
          problem: "folder",
          problem_folder: "Finance / Dues",
        }),
        nameOf,
        NOW,
      ),
    ).toBe("Google won't let Frapp change Finance / Dues");
  });

  it("names whoever Google won't share with, once it is done with the rest", () => {
    const refused = [
      noAccount({ user_id: "u-ana" }),
      noAccount({ user_id: null, role_id: "r-t", role_name: "Treasurer" }),
      noAccount({ user_id: "u-gone", address: "gone@example.com" }),
    ];
    const line = (over: Partial<DriveAccess>) =>
      driveAccessLine(access(over), nameOf, NOW);
    expect(line({ refused: refused.slice(0, 1) })).toBe(
      "Google won't share with Ana Ortiz",
    );
    expect(line({ refused: refused.slice(1) })).toBe(
      "Google won't share with Treasurer's email, gone@example.com",
    );
    expect(line({ refused })).toBe(
      "Google won't share with Ana Ortiz, Treasurer's email and 1 more",
    );
    expect(line({ refused, updating: true })).toBe(
      "Updating access · 54 of 54 folders",
    );
  });

  it("warns while someone has to do something", () => {
    const warns = (over: Partial<DriveAccess>) =>
      driveAccessWarns(access(over));
    expect(warns({})).toBe(false);
    expect(warns({ problem: "nobody" })).toBe(true);
    expect(warns({ refused: [noAccount()] })).toBe(true);
    expect(warns({ refused: [noAccount()], updating: true })).toBe(false);
  });
});

describe("what stops Frapp", () => {
  it.each([
    ["make_editor", "Make Frapp an Editor of the folder in Google Drive"],
    ["shared_drive", "Connect a folder that isn't in a shared drive"],
    ["no_access", "Frapp can't see it in Google Drive"],
    ["nobody", "No one here has signed in with Google yet"],
    ["waiting", "Waiting for the folder to sync"],
    ["google", "Google Drive isn't answering. Frapp keeps trying."],
    ["folder", "Google won't let Frapp change one folder"],
  ] as const)("says %s in words", (problem, line) => {
    expect(driveAccessProblemLine(problem)).toBe(line);
  });
});

describe("how far along it is", () => {
  it("counts out of every folder, and says nothing before they are counted", () => {
    expect(driveFoldersDone({ folders_done: 0, folders_total: 0 })).toBeNull();
    expect(driveFoldersDone({ folders_done: 0, folders_total: 1 })).toBe(
      "0 of 1 folder",
    );
    expect(driveFoldersDone({ folders_done: 1200, folders_total: 2400 })).toBe(
      "1,200 of 2,400 folders",
    );
  });
});

describe("who loses access", () => {
  it.each<[string, Partial<Losing>, string, string, object]>([
    [
      "anyone with the link",
      { kind: "link", address: null, every_folder: true },
      "Anyone with the link",
      "Every folder",
      { kind: "symbol", symbol: "link" },
    ],
    [
      "a school",
      { kind: "domain", address: "school.example", folders: [folder("Rush")] },
      "Anyone at school.example",
      "Rush",
      { kind: "symbol", symbol: "people" },
    ],
    [
      "a Google group",
      {
        kind: "group",
        address: "exec@groups.example",
        folders: [folder("Rush")],
      },
      "exec@groups.example",
      "Google group · Rush",
      { kind: "symbol", symbol: "people" },
    ],
    [
      "an account that isn't a member's",
      { every_folder: true },
      "kai@example.com",
      "Not a member · Every folder",
      { kind: "symbol", symbol: "email" },
    ],
    [
      "a role's email",
      {
        kind: "role",
        role_id: "r-treasurer",
        role_name: "Treasurer",
        address: "treasurer@example.com",
        folders: [folder("Dues")],
      },
      "treasurer@example.com",
      "Treasurer's email · Dues",
      { kind: "symbol", symbol: "email" },
    ],
    [
      "a member",
      { kind: "member", user_id: "u-ana", folders: [folder("Dues")] },
      "Ana Ortiz",
      "Dues",
      { kind: "face", userId: "u-ana" },
    ],
    [
      "a member whose name isn't here",
      { kind: "member", user_id: "u-new", every_folder: true },
      "kai@example.com",
      "Member · Every folder",
      { kind: "face", userId: "u-new" },
    ],
  ])("names %s", (_who, each, title, line, lead) => {
    expect(losingRow(each)).toMatchObject({
      title,
      line,
      lead,
      value: null,
      folders: null,
    });
  });

  it("names every kind when Google gives no address", () => {
    for (const kind of ["member", "role", "account", "group"] as const) {
      expect(losingRow({ kind, address: null }).title).not.toBe("");
    }
  });

  it("names two folders, and opens a list of more", () => {
    const two = [folder("Dues"), folder("Rush")];
    expect(losingRow({ folders: two })).toMatchObject({
      line: "Not a member · Dues, Rush",
      folders: null,
    });
    const three = [...two, folder("Risk")];
    expect(losingRow({ folders: three })).toMatchObject({
      line: "Not a member · Dues, Rush and 1 more",
      folders: [
        { id: "f-Dues", name: "Dues", can: null },
        { id: "f-Rush", name: "Rush", can: null },
        { id: "f-Risk", name: "Risk", can: null },
      ],
    });
  });

  it("says which folders they can still view, and marks them in the list", () => {
    expect(losingRow({ view_only: [folder("Rush")] })).toMatchObject({
      line: "Not a member · Can only view Rush",
      folders: null,
    });
    const row = losingRow({
      folders: [folder("Dues")],
      view_only: [folder("Rush"), folder("Risk"), folder("Social")],
    });
    expect(row.line).toBe(
      "Not a member · Dues · Can only view Rush, Risk and 1 more",
    );
    expect(row.folders?.map(({ name, can }) => [name, can])).toEqual([
      ["Dues", null],
      ["Rush", "View"],
      ["Risk", "View"],
      ["Social", "View"],
    ]);
  });

  it("keeps rows apart: one member's two accounts, and accounts with no address", () => {
    const member = { kind: "member", user_id: "u-ana" } as const;
    const { losing: rows } = rowsOf({
      losing: [
        losing({ ...member, address: "ana@example.com" }),
        losing({ ...member, address: "ana@school.example" }),
        losing({ address: null }),
        losing({ address: null }),
      ],
    });
    expect(new Set(rows.map(({ key }) => key)).size).toBe(4);
  });
});

describe("who gets access", () => {
  it("names one member and counts several", () => {
    expect(gettingRow({})).toMatchObject({
      key: "r-treasurer",
      lead: { kind: "role", color: "#5B8DEF" },
      title: "Treasurer",
      line: "Ana Ortiz",
      value: "1 folder",
      folders: [{ id: "f-Dues", name: "Dues", can: "Edit" }],
    });
    expect(gettingRow({ user_ids: ["u-ana", "u-ben"] }).line).toBe("2 members");
    // One whose name isn't here is counted.
    expect(gettingRow({ user_ids: ["u-new"] }).line).toBe("1 member");
  });

  it("adds the role's own email, alone when no member gets any", () => {
    const email = "treasurer@example.com";
    expect(gettingRow({ email }).line).toBe("Ana Ortiz, treasurer@example.com");
    expect(gettingRow({ email, user_ids: [] }).line).toBe(email);
  });

  it("says Everyone's folders, and every folder as one", () => {
    expect(
      gettingRow({
        kind: "everyone",
        id: null,
        name: "Everyone",
        color: null,
        every_folder: true,
        folders: [folder("Chapter Drive")],
      }),
    ).toMatchObject({
      key: "everyone",
      value: "Every folder",
      folders: [{ name: "Chapter Drive", can: "View" }],
    });
  });
});

describe("who has no Google account", () => {
  it("names the member or the address, and the role", () => {
    const { noAccount: rows } = rowsOf({
      no_account: [
        noAccount({ role_name: "Treasurer" }),
        noAccount({
          user_id: null,
          role_id: "r-rush",
          role_name: "Rush Chair",
          address: "rush@example.com",
        }),
        noAccount({ user_id: "u-new", address: "new@example.com" }),
        noAccount({ user_id: "u-nameless" }),
      ],
    });
    expect(rows.map(({ title, line }) => [title, line])).toEqual([
      ["Ana Ortiz", "Treasurer"],
      ["rush@example.com", "Rush Chair"],
      ["new@example.com", null],
      ["Member", null],
    ]);
    expect(rows.map(({ lead }) => lead)).toEqual([
      { kind: "face", userId: "u-ana" },
      { kind: "symbol", symbol: "email" },
      { kind: "face", userId: "u-new" },
      { kind: "face", userId: "u-nameless" },
    ]);
  });
});

describe("searching the review", () => {
  const rows = rowsOf({
    losing: [
      losing({
        kind: "member",
        user_id: "u-ana",
        folders: [folder("Dues"), folder("Rush"), folder("Risk")],
      }),
      losing({ address: "kai@example.com", every_folder: true }),
    ],
    getting: [getting({ user_ids: ["u-ben"] })],
    no_account: [noAccount({ user_id: "u-ben" })],
  });
  const found = (query: string) => {
    const left = searchDriveAccessRows(rows, query);
    return [left.losing, left.getting, left.noAccount].map((list) =>
      list.map(({ title }) => title),
    );
  };

  it("finds a name, what the line says, and a folder only the list names", () => {
    expect(found("ort")).toEqual([["Ana Ortiz"], [], []]);
    expect(found("not a member")).toEqual([["kai@example.com"], [], []]);
    expect(found("risk")).toEqual([["Ana Ortiz"], [], []]);
    expect(found("ben")).toEqual([[], ["Treasurer"], ["Ben Cho"]]);
    expect(found("nobody here")).toEqual([[], [], []]);
  });

  it("keeps everything until something is typed", () => {
    expect(searchDriveAccessRows(rows, "  ")).toEqual(rows);
  });

  it("is there for more than twenty people", () => {
    const many = (count: number) =>
      rowsOf({
        losing: Array.from({ length: count }, (_, at) =>
          losing({ address: `kai${at}@example.com` }),
        ),
        no_account: [noAccount()],
      });
    expect(driveAccessSearched(many(19))).toBe(false);
    expect(driveAccessSearched(many(20))).toBe(true);
  });
});
