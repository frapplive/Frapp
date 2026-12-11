import { useState } from "react";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import {
  profileDoorFor,
  profileOpening,
  type HoursView,
  type ProfileDoor,
  type ProfileOpening,
  type ProfileTab,
} from "./profile-records";

function sameOpening(a: ProfileOpening, b: ProfileOpening | undefined) {
  return (
    b !== undefined &&
    a.tab === b.tab &&
    a.hoursView === b.hoursView &&
    a.logHours === b.logHours
  );
}

/**
 * Your Profile's tab and Hours view, opened from an address (3D7, #7439):
 * web's `profile-pane.tsx` and the phone's `profile-screen.tsx` both keep
 * them here, so an address opens the same tab on both.
 *
 * It starts on the tab `opening` names (`profileOpening`), and a new
 * address while Profile is open (a notice tapped) moves it there. Every
 * move made here (a tab or view picked, or the phone showing a running
 * study session) is said back through `onDoor`, so the address always
 * names what is shown and the next address naming a tab moves it again.
 */
export function useProfileOpening(
  opening: ProfileOpening | undefined,
  onDoor: ((door: ProfileDoor | null) => void) | undefined,
) {
  const [tab, setTab] = useState<ProfileTab>(opening?.tab ?? "about");
  const [hoursView, setHoursView] = useState<HoursView>(
    opening?.hoursView ?? "service",
  );
  const [openedBy, setOpenedBy] = useState(opening);
  if (opening && !sameOpening(opening, openedBy)) {
    setOpenedBy(opening);
    setTab(opening.tab);
    if (opening.hoursView) setHoursView(opening.hoursView);
  }
  /** Shows `next` (on `view` for Hours) and says it back. */
  const show = (next: ProfileTab, view: HoursView = hoursView) => {
    setTab(next);
    if (next === "hours") setHoursView(view);
    onDoor?.(profileDoorFor(next, view));
  };
  return {
    tab,
    hoursView,
    show,
    pickTab: (next: ProfileTab) => show(next),
    pickHoursView: (view: HoursView) => show("hours", view),
  };
}

/**
 * What an address hands your Profile (3D7, #7439), on web
 * (`/profile?open=&new=`, `directory-page.tsx`) and the phone (the Profile
 * tab's route): the tab it opens, and the writes that keep the address
 * true to it. `read` gets a parameter's one value; `write` sets parameters
 * in place (`null` removes one): `replaceAddress` on web, `setParams` on
 * the phone.
 */
export function profileAddressProps(
  read: (name: string) => string | null,
  write: (changes: Record<string, string | null>) => void,
) {
  return {
    opening: profileOpening(read(PROFILE_OPEN), read(PROFILE_NEW)),
    onDoor: (door: ProfileDoor | null) => write({ [PROFILE_OPEN]: door }),
    // New's Log hours opened once: drop the mark, so a reload or Back
    // doesn't open it again.
    onLogOpened: () => write({ [PROFILE_NEW]: null }),
  };
}

const PROFILE_OPEN = WEB_ADDRESS_PARAMS.profile.open;
const PROFILE_NEW = ONE_SHOT_ADDRESS_PARAMS.new;
