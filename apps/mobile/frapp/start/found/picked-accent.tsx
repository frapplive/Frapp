import { type ReactNode, useMemo } from "react";
import { houseMarkInk } from "@repo/validation/house";
import { AccentPreview, useAccent } from "../../ui/provider";

/**
 * The kit in the color being picked, for as long as the chapter is being
 * started: what is painted in it, its mark above all. A chapter has no palette
 * of its own before it exists, so the words and edges drawn in its color stay
 * as they are.
 */
export function PickedAccent({
  hex,
  children,
}: {
  hex: string;
  children: ReactNode;
}) {
  const base = useAccent();
  const accent = useMemo(
    () => ({
      ...base,
      primary: hex,
      hover: hex,
      onPrimary: houseMarkInk(hex) ?? base.onPrimary,
    }),
    [base, hex],
  );
  return <AccentPreview accent={accent}>{children}</AccentPreview>;
}
