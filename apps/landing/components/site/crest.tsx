import { FRAPP_CREST_PATH, FRAPP_CREST_VIEW_BOX } from "@repo/theme/crest";

/**
 * The Frapp crest, drawn from the app's own path (`@repo/theme/crest`). The
 * mark is locked, so its gold is a literal and never a theme slot.
 */
export function Crest({
  width = 14,
  height = 17,
}: {
  width?: number;
  height?: number;
}) {
  return (
    <svg
      viewBox={FRAPP_CREST_VIEW_BOX}
      width={width}
      height={height}
      aria-hidden="true"
    >
      <path fill="#ddb844" d={FRAPP_CREST_PATH} />
    </svg>
  );
}
