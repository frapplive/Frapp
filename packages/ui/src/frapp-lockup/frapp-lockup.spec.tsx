import { START_WORDS } from "@repo/validation";
import { expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { frappLockupLook } from "./frapp-lockup.look";
import { FrappLockup as PhoneLockup } from "./frapp-lockup.phone";
import { frappLockupStates } from "./frapp-lockup.states";
import { FrappLockup as WebLockup } from "./frapp-lockup.web";

it.each(Object.entries(frappLockupStates))(
  "%s looks alike on both, and is read as one picture with Frapp's name",
  (_, state) => {
    const web = draw(WebLockup, state);
    const phone = draw(PhoneLockup, state);
    const { onWeb, onPhone } = drawnAlike(
      frappLockupLook,
      web,
      phone,
      undefined,
      { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual([START_WORDS.brand]);
    expect(words(phone)).toEqual([START_WORDS.brand]);
    expect(web.findByProps({ role: "img" }).props["aria-label"]).toBe(
      START_WORDS.brand,
    );
    expect(
      phone.findAllByProps({ accessibilityRole: "image" })[0]!.props
        .accessibilityLabel,
    ).toBe(START_WORDS.brand);
  },
);
