import { askSourceTarget, type AskSource, type AskSourceTarget } from "./ask";
import { isBetaOffModule } from "./beta-off-modules";

/**
 * Where an Ask source opens, one rule for web and the phone (#451, #5209;
 * `spec/behavior/ai.md` § Frapp Intelligence). Each app turns the target
 * into its own route, and may still have none for a page (web has no Dues
 * page); this decides what neither app opens.
 *
 * A source with no target this build knows, a page whose module is off for
 * the beta, or a page no front end has (Dues, whose front end was taken out,
 * Paul 2026-12-14, #7928) opens nothing and is still shown, as plain text:
 * kinds and targets are open strings on the wire (`ask.ts`).
 */
const PAGES_WITH_NO_FRONT_END: ReadonlySet<string> = new Set(["dues"]);

export function askSourceOpenTarget(source: AskSource): AskSourceTarget | null {
  const target = askSourceTarget(source);
  if (
    target?.type === "page" &&
    (isBetaOffModule(target.page) || PAGES_WITH_NO_FRONT_END.has(target.page))
  )
    return null;
  return target;
}

/**
 * Whether this build may open the source. The phone draws its chips from
 * this; its route table covers every page (`lib/ask/source-route.ts`), so a
 * true here always opens something there. Web reads its own `askSourceHref`.
 */
export function canOpenAskSource(source: AskSource): boolean {
  return askSourceOpenTarget(source) !== null;
}

/**
 * The backwork file a source is, or null (#5209). A tap downloads it through
 * a link fetched at that moment, never one carried in the answer, so it is a
 * button, not a link.
 */
export function askSourceBackworkId(source: AskSource): string | null {
  const target = askSourceTarget(source);
  return target?.type === "backwork" ? target.backwork_id : null;
}

/**
 * Whether the source is a chat message. Following one moves the thread
 * under the Ask card instead of opening a page beside it, so the card has to
 * get out of the way.
 */
export function askSourceIsMessage(source: AskSource): boolean {
  return askSourceTarget(source)?.type === "message";
}

/** Said under an answer whose source didn't open. */
export const ASK_SOURCE_OPEN_FAILED = "That source didn't open. Try again.";
