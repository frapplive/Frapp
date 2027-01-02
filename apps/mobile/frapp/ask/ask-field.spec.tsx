import { createRef } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
const askPick = vi.hoisted(() => ({
  landed: 0,
  pending: false,
  coming: false,
}));
vi.mock("@/lib/dictation/use-dictation", () => ({
  useDictation: () => ({
    available: true,
    phase: "idle",
    notice: null,
    live: { subscribe: () => () => undefined, read: () => null },
    start: () => undefined,
    finish: () => undefined,
    cancel: () => undefined,
    dismiss: () => undefined,
  }),
}));
vi.mock("./ask-photos", () => ({
  useAskPhotoPick: () => ({
    pick: async () => null,
    ...askPick,
  }),
}));

import { ASK_ATTACH_COPY, ASK_COPY, COMPOSER_WORDS } from "@repo/validation";
import { FrappUi } from "../ui/provider";
import type { AskAttachments } from "./ask-attach";
import { AskField } from "./ask-field";

/** A field with nothing attached. */
const NO_ATTACHMENTS: AskAttachments = {
  chips: [],
  full: false,
  has: () => false,
  add: () => undefined,
  remove: () => undefined,
  sent: () => undefined,
  photos: {
    chips: [],
    full: false,
    room: 4,
    failure: null,
    retryFailed: () => undefined,
    unmet: null,
    add: () => null,
    retry: () => undefined,
    remove: () => undefined,
    ready: () => [],
    sent: () => undefined,
  },
};

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

/** The names of what is drawn in the bar, in order. */
const drawnIds = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.type === "string" &&
        ["ask-mic", "send-button.frame", "ask-stop"].includes(
          String(node.props.testID),
        ),
    )
    .map((node) => node.props.testID as string);

describe("Ask's field on the phone", () => {
  const draw = (value: string, onStop: (() => void) | null = null) =>
    act(() => {
      tree = create(
        <FrappUi>
          <AskField
            field={createRef()}
            value={value}
            onChange={() => undefined}
            onSend={() => undefined}
            onStop={onStop}
            unmet={null}
            attach={NO_ATTACHMENTS}
            attachKinds={[]}
          />
        </FrappUi>,
      );
    });

  it("is the bar every chat is written in (#9140)", () => {
    draw("");
    expect(
      tree!.root
        .findAll(
          (node) =>
            typeof node.type === "string" && node.props.testID === "drop-well",
        )[0]!
        .findAll((node) => (node.type as unknown) === "TextInput"),
    ).toHaveLength(1);
    // What answers can get wrong is said under the answer, not here.
    expect(
      tree!.root.findAll((node) => node.props.children === ASK_COPY.disclaimer),
    ).toHaveLength(0);
  });

  it("offers the mic while nothing is written, and always Send", () => {
    draw("");
    expect(drawnIds()).toEqual(["ask-mic", "send-button.frame"]);
    act(() => tree!.unmount());
    draw("When is formal?");
    expect(drawnIds()).toEqual(["send-button.frame"]);
  });

  it("offers Stop in Send's place while a question is answered, with the mic still there", () => {
    const stop = vi.fn();
    draw("", stop);
    expect(drawnIds()).toEqual(["ask-mic", "ask-stop"]);
    const [button] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === ASK_COPY.stop,
    );
    act(() => button!.props.onPress());
    expect(stop).toHaveBeenCalledOnce();
  });
});

// Paul, 2026-12-19: "let user send images" (#8327).
describe("Ask's field with photos on the phone", () => {
  const field = (photos: Partial<typeof NO_ATTACHMENTS.photos>) =>
    act(() => {
      tree = create(
        <FrappUi>
          <AskField
            field={createRef()}
            value="What is this flyer?"
            onChange={() => undefined}
            onSend={() => undefined}
            onStop={null}
            unmet={null}
            attach={{
              ...NO_ATTACHMENTS,
              photos: { ...NO_ATTACHMENTS.photos, ...photos },
            }}
            attachKinds={[]}
          />
        </FrappUi>,
      );
    });
  const send = () =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === ASK_COPY.send,
    )[0]!;

  it("draws a photo going up over the words, and Send waits for it", () => {
    field({
      chips: [
        { key: "p1", url: "file:one", status: "uploading", storagePath: null },
      ],
      unmet: ASK_ATTACH_COPY.photoUploading,
    });
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityState?.busy === true,
      ),
    ).not.toHaveLength(0);
    expect(send().props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("holds a tile for a pick's photos once the library has closed, and none while it is open", () => {
    const tiles = () =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === COMPOSER_WORDS.photosComing,
      );
    askPick.pending = true;
    field({});
    expect(tiles()).toHaveLength(0);
    act(() => tree!.unmount());
    askPick.coming = true;
    field({});
    expect(tiles()).toHaveLength(1);
    askPick.pending = false;
    askPick.coming = false;
  });

  it("brings the keyboard up when a pick's photos land on the field (#8354)", () => {
    const focus = vi.fn();
    askPick.landed = 0;
    const ui = () => (
      <FrappUi>
        <AskField
          field={createRef()}
          value=""
          onChange={() => undefined}
          onSend={() => undefined}
          onStop={null}
          unmet={null}
          attach={NO_ATTACHMENTS}
          attachKinds={[]}
        />
      </FrappUi>
    );
    act(() => {
      tree = create(ui(), { createNodeMock: () => ({ focus }) });
    });
    expect(focus).not.toHaveBeenCalled();
    askPick.landed = 1;
    act(() => {
      tree!.update(ui());
    });
    expect(focus).toHaveBeenCalledOnce();
    askPick.landed = 0;
  });

  it("tries a photo that didn't go up again on a tap", () => {
    const retry = vi.fn();
    field({
      chips: [
        { key: "p1", url: "file:one", status: "failed", storagePath: null },
      ],
      unmet: ASK_ATTACH_COPY.photoNotUp,
      retry,
    });
    const tile = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityHint === ASK_ATTACH_COPY.photoFailed,
    )[0]!;
    act(() => tile.props.onClick?.() ?? tile.props.onPress?.());
    expect(retry).toHaveBeenCalledWith("p1");
  });
});
