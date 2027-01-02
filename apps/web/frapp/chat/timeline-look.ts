/**
 * Where a conversation's messages sit in its pane, for its timeline and for a
 * request (`request-pane.tsx`): accepting one turns it into the conversation
 * with its words where they were. Its sides are the pane's edge
 * (`usePaneEdge`), so they line up with the title.
 */
export const MESSAGES_SCROLL_CLASS = "fr:min-h-0 fr:flex-1 fr:overflow-y-auto";
export const MESSAGES_LIST_CLASS = "fr:flex fr:flex-col fr:pt-4 fr:pb-1";
