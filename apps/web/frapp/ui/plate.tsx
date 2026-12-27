"use client";

import type { ComponentProps, ReactNode } from "react";
import { plateOf } from "@repo/theme/paper";
import { Plate as Drawn } from "@repo/ui/web/plate";
import { OnPlateProvider, PLATE_FOCUS_CLASSES } from "@repo/ui/web/stands-on";

export { PlatePicks, PlateRow, PlateTile } from "@repo/ui/web/plate";

/** What a press around a whole row or tile of it wears. */
export const PLATE_PRESS_CLASS = `fr:block fr:w-full fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:disabled:cursor-default ${PLATE_FOCUS_CLASSES.rest}`;

/** `@repo/ui`'s plate, with the app's controls told what they stand on. */
export function Plate({
  name,
  lead,
  end,
  ...rest
}: ComponentProps<typeof Drawn>) {
  const side = plateOf(rest.color).ink === "dark" ? "day" : "night";
  const onEnd = (it: ReactNode) =>
    it && <OnPlateProvider value={side}>{it}</OnPlateProvider>;
  return (
    <OnPlateProvider value="rest">
      <Drawn
        {...rest}
        name={typeof name === "string" ? name : (at) => onEnd(name(at))}
        lead={onEnd(lead)}
        end={onEnd(end)}
      />
    </OnPlateProvider>
  );
}
