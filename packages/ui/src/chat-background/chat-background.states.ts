import type { DrawnChatBackground } from "@repo/chat-core/chat-backgrounds";

const letters = "ΑΒ";

/** Every background a chapter can pick, and Holiday on Hanukkah's dates. */
export const chatBackgroundStates: Record<string, DrawnChatBackground> = {
  "Gold glow": { kind: "paint", key: "gold-glow", letters },
  Midnight: { kind: "paint", key: "midnight", letters },
  "Game day": { kind: "paint", key: "game-day", letters },
  Letters: { kind: "paint", key: "letters", letters },
  "Letters before the chapter has loaded": {
    kind: "paint",
    key: "letters",
    letters: "",
  },
  "Holiday, and its snow": { kind: "paint", key: "holiday", letters },
  "Holiday on Hanukkah's dates": { kind: "paint", key: "hanukkah", letters },
};

/** A chapter's own photo, at whatever address it is kept. */
export const photoBackground = (url: string): DrawnChatBackground => ({
  kind: "photo",
  url,
});
