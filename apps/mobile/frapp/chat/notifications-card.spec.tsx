import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Chat's card while push is off (#8306); when it shows is `primer.spec.ts`'s. */
const reminder = vi.hoisted(() => ({
  show: true,
  action: "ask" as "ask" | "settings",
  isRequesting: false,
  turnOn: vi.fn(async () => {}),
  dismiss: vi.fn(),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/lib/notifications/use-push-primer", () => ({
  usePushReminder: () => reminder,
}));

import {
  NOTIFICATIONS_CARD_WORDS as WORDS,
  NotificationsCard,
} from "./notifications-card";

let renderer: ReactTestRenderer | null = null;

function draw(): ReactTestRenderer {
  act(() => {
    renderer = create(<NotificationsCard />);
  });
  return renderer!;
}

function press(tree: ReactTestRenderer, label: string) {
  const [button] = tree.root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      node.props.accessibilityRole === "button",
  );
  act(() => button!.props.onPress({}));
}

beforeEach(() => {
  reminder.show = true;
  reminder.action = "ask";
  reminder.turnOn.mockClear();
  reminder.dismiss.mockClear();
});

afterEach(() => {
  act(() => renderer?.unmount());
  renderer = null;
});

describe("NotificationsCard (#8306)", () => {
  it("turns push on, and closes on its X", () => {
    const tree = draw();
    press(tree, WORDS.turnOn);
    expect(reminder.turnOn).toHaveBeenCalledTimes(1);
    press(tree, WORDS.close);
    expect(reminder.dismiss).toHaveBeenCalledTimes(1);
  });

  it("says Open Settings when the phone can't ask again", () => {
    reminder.action = "settings";
    press(draw(), WORDS.openSettings);
    expect(reminder.turnOn).toHaveBeenCalledTimes(1);
  });

  it("draws nothing when there is nothing to ask", () => {
    reminder.show = false;
    expect(draw().toJSON()).toBeNull();
  });
});
