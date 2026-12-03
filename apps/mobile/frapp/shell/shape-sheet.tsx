import { type ReactElement, useState } from "react";
import {
  SHAPE_SET_ORDER,
  shapeSets,
  type ShapeChoice,
} from "@repo/theme/tokens";
import { SHAPE_SWITCH_WORDS, shapeSetDetail } from "@repo/validation";
import { chooseShape, readShapeChoice } from "../shape-preview";
import type { MenuEntry } from "../ui/menu";
import { PickerList } from "../ui/picker";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

type Controls = "round" | "cornered";

/**
 * The preview's corners-and-spacing switch on the phone (#6720): the row in
 * a "..." menu and the sheet it opens, with web's account-menu rows in the
 * same order and words: the four sets, then round or cornered buttons and
 * fields. A pick starts the app again (`../shape-preview`). Temporary: goes
 * with the switch once Paul picks a set.
 */
export function useShapeSwitch(): { entry: MenuEntry; sheet: ReactElement } {
  const [open, setOpen] = useState(false);
  // The pick in force: the app started again after the last one.
  const [shown] = useState(readShapeChoice);

  const choose = (next: ShapeChoice) => {
    setOpen(false);
    void chooseShape(next).then((outcome) => {
      if (outcome === "kept") {
        toast({ line: SHAPE_SWITCH_WORDS.restartYourself });
      } else if (outcome === "notKept") {
        toast({ line: SHAPE_SWITCH_WORDS.notKept });
      }
    });
  };

  const entry: MenuEntry = {
    label: SHAPE_SWITCH_WORDS.title,
    detail: SHAPE_SWITCH_WORDS.restarts,
    icon: "edit",
    onSelect: () => setOpen(true),
  };

  const sheet = (
    <Sheet
      open={open}
      onClose={() => setOpen(false)}
      title={SHAPE_SWITCH_WORDS.title}
    >
      <PickerList
        value={shown.set}
        options={SHAPE_SET_ORDER.map((set) => ({
          value: set,
          label: SHAPE_SWITCH_WORDS.sets[set],
          detail: shapeSetDetail(
            shapeSets[set].radius.pane,
            shapeSets[set].radius.control,
            shapeSets[set].size.screenInset,
          ),
        }))}
        onPick={(set) => {
          if (set === shown.set) setOpen(false);
          else choose({ ...shown, set });
        }}
      />
      <SectionHeader title={SHAPE_SWITCH_WORDS.controls} />
      <PickerList<Controls>
        value={shown.roundControls ? "round" : "cornered"}
        options={[
          { value: "round", label: SHAPE_SWITCH_WORDS.round },
          { value: "cornered", label: SHAPE_SWITCH_WORDS.cornered },
        ]}
        onPick={(value) => {
          const roundControls = value === "round";
          if (roundControls === shown.roundControls) setOpen(false);
          else choose({ ...shown, roundControls });
        }}
      />
    </Sheet>
  );

  return { entry, sheet };
}
