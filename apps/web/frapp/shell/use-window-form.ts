"use client";

import { createContext, useContext } from "react";
import { useWholeWindowForm, type WindowForm } from "@repo/ui/web/window-form";

/**
 * The window's form, kept current as it is resized. On the server there is
 * no window, so the widest form stands in: the shell mounts only in the
 * browser (behind its gates), and what the server does draw (`AppFrame`)
 * folds by breakpoint instead.
 */
export function useWindowForm(): WindowForm {
  const beside = useContext(PanelBesideContext);
  const form = useWholeWindowForm();
  return beside && form === "wide" ? "narrow" : form;
}

/**
 * Whether Frapp Intelligence is docked beside the page (#7997). It is the
 * third column, so the page beside it keeps one of its own: a page reads its
 * form as narrow, and what it opens beside takes its room with a back arrow
 * (Messages shows the list or the conversation, a channel drops its members).
 * Only the shell sets it, around the page.
 */
export const PanelBesideContext = createContext(false);
