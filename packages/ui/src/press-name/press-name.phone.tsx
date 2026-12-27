import {
  PHONE_PRESS_NAME_PROP,
  PHONE_PRESS_STATE_PROP,
  type PressState,
  pressName,
} from "@repo/observability";

/**
 * The props that name a kit control for PostHog's touch capture (#8313),
 * spread onto the control's own `Pressable`. The name is the control's
 * `track`, or its label when the label is fixed wording in code
 * (`press-name-coverage.spec.ts` holds every caller to that). A control with
 * no name gets no props, and its press is recorded unnamed.
 *
 * The rule and what is never sent: `@repo/observability`'s `ui-events.ts`.
 */
export function pressTag(
  name: string | undefined,
  state?: PressState,
): Record<string, string> {
  const named = pressName(name);
  if (!named) return {};
  return state
    ? { [PHONE_PRESS_NAME_PROP]: named, [PHONE_PRESS_STATE_PROP]: state }
    : { [PHONE_PRESS_NAME_PROP]: named };
}

/** The state a held-back control was pressed in, if any. */
export function pressState(
  greyed: boolean,
  busy: boolean,
): PressState | undefined {
  if (busy) return "busy";
  return greyed ? "greyed" : undefined;
}
