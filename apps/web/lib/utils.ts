import { signetDarkTokens } from "@repo/theme/signet";
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge sorts a `text-*` class it does not recognise as a size into
 * the text-colour group, and it cannot recognise the Signet type keys
 * (`text-caption`, `text-label`, …): they are names, not lengths or t-shirt
 * sizes. Unregistered, `cn("text-muted-foreground", "text-caption")` returns
 * `"text-caption"`, dropping the colour as a "conflict", and the reverse order
 * drops the size. It shipped that way: the 404/error crest's code label
 * (`crest-page.tsx`) lost its `text-caption` to `text-primary` and rendered at
 * 16px (#2842). The keys are the §7 roles, which the shared preset binds one to
 * one; `utils.spec.ts` holds the two lists together.
 */
/**
 * The same trap for foundations §9's control steps (`h-control-row`,
 * `min-h-control-list-row`, `size-control-small`, #6115): a name rather than a
 * length, so unregistered, `cn("h-control-small", "h-control-row")` kept both
 * and a caller's height lost to the component's by stylesheet order.
 */
const CONTROL_STEPS = Object.keys(signetDarkTokens.control).map(
  (step) => `control-${step.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
);

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: Object.keys(signetDarkTokens.typography.role) }],
      h: [{ h: CONTROL_STEPS }],
      "min-h": [{ "min-h": CONTROL_STEPS }],
      w: [{ w: CONTROL_STEPS }],
      "min-w": [{ "min-w": CONTROL_STEPS }],
      size: [{ size: CONTROL_STEPS }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export { asArray } from "./as-array";

export type { ReportXlsxCell as XlsxCell } from "@repo/hooks/report-rows";
