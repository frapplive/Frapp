import { describe, expect, it } from "vitest";
import {
  NICKNAME_COPY,
  NICKNAME_MAX_LENGTH,
  nicknameLine,
  nicknameProblem,
  offeredNickname,
  sameName,
  shownName,
  tidyNickname,
  withNicknameAliases,
} from "./nickname";
import {
  matchMentionCandidate,
  mentionSuggestions,
  resolveMentionTargets,
} from "./mentions";

describe("nicknames (#8231)", () => {
  it("takes any one line up to the limit, an empty one clearing it", () => {
    expect(nicknameProblem("Big Mike")).toBeNull();
    expect(nicknameProblem("jreyes2027")).toBeNull();
    expect(nicknameProblem("")).toBeNull();
    expect(nicknameProblem("x".repeat(NICKNAME_MAX_LENGTH))).toBeNull();
    expect(nicknameProblem("x".repeat(NICKNAME_MAX_LENGTH + 1))).toBe(
      "too-long",
    );
  });

  it("refuses links and line breaks", () => {
    expect(nicknameProblem("https://x.y")).toBe("link");
    expect(nicknameProblem("www.example")).toBe("link");
    expect(nicknameProblem("example.com")).toBe("link");
    expect(nicknameProblem("Big\nMike")).toBe("line-break");
    expect(nicknameLine("link")).toBe(NICKNAME_COPY.link);
    expect(nicknameLine(null)).toBeNull();
  });

  it("tidies spaces as names are tidied", () => {
    expect(tidyNickname("  Big   Mike ")).toBe("Big Mike");
  });

  it("shows the nickname when there is one, else the real name", () => {
    expect(shownName("Jordan Reyes", "JR")).toBe("JR");
    expect(shownName("Jordan Reyes", null)).toBe("Jordan Reyes");
    expect(shownName("Jordan Reyes", "  ")).toBe("Jordan Reyes");
  });

  it("offers an old chosen name once a different real name is typed", () => {
    const me = { display_name: "jreyes2027", email: "j@x.edu" };
    expect(offeredNickname(me, { first: "Jordan", last: "Reyes" })).toBe(
      "jreyes2027",
    );
    // Typed the same name: nothing to keep.
    expect(
      offeredNickname(
        { display_name: "Jordan Reyes" },
        { first: "Jordan", last: "Reyes" },
      ),
    ).toBeNull();
  });

  it("offers no part or reordering of the real name", () => {
    const typed = { first: "Jordan", last: "Reyes" };
    for (const old of ["Jordan", "reyes", "Reyes, Jordan", "jordan-reyes"]) {
      expect(offeredNickname({ display_name: old }, typed)).toBeNull();
    }
    expect(offeredNickname({ display_name: "J-Rey" }, typed)).toBe("J-Rey");
    // An older form of the name, kept after a last-name change, isn't one.
    expect(
      offeredNickname(
        { display_name: "Jordan Reyes" },
        { first: "Jordan", last: "O'Neil-Reyes" },
      ),
    ).toBeNull();
  });

  it("never offers the sign-in stand-in or a name the rule refuses", () => {
    const typed = { first: "Jordan", last: "Reyes" };
    expect(offeredNickname({ display_name: "Member" }, typed)).toBeNull();
    expect(
      offeredNickname({ display_name: "jordan", email: "jordan@x.edu" }, typed),
    ).toBeNull();
    expect(
      offeredNickname({ display_name: "see example.com" }, typed),
    ).toBeNull();
  });
});

describe("withNicknameAliases", () => {
  const roster = [
    { user_id: "u1", display_name: "Jordan Reyes" },
    { user_id: "u2", display_name: "Sam Ortiz" },
  ];

  it("adds one alias per member whose nickname differs from their name", () => {
    expect(
      withNicknameAliases(
        roster,
        new Map([
          ["u1", "J-Rey"],
          ["u2", "sam ortiz"],
        ]),
      ),
    ).toEqual([
      ...roster,
      { user_id: "u1", display_name: "J-Rey", alias: true },
    ]);
  });

  it("lets a mention name the member by either name", () => {
    const named = withNicknameAliases(roster, new Map([["u1", "Jordo"]]));
    expect(matchMentionCandidate(named, "Jordo")?.user_id).toBe("u1");
    // Both of Jordan's names start "Jor": one member, not a tie.
    expect(matchMentionCandidate(named, "Jor")?.user_id).toBe("u1");
  });

  it("never takes a mention from the member whose name it copies", () => {
    const three = [...roster, { user_id: "u3", display_name: "Chris Lee" }];
    // Sam goes by Jordan: `@Jordan` is still Jordan Reyes.
    const jordan = withNicknameAliases(three, new Map([["u2", "Jordan"]]));
    expect(matchMentionCandidate(jordan, "Jordan")?.user_id).toBe("u1");
    // Sam goes by Chris Lee: `@Chris Lee` is still Chris, not a tie.
    const chris = withNicknameAliases(three, new Map([["u2", "Chris Lee"]]));
    expect(matchMentionCandidate(chris, "Chris Lee")?.user_id).toBe("u3");
    // A tie between real names stays a tie, never handed to a nickname.
    const twins = withNicknameAliases(
      [...three, { user_id: "u4", display_name: "Chris Park" }],
      new Map([["u2", "Chris"]]),
    );
    expect(matchMentionCandidate(twins, "Chris")).toBeNull();
  });

  it("never makes a role's name reach nobody", () => {
    const named = withNicknameAliases(roster, new Map([["u2", "Exec"]]));
    const exec = {
      role_id: "r1",
      name: "Exec",
      member_ids: ["u1"],
      mentionable: true,
    };
    expect(
      resolveMentionTargets("@Exec meeting at 7", named, [exec]).mentions,
    ).toEqual(["u1"]);
  });

  it("is found in the picker by either name", () => {
    const shown = [
      { user_id: "u1", display_name: "J-Rey", real_name: "Jordan Reyes" },
    ];
    expect(
      mentionSuggestions(shown, "Jord").map((s) => s.member.user_id),
    ).toEqual(["u1"]);
    expect(mentionSuggestions(shown, "J-R")).toHaveLength(1);
  });
});

describe("sameName", () => {
  it("reads case, spacing and punctuation as the same name", () => {
    expect(sameName("Chris Lee", "chris-lee")).toBe(true);
    expect(sameName("Chris Lee", "Chris")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });
});
