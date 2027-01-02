import type { NotificationDestination } from "@repo/hooks/notification-rows";

type To = NotificationDestination["to"];
type Named<T extends To> = Extract<NotificationDestination, { to: T }>;

/** One of each. A new destination doesn't compile until it is here. */
const EACH: { [T in To]: Named<T>[] } = {
  chat: [
    {
      to: "chat",
      channelId: "c1",
      messageId: "m1",
      threadRootId: null,
      inShell: true,
    },
    {
      to: "chat",
      channelId: "c1",
      messageId: "m2",
      threadRootId: "m1",
      inShell: true,
    },
  ],
  "message-request": [{ to: "message-request", requestId: "q1" }],
  reports: [{ to: "reports" }],
  "school-and-council": [{ to: "school-and-council" }],
  "council-chapters": [{ to: "council-chapters" }],
  suggestion: [{ to: "suggestion", suggestionId: "s1" }],
  event: [{ to: "event", eventId: "e1" }],
  task: [{ to: "task", taskId: "t1" }],
  posting: [{ to: "posting", postingId: "p1" }],
  minutes: [{ to: "minutes", meetingId: "m1", suggested: true }],
  tasks: [{ to: "tasks" }],
  member: [{ to: "member", userId: "u1" }],
  "join-requests": [{ to: "join-requests" }],
  profile: [
    { to: "profile", door: "points" },
    { to: "profile", door: "study" },
  ],
  "service-review": [{ to: "service-review" }],
  "card-channel": [{ to: "card-channel" }],
  billing: [{ to: "billing" }],
  role: [{ to: "role", roleId: "r1" }],
  "bid-vote": [{ to: "bid-vote", voteId: "v1" }],
  prospect: [{ to: "prospect", candidateId: "p1" }],
  bounties: [{ to: "bounties" }],
  place: [
    { to: "place", place: "chat" },
    { to: "place", place: "messages" },
    { to: "place", place: "directory" },
    { to: "place", place: "calendar" },
    { to: "place", place: "profile" },
    { to: "place", place: "recruitment" },
  ],
};

/** Everything a row of Notifications can open. */
export const DESTINATIONS: NotificationDestination[] =
  Object.values(EACH).flat();

/**
 * Every payload the API pushes, by what it is about: the values of `target: {`
 * across `apps/api/src`.
 */
export const PUSHES: [string, unknown][] = [
  ["a channel", { target: { screen: "chat", channelId: "c-1" } }],
  [
    "a message",
    { target: { screen: "chat", channelId: "c-1" }, messageId: "m-1" },
  ],
  [
    "a thread reply",
    { target: { screen: "chat", channelId: "c-1", threadRootId: "r-1" } },
  ],
  [
    "a request from another chapter",
    { target: { screen: "chat", requestId: "q-1" } },
  ],
  ["an event", { target: { screen: "events", eventId: "e-1" } }],
  ["events", { target: { screen: "events" } }],
  [
    "minutes posted",
    { target: { screen: "events", eventId: "e-1", meetingId: "m-1" } },
  ],
  ["minutes with no event", { target: { screen: "events", meetingId: "m-1" } }],
  ["a task", { target: { screen: "tasks", taskId: "t-1" } }],
  [
    "a task to review",
    { target: { screen: "tasks", taskId: "t-1", view: "review" } },
  ],
  [
    "a request for time",
    { target: { screen: "tasks", taskId: "t-1", view: "extension" } },
  ],
  ["tasks", { target: { screen: "tasks" } }],
  ["a task up for grabs", { target: { screen: "tasks", openTaskId: "p-1" } }],
  ["points", { target: { screen: "points" } }],
  ["billing", { target: { screen: "billing" } }],
  ["a role with an email", { target: { screen: "roles", roleId: "r-1" } }],
  ["service hours", { target: { screen: "service" } }],
  ["study hours owed", { target: { screen: "service", view: "study" } }],
  ["members", { target: { screen: "members" } }],
  ["a new member", { target: { screen: "members" }, memberUserId: "u-1" }],
  [
    "an ask to join a council",
    { target: { screen: "members", view: "invited" } },
  ],
  ["suggestions", { target: { screen: "ai_suggestions" } }],
  [
    "a member's suggestion",
    { target: { screen: "suggestions", suggestionId: "s-1" } },
  ],
  [
    "suggestions from minutes",
    {
      target: {
        screen: "ai_suggestions",
        sourceType: "meeting",
        sourceId: "m-1",
      },
    },
  ],
  ["the weekly recap", { target: { screen: "activity" } }],
  [
    "hours to approve",
    { target: { screen: "activity", view: "hours", entryId: "h-1" } },
  ],
  ["a prospect", { target: { screen: "rush", candidateId: "cand-1" } }],
  ["a bounty claim", { target: { screen: "rush", view: "bounties" } }],
  ["a vote on bids", { target: { screen: "bid_vote", voteId: "v-1" } }],
  ["a chat report", { target: { screen: "chat_reports" } }],
  ["a council's invite", { target: { screen: "council_link" } }],
  ["a chapter's request", { target: { screen: "council_chapters" } }],
  ["stopped sign-up cards", { target: { screen: "rush_settings" } }],
  ["one this build doesn't know", { target: { screen: "nope" } }],
  ["no target", {}],
];
