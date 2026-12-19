import { Children, type ReactNode } from "react";
import {
  type PressState,
  pressName,
  WEB_PRESS_NAME_ATTRIBUTE,
  WEB_PRESS_STATE_ATTRIBUTE,
} from "@repo/observability";

/**
 * The attributes that name a kit control for PostHog's click capture
 * (#8313), spread onto the control's own element. posthog-js copies each
 * `data-ph-capture-attribute-<key>` on the clicked element, and on the ones
 * around it, into the click as `<key>`; nothing else about the element
 * leaves (`APP_CLICK_CAPTURE_OPTIONS` in `@repo/observability/next` masks
 * its text and attributes, and `before_send` drops the element list). The name is the control's `track`, or its words where they
 * are fixed wording in code (`press-name-coverage.spec.ts` holds every
 * caller to that). A control with no name gets none, and is recorded
 * unnamed.
 *
 * The rule and what is never sent: `@repo/observability`'s `ui-events.ts`.
 * The phone's twin: `apps/mobile/frapp/ui/press-name.ts`.
 */
export function pressAttributes(
  name: string | undefined,
  state?: PressState,
): Record<string, string> {
  const named = pressName(name);
  if (!named) return {};
  return state
    ? { [WEB_PRESS_NAME_ATTRIBUTE]: named, [WEB_PRESS_STATE_ATTRIBUTE]: state }
    : { [WEB_PRESS_NAME_ATTRIBUTE]: named };
}

/**
 * A control's words, from its children: the text among them, its symbols
 * left out. A child that is a component (words drawn by something else) is
 * not read, so the name is only what the caller wrote here.
 */
export function wordsOf(children: ReactNode): string | undefined {
  const words: string[] = [];
  Children.forEach(children, (child) => {
    if (typeof child === "string") words.push(child);
  });
  const joined = words.join(" ").trim();
  return joined || undefined;
}
