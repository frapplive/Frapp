import { describe, expect, it } from "vitest";
import {
  NICKNAME_COPY,
  NICKNAME_MAX_LENGTH,
  nicknameLine,
  nicknameProblem,
  offeredNickname,
  shownName,
  tidyNickname,
  withNicknameAliases,
} from "./nickname";
import { matchMentionCandidate } from "./mentions";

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
    ).toEqual([...roster, { user_id: "u1", display_name: "J-Rey" }]);
  });

  it("lets a mention name the member by either name", () => {
    const named = withNicknameAliases(roster, new Map([["u1", "Jordo"]]));
    expect(matchMentionCandidate(named, "Jordo")?.user_id).toBe("u1");
    // Both of Jordan's names start "Jor": one member, not a tie.
    expect(matchMentionCandidate(named, "Jor")?.user_id).toBe("u1");
  });
});
