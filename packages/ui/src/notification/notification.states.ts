import type { NotificationProps } from "./notification.model";

const tint = { fill: "#3a3550", text: "#d9d2f5" };

export const notificationStates: Record<string, NotificationProps["item"]> = {
  unread: {
    title: "Jordan Park in #general",
    around: { before: "", name: "Jordan Park", after: " in #general" },
    body: "Can you bring the canopy tent on Saturday?",
    time: "4:00 PM",
    unread: true,
    person: { name: "Jordan Park", src: null, tint },
    badge: { mark: "@" },
    symbol: null,
    label:
      "Unread, Mentioned you, Jordan Park in #general, Can you bring the canopy tent on Saturday?, 4:00 PM",
  },
  read: {
    title: "Announcement from Sam Lee",
    around: { before: "Announcement from ", name: "Sam Lee", after: "" },
    body: null,
    time: "Monday",
    unread: false,
    person: { name: "Sam Lee", src: null, tint },
    badge: { symbol: "announcement" },
    symbol: null,
    label: "Announcement, Announcement from Sam Lee, Monday",
  },
  "from no one": {
    title: "Your import is done",
    around: null,
    body: null,
    time: null,
    unread: false,
    person: null,
    badge: null,
    symbol: "folder",
    label: "Files, Your import is done",
  },
  "from Frapp": {
    title: "Frapp answered your suggestion",
    around: { before: "", name: "Frapp", after: " answered your suggestion" },
    body: "This is coming to the phone first.",
    time: "October 4",
    unread: true,
    person: null,
    badge: null,
    symbol: null,
    label:
      "Unread, Suggestions, Frapp answered your suggestion, This is coming to the phone first., October 4",
  },
};
