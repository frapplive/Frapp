import { waitingGifStates } from "@repo/ui/states/waiting-picture";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

// The member's Play GIFs automatically switch (`user_settings.autoplay_gifs`).
const settings = vi.hoisted(() => ({ autoplay: true }));
vi.mock("@repo/hooks", () => ({ useAutoplayGifs: () => settings.autoplay }));
vi.mock("@sentry/react-native", () => ({ captureException: vi.fn() }));
vi.mock("expo-image", () => ({ Image: "ExpoImage" }));

import { ComposerGif } from "./composer-gif";

it.each([true, false])(
  "holds still under its mark only with Play GIFs automatically off (on: %s)",
  (autoplay) => {
    settings.autoplay = autoplay;
    const { card, picture, sending } = waitingGifStates["a GIF"]!;
    let drawn!: ReactTestRenderer;
    act(() => {
      drawn = create(
        <ComposerGif
          popKey="1"
          {...{ card, picture, sending }}
          onChange={vi.fn()}
          onRemove={vi.fn()}
        />,
      );
    });
    const { root } = drawn;
    expect(
      root.findAllByProps({ testID: "picture-mark.frame" }).length > 0,
    ).toBe(!autoplay);
    const [image] = root.findAll(
      ({ type }) => (type as unknown) === "ExpoImage",
    );
    expect(image!.props.autoplay).toBe(autoplay);
  },
);
