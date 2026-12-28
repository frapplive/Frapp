"use client";

import { askSuggestionSymbol } from "@repo/hooks/ask-symbols";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { AskSuggestionLook } from "./ask-suggestion.look";
import {
  ASK_SUGGESTION_TRACK,
  type AskSuggestionProps,
} from "./ask-suggestion.model";

const uiClass = webLook<AskSuggestionLook>("ask-suggestion");
const PRESS_CLASS = `fr:cursor-pointer fr:text-left fr:transition-colors ${FOCUS_CLASS}`;

/** One thing someone could ask Frapp right now. */
export function AskSuggestion({
  suggestion,
  onClick,
}: AskSuggestionProps & { onClick: () => void }) {
  return (
    <button
      {...pressAttributes(ASK_SUGGESTION_TRACK)}
      type="button"
      onClick={onClick}
      className={uiClass(
        "frame",
        { hover: "fill", press: "fill" },
        PRESS_CLASS,
      )}
    >
      <span className={uiClass("symbol")}>
        <Symbol name={askSuggestionSymbol(suggestion)} size="regular" />
      </span>
      <span className={uiClass("words")}>{suggestion.text}</span>
    </button>
  );
}
