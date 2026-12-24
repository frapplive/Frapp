import { describe, expect, it } from "vitest";
import { COMPOSER_CARD_WORDS, EVENT_INVITE_WORDS } from "@repo/validation";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  eventInviteSheet,
  eventReachNotice,
  sharedEventIdOf,
  waitingCardWarn,
  type EventChannelReach,
} from "./use-event-reach";

const NAMES: Record<string, string> = {
  u2: "Zach Hill",
  u3: "Ana Ruiz",
  u4: "Ben Cho",
};
const nameOf = (id: string) => NAMES[id] ?? "A member";
const reach = (over: Partial<EventChannelReach>): EventChannelReach => ({
  members: 2,
  left_out: [],
  can_invite: false,
  can_require: false,
  ...over,
});

describe("eventReachNotice (#8279)", () => {
  it("says nothing while it is read, or when everyone here is invited", () => {
    expect(eventReachNotice(undefined, nameOf)).toBeNull();
    expect(eventReachNotice(reach({}), nameOf)).toBeNull();
  });

  it("names one person, with Invite only for a sender who may add them", () => {
    expect(
      eventReachNotice(reach({ left_out: ["u2"], can_invite: true }), nameOf),
    ).toEqual({
      line: COMPOSER_CARD_WORDS.personNotInvited("Zach Hill"),
      action: "invite",
    });
    expect(eventReachNotice(reach({ left_out: ["u2"] }), nameOf)?.action).toBe(
      null,
    );
  });

  it("counts several against everyone here, with See who", () => {
    expect(
      eventReachNotice(
        reach({ members: 31, left_out: ["u2", "u3", "u4"] }),
        nameOf,
      ),
    ).toEqual({
      line: COMPOSER_CARD_WORDS.someNotInvited(3, 31),
      action: "seeWho",
    });
  });
});

describe("eventInviteSheet (#8279)", () => {
  it("asks to invite one person by name, offering Required only where the sender may", () => {
    const sheet = eventInviteSheet(
      reach({ left_out: ["u2"], can_invite: true }),
      "Work Week Day 1",
      nameOf,
    );
    expect(sheet).toMatchObject({
      who: "Zach Hill",
      title: "Invite Zach Hill to Work Week Day 1?",
      shortTitle: "Invite Zach Hill?",
      commit: "Invite Zach Hill",
      names: null,
      line: null,
      canRequire: false,
      userIds: ["u2"],
    });
    expect(
      eventInviteSheet(
        reach({ left_out: ["u2"], can_invite: true, can_require: true }),
        "Work Week Day 1",
        nameOf,
      ).canRequire,
    ).toBe(true);
  });

  it("lists several by name and invites them all", () => {
    const sheet = eventInviteSheet(
      reach({ left_out: ["u2", "u3", "u4"], can_invite: true }),
      "Work Week Day 1",
      nameOf,
    );
    expect(sheet.title).toBe("Invite 3 people to Work Week Day 1?");
    expect(sheet.names).toBe(
      EVENT_INVITE_WORDS.names("Zach Hill, Ana Ruiz and Ben Cho"),
    );
    expect(sheet.commit).toBe("Invite 3 people");
  });

  it("only says who will see it as private to a sender who can't invite", () => {
    const sheet = eventInviteSheet(
      reach({ left_out: ["u2", "u3"] }),
      "Work Week Day 1",
      nameOf,
    );
    expect(sheet).toMatchObject({
      title: EVENT_INVITE_WORDS.seeOnlyTitle(2),
      shortTitle: EVENT_INVITE_WORDS.seeOnlyTitle(2),
      line: EVENT_INVITE_WORDS.seeOnlyLine,
      commit: null,
      canRequire: false,
    });
  });
});

describe("waitingCardWarn (#8279)", () => {
  // Only the card's `send` is read here.
  const made = (input: Record<string, unknown>) =>
    ({ send: { via: "event", input } }) as unknown as ComposerCard;
  const shared = {
    send: { via: "shareEvent", eventId: "e1" },
  } as unknown as ComposerCard;
  const onInvite = () => undefined;

  it("puts the event's notice first, with its button", () => {
    const warn = waitingCardWarn({
      card: shared,
      event: { line: "Zach isn't invited", action: "invite" },
      document: { members: 30, cant_open: 2 },
      onInvite,
    });
    expect(warn).toEqual({
      line: "Zach isn't invited",
      action: { label: COMPOSER_CARD_WORDS.invite, onPress: onInvite },
    });
  });

  it("warns that an event made here and leaving people out goes as private", () => {
    expect(
      waitingCardWarn({
        card: made({ others_invited: false }),
        event: null,
        document: undefined,
        onInvite,
      }),
    ).toEqual({ line: COMPOSER_CARD_WORDS.madeNotInvited });
    expect(
      waitingCardWarn({
        card: made({ others_invited: true }),
        event: null,
        document: undefined,
        onInvite,
      }),
    ).toBeNull();
  });

  it("falls back to a document's count, and to nothing", () => {
    expect(
      waitingCardWarn({
        card: null,
        event: null,
        document: { members: 30, cant_open: 2 },
        onInvite,
      }),
    ).toEqual({ line: COMPOSER_CARD_WORDS.cantOpen(2, 30) });
    expect(
      waitingCardWarn({
        card: null,
        event: null,
        document: { members: 30, cant_open: 0 },
        onInvite,
      }),
    ).toBeNull();
  });

  it("reads the shared event's id only from a shared event", () => {
    expect(sharedEventIdOf(shared)).toBe("e1");
    expect(sharedEventIdOf(made({}))).toBeNull();
    expect(sharedEventIdOf(null)).toBeNull();
  });
});
