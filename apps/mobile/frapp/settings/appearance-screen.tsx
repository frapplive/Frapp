import { useRef, useState } from "react";
import { useUpdateUserSettings, useUserSettings } from "@repo/hooks";
import {
  parseShape,
  SHAPE_SET_ORDER,
  type ShapeSetName,
} from "@repo/theme/tokens";
import { DensityPicture } from "@repo/ui/phone/density-picture";
import { SHAPE_WORDS, SHELL_WORDS } from "@repo/validation";
import { readShape, SHAPE_IN_FORCE } from "@repo/theme/phone-density";
import { chooseShape } from "../shape";
import { Header } from "../ui/header";
import { GroupNote } from "@repo/ui/phone/group";
import { RadioGroup, RadioPicture } from "@repo/ui/phone/radio";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { failureLine } from "@repo/hooks/error-copy";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Appearance on the phone: the member's own density (#7947; corners and
 * spacing until then, #6720), as the same three pictures web's page has. A
 * page of your
 * Settings under User since 3F10 (#7452); Profile's gear still opens it.
 *
 * The pick is the member's own, saved on their account. The phone builds
 * its styles when it starts, so a pick here saves and then starts the app
 * again to draw it (`../shape`); the line under the group says so before
 * the press.
 */
export function AppearanceScreen() {
  const settings = useUserSettings();
  const { mutateAsync } = useUpdateUserSettings();
  // What the account holds; until the read answers, this phone's copy.
  const [kept] = useState(readShape);
  // Parsed, as web's is: a name from a newer build reads as Soft.
  const account = settings.data?.shape;
  const picked: ShapeSetName = parseShape(account ?? kept);
  // One pick at a time: the rows stay on screen while a save is in flight,
  // and a second press must not start a second save and a second restart.
  const choosing = useRef(false);

  const choose = (next: ShapeSetName) => {
    // Nothing to do only when the account is known to hold it and it is
    // drawn. A pick made elsewhere, or one the app never restarted for, is
    // drawn now; and while the settings read hasn't answered, this phone's
    // copy says nothing about the account, so the pick is saved.
    if (account === next && next === SHAPE_IN_FORCE) return;
    if (choosing.current) return;
    choosing.current = true;
    void chooseShape(next, (shape) => mutateAsync({ shape }))
      .then(
        (outcome) => {
          if (outcome === "saved") toast({ line: SHAPE_WORDS.restartYourself });
        },
        (error: unknown) =>
          errorToast({
            line: failureLine(error, SHAPE_WORDS.notSaved),
            track: "appearance-screen: not saved",
          }),
      )
      .finally(() => {
        choosing.current = false;
      });
  };

  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}

      header={<Header title={SHELL_WORDS.appearance} />}
    >
      <SectionHeader title={SHAPE_WORDS.title} />
      <RadioGroup
        setting="density"
        label={SHAPE_WORDS.title}
        value={picked}
        onChange={choose}
        pictures
      >
        {SHAPE_SET_ORDER.map((set) => (
          <RadioPicture
            key={set}
            value={set}
            title={SHAPE_WORDS.sets[set]}
            picture={<DensityPicture density={set} />}
          />
        ))}
      </RadioGroup>
      <GroupNote>{SHAPE_WORDS.restarts}</GroupNote>
    </Screen>
  );
}
