import type { SymbolName } from "@repo/theme/symbols";
import type {
  AskHistoryMade,
  AskLinkMark,
  AskSource,
  AskSourceKind,
  AskStepKind,
  AskSuggestion,
  AskSuggestionKind,
} from "@repo/validation";
import type { AskCardDetail } from "./ask-card-face";

/**
 * The signs Frapp Intelligence is drawn with, by name, for web and the phone:
 * each app draws the name with `@repo/ui`'s `Symbol`.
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

/** What a thread made, on its row in All threads (R11History). */
export const ASK_MADE_SYMBOLS: Record<AskHistoryMade, SymbolName> = {
  event: "event",
  task: "task",
  points: "gavePoints",
};

/** What a link goes to, but for Drive, which has a mark of its own. */
export const ASK_LINK_SYMBOLS: Record<
  Exclude<AskLinkMark, "drive">,
  SymbolName
> = {
  form: "document",
  frapp: "link",
  page: "public",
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
