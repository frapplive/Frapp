import { type ReactElement, useState } from "react";
import {
  SHAPE_SET_ORDER,
  shapeSets,
  type ShapeChoice,
} from "@repo/theme/tokens";
import { SHAPE_SWITCH_WORDS, shapeSetDetail } from "@repo/validation";
import { chooseShape, readShapeChoice, SHAPE_IN_FORCE } from "../shape-preview";
import type { MenuEntry } from "../ui/menu";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

type Controls = "round" | "cornered";

const same = (a: ShapeChoice, b: ShapeChoice) =>
  a.set === b.set && a.roundControls === b.roundControls;

/**
 * The preview's corners-and-spacing switch on the phone (#6720): the row in
 * a "..." menu and the sheet it opens, with web's account-menu rows in the
 * same order and words: the four sets, then round or cornered buttons and
 * fields. A pick starts the app again (`../shape-preview`). Temporary: goes
 * with the switch once Paul picks a set.
 */
export function useShapeSwitch(): { entry: MenuEntry; sheet: ReactElement } {
  const [open, setOpen] = useState(false);
  // The pick as kept. It is the pick in force, unless the app couldn't
  // start itself again after the last one.
  const [kept, setKept] = useState(readShapeChoice);

  const choose = (next: ShapeChoice) => {
    setOpen(false);
    // Nothing to do only when it is both kept and drawn; a kept pick the
    // app never restarted for is tried again.
    if (same(next, kept) && same(next, SHAPE_IN_FORCE)) return;
    void chooseShape(next).then((outcome) => {
      if (outcome === "notKept") {
        toast({ line: SHAPE_SWITCH_WORDS.notKept });
        return;
      }
      setKept(next);
      if (outcome === "kept") {
        toast({ line: SHAPE_SWITCH_WORDS.restartYourself });
      }
    });
  };

  const entry: MenuEntry = {
    label: SHAPE_SWITCH_WORDS.title,
    detail: SHAPE_SWITCH_WORDS.sets[kept.set],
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
        value={kept.set}
        options={SHAPE_SET_ORDER.map((set) => ({
          value: set,
          label: SHAPE_SWITCH_WORDS.sets[set],
          detail: shapeSetDetail(
            shapeSets[set].radius.pane,
            shapeSets[set].radius.control,
          ),
        }))}
        onPick={(set) => choose({ ...kept, set })}
      />
      <PickerList<Controls>
        value={kept.roundControls ? "round" : "cornered"}
        options={[
          {
            value: "round",
            label: SHAPE_SWITCH_WORDS.round,
            detail: SHAPE_SWITCH_WORDS.controls,
          },
          {
            value: "cornered",
            label: SHAPE_SWITCH_WORDS.cornered,
            detail: SHAPE_SWITCH_WORDS.controls,
          },
        ]}
        onPick={(value) =>
          choose({ ...kept, roundControls: value === "round" })
        }
      />
    </Sheet>
  );

  return { entry, sheet };
}
