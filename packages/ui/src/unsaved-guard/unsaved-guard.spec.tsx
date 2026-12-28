import { UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { LinkButton as PhoneLink } from "../link-button/link-button.phone";
import { LinkButton as WebLink } from "../link-button/link-button.web";
import { unsavedGuardLook } from "./unsaved-guard.look";
import { DraftRestored as PhoneMark } from "./unsaved-guard.phone";
import { draftRestoredStates } from "./unsaved-guard.states";
import { DraftRestored as WebMark } from "./unsaved-guard.web";

vi.mock("../dialog/dialog.phone", () => ({ Dialog: () => null }));
vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

const PARTS = ["mark", "words"];
const SAYS = [
  UNSAVED_CHANGES_WORDS.draftRestored,
  "·",
  UNSAVED_CHANGES_WORDS.discard,
];

describe.each(Object.entries(draftRestoredStates))("%s", (_, props) => {
  it("says so and offers to throw it away, the same on both", () => {
    const web = draw(WebMark, { ...props, onDiscard: vi.fn() });
    const phone = draw(PhoneMark, { ...props, onDiscard: vi.fn() });
    expect(new Set(partsOnWeb(unsavedGuardLook, web))).toEqual(new Set(PARTS));
    expect(new Set(partsOnPhone(unsavedGuardLook, phone))).toEqual(
      new Set(PARTS),
    );
    const { onWeb, onPhone } = drawnAlike(unsavedGuardLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(web)).toEqual(SAYS);
    expect(words(phone)).toEqual(SAYS);
    expect(web.findByType(WebLink).props.disabled).toBe(props.disabled);
    expect(phone.findByType(PhoneLink).props.disabled).toBe(props.disabled);
  });
});
