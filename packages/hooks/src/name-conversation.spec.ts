import { describe, expect, it } from "vitest";
import { CONVERSATION_MENU_WORDS, unnamedGroupDmName } from "@repo/validation";
import {
  GROUP_CONVERSATION_NAME_MAX,
  groupHasOwnName,
  groupNameCheck,
  groupNameDraft,
  nameGroupConversationFailure,
} from "./name-conversation";

/** "Name the conversation" on a group (#7220; `PUT /v1/channels/{id}/name`). */
describe("naming a group conversation", () => {
  const unnamed = unnamedGroupDmName();

  it("opens empty for a group named for its people, and on the name otherwise", () => {
    expect(groupNameDraft(unnamed)).toBe("");
    expect(groupHasOwnName(unnamed)).toBe(false);
    expect(groupNameDraft("Rush leads")).toBe("Rush leads");
    expect(groupHasOwnName("Rush leads")).toBe(true);
  });

  it("greys Save until there is a new name", () => {
    expect(groupNameCheck("", unnamed).unmet).toBe(
      CONVERSATION_MENU_WORDS.nameNeeded,
    );
    expect(groupNameCheck("   ", unnamed).unmet).toBe(
      CONVERSATION_MENU_WORDS.nameNeeded,
    );
    expect(groupNameCheck(" Rush leads ", "Rush leads").unmet).toBe(
      CONVERSATION_MENU_WORDS.nameNeeded,
    );
    expect(groupNameCheck("Formal crew", "Rush leads")).toEqual({
      unmet: null,
      problem: null,
    });
  });

  it("says what is wrong with a name too long or one the server keeps", () => {
    const long = groupNameCheck(
      "x".repeat(GROUP_CONVERSATION_NAME_MAX + 1),
      unnamed,
    );
    expect(long.problem).toBe(CONVERSATION_MENU_WORDS.nameTooLong);
    expect(long.unmet).toBe(CONVERSATION_MENU_WORDS.nameTooLong);
    expect(
      groupNameCheck("x".repeat(GROUP_CONVERSATION_NAME_MAX), unnamed).unmet,
    ).toBeNull();
    expect(groupNameCheck("group-dm-123", unnamed).problem).toBe(
      CONVERSATION_MENU_WORDS.nameReserved,
    );
  });

  it("words each refusal as a sentence", () => {
    expect(nameGroupConversationFailure({ statusCode: 403 }, "Crew")).toBe(
      CONVERSATION_MENU_WORDS.nameLeft,
    );
    expect(nameGroupConversationFailure({ statusCode: 400 }, "Crew")).toBe(
      CONVERSATION_MENU_WORDS.nameArchived,
    );
    expect(nameGroupConversationFailure({ statusCode: 400 }, null)).toBe(
      CONVERSATION_MENU_WORDS.nameArchived,
    );
    expect(
      nameGroupConversationFailure({ statusCode: 400 }, "group-dm-9"),
    ).toBe(CONVERSATION_MENU_WORDS.nameReserved);
    // Between chapters.
    expect(nameGroupConversationFailure({ statusCode: 404 }, "Crew")).toBe(
      CONVERSATION_MENU_WORDS.nameLeft,
    );
    const refused = (code: string, message: string) =>
      nameGroupConversationFailure({ statusCode: 403, code, message }, "Crew");
    expect(refused("chat.shared_closed", "You can't write here now.")).toBe(
      CONVERSATION_MENU_WORDS.nameArchived,
    );
    expect(refused("chat.shared_stopped", "Stopped for a week.")).toBe(
      "Stopped for a week.",
    );
    const other = nameGroupConversationFailure({ statusCode: 500 }, "Crew");
    expect(other).not.toMatch(/500|Internal/);
    expect(other.length).toBeGreaterThan(0);
  });
});
