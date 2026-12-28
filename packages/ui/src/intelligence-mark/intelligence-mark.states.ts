import type { IntelligenceMarkProps } from "./intelligence-mark.model";

export const intelligenceMarkStates: Record<string, IntelligenceMarkProps> = {
  "in a line": {},
  "in a dense row": { size: "label" },
  "a row's title": { size: "bodyLarge" },
  "a pane's header": { size: "title" },
};
