import type { NoticeStripProps } from "./notice-strip.model";

const dismiss = { label: "Dismiss the notice", onPress: () => {} };

export const noticeStripStates: Record<
  string,
  Omit<NoticeStripProps, "asks">
> = {
  "a bar": {
    label: "Viewing as Actives",
    symbol: "viewAs",
    title: "Viewing as Actives",
    line: "Changes are off until you exit",
  },
  "a line": {
    label: "Get the desktop app",
    symbol: "web",
    line: "Get Frapp for Mac",
    dismiss,
  },
  "waiting on someone": {
    label: "Review",
    symbol: "waiting",
    tone: "warn",
    title: "Your council is pending approval.",
    line: "This usually takes a day.",
  },
  settled: {
    label: "Review",
    symbol: "done",
    tone: "ok",
    title: "Your council is approved",
    line: null,
  },
  "a card": {
    label: "Notifications are off",
    symbol: "notificationsOff",
    title: "Notifications are off",
    line: "Mentions, messages and new events don’t reach this phone.",
    dismiss,
    card: true,
  },
  "a card that waits on someone": {
    label: "Council approval",
    symbol: "waiting",
    tone: "warn",
    title: "We couldn’t confirm your council.",
    line: "Send us your council’s page on the school’s site.",
    card: true,
  },
};
