import { describe, expect, it } from "vitest";
import { COMPOSER_WORDS } from "@repo/validation";
import {
  FORWARD_REFUSED_BODY,
  FORWARD_UNAVAILABLE_BODY,
  filterForwardDestinations,
  forwardDestinations,
  forwardFailure,
  tellPeopleOf,
  tellRecipientOf,
} from "./forward-destinations";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const ALICE = "22222222-2222-4222-8222-222222222222";
const BOB = "33333333-3333-4333-8333-333333333333";
const NAMES = { [ALICE]: "Alice Chen", [BOB]: "Bob Ortiz" };

describe("forwardDestinations", () => {
  const channels = [
    {
      id: "c-random",
      name: "random",
      type: "PUBLIC",
      can_post: true,
      member_ids: [],
    },
    {
      id: "c-announce",
      name: "announcements",
      type: "PUBLIC",
      can_post: false,
      member_ids: [],
    },
    { id: "c-general", name: "general", type: "PUBLIC", member_ids: [] },
    {
      id: "c-audit",
      name: "chapter-audit",
      type: "PUBLIC",
      is_audit_log: true,
      member_ids: [],
    },
    {
      id: "dm-bob",
      name: `dm-${VIEWER}-${BOB}`,
      type: "DM",
      member_ids: [VIEWER, BOB],
    },
    {
      id: "dm-alice",
      name: `dm-${VIEWER}-${ALICE}`,
      type: "DM",
      member_ids: [VIEWER, ALICE],
      can_post: true,
    },
    {
      id: "dm-hidden",
      name: `dm-${VIEWER}-x`,
      type: "DM",
      member_ids: [VIEWER, "x"],
      hidden: true,
    },
  ];

  it("offers channels A to Z, then people by name, leaving out what the viewer can't post in", () => {
    expect(forwardDestinations(channels, VIEWER, NAMES)).toEqual([
      { id: "c-general", label: "#general", direct: false },
      { id: "c-random", label: "#random", direct: false },
      { id: "dm-alice", label: "Alice Chen", direct: true, faceId: ALICE },
      { id: "dm-bob", label: "Bob Ortiz", direct: true, faceId: BOB },
    ]);
  });

  it("finds a channel with or without its #, and a person by part of their name", () => {
    const rows = forwardDestinations(channels, VIEWER, NAMES);
    const ids = (query: string) =>
      filterForwardDestinations(rows, query).map((row) => row.id);
    expect(ids("gen")).toEqual(["c-general"]);
    expect(ids("#GEN")).toEqual(["c-general"]);
    expect(ids("ortiz")).toEqual(["dm-bob"]);
    expect(ids("  ")).toHaveLength(4);
    expect(ids("zzz")).toEqual([]);
  });

  it("offers every member but the viewer in place of one-to-one conversations, for To tell (#7531)", () => {
    const CARA = "44444444-4444-4444-8444-444444444444";
    expect(
      forwardDestinations(channels, VIEWER, NAMES, [
        { id: VIEWER, name: "Me" },
        { id: CARA, name: "Cara Diaz" },
        { id: ALICE, name: "Alice Chen" },
      ]),
    ).toEqual([
      { id: "c-general", label: "#general", direct: false },
      { id: "c-random", label: "#random", direct: false },
      {
        id: ALICE,
        label: "Alice Chen",
        direct: true,
        faceId: ALICE,
        userId: ALICE,
      },
      {
        id: CARA,
        label: "Cara Diaz",
        direct: true,
        faceId: CARA,
        userId: CARA,
      },
    ]);
  });
});

describe("forwardFailure", () => {
  it.each([
    [403, FORWARD_UNAVAILABLE_BODY],
    [404, FORWARD_UNAVAILABLE_BODY],
    [400, FORWARD_REFUSED_BODY],
  ])("says a %s can't be tried again", (statusCode, line) => {
    expect(forwardFailure({ statusCode })).toEqual({ line, retry: false });
  });

  it.each([
    ["a 5xx", { statusCode: 503 }],
    ["the throttler's 429", { statusCode: 429, message: "Too Many Requests" }],
    ["a dropped connection", new TypeError("Network request failed")],
  ])("says what went wrong after %s, and offers it again", (_, error) => {
    const { line, retry } = forwardFailure(error);
    expect(line).toMatch(new RegExp(`^${COMPOSER_WORDS.forwardFailed}\\. .+`));
    expect(retry).toBe(true);
  });
});

describe("a draft's To tell picker (#7531)", () => {
  const choices = [
    { kind: "role", id: "r1", name: "Officers" },
    { kind: "person", id: VIEWER, name: "Viewer Self" },
    { kind: "person", id: ALICE, name: "Alice Chen" },
  ];

  it("offers every member but the viewer, and nobody until the viewer is known", () => {
    expect(tellPeopleOf(choices, VIEWER)).toEqual([
      { id: ALICE, name: "Alice Chen" },
    ]);
    expect(tellPeopleOf(choices, null)).toBeNull();
  });

  it("sends to the member picked, or to the conversation", () => {
    expect(
      tellRecipientOf({
        id: ALICE,
        label: "Alice Chen",
        direct: true,
        userId: ALICE,
      }),
    ).toEqual({ userId: ALICE });
    expect(
      tellRecipientOf({ id: "c-random", label: "#random", direct: false }),
    ).toEqual({ channelId: "c-random" });
  });
});
