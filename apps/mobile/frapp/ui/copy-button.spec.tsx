import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The phone's Copy beside a value (web's `copy-button.spec.tsx`): it copies,
 * turns into "Copied" for a moment, and says how to do it by hand when the
 * clipboard refuses.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import * as Clipboard from "expo-clipboard";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { CopyButton } from "@/frapp/ui/copy-button";
import { FrappUi } from "@/frapp/ui/provider";
import { errorToast } from "@repo/ui/phone/toast";

vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/phone/toast")>()),
  errorToast: vi.fn(),
  toast: vi.fn(),
}));

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

const button = () =>
  tree!.root.find(
    (node) =>
      typeof node.props.onPress === "function" &&
      typeof node.props.accessibilityLabel === "string",
  );

describe("CopyButton on the phone", () => {
  it("copies the value and says Copied for a moment", async () => {
    vi.useFakeTimers();
    await act(async () => {
      tree = create(
        <FrappUi>
          <CopyButton
            value="cole@example.edu"
            label={MEMBER_CONTACT_COPY.copyEmail}
            failed={MEMBER_CONTACT_COPY.copyEmailFailed}
          />
        </FrappUi>,
      );
    });
    await act(async () => button().props.onPress());
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith("cole@example.edu");
    expect(button().props.accessibilityLabel).toBe(MEMBER_CONTACT_COPY.copied);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(button().props.accessibilityLabel).toBe(
      MEMBER_CONTACT_COPY.copyEmail,
    );
  });

  it("says how to copy by hand when the clipboard refuses", async () => {
    vi.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error("no"));
    await act(async () => {
      tree = create(
        <FrappUi>
          <CopyButton
            value="+15185550142"
            label={MEMBER_CONTACT_COPY.copyPhone}
            failed={MEMBER_CONTACT_COPY.copyPhoneFailed}
          />
        </FrappUi>,
      );
    });
    await act(async () => button().props.onPress());
    expect(errorToast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: MEMBER_CONTACT_COPY.copyPhoneFailed,
      }),
    );
  });
});
