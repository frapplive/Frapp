import type { ChatOffer } from "./chat-offer.model";

type Part = "row" | "words" | "name" | "note";
export const chatOfferStates: Record<
  string,
  { offers: Omit<ChatOffer, "end">[]; draws: Part[] }
> = {
  "one role": {
    offers: [{ id: "a", name: "Intramurals" }],
    draws: ["row", "words", "name"],
  },
  "several, one no longer offered": {
    offers: [
      { id: "a", name: "Intramurals" },
      { id: "b", name: "Game night regulars" },
      { id: "c", name: "Ski trip", note: "No longer open to join" },
    ],
    draws: [
      ...(["row", "words", "name"] as const),
      ...(["row", "words", "name"] as const),
      ...(["row", "words", "name", "note"] as const),
    ],
  },
};
