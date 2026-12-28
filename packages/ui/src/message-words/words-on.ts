import { createContext, useContext } from "react";

/**
 * What a message's words stand on, for what is drawn in them at any depth: a
 * see-through fill can't be read over the chapter's color, nor over a picture
 * behind the chat (`apps/mobile/frapp/chat/chat-background-contrast.spec.ts`
 * measures both).
 */
export const OnOwnBubble = createContext(false);
/** A picture is behind the whole conversation. */
export const OnBackground = createContext(false);

export function useWordsOn() {
  const own = useContext(OnOwnBubble);
  const picture = useContext(OnBackground);
  return {
    on: own ? "own" : undefined,
    fill: own || picture ? "solid" : undefined,
  } as const;
}
