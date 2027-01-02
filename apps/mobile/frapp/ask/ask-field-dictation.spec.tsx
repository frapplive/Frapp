import { createRef, useEffect, useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// #5276: dictation in Ask's field on the phone, the chat composer's parts.
const state = vi.hoisted(() => ({
  available: true,
  phase: "idle" as "idle" | "listening" | "cleaning",
  notice: null as string | null,
  words: "",
  empty: null as null | (() => void),
  options: null as null | { onText: (text: string) => void },
  start: vi.fn(),
  finish: vi.fn(),
  cancel: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("./ask-photos", () => ({
  useAskPhotoPick: () => ({
    pick: async () => null,
    pending: false,
    coming: false,
  }),
}));
vi.mock("@repo/hooks/use-ask-dictation", () => ({
  useCleanDictation: () => async () => "Tidied.",
}));
vi.mock("@/lib/dictation/use-dictation", () => ({
  DICTATION_LEVEL_SAMPLES: 28,
  useDictation: (options: NonNullable<typeof state.options>) => {
    state.options = options;
    return {
      available: state.available,
      phase: state.phase,
      live: {
        get: () => ({ words: state.words, levels: [0.4], seconds: 2 }),
        subscribe: () => () => undefined,
      },
      notice: state.notice,
      start: state.start,
      finish: state.finish,
      cancel: state.cancel,
      dismiss: state.dismiss,
    };
  },
  useDictationLive: (live: { get: () => unknown }) => live.get(),
}));

import { ASK_ATTACH_COPY, ASK_COPY } from "@repo/validation";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import { FrappUi } from "../ui/provider";
import { AskField } from "./ask-field";

/** A field with nothing attached. */
const NO_ATTACHMENTS = {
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
const onSend = vi.fn();

beforeEach(() => {
  Object.assign(state, {
    available: true,
    phase: "idle",
    notice: null,
    words: "",
    options: null,
  });
  for (const fn of ["start", "finish", "cancel", "dismiss"] as const) {
    state[fn].mockClear();
  }
  onSend.mockClear();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

function Field({
  start = "",
  onStop = null,
}: {
  start?: string;
  onStop?: (() => void) | null;
}) {
  const [value, setValue] = useState(start);
  useEffect(() => {
    state.empty = () => setValue("");
  }, []);
  return (
    <FrappUi>
      <AskField
        field={createRef()}
        value={value}
        onChange={setValue}
        onSend={onSend}
        onStop={onStop}
        unmet={null}
        attach={NO_ATTACHMENTS}
        attachKinds={[]}
      />
    </FrappUi>
  );
}

const byLabel = (label: string) =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" && node.props.accessibilityLabel === label,
  );
const press = async (label: string) => {
  const [node] = byLabel(label);
  await act(async () => node!.props.onPress());
};
const redraw = async () => {
  await act(async () => tree!.update(<Field />));
};
const shown = (words: string) =>
  tree!.root.findAll(
    (node) => typeof node.type === "string" && node.props.children === words,
  ).length > 0;

describe("dictation in Ask's field on the phone", () => {
  it("puts a mic before Send, with no star", () => {
    act(() => {
      tree = create(<Field />);
    });
    expect(byLabel(DICTATION_COPY.dictate)).toHaveLength(1);
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" && node.props.name === "suggested",
      ),
    ).toHaveLength(0);
  });

  it("shows no mic where the phone can't dictate", () => {
    state.available = false;
    act(() => {
      tree = create(<Field />);
    });
    expect(byLabel(DICTATION_COPY.dictate)).toHaveLength(0);
  });

  it("listens with cancel, Stop and a ready Send", async () => {
    act(() => {
      tree = create(<Field />);
    });
    await press(DICTATION_COPY.dictate);
    expect(state.start).toHaveBeenCalledOnce();
    state.phase = "listening";
    await redraw();
    expect(byLabel(ASK_COPY.placeholder)).toHaveLength(0);
    expect(byLabel(DICTATION_COPY.cancel)).toHaveLength(1);
    expect(byLabel(DICTATION_COPY.stop)).toHaveLength(1);
    const [send] = byLabel(ASK_COPY.send);
    expect(send!.props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("doesn't start listening on the second tap of Send", async () => {
    vi.useFakeTimers();
    try {
      act(() => {
        tree = create(<Field start="Who has the keys?" />);
      });
      // The page empties the field as it sends.
      onSend.mockImplementationOnce(() => state.empty?.());
      await press(ASK_COPY.send);
      await press(DICTATION_COPY.dictate);
      expect(state.start).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      await press(DICTATION_COPY.dictate);
      expect(state.start).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("is there while a question is answered, and its own Stop comes first", async () => {
    const onStop = vi.fn();
    const draw = async () => {
      await act(async () => {
        const field = <Field onStop={onStop} />;
        if (tree) tree.update(field);
        else tree = create(field);
      });
    };
    await draw();
    expect(byLabel(DICTATION_COPY.dictate)).toHaveLength(1);
    expect(byLabel(ASK_COPY.stop)).toHaveLength(1);
    state.phase = "listening";
    await draw();
    expect(byLabel(ASK_COPY.send)).toHaveLength(0);
    await press(DICTATION_COPY.stop);
    expect(state.finish).toHaveBeenCalledOnce();
    expect(onStop).not.toHaveBeenCalled();
  });

  it("sends what was heard once Send stops it", async () => {
    act(() => {
      tree = create(<Field />);
    });
    state.phase = "listening";
    await redraw();
    await press(ASK_COPY.send);
    expect(state.finish).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => state.options!.onText("Tidied."));
    state.phase = "idle";
    await redraw();
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("drops a held Send when cancel is pressed", async () => {
    act(() => {
      tree = create(<Field />);
    });
    state.phase = "listening";
    await redraw();
    await press(ASK_COPY.send);
    await press(DICTATION_COPY.cancel);
    expect(state.cancel).toHaveBeenCalledOnce();
    state.phase = "idle";
    await redraw();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("puts the words in the field, with nothing to put back", async () => {
    act(() => {
      tree = create(<Field />);
    });
    await press(DICTATION_COPY.dictate);
    await act(async () => state.options!.onText("Rides at six."));
    const [after] = byLabel(ASK_COPY.placeholder);
    expect(after!.props.value).toBe("Rides at six.");
    expect(
      tree!.root.findAll((node) => node.props.testID === "composer-dictated"),
    ).toHaveLength(0);
  });

  // The mic is gone with the first word, so this is the only way to go on.
  it("dictates on to a question already started from its plus, where the cursor was", async () => {
    act(() => {
      tree = create(<Field start="Who drives? Bring cones." />);
    });
    expect(byLabel(DICTATION_COPY.dictate)).toHaveLength(0);
    act(() =>
      byLabel(ASK_COPY.placeholder)[0]!.props.onSelectionChange({
        nativeEvent: { selection: { start: 12, end: 12 } },
      }),
    );
    await act(async () =>
      byLabel(ASK_ATTACH_COPY.attach)[0]!.props.onPress({
        nativeEvent: { pageX: 0, pageY: 0 },
      }),
    );
    await press(DICTATION_COPY.dictate);
    expect(state.start).toHaveBeenCalledOnce();
    await act(async () => state.options!.onText("Rides at six."));
    expect(byLabel(ASK_COPY.placeholder)[0]!.props.value).toBe(
      "Who drives? Rides at six. Bring cones.",
    );
  });

  it("stops the voice line and its clock while Frapp tidies what it heard", async () => {
    act(() => {
      tree = create(<Field />);
    });
    const level = () =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "composer-level",
      ).length;
    state.phase = "listening";
    await redraw();
    expect(level()).toBe(1);
    state.phase = "cleaning";
    await redraw();
    expect(level()).toBe(0);
    expect(byLabel(DICTATION_COPY.cancel)).toHaveLength(1);
  });

  it("says why a try ended, with Open Settings where the mic is off", async () => {
    state.notice = "denied";
    act(() => {
      tree = create(<Field />);
    });
    expect(shown(DICTATION_COPY.notice.denied)).toBe(true);
    expect(shown(DICTATION_COPY.openSettings)).toBe(true);
  });
});
