import { createContext, useContext } from "react";

/**
 * Asks the conversation to show a message from its top, once it has grown.
 *
 * The timeline rests on the newest message, so a card that opens a long list
 * in place (the sign-ups card's Show all, #5985) would push its own first
 * rows off the top of the screen and leave the member at the list's end.
 * Outside a timeline (a thread) it does nothing.
 */
const ShowFromTopContext = createContext<(messageId: string) => void>(
  () => undefined,
);

export const ShowFromTopProvider = ShowFromTopContext.Provider;

export const useShowFromTop = () => useContext(ShowFromTopContext);
