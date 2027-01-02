import { person } from "@repo/theme/paper";
import { faceTint } from "@repo/theme/tokens";
import { BASE_ROLE_SYSTEM_KEYS } from "@repo/validation";
import { describe, expect, it } from "vitest";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import {
  memberCardRoles,
  memberCardStatus,
  nameCardColour,
  nameCardLine,
  ownCardChips,
  ownCardRoles,
  ownCardStatus,
} from "./name-card";
import { memberAvatarPaintBySlot } from "./member-avatar-color";
import { OWN_PROFILE_WORDS } from "./own-profile";

describe("nameCardColour", () => {
  it("is the color behind their letters, for anyone", () => {
    const letters = memberAvatarPaintBySlot(faceTint);
    const colours = Object.keys(person);
    for (let n = 0; n < 40; n += 1) {
      const id = `c0ffee00-0000-4000-8000-${String(n).padStart(12, "0")}`;
      const slot = faceTint.findIndex(
        ({ text }) => text === letters(id, null).text,
      );
      expect(nameCardColour(id)).toBe(colours[slot]);
    }
  });

  it("is the same color however their id is cased", () => {
    const id = "C0FFEE00-0000-4000-8000-1000000000AB";
    expect(nameCardColour(id)).toBe(nameCardColour(id.toLowerCase()));
  });
});

describe("nameCardLine", () => {
  it("says what they study, or go by, and when they graduate", () => {
    expect(nameCardLine({ major: "Economics", year: 2028 })).toBe(
      "Economics, 2028",
    );
    expect(
      nameCardLine({ nickname: "Dev", major: "Economics", year: 2028 }),
    ).toBe("Goes by Dev, 2028");
    expect(
      nameCardLine({ isAlumni: true, major: "Economics", year: 2022 }),
    ).toBe("Alumni, 2022");
  });

  it("says a year alone whole, and nothing with nothing to say", () => {
    expect(nameCardLine({ major: " ", year: 2028 })).toBe("Class of 2028");
    expect(nameCardLine({ major: "Economics" })).toBe("Economics");
    expect(nameCardLine({})).toBeNull();
  });
});

describe("memberCardStatus", () => {
  const status = (over: Partial<Parameters<typeof memberCardStatus>[0]>) =>
    memberCardStatus({ timedOut: null, status: null, line: null, ...over });

  it("puts a running timeout before anything they say", () => {
    expect(
      status({
        timedOut: "Timed out, 42 minutes left",
        status: "online",
        line: "At practice",
      }),
    ).toEqual({ word: "Timed out, 42 minutes left", tone: "bad" });
  });

  it("says their own line, else how they are, with the dot either way", () => {
    expect(status({ status: "idle", line: "At practice" })).toEqual({
      word: "At practice",
      tone: "warn",
    });
    expect(status({ status: "offline" })).toEqual({
      word: "Offline",
      tone: "faint",
    });
  });

  it("says nothing until presence is known", () => {
    expect(status({})).toBeNull();
  });
});

const roles = (count: number) =>
  Array.from({ length: count }, (_, at) => ({
    id: `r${at}`,
    name: `Role ${at}`,
    color: null,
  }));

describe("an alumnus's status", () => {
  it("says nothing while they aren't here", () => {
    const status = (over: object) =>
      memberCardStatus({
        timedOut: null,
        status: "offline",
        line: null,
        isAlumni: true,
        ...over,
      });
    expect(status({})).toBeNull();
    expect(status({ status: "online" })?.word).toBe("Online");
    expect(status({ line: "In Denver" })?.word).toBe("In Denver");
  });
});

describe("memberCardRoles", () => {
  const chips = (over: Partial<Parameters<typeof memberCardRoles>[0]>) =>
    memberCardRoles({
      held: roles(6),
      open: false,
      missingBase: false,
      canAdd: false,
      ...over,
    });

  it("folds a long list, and opens it in place", () => {
    expect(chips({}).roles).toHaveLength(3);
    expect(chips({}).more).toEqual({ label: "3 more", does: "open" });
    expect(chips({ open: true }).roles).toHaveLength(6);
    expect(chips({ open: true }).more?.does).toBe("fold");
  });

  it("leads with a missing base role, and offers one where it can be given", () => {
    const missing = chips({ missingBase: true, canAdd: true });
    expect(missing.roles[0]?.name).toBe(WORDS.noBaseRoleYet);
    // Every role they do hold is still there, since Add role has the last chip.
    expect(missing.roles).toHaveLength(7);
    expect(missing.more).toEqual({ label: WORDS.addRole, does: "add" });
    expect(chips({ missingBase: true }).more?.does).toBe("open");
  });
});

describe("ownCardRoles", () => {
  it("leaves out Actives and Alumni, which say nothing here, and keeps New Member", () => {
    const base = (system_key: string) => ({
      id: system_key,
      name: system_key,
      color: null,
      system_key,
    });
    const held = BASE_ROLE_SYSTEM_KEYS.map(base);
    const shown = [expect.objectContaining({ id: "NEW_MEMBER" })];
    expect(ownCardRoles(held, false).roles).toEqual(shown);
    expect(
      memberCardRoles({ held, open: false, missingBase: false, canAdd: false })
        .roles,
    ).toEqual(shown);
    expect(ownCardRoles([base("ALUMNI")], true).more).toBe(
      OWN_PROFILE_WORDS.addRole,
    );
  });

  it("opens your whole list only when there is more in it", () => {
    expect(ownCardRoles(roles(2), false)).toMatchObject({
      more: null,
      opens: false,
    });
    expect(ownCardRoles(roles(2), true).opens).toBe(true);
    expect(ownCardRoles(roles(6), false)).toMatchObject({
      more: "3 more",
      opens: true,
    });
  });

  it("offers a role to an officer who holds none", () => {
    expect(ownCardRoles([], true).more).toBe(OWN_PROFILE_WORDS.addRole);
    expect(ownCardRoles([], false).more).toBeNull();
  });
});

describe("ownCardChips", () => {
  it("shows the rest in place, and folds them in again", () => {
    const folded = ownCardChips({ held: roles(6), open: false, canAdd: false });
    expect(folded.roles).toHaveLength(3);
    expect(folded.more).toMatchObject({ label: "3 more", does: "open" });
    const open = ownCardChips({ held: roles(6), open: true, canAdd: false });
    expect(open.roles).toHaveLength(6);
    expect(open.more?.does).toBe("fold");
  });

  it("ends on Add role for an officer, once every role shows", () => {
    const more = (held: number, open: boolean) =>
      ownCardChips({ held: roles(held), open, canAdd: true }).more?.does;
    expect(more(0, false)).toBe("add");
    expect(more(2, false)).toBe("add");
    expect(more(6, false)).toBe("open");
    expect(more(6, true)).toBe("add");
  });
});

describe("ownCardStatus", () => {
  it("says when it ends, after what it says", () => {
    expect(
      ownCardStatus({
        status: "dnd",
        line: "In class",
        until: "Until 3:45 PM",
      }),
    ).toEqual({ word: "In class · Until 3:45 PM", tone: "bad" });
    expect(ownCardStatus({ status: null, line: "", until: null })).toBeNull();
  });
});
