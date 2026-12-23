import type { ReactTestInstance } from "react-test-renderer";
import { PHONE_PRESS_NAME_PROP } from "@repo/observability";

/** The names PostHog records a press on what is drawn by, in drawn order. */
export function pressNames(root: ReactTestInstance): string[] {
  return root
    .findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props[PHONE_PRESS_NAME_PROP] === "string",
    )
    .map((node) => node.props[PHONE_PRESS_NAME_PROP] as string);
}
