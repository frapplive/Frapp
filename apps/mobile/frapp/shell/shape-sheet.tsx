import { type ReactElement, useState } from "react";
import { useUpdateUserSettings, useUserSettings } from "@repo/hooks";
import {
  parseShape,
  SHAPE_SET_ORDER,
  shapeSets,
  type ShapeSetName,
} from "@repo/theme/tokens";
import { SHAPE_WORDS, shapeSetDetail } from "@repo/validation";
import { chooseShape, readShape, SHAPE_IN_FORCE } from "../shape";
import type { MenuEntry } from "../ui/menu";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

/**
 * Corners and spacing on the phone (#6720): the row in a "..." menu and the
 * sheet it opens, with web's account-menu rows in the same order and words.
 * The pick is the member's own, saved on their account; picking one here
 * saves it and starts the app again to draw it (`../shape`).
 */
export function useShapeSwitch(): { entry: MenuEntry; sheet: ReactElement } {
  const [open, setOpen] = useState(false);
  const settings = useUserSettings();
  const { mutateAsync } = useUpdateUserSettings();
  // What the account holds; until the read answers, this phone's copy.
  const [kept] = useState(readShape);
  // Parsed, as web's is: a name from a newer build reads as Soft.
  const account = settings.data?.shape;
  const picked: ShapeSetName = parseShape(account ?? kept);

  const choose = (next: ShapeSetName) => {
    setOpen(false);
    // Nothing to do only when the account is known to hold it and it is
    // drawn. A pick made elsewhere, or one the app never restarted for, is
    // drawn now; and while the settings read hasn't answered, this phone's
    // copy says nothing about the account, so the pick is saved.
    if (account === next && next === SHAPE_IN_FORCE) return;
    void chooseShape(next, (shape) => mutateAsync({ shape })).then(
      (outcome) => {
        if (outcome === "notSaved") toast({ line: SHAPE_WORDS.notSaved });
        if (outcome === "saved") toast({ line: SHAPE_WORDS.restartYourself });
      },
    );
  };

  const entry: MenuEntry = {
    label: SHAPE_WORDS.title,
    detail: SHAPE_WORDS.sets[picked],
    icon: "edit",
    onSelect: () => setOpen(true),
  };

  const sheet = (
    <Sheet open={open} onClose={() => setOpen(false)} title={SHAPE_WORDS.title}>
      <PickerList
        value={picked}
        options={SHAPE_SET_ORDER.map((set) => ({
          value: set,
          label: SHAPE_WORDS.sets[set],
          detail: shapeSetDetail(
            shapeSets[set].radius.pane,
            shapeSets[set].radius.control,
          ),
        }))}
        onPick={choose}
      />
    </Sheet>
  );

  return { entry, sheet };
}
