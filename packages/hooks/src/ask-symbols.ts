import type { SymbolName } from "@repo/theme/symbols";
import type {
  AskSource,
  AskSourceKind,
  AskStepKind,
  AskSuggestion,
  AskSuggestionKind,
} from "@repo/validation";
import type { AskCardDetail } from "./ask-card-face";

/**
 * The signs Frapp Intelligence is drawn with, by name, for web and the phone:
 * each app draws the name its own way (`frapp/ui/symbol.tsx`).
 */

/** One per kind of thing Frapp reads while it thinks. */
export const ASK_STEP_SYMBOLS: Record<AskStepKind, SymbolName> = {
  chat: "chat",
  channels: "channel",
  records: "search",
  document: "document",
  minutes: "minutes",
  events: "calendar",
  attendance: "attendance",
  people: "people",
  tasks: "task",
  points: "points",
  dues: "billing",
  hours: "hours",
  backwork: "study",
  help: "help",
  other: "more",
};

const SOURCE_SYMBOLS: Record<AskSourceKind, SymbolName> = {
  document: "document",
  minutes: "minutes",
  chat: "chat",
  roster: "people",
  events: "calendar",
  points: "points",
  dues: "billing",
  tasks: "task",
  backwork: "study",
  help: "help",
};

const SUGGESTION_SYMBOLS: Record<AskSuggestionKind, SymbolName> = {
  event: "calendar",
  tasks: "task",
  dues: "billing",
  minutes: "minutes",
  points: "points",
  request: "plus",
};

/** The server may name a kind this build doesn't know. */
const byKind = (
  symbols: Partial<Record<string, SymbolName>>,
  kind: string,
  other: SymbolName,
): SymbolName => symbols[kind] ?? other;

/** What a source is. */
export const askSourceSymbol = ({ kind }: Pick<AskSource, "kind">) =>
  byKind(SOURCE_SYMBOLS, kind, "document");

/** What a question someone could ask is about. */
export const askSuggestionSymbol = ({ kind }: Pick<AskSuggestion, "kind">) =>
  byKind(SUGGESTION_SYMBOLS, kind, "search");

/** A card's details, each with its sign drawn. */
export const askDrawnDetails = <Icon>(
  details: readonly AskCardDetail[],
  draw: (symbol: SymbolName) => Icon,
) => details.map(({ symbol, ...said }) => ({ ...said, icon: draw(symbol) }));
