import * as Clipboard from "expo-clipboard";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { Button as PhoneButton } from "../button/button.phone";
import { Button as WebButton } from "../button/button.web";
import { IconButton } from "../icon-button/icon-button.phone";
import { errorToast } from "../toast/toast.phone";
import { CopyButton, CopyWordsButton as PhoneCopy } from "./copy-button.phone";
import { copyWordsStates } from "./copy-button.states";
import { CopyWordsButton as WebCopy } from "./copy-button.web";

vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));
vi.mock("../toast/toast.phone", () => ({
  errorToast: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("../toast/toast.web", () => ({ errorToast: vi.fn(), toast: vi.fn() }));

describe.each(Object.entries(copyWordsStates))("%s", (_, { props, says }) => {
  it("is the same button on both", () => {
    const onCopy = vi.fn();
    const web = draw(WebCopy, { ...props, onCopy }).findByType(WebButton);
    const phone = draw(PhoneCopy, { ...props, onCopy }).findByType(PhoneButton);
    const { onClick, wide, ...onWeb } = web.props;
    const { onPress, ...onPhone } = phone.props;
    expect(onWeb).toEqual(onPhone);
    // Web's fills the width it had before it said so; the phone's is held.
    expect(wide).toBe(props.shown !== null);
    onClick();
    onPress();
    expect(onCopy).toHaveBeenCalledTimes(2);
    expect(onPhone.label).toBe(says);
    // Whatever it says, its press is one press to the record.
    expect(onPhone.track).toBe(props.label);
  });
});

/** Web's needs a page's clipboard: `copy-button.spec.tsx` in the web app. */
describe("copying one value on the phone", () => {
  const drawn = () => {
    const root = draw(CopyButton, {
      value: "cole@example.edu",
      label: "Copy email",
      failed: "Couldn't copy. Press and hold it instead.",
    });
    return () => root.findByType(IconButton).props;
  };

  it("says Copied for a moment", async () => {
    vi.useFakeTimers();
    const button = drawn();
    await act(async () => button().onPress());
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith("cole@example.edu");
    expect(button()).toMatchObject({ label: "Copied", symbol: "check" });
    act(() => void vi.advanceTimersByTime(2000));
    expect(button()).toMatchObject({ label: "Copy email", symbol: "copy" });
    vi.useRealTimers();
  });

  it("says how to do it by hand when the clipboard refuses", async () => {
    vi.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error("no"));
    const button = drawn();
    await act(async () => button().onPress());
    expect(errorToast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't copy. Press and hold it instead.",
      }),
    );
  });
});
