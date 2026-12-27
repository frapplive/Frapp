import type { ComponentProps, ReactNode } from "react";
import { plateOf } from "@repo/theme/paper";
import { Plate as Drawn } from "@repo/ui/phone/plate";
import { OnPlateProvider } from "@repo/ui/phone/stands-on";

export {
  PlatePicks,
  PlateRow,
  PlateTile,
  SmallPlate,
} from "@repo/ui/phone/plate";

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
