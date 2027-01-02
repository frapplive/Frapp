import { ProgressRing } from "@repo/ui/phone/progress";
import {
  AppState,
  Keyboard,
  Platform,
  type AppStateStatus,
} from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StagedPhoto } from "@/lib/chat/use-chat-channel";

const state = vi.hoisted(() => ({
  // Each refresh of a task's mentions list after a send (#7062).
  refreshedMentions: [] as string[],
  offline: false,
  gifsAvailable: true,
  pick: null as unknown,
  picks: [] as number[],
  uploads: [] as { channelId: string; uri: string }[],
  toasts: [] as string[],
  /** The error toasts, with their Try again (#8544). */
  errors: [] as { line: string; retry?: () => void }[],
  /** Toasts taken down, by id. */
  down: [] as number[],
  permissions: ["polls:create"] as string[] | undefined,
  permissionsFailed: false,
  modules: "ready" as "ready" | "loading" | "offline" | "error",
  // The home bar's inset (#7626: the composer owns its bottom edge).
  inset: 0,
  // Dictation (#7628): whether this phone has a recogniser, what it is
  // doing, and what the composer handed it.
  dictation: {
    available: true,
    phase: "idle" as "idle" | "listening" | "cleaning",
    notice: null as string | null,
    words: "",
    options: null as null | {
      clean: (text: string, o: { signal: AbortSignal }) => Promise<unknown>;
      onText: (text: string) => void;
      room: number;
    },
    start: vi.fn(),
    finish: vi.fn(),
    cancel: vi.fn(),
    dismiss: vi.fn(),
  },
  // The camera (#6503): what a shot returns, and a shot Android stranded.
  shot: null as unknown,
  shots: [] as string[],
  recovered: null as unknown,
  /** Whether this phone draws its library inside the app (#9544). */
  inlineLibrary: true,
}));

/** Whether the member asked their phone for less motion. */
const motionAsked = vi.hoisted(() => ({ reduce: false }));
vi.mock("@/lib/use-reduce-motion", () => ({
  useReduceMotion: () => motionAsked.reduce,
}));

/** The tidy pass the channel's composer hands dictation (#7628). */
const tidy = vi.hoisted(() => async () => "Tidied.");
vi.mock("@repo/hooks/use-ask-dictation", () => ({
  useCleanDictation: () => tidy,
}));
vi.mock("@/lib/dictation/use-dictation", () => ({
  DICTATION_LEVEL_SAMPLES: 28,
  useDictation: (options: NonNullable<typeof state.dictation.options>) => {
    state.dictation.options = options;
    const live = {
      get: () => ({
        words: state.dictation.words,
        levels: [0.2, 0.9],
        seconds: 3,
      }),
      subscribe: () => () => undefined,
    };
    return {
      available: state.dictation.available,
      phase: state.dictation.phase,
      live,
      notice: state.dictation.notice,
      start: state.dictation.start,
      finish: state.dictation.finish,
      cancel: state.dictation.cancel,
      dismiss: state.dictation.dismiss,
    };
  },
  useDictationLive: (live: { get: () => unknown }) => live.get(),
}));

vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: "SafeAreaProvider",
  SafeAreaView: "SafeAreaView",
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: state.inset, left: 0 }),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  // The plus's Poll row (4g2): the member's role and the chapter's modules.
  useMyPermissions: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
    isError: state.permissionsFailed,
  }),
  useCurrentChapter: () => ({ data: null, fetchStatus: "idle" }),
  useChapterModulesRead: () => ({
    status: state.modules,
    isEnabled: () => true,
    pollsEnabled: true,
    retry: vi.fn(),
  }),
  paidWriteHold: () => ({ hold: null, loading: false, chatOnly: false }),
  useChatOnly: () => false,
  useConversationPeople: () => null,
  useRequestChatUploadUrls: () => ({ mutateAsync: vi.fn() }),
  useGifAvailability: () => ({
    available: state.gifsAvailable,
    provider: "KLIPY",
  }),
  gifToSend: (gif: { id: string }, provider: string) => ({
    id: gif.id,
    provider,
  }),
  useAutoplayGifs: () => true,
  useNowDate: () => new Date("2026-12-05T12:00:00Z"),
}));
// The GIF picker reads these from their own files.
vi.mock("@repo/hooks/autoplay-gifs", () => ({ useAutoplayGifs: () => true }));
vi.mock("@repo/hooks/use-gifs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGifSearch: () => ({
    results: [
      {
        id: "g1",
        title: "Wave",
        preview: { url: "https://gifs.test/g1.webp", width: 1, height: 1 },
      },
    ],
    isLoading: false,
    isSearching: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useGifFavorites: () => ({
    favorites: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isStarred: () => false,
  }),
  useToggleGifFavorite: () => ({ mutate: vi.fn() }),
}));
// An edit's `+` links read as the label a pick writes (#6990).
vi.mock("@repo/hooks/record-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // The `+` list's reads, which need a query client.
  useRecordMentionsOn: () => ({
    tasks: false,
    events: false,
    documents: false,
    any: false,
  }),
  useRecordMentionOptions: () => ({ options: [], isLoading: false }),
  useRecordMentionLabelFor: () => () => "+Ride list",
}));
// What went out, for the tasks it links (#7062).
vi.mock("@repo/hooks/task-mentions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRefreshTaskMentionsAfterSend: () => (content: string) =>
    state.refreshedMentions.push(content),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@/lib/camera-settings", () => ({
  offerCameraSettings: (reason: string) =>
    state.toasts.push(`settings:${reason}`),
}));
vi.mock("@/lib/chat/attachment-upload", () => ({
  CHAT_PHOTO_LIMIT: 3,
  takeChatPhotoFor: async (channelId: string, opened?: () => void) => {
    state.shots.push(channelId);
    opened?.();
    return state.shot;
  },
  recoverChatPhotos: async (scope: string) => {
    state.shots.push(`recover:${scope}`);
    return state.recovered;
  },
  pickChatPhotos: async (limit: number, opened?: () => void) => {
    state.picks.push(limit);
    opened?.();
    return state.pick;
  },
  // A pick's uploads, one per photo: each records itself when it runs.
  uploadChatPick: (
    channelId: string,
    picked: readonly { previewUri: string; fileName?: string }[],
    _requestUploadUrls?: unknown,
    options?: { forThread?: boolean },
  ) => picked.map((photo) => async () => uploadOne(channelId, photo, options)),
}));
async function uploadOne(
  channelId: string,
  photo: { previewUri: string; fileName?: string },
  options?: { forThread?: boolean },
) {
  {
    state.uploads.push({
      channelId,
      uri: photo.previewUri,
      ...(options?.forThread ? { forThread: true } : {}),
    });
    if (options?.forThread) {
      return {
        status: "attached",
        attachment: {
          storagePath: `chapters/${channelId}/${photo.fileName ?? "photo.jpg"}`,
          filename: photo.fileName ?? "photo.jpg",
          contentType: "image/jpeg",
          byteSize: 1024,
        },
      };
    }
    return { status: "cancelled" };
  }
}
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));
// The system's library, which only a phone can draw.
vi.mock("@/modules/photo-picker", () => ({
  PhotoLibrary: "PhotoLibrary",
  isPhotoLibraryAvailable: () => state.inlineLibrary,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "member-a" }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string; tone?: "error"; retry?: () => void }) => {
      if (message.tone) state.errors.push(message);
      state.toasts.push(message.line);
    },
    (id: number) => state.down.push(id),
  ),
}));

import {
  ASK_COPY,
  ASK_POST_COPY,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  COMPOSER_CARD_WORDS,
  CONTROL_WORDS,
  COMPOSER_WORDS,
  CREATE_CARD_WORDS,
  GIF_PICKER_WORDS,
  taskMentionToken,
  tooLongRefusal,
} from "@repo/validation";
import { FORWARD_UNAVAILABLE_BODY } from "@repo/hooks/forward-destinations";
import { forgetCreateDrafts, keepCreateDraft } from "@repo/hooks/create-drafts";
import { screenText } from "@/test/screen-text";
import { Face } from "@repo/ui/phone/face";
import { composerAnatomy, size, timing } from "@repo/theme/phone";
import { FrappUi } from "@/frapp/ui/provider";
import type { ComposerSendLater } from "@repo/hooks/composer-send-later";
import { errorCopy } from "@repo/hooks/error-copy";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { composerSendFailure } from "@repo/chat-core/failed-send-notice";
import { flatStyle } from "@/test/flat-style";
import { Composer } from "./composer";
import {
  composerCardSendError,
  gifComposerCard,
} from "@repo/chat-core/composer-card";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import {
  type ComponentProps,
  Fragment,
  type ReactElement,
  useState,
} from "react";
import { Symbol } from "@repo/ui/phone/symbol";
import {
  COMPOSER_SIZED_PARTS,
  statesFor,
  composerStateSends,
  composerStateTarget,
  type ComposerState,
} from "@repo/chat-core/composer-states";
import {
  plusCreateRows,
  type PlusMenuRowCommand,
} from "@repo/chat-core/plus-menu";
import {
  type ComposerAttach,
  type ComposerLibrary,
  useComposerAttach,
  useThreadAttach,
} from "./composer-attach";
import { uploadName } from "./composer-uploads";
import {
  dropAllStagedPhotos,
  stagedPhotosEra,
  stagedPhotosScope,
  stagePhotos,
} from "@/lib/chat/staged-photos";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import { pickedPhoto } from "@/test/picked-photo";
import { androidBack } from "@/test/android-back";
import { BehindPage } from "@repo/ui/phone/in-front";
import { Layer } from "@repo/ui/phone/layer";
import { withTiming } from "react-native-reanimated";
import {
  KeyboardPanelPlace,
  resetKeyboardStoodForTests,
} from "@/lib/keyboard-panel";
import { captureUiEvent } from "@repo/observability/identified-posthog";

function photo(
  key: string,
  status: StagedPhoto["status"] = "ready",
): StagedPhoto {
  return {
    key,
    ...pickedPhoto(`file:///${key}.jpg`),
    status,
    progress: status === "ready" ? 1 : 0.4,
    attachment: null,
    reason: status === "failed" ? "Couldn't upload that photo." : null,
    retryable: status === "failed",
  };
}

// Each test starts with a phone that can dictate, idle, and no camera shot.
beforeEach(() => {
  Object.assign(state.dictation, {
    available: true,
    phase: "idle",
    notice: null,
    words: "",
    options: null,
  });
  for (const fn of ["start", "finish", "cancel", "dismiss"] as const) {
    state.dictation[fn].mockClear();
  }
  state.shot = null;
  state.shots = [];
  state.recovered = null;
  dropAllStagedPhotos();
});

function attachOf(over: Partial<ComposerAttach> = {}): ComposerAttach {
  return {
    photos: [],
    pickPhotos: vi.fn(),
    photoOff: null,
    removePhoto: vi.fn(),
    retryPhoto: vi.fn(),
    tray: { take: vi.fn(() => []), putBack: vi.fn(), waitingNow: () => 0 },
    gif: { provider: "KLIPY", send: vi.fn(), off: null },
    create: null,
    library: libraryOf(),
    takePhoto: vi.fn(),
    ...over,
  };
}

/** The library the plus opens, as `useLibraryPicks` hands it, on a phone that draws it. */
function libraryOf(over: Partial<ComposerLibrary> = {}): ComposerLibrary {
  return {
    limit: 10,
    library: { current: null },
    onPick: vi.fn(),
    onUnpick: vi.fn(),
    opened: vi.fn(),
    closed: vi.fn(),
    inline: true,
    onUnavailable: vi.fn(),
    ...over,
  };
}

/** The card's grabber and row, and its row alone (`composer-panel.tsx`). */
const HEAD = 64;
const HEAD_ONLY = 56;

/** The plus's forms as the channel screen hands them (4g3), all ready. */
function createOf(
  over: Partial<NonNullable<ComposerAttach["create"]>> = {},
): NonNullable<ComposerAttach["create"]> {
  return {
    context: {
      forms: [
        { command: "poll", roleAllows: true },
        { command: "event", roleAllows: true },
        { command: "find_time", roleAllows: true },
        { command: "task", roleAllows: true },
      ],
      moduleStatus: "ready",
      isModuleEnabled: () => true,
      offline: false,
      roleRetryHint: "",
    },
    drafts: new Set(),
    onOpen: vi.fn(),
    ...over,
  };
}

/**
 * The phone composer's plus (#6995, step 4g; #9544): the phone's library
 * where the keyboard was, its pills over the bar, the photos waiting above
 * the field, and the GIF sheet. Words from the shared constants.
 */
describe("the composer's plus on the phone", () => {
  const focusField = vi.fn();
  let tree: ReactTestRenderer | undefined;
  /** Another page covers the composer's. */
  let behind = false;
  /** A sheet, a menu or a photo is open over the chat. */
  let over = false;
  /** Its screen has a place for the panel, as a channel's has. */
  let placed = false;
  let back: ReturnType<typeof androidBack>;
  beforeEach(() => {
    state.toasts = [];
    behind = false;
    over = false;
    placed = false;
    back = androidBack();
    resetKeyboardStoodForTests();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (props: Partial<Parameters<typeof Composer>[0]> = {}) => {
    const Place = placed ? KeyboardPanelPlace : Fragment;
    const ui = (
      <FrappUi>
        {over ? (
          <Layer onBack={vi.fn()}>
            <></>
          </Layer>
        ) : null}
        <BehindPage value={behind}>
          <Place>
            <Composer
              placeholder="Message # Brothers"
              draft=""
              onDraft={vi.fn()}
              onSend={vi.fn()}
              canSend
              error={null}
              mentions={null}
              {...props}
            />
          </Place>
        </BehindPage>
      </FrappUi>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else
        tree = create(ui, {
          // Where the plus sits on the screen, as `measureInWindow` reads it,
          // and the field's focus.
          createNodeMock: () => ({
            measureInWindow: (
              done: (x: number, y: number, w: number, h: number) => void,
            ) => done(16, 700, 32, 32),
            focus: focusField,
          }),
        });
    });
  };
  const byLabel = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );
  const press = async (label: string) => {
    const [node] = byLabel(label);
    expect(node, label).toBeDefined();
    await act(async () =>
      node!.props.onPress?.({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  /** The system's library, stood in for by name. */
  const libraries = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "PhotoLibrary");
  const byTestID = (testID: string) =>
    tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === testID,
    );
  const card = () => byTestID("composer-library")[0]!;
  const grid = () => byTestID("library-grid")[0]!;
  const pills = () => byTestID("composer-pills");
  /** How much of the card is on screen, of the 874 it is laid out at. */
  const cardShows = () => {
    const { height, transform } = flatStyle(card().props.style) as {
      height: number;
      transform: [{ translateY: number }];
    };
    return height - transform[0].translateY;
  };
  const sendButton = () => byLabel(COMPOSER_WORDS.send)[0]!;

  it("draws no plus without anything to add", async () => {
    await draw();
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
  });

  it("opens the phone's library where the keyboard was, and becomes an X (#9544)", async () => {
    const library = libraryOf();
    vi.mocked(Keyboard.dismiss).mockClear();
    await draw({ attach: attachOf({ library }) });
    // Brought up at the first open, not before.
    expect(libraries()).toHaveLength(0);
    expect(card().props.pointerEvents).toBe("none");

    await press(COMPOSER_WORDS.add);
    expect(Keyboard.dismiss).toHaveBeenCalledOnce();
    expect(library.opened).toHaveBeenCalledOnce();
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
    const [x] = byLabel(CONTROL_WORDS.close);
    expect(x!.props.accessibilityState.expanded).toBe(true);
    expect(x!.findByType(Symbol).props.name).toBe("close");
    expect(libraries()[0]!.props).toMatchObject({
      limit: 10,
      shown: true,
      expanded: false,
      onPick: library.onPick,
      onUnpick: library.onUnpick,
    });
    expect(card().props.pointerEvents).toBe("auto");
    // The card's row: Camera and GIF, and the button that pulls it up.
    expect(byLabel(COMPOSER_WORDS.camera)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.showAll)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.photos)).toHaveLength(0);

    await press(CONTROL_WORDS.close);
    expect(library.closed).toHaveBeenCalledOnce();
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
    // Kept, and told it is off the screen.
    expect(libraries()[0]!.props.shown).toBe(false);
    expect(cardShows()).toBe(0);
  });

  it("opens about two fifths of the window high before any keyboard has shown", async () => {
    await draw({ attach: attachOf() });
    await press(COMPOSER_WORDS.add);
    expect(cardShows()).toBe(350);
    // The grid is what the card's row leaves of it.
    expect(flatStyle(grid().props.style).height).toBe(350 - HEAD);
  });

  it("is there whole at once in an open keyboard's place, so the bar never moves", async () => {
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
    vi.mocked(Keyboard.metrics).mockReturnValue({
      screenX: 0,
      screenY: 538,
      width: 402,
      height: 336,
    });
    vi.mocked(withTiming).mockClear();
    try {
      await draw({ attach: attachOf() });
      await press(COMPOSER_WORDS.add);
      expect(cardShows()).toBe(336);
      expect(withTiming).not.toHaveBeenCalledWith(336, expect.anything());
    } finally {
      vi.mocked(Keyboard.isVisible).mockReturnValue(false);
      vi.mocked(Keyboard.metrics).mockReturnValue(undefined);
    }
  });

  it("pulls up to the whole card: Camera and a white Done, no GIF, and only the card for a screen reader", async () => {
    await draw({ attach: attachOf() });
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.showAll);
    expect(libraries()[0]!.props.expanded).toBe(true);
    expect(cardShows()).toBe(874);
    expect(flatStyle(grid().props.style).height).toBe(874 - HEAD);
    expect(card().props.accessibilityViewIsModal).toBe(true);
    expect(byLabel(COMPOSER_WORDS.camera)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.showAll)).toHaveLength(0);

    await press(COMPOSER_WORDS.done);
    expect(libraries()[0]!.props.expanded).toBe(false);
    expect(cardShows()).toBe(350);
    expect(flatStyle(grid().props.style).height).toBe(350 - HEAD);
    expect(card().props.accessibilityViewIsModal).toBe(false);
  });

  it("is only ever moved, laid out once at its pulled-up height", async () => {
    await draw({ attach: attachOf() });
    const laidOut = () => flatStyle(card().props.style).height;
    expect(laidOut()).toBe(874);
    await press(COMPOSER_WORDS.add);
    expect(laidOut()).toBe(874);
    await press(COMPOSER_WORDS.showAll);
    expect(laidOut()).toBe(874);
    // Nothing on or over the system's library fades.
    expect(flatStyle(card().props.style).opacity).toBeUndefined();
    expect(card().props.entering).toBeUndefined();
  });

  it("follows a pull on its grabber and row: up, back to rest, and away", async () => {
    const library = libraryOf();
    await draw({ attach: attachOf({ library }) });
    await press(COMPOSER_WORDS.add);
    const pull = async (by: number, velocityY = 0) => {
      const { handlers } = tree!.root.find(
        (node) => (node.type as unknown) === "GestureDetector",
      ).props.gesture as {
        handlers: Record<string, (event?: object) => void>;
      };
      await act(async () => {
        handlers.onStart!();
        handlers.onUpdate!({ translationY: by });
        handlers.onEnd!({ translationY: by, velocityY });
      });
    };
    // A short pull goes back where it was.
    await pull(-20);
    expect(cardShows()).toBe(350);
    expect(libraries()[0]!.props.expanded).toBe(false);
    await pull(-200);
    expect(cardShows()).toBe(874);
    expect(libraries()[0]!.props.expanded).toBe(true);
    // Pulled up, a pull down stops at rest.
    await pull(300);
    expect(cardShows()).toBe(350);
    expect(libraries()[0]!.props.expanded).toBe(false);
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
    // A flick is enough.
    await pull(10, 1200);
    expect(cardShows()).toBe(0);
    expect(library.closed).toHaveBeenCalledOnce();
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
  });

  it("steps down one state at a time on Android's back", async () => {
    await draw({ attach: attachOf() });
    // Closed, back is the page's.
    expect(back.press()).toBe(false);
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.showAll);
    expect(back.press()).toBe(true);
    expect(libraries()[0]!.props.expanded).toBe(false);
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
    expect(back.press()).toBe(true);
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
    expect(back.press()).toBe(false);
  });

  it("closes as Send goes", async () => {
    const library = libraryOf();
    const onSend = vi.fn();
    await draw({
      attach: attachOf({ library }),
      draft: "Rides at six?",
      onSend,
    });
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.send);
    expect(onSend).toHaveBeenCalledOnce();
    expect(library.closed).toHaveBeenCalledOnce();
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
    expect(cardShows()).toBe(0);
  });

  it("closes at once when its screen is no longer in front", async () => {
    const library = libraryOf();
    await draw({ attach: attachOf({ library }) });
    await press(COMPOSER_WORDS.add);
    vi.mocked(withTiming).mockClear();
    behind = true;
    await draw({ attach: attachOf({ library }) });
    expect(library.closed).toHaveBeenCalledOnce();
    expect(cardShows()).toBe(0);
    expect(withTiming).not.toHaveBeenCalledWith(0, expect.anything());
  });

  it("gives way to a sheet, a menu or a photo over the chat, which Android's library would cover", async () => {
    const library = libraryOf();
    const attach = attachOf({ library, create: createOf() });
    await draw({ attach });
    await press(COMPOSER_WORDS.add);
    expect(libraries()[0]!.props.shown).toBe(true);

    over = true;
    await draw({ attach });
    expect(library.closed).toHaveBeenCalledOnce();
    expect(libraries()[0]!.props.shown).toBe(false);
    expect(pills()).toHaveLength(0);

    // It stays closed after, and opens again at a press.
    over = false;
    await draw({ attach });
    expect(libraries()[0]!.props.shown).toBe(false);
    await press(COMPOSER_WORDS.add);
    expect(libraries()[0]!.props.shown).toBe(true);
  });

  it("covers its screen only while it is pulled up, so a screen reader stays on it", async () => {
    placed = true;
    await draw({ attach: attachOf() });
    const content = () => byTestID("keyboard-panel-content")[0]!.props;
    await press(COMPOSER_WORDS.add);
    expect(content().accessibilityElementsHidden).toBe(false);

    await press(COMPOSER_WORDS.showAll);
    expect(content()).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    });

    await press(COMPOSER_WORDS.done);
    expect(content().accessibilityElementsHidden).toBe(false);
  });

  describe("when the field takes the focus", () => {
    const focus = async () => {
      const [field] = tree!.root.findAll(
        (node) => (node.type as unknown) === "TextInput",
      );
      await act(async () => field!.props.onFocus());
    };
    const keyboardSays = async (name: string, height: number) => {
      const heard = vi
        .mocked(Keyboard.addListener)
        .mock.calls.filter(([event]) => event === name);
      await act(async () =>
        heard.forEach(([, run]) =>
          run({ endCoordinates: { height } } as never),
        ),
      );
    };
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("holds its height until the keyboard rests there, then is gone with nothing seen to move", async () => {
      const library = libraryOf();
      await draw({
        attach: attachOf({ library, create: createOf() }),
      });
      await press(COMPOSER_WORDS.add);
      await focus();
      // The plus and the pills go at once; the card holds the bar up.
      expect(library.closed).toHaveBeenCalledOnce();
      expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
      expect(pills()).toHaveLength(0);
      expect(cardShows()).toBe(350);
      await keyboardSays("keyboardWillShow", 350);
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(cardShows()).toBe(350);
      vi.mocked(withTiming).mockClear();
      await keyboardSays("keyboardDidShow", 350);
      expect(cardShows()).toBe(0);
      expect(withTiming).not.toHaveBeenCalled();
    });

    it("glides down to a shorter keyboard", async () => {
      await draw({ attach: attachOf() });
      await press(COMPOSER_WORDS.add);
      await focus();
      vi.mocked(withTiming).mockClear();
      await keyboardSays("keyboardDidShow", 291);
      expect(cardShows()).toBe(0);
      expect(withTiming).toHaveBeenCalledWith(0, expect.anything());
    });

    it("glides down after a short wait when no keyboard is coming (a hardware one)", async () => {
      await draw({ attach: attachOf() });
      await press(COMPOSER_WORDS.add);
      await focus();
      vi.mocked(withTiming).mockClear();
      await act(async () => {
        vi.advanceTimersByTime(499);
      });
      expect(cardShows()).toBe(350);
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(cardShows()).toBe(0);
      expect(withTiming).toHaveBeenCalledWith(0, expect.anything());
    });

    it("opens again from the plus before the keyboard came", async () => {
      await draw({ attach: attachOf() });
      await press(COMPOSER_WORDS.add);
      await focus();
      await press(COMPOSER_WORDS.add);
      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      expect(cardShows()).toBe(350);
      expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
    });
  });

  it("cuts to its places for a member who asked for less motion", async () => {
    motionAsked.reduce = true;
    vi.mocked(withTiming).mockClear();
    try {
      await draw({ attach: attachOf() });
      await press(COMPOSER_WORDS.add);
      expect(withTiming).toHaveBeenCalledWith(
        350,
        expect.objectContaining({ duration: 0 }),
      );
    } finally {
      motionAsked.reduce = false;
    }
  });

  it("keeps the library out behind the camera", async () => {
    const takePhoto = vi.fn();
    await draw({ attach: attachOf({ takePhoto }) });
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.camera);
    expect(takePhoto).toHaveBeenCalledOnce();
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
    expect(cardShows()).toBe(350);
  });

  it("greys Camera with why no photo can be added now, and a press says it", async () => {
    const takePhoto = vi.fn();
    await draw({
      attach: attachOf({ takePhoto, photoOff: "Up to 3" }),
    });
    await press(COMPOSER_WORDS.add);
    const [camera] = byLabel(COMPOSER_WORDS.camera);
    expect(camera!.props.accessibilityHint).toBe("Up to 3");
    await press(COMPOSER_WORDS.camera);
    expect(takePhoto).not.toHaveBeenCalled();
  });

  it("closes for the GIF sheet from GIF, and sends what is picked", async () => {
    const attach = attachOf();
    await draw({ attach });
    expect(byLabel(GIF_PICKER_WORDS.label)).toHaveLength(0);
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.gif);
    expect(cardShows()).toBe(0);
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
    expect(byLabel(GIF_PICKER_WORDS.label)).not.toHaveLength(0);
    expect(byLabel(GIF_PICKER_WORDS.field("KLIPY"))).not.toHaveLength(0);
    await press(GIF_PICKER_WORDS.send("Wave"));
    expect(attach.gif!.send).toHaveBeenCalledWith(
      expect.objectContaining({ id: "g1" }),
    );
    // A pick closes the sheet.
    expect(byLabel(GIF_PICKER_WORDS.label)).toHaveLength(0);
  });

  it("greys GIF offline, and leaves it out where this server has no GIF search", async () => {
    await draw({
      attach: attachOf({
        gif: { provider: "KLIPY", send: vi.fn(), off: "Reconnect first" },
      }),
    });
    await press(COMPOSER_WORDS.add);
    expect(byLabel(COMPOSER_WORDS.gif)[0]!.props.accessibilityHint).toBe(
      "Reconnect first",
    );
    await press(COMPOSER_WORDS.gif);
    expect(byLabel(GIF_PICKER_WORDS.label)).toHaveLength(0);
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);

    await draw({ attach: attachOf({ gif: null }) });
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(0);
  });

  it("takes GIF off the card's row once a photo is picked", async () => {
    await draw({ attach: attachOf() });
    await press(COMPOSER_WORDS.add);
    await draw({ attach: attachOf({ photos: [photo("p1")] }) });
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.camera)).toHaveLength(1);
  });

  it("takes GIF off the card's row while a reply waits", async () => {
    const target = {
      kind: "reply",
      messageId: "m1",
      name: "Maya Kim",
      text: "Hi",
    } as const;
    await draw({ attach: attachOf(), target });
    await press(COMPOSER_WORDS.add);
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.camera)).toHaveLength(1);

    await draw({ attach: attachOf(), target: null });
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(1);
  });

  it("is its row alone on a phone that can't draw its library here: Photos, Camera and GIF", async () => {
    const attach = attachOf({
      library: libraryOf({ inline: false }),
      takePhoto: vi.fn(),
    });
    await draw({ attach });
    await press(COMPOSER_WORDS.add);
    expect(libraries()).toHaveLength(0);
    expect(
      tree!.root.findAll(
        (node) => (node.type as unknown) === "GestureDetector",
      ),
    ).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.showAll)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.gif)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.camera)).toHaveLength(1);
    // Its row and no more, over the home bar.
    expect(cardShows()).toBe(HEAD_ONLY);
    expect(back.press()).toBe(true);
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.photos);
    expect(attach.pickPhotos).toHaveBeenCalledOnce();
  });

  it("falls to its row alone when the system's library can't be shown after all", async () => {
    await draw({ attach: attachOf() });
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.showAll);
    await draw({ attach: attachOf({ library: libraryOf({ inline: false }) }) });
    expect(libraries()).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.photos)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.done)).toHaveLength(0);
    expect(cardShows()).toBe(HEAD_ONLY);
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
  });

  it("offers no plus while the send is held (a thread's reply offline)", async () => {
    await draw({ attach: attachOf(), hold: "Offline" });
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
  });

  it("closes the library when its plus goes (the send became held)", async () => {
    const library = libraryOf();
    await draw({ attach: attachOf({ library }) });
    await press(COMPOSER_WORDS.add);
    await draw({ attach: attachOf({ library }), hold: "Offline" });
    expect(library.closed).toHaveBeenCalledOnce();
    await draw({ attach: attachOf({ library }) });
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
  });

  it("greys the plus while a card waits, and a press says to send it first", async () => {
    const library = libraryOf();
    await draw({
      attach: attachOf({ library }),
      target: {
        kind: "card",
        card: gifComposerCard({
          id: "wave",
          url: "https://static.klipy.com/wave.gif",
          width: 320,
          height: 180,
          title: "wave",
        } as Parameters<typeof gifComposerCard>[0]),
      },
      card: { onEdit: vi.fn(), onRemove: vi.fn(), onSend: vi.fn() },
    });
    const [plus] = byLabel(COMPOSER_WORDS.add);
    expect(plus!.props.accessibilityHint).toBe(
      COMPOSER_CARD_WORDS.sendFirst("GIF"),
    );
    expect(plus!.props.disabled).toBeFalsy();
    await press(COMPOSER_WORDS.add);
    expect(library.opened).not.toHaveBeenCalled();
    expect(byLabel(CONTROL_WORDS.close)).toHaveLength(0);
    expect(screenText(tree!)).toContain(COMPOSER_CARD_WORDS.sendFirst("GIF"));
  });

  describe("its pills", () => {
    const labels = () =>
      pills()[0]!
        .findAll(
          (node) =>
            typeof node.type === "string" &&
            node.props.accessibilityRole === "button",
        )
        .map((node) => node.props.accessibilityLabel as string);

    it("stand over the bar with the library, in web's order and words, and open each form (4g2, 4g3)", async () => {
      const create = createOf();
      const library = libraryOf();
      await draw({ attach: attachOf({ create, library }) });
      expect(pills()).toHaveLength(0);
      await press(COMPOSER_WORDS.add);
      expect(labels()).toEqual(["Poll", "Event", "Find a time", "Task"]);
      // Inside the foot, over the glass: the conversation gives them room.
      const above = tree!.root.find(
        (node) =>
          typeof node.type === "string" && node.props.testID === "drop-above",
      );
      expect(
        above.findAll((node) => node.props.testID === "composer-pills"),
      ).not.toHaveLength(0);
      // They come and go with the card.
      expect(pills()[0]!.props.entering.animation).toBe("FadeInDown");
      await press("Event");
      expect(create.onOpen).toHaveBeenCalledWith("event");
      expect(library.closed).toHaveBeenCalledOnce();
      expect(pills()).toHaveLength(0);
      await press(COMPOSER_WORDS.add);
      await press("Find a time");
      expect(create.onOpen).toHaveBeenCalledWith("find_time");
    });

    it("leave a form out for a role that can't make one", async () => {
      await draw({
        attach: attachOf({
          create: createOf({
            context: {
              ...createOf().context,
              forms: [
                { command: "poll", roleAllows: false },
                { command: "event", roleAllows: true },
                { command: "task", roleAllows: false },
              ],
            },
          }),
        }),
      });
      await press(COMPOSER_WORDS.add);
      expect(labels()).toEqual(["Event"]);
    });

    it("grey Event and Task offline, where a poll and a Find a time still queue (4g3)", async () => {
      const create = createOf({
        context: { ...createOf().context, offline: true },
      });
      await draw({ attach: attachOf({ create }) });
      await press(COMPOSER_WORDS.add);
      const hint = (label: string) =>
        byLabel(label)[0]!.props.accessibilityHint as string | undefined;
      expect(hint("Poll")).toBeUndefined();
      expect(hint("Event")).toBe("Reconnect first");
      expect(hint("Find a time")).toBeUndefined();
      expect(hint("Task")).toBe("Reconnect first");
      await press("Event");
      expect(create.onOpen).not.toHaveBeenCalled();
      // Still out: the press only said why.
      expect(labels()).toContain("Event");
    });

    it("carry a dot, and say Draft, while a form keeps one", async () => {
      await draw({
        attach: attachOf({ create: createOf({ drafts: new Set(["poll"]) }) }),
      });
      await press(COMPOSER_WORDS.add);
      expect(labels()).toContain(`Poll, ${CREATE_CARD_WORDS.draft}`);
      expect(
        tree!.root.findAll(
          (node) =>
            typeof node.type === "string" &&
            String(node.props.testID).startsWith("composer-pill-draft-"),
        ),
      ).toHaveLength(1);
    });

    it("are gone, not grey, while a reply or a photo waits", async () => {
      const create = createOf();
      await draw({
        attach: attachOf({ create }),
        target: {
          kind: "reply",
          messageId: "m1",
          name: "Maya Kim",
          text: "Hi",
        },
      });
      await press(COMPOSER_WORDS.add);
      expect(byLabel(CONTROL_WORDS.close)).toHaveLength(1);
      expect(pills()).toHaveLength(0);

      await draw({ attach: attachOf({ create }), target: null });
      expect(pills()).toHaveLength(1);
      await draw({
        attach: attachOf({ create, photos: [photo("p1")] }),
        target: null,
      });
      expect(pills()).toHaveLength(0);
    });

    it("are none in a thread's reply, which has no forms", async () => {
      await draw({ attach: attachOf({ create: null }) });
      await press(COMPOSER_WORDS.add);
      expect(pills()).toHaveLength(0);
    });
  });

  it("opens the GIF sheet straight from the plus where a GIF is all it holds (a thread's reply)", async () => {
    await draw({ attach: attachOf({ pickPhotos: null }) });
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
    await press(COMPOSER_WORDS.sendGif);
    expect(libraries()).toHaveLength(0);
    expect(byLabel(GIF_PICKER_WORDS.label)).not.toHaveLength(0);
  });

  it("draws no plus where a GIF is all it would hold and none can be sent", async () => {
    await draw({ attach: attachOf({ pickPhotos: null, gif: null }) });
    expect(byLabel(COMPOSER_WORDS.sendGif)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
  });

  it("greys Send while the send needs something, and says what on a press (#6989)", async () => {
    const onSend = vi.fn();
    const said = () =>
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.props.accessibilityRole === "alert",
      );
    await draw({ draft: "Rides at six?", needs: "Add someone first", onSend });
    expect(sendButton().props.accessibilityState.disabled).toBe(true);
    expect(sendButton().props.accessibilityHint).toBe("Add someone first");
    // Grey, but still takes the press that says why.
    expect(sendButton().props.disabled).toBeFalsy();
    expect(said()).toHaveLength(0);
    await press(COMPOSER_WORDS.send);
    expect(onSend).not.toHaveBeenCalled();
    expect(said()).toHaveLength(1);
    // Met: the line goes and Send sends.
    await draw({ draft: "Rides at six?", needs: null, onSend });
    expect(said()).toHaveLength(0);
    expect(sendButton().props.disabled).toBeFalsy();
    await press(COMPOSER_WORDS.send);
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("waits with its words in the box while the send is on its way (#6989)", async () => {
    const onSend = vi.fn();
    await draw({
      draft: "Rides at six?",
      busy: true,
      onSend,
      attach: attachOf(),
    });
    const [field] = tree!.root.findAll(
      (node) => (node.type as unknown) === "TextInput",
    );
    expect(field!.props.value).toBe("Rides at six?");
    expect(field!.props.editable).toBe(false);
    expect(sendButton().props.disabled).toBe(true);
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
  });

  it("shows the photos waiting inside the box, each with its own remove (#8179)", async () => {
    const attach = attachOf({ photos: [photo("p1"), photo("p2")] });
    await draw({ attach });
    const bar = tree!.root.find(
      (node) => typeof node.type === "string" && node.props.testID === "drop",
    );
    expect(
      bar.findAll((node) => node.props.testID === "composer-uploads").length,
    ).toBeGreaterThan(0);
    // No card of their own over the box.
    expect(
      tree!.root.findAll((node) => node.props.testID === "composer-over"),
    ).toHaveLength(0);
    expect(byLabel(uploadName(0))).toHaveLength(1);
    await press(COMPOSER_WORDS.removeFile(uploadName(1)));
    expect(attach.removePhoto).toHaveBeenCalledWith("p2");
  });

  it("names a video in the one count and says how long it runs (#9544)", async () => {
    const video = { ...photo("v1"), video: { seconds: 42 } };
    await draw({ attach: attachOf({ photos: [photo("p1"), video] }) });
    expect(byLabel(uploadName(0))).toHaveLength(1);
    const [tile] = byLabel("Video 2");
    expect(tile).toBeDefined();
    expect(screenText(tree!)).toContain("0:42");
    expect(byLabel(COMPOSER_WORDS.removeFile("Video 2"))).toHaveLength(1);
  });

  it("draws a pick the phone is still copying out as a plain tile under its ring", async () => {
    const coming = { ...photo("p1", "uploading"), previewUri: "", progress: 0 };
    await draw({ attach: attachOf({ photos: [coming] }) });
    const [tile] = byLabel(COMPOSER_WORDS.uploading(uploadName(0)));
    expect(tile!.findAllByType(ProgressRing).length).toBeGreaterThan(0);
    // No picture yet, and no file's symbol and name in its place.
    expect(
      tile!.findAll((node) => (node.type as unknown) === "ExpoImage"),
    ).toHaveLength(0);
    expect(tile!.findAllByType(Symbol)).toHaveLength(0);
    expect(
      tile!.findAll((node) => (node.type as unknown) === "Text"),
    ).toHaveLength(0);
  });

  it("sends photos with no words, and a thread's reply waits while one is still going up", async () => {
    await draw({ attach: attachOf({ photos: [photo("p1")] }) });
    expect(sendButton().props.disabled).toBeFalsy();

    await draw({ attach: attachOf({ photos: [photo("p1", "uploading")] }) });
    const [going] = byLabel(COMPOSER_WORDS.uploading(uploadName(0)));
    // Grey, with a ring that fills with what has gone up (#8179).
    expect(going!.props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 40,
    });
    expect(going!.findAllByType(ProgressRing).length).toBeGreaterThan(0);
    // Grey, and a press says why over the box (#7626, as web's).
    expect(sendButton().props.accessibilityState.disabled).toBe(true);
    expect(sendButton().props.accessibilityHint).toBe(
      COMPOSER_WORDS.stillUploading,
    );
    await press(COMPOSER_WORDS.send);
    expect(screenText(tree!)).toContain(COMPOSER_WORDS.stillUploading);
  });

  it("says a file didn't upload where a video is what failed", async () => {
    const failed = {
      ...photo("v1", "failed"),
      video: { seconds: 9, name: "v1" },
    };
    await draw({ attach: attachOf({ photos: [failed] }) });
    expect(sendButton().props.accessibilityHint).toBe(
      COMPOSER_WORDS.filesFailed(1),
    );
    await draw({ attach: attachOf({ photos: [photo("p1", "failed")] }) });
    expect(sendButton().props.accessibilityHint).toBe(
      COMPOSER_WORDS.photosFailed(1),
    );
  });

  it("is ready to send as soon as photos are in the box, though one is going up or failed (#9543)", async () => {
    const onSend = vi.fn();
    await draw({
      onSend,
      attach: attachOf({
        sendsAhead: true,
        photos: [photo("p1", "uploading"), photo("p2", "failed")],
      }),
    });
    expect(sendButton().props.accessibilityState?.disabled).toBeFalsy();
    await press(COMPOSER_WORDS.send);
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("turns no ring on photos waiting for a signal", async () => {
    await draw({
      attach: attachOf({
        sendsAhead: true,
        offline: true,
        photos: [photo("p1", "uploading")],
      }),
    });
    const [waiting] = byLabel(COMPOSER_WORDS.uploading(uploadName(0)));
    expect(waiting!.findAllByType(ProgressRing)).toHaveLength(0);
  });

  it("draws nothing for a pick while its library is open, though Send waits for it", async () => {
    await draw({
      draft: "Rides at six?",
      attach: attachOf({ sendsAhead: true, picking: true }),
    });
    expect(byLabel(COMPOSER_WORDS.photosComing)).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: "composer-uploads" })).toEqual(
      [],
    );
    expect(sendButton().props.accessibilityState.disabled).toBe(true);
  });

  it("holds a tile for photos still coming once the picker has closed, and Send waits for them (Paul, 2026-12-19)", async () => {
    await draw({
      draft: "Rides at six?",
      attach: attachOf({ picking: true, coming: true }),
    });
    const [coming] = byLabel(COMPOSER_WORDS.photosComing);
    expect(coming!.props.accessibilityState).toEqual({ busy: true });
    expect(sendButton().props.accessibilityState.disabled).toBe(true);
    expect(sendButton().props.accessibilityHint).toBe(
      COMPOSER_WORDS.stillUploading,
    );
    // The photos take its place as they land.
    await draw({
      draft: "Rides at six?",
      attach: attachOf({ picking: false, photos: [photo("p1", "uploading")] }),
    });
    expect(byLabel(COMPOSER_WORDS.photosComing)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.uploading(uploadName(0)))).toHaveLength(1);
  });

  it("brings the keyboard up when a pick's photos land in the box, and only then (#8354)", async () => {
    focusField.mockClear();
    await draw({ attach: attachOf({ landed: 0 }) });
    expect(focusField).not.toHaveBeenCalled();
    // Photos put back after a send that didn't go aren't a pick.
    await draw({ attach: attachOf({ landed: 0, photos: [photo("p1")] }) });
    expect(focusField).not.toHaveBeenCalled();
    await draw({
      attach: attachOf({ landed: 1, photos: [photo("p1"), photo("p2")] }),
    });
    expect(focusField).toHaveBeenCalledOnce();
    await draw({ attach: attachOf({ landed: 1, photos: [photo("p1")] }) });
    expect(focusField).toHaveBeenCalledOnce();
  });

  it("brings the keyboard up for Reply and Edit, picked again too (#8755)", async () => {
    focusField.mockClear();
    const reply = () => ({
      kind: "reply" as const,
      messageId: "m1",
      name: "Maya",
      text: "Rides at six?",
    });
    const waiting = reply();
    await draw();
    expect(focusField).not.toHaveBeenCalled();
    await draw({ target: waiting });
    expect(focusField).toHaveBeenCalledTimes(1);
    // Drawn again with nothing new picked.
    await draw({ target: waiting, draft: "Yes" });
    expect(focusField).toHaveBeenCalledTimes(1);
    await draw({ target: reply(), draft: "Yes" });
    expect(focusField).toHaveBeenCalledTimes(2);
    await draw({
      target: { kind: "edit", messageId: "m2", text: "Rides at seven?" },
    });
    expect(focusField).toHaveBeenCalledTimes(3);
    await draw({ target: null });
    expect(focusField).toHaveBeenCalledTimes(3);
  });

  it("tries a photo that didn't upload again on a tap", async () => {
    const attach = attachOf({
      photos: [{ ...photo("p1", "failed"), reason: "It didn't upload." }],
    });
    await draw({ attach });
    const name = COMPOSER_WORDS.uploadFailed(uploadName(0));
    expect(byLabel(name)[0]!.props.accessibilityHint).toBe("It didn't upload.");
    await press(name);
    expect(attach.retryPhoto).toHaveBeenCalledWith("p1");
  });
});

describe("what the plus adds (useComposerAttach)", () => {
  type Chat = Parameters<typeof useComposerAttach>[0];
  let seen: ComposerAttach | null = null;
  let tree: ReactTestRenderer | undefined;
  type TakeReply = Parameters<typeof useComposerAttach>[3];
  function Probe({
    chat,
    onSent,
    takeReply,
    openCreate,
  }: {
    chat: Chat;
    onSent?: () => void;
    takeReply?: TakeReply;
    openCreate?: (kind: PlusMenuRowCommand) => void;
  }) {
    seen = useComposerAttach(chat, "ch1", onSent, takeReply, openCreate);
    return null;
  }
  const chatOf = (over: Partial<Chat> = {}): Chat => ({
    photos: [],
    addPhotos: vi.fn(),
    removePhoto: vi.fn(),
    retryPhoto: vi.fn(),
    sendGif: vi.fn(async () => ({ ok: true as const })),
    viewerId: "u1",
    ...over,
  });
  const mount = async (chat: Chat) => {
    await act(async () => {
      tree = create(<Probe chat={chat} />);
    });
    return seen!;
  };
  beforeEach(() => {
    state.offline = false;
    state.gifsAvailable = true;
    state.pick = { status: "cancelled" };
    state.picks = [];
    state.uploads = [];
    state.toasts = [];
    state.permissions = ["polls:create"];
    state.permissionsFailed = false;
    state.modules = "ready";
    forgetCreateDrafts();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    seen = null;
  });

  it("offers no forms without a way to open one", async () => {
    const attach = await mount(chatOf());
    expect(attach.create).toBeNull();
  });

  it("hands the plus the phone's own library, and whether this phone can draw it (#9544)", async () => {
    state.inlineLibrary = true;
    const attach = await mount(chatOf());
    expect(attach.library).toMatchObject({
      inline: true,
      // The test's message holds three.
      limit: 3,
      onPick: expect.any(Function),
      onUnpick: expect.any(Function),
      opened: expect.any(Function),
      closed: expect.any(Function),
    });
    act(() => tree?.unmount());
    state.inlineLibrary = false;
    try {
      expect((await mount(chatOf())).library!.inline).toBe(false);
      // The whole library is still there to open.
      expect(seen!.pickPhotos).toEqual(expect.any(Function));
    } finally {
      state.inlineLibrary = true;
    }
  });

  it("falls back, and records why, when the system's library can't be shown after all", async () => {
    state.inlineLibrary = true;
    vi.mocked(captureUiEvent).mockClear();
    const attach = await mount(chatOf());
    state.inlineLibrary = false;
    try {
      await act(async () =>
        attach.library!.onUnavailable("no-view-controller"),
      );
      expect(seen!.library!.inline).toBe(false);
      expect(captureUiEvent).toHaveBeenCalledWith("photo-library-unavailable", {
        box: "chat",
        reason: "no-view-controller",
      });
    } finally {
      state.inlineLibrary = true;
    }
  });

  it("stages the camera's shot in the tray, for this channel, and sends nothing (#6503)", async () => {
    const chat = chatOf();
    const shot = { previewUri: "file:///shot.jpg", width: 10, height: 10 };
    state.shot = { status: "picked", photos: [shot] };
    const attach = await mount(chat);
    await act(async () => attach.takePhoto!());
    expect(state.shots).toEqual(["ch1"]);
    expect(chat.addPhotos).toHaveBeenCalledOnce();
    expect(vi.mocked(chat.addPhotos).mock.calls[0]![0]).toEqual([
      expect.objectContaining({ previewUri: "file:///shot.jpg" }),
    ]);
    expect(chat.sendGif).not.toHaveBeenCalled();
  });

  it("offers Settings when the camera is off for Frapp", async () => {
    state.shot = { status: "blocked", reason: "Turn the camera on." };
    const attach = await mount(chatOf());
    await act(async () => attach.takePhoto!());
    expect(state.toasts).toEqual(["settings:Turn the camera on."]);
  });

  it("brings back a shot Android stranded behind the camera, unsent, when asked", async () => {
    const chat = chatOf();
    state.recovered = [{ previewUri: "file:///kept.jpg", width: 1, height: 1 }];
    const attach = await mount(chat);
    // Only the composer asks, as it opens: never a screen without one.
    expect(chat.addPhotos).not.toHaveBeenCalled();
    await act(async () => attach.recoverShot!());
    expect(chat.addPhotos).toHaveBeenCalledWith([
      expect.objectContaining({ previewUri: "file:///kept.jpg" }),
    ]);
  });

  it("offers its forms, by the role, the modules and the connection (4g3)", async () => {
    const openCreate = vi.fn();
    await act(async () => {
      tree = create(<Probe chat={chatOf()} openCreate={openCreate} />);
    });
    const made = seen!.create!;
    expect(made.context.forms.map(({ command }) => command)).toEqual([
      "poll",
      "event",
      "find_time",
      "task",
    ]);
    expect(made.context.forms).toContainEqual({
      command: "poll",
      roleAllows: true,
    });
    expect(made.context.moduleStatus).toBe("ready");
    expect(made.context.offline).toBe(false);
    made.onOpen("poll");
    expect(openCreate).toHaveBeenCalledWith("poll");
  });

  it("greys Poll while the chapter's modules are read, and when that read failed", async () => {
    const rowsNow = () =>
      plusCreateRows(seen!.create!.context, {
        replying: false,
        photosStaged: 0,
      });
    state.modules = "loading";
    await act(async () => {
      tree = create(<Probe chat={chatOf()} openCreate={vi.fn()} />);
    });
    expect(rowsNow()).toEqual([
      { kind: "poll", label: "Poll", why: "Still loading" },
    ]);
    state.modules = "error";
    await act(async () => {
      tree!.update(<Probe chat={chatOf()} openCreate={vi.fn()} />);
    });
    expect(rowsNow()[0]!.why).toBe("Couldn't check Settings");
  });

  it("leaves Poll out by the member's role, and while it can't be read", async () => {
    state.permissions = [];
    await act(async () => {
      tree = create(<Probe chat={chatOf()} openCreate={vi.fn()} />);
    });
    expect(seen!.create!.context.forms).toContainEqual({
      command: "poll",
      roleAllows: false,
    });
    state.permissions = undefined;
    state.permissionsFailed = true;
    await act(async () => {
      tree!.update(<Probe chat={chatOf()} openCreate={vi.fn()} />);
    });
    expect(seen!.create!.context.forms).toContainEqual({
      command: "poll",
      roleAllows: "unknown",
    });
  });

  it("says which forms keep a draft in this channel, for this member", async () => {
    keepCreateDraft("u1", "ch1", "poll", { question: "Rides?" });
    keepCreateDraft("u1", "ch2", "event", { name: "Formal" });
    keepCreateDraft("u2", "ch1", "task", { title: "Chairs" });
    await act(async () => {
      tree = create(<Probe chat={chatOf()} openCreate={vi.fn()} />);
    });
    expect([...seen!.create!.drafts]).toEqual(["poll"]);
  });

  it("stages the picked photos in this channel, each uploading to it", async () => {
    const chat = chatOf({ photos: [photo("p0")] });
    const { asset } = pickedPhoto();
    state.pick = {
      status: "picked",
      photos: [{ previewUri: "file:///a.jpg", width: 1, height: 2, asset }],
    };
    const attach = await mount(chat);
    await act(async () => attach.pickPhotos!());
    // Only as many as the message still holds.
    expect(state.picks).toEqual([2]);
    const staged = vi.mocked(chat.addPhotos).mock.calls[0]![0];
    expect(staged).toHaveLength(1);
    expect(staged[0]).toMatchObject({ previewUri: "file:///a.jpg" });
    // With what a restart needs to send it up again (#9543).
    expect(staged[0]!.asset).toBe(asset);
    await staged[0]!.upload(
      () => undefined,
      new AbortController().signal,
      () => undefined,
    );
    expect(state.uploads).toEqual([{ channelId: "ch1", uri: "file:///a.jpg" }]);
  });

  it("says a pick is coming from the library's opening to its photos landing", async () => {
    const chat = chatOf();
    let land: (result: unknown) => void = () => undefined;
    state.pick = new Promise((resolve) => {
      land = resolve;
    });
    await act(async () => {
      tree = create(<Probe chat={chat} />);
    });
    expect(seen!.picking).toBe(false);
    vi.useFakeTimers();
    await act(async () => seen!.pickPhotos!());
    expect(seen!.picking).toBe(true);
    // No tile for it until the picker covers the box.
    expect(seen!.coming).toBe(false);
    act(() => {
      vi.advanceTimersByTime(timing.pickerCoversBox);
    });
    vi.useRealTimers();
    expect(seen!.coming).toBe(true);
    await act(async () =>
      land({
        status: "picked",
        photos: [
          { previewUri: "file:///a.jpg", width: 1, height: 2, asset: {} },
        ],
      }),
    );
    expect(seen!.picking).toBe(false);
    expect(seen!.coming).toBe(false);
    expect(seen!.landed).toBe(1);
    expect(chat.addPhotos).toHaveBeenCalledOnce();
  });

  // Android's library is a screen of its own, so the app is left and comes back.
  describe("on Android", () => {
    let hear: ((next: AppStateStatus) => void)[] = [];
    const become = (next: AppStateStatus) =>
      act(() => [...hear].forEach((listener) => listener(next)));
    beforeEach(() => {
      hear = [];
      vi.useFakeTimers();
      vi.spyOn(Platform, "OS", "get").mockReturnValue("android");
      vi.spyOn(AppState, "addEventListener").mockImplementation(((
        _event: string,
        listener: (next: AppStateStatus) => void,
      ) => {
        hear.push(listener);
        return {
          remove: () => {
            hear = hear.filter((one) => one !== listener);
          },
        };
      }) as never);
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });
    const openLibrary = async () => {
      let answer: (result: unknown) => void = () => undefined;
      state.pick = new Promise((resolve) => {
        answer = resolve;
      });
      await mount(chatOf());
      await act(async () => seen!.pickPhotos!());
      become("background");
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(seen!.picking).toBe(true);
      expect(seen!.coming).toBe(false);
      return answer;
    };

    it("says a pick's photos are coming once the app is back from the library", async () => {
      const answer = await openLibrary();
      become("active");
      act(() => {
        vi.advanceTimersByTime(timing.pickerAnswers);
      });
      expect(seen!.coming).toBe(true);
      await act(async () =>
        answer({
          status: "picked",
          photos: [
            { previewUri: "file:///a.jpg", width: 1, height: 2, asset: {} },
          ],
        }),
      );
      expect(seen!.coming).toBe(false);
      expect(seen!.picking).toBe(false);
    });

    it("never says so for one cancelled, which answers as the app comes back", async () => {
      const answer = await openLibrary();
      become("active");
      await act(async () => answer({ status: "cancelled" }));
      act(() => {
        vi.advanceTimersByTime(timing.pickerAnswers * 2);
      });
      expect(seen!.coming).toBe(false);
      expect(seen!.picking).toBe(false);
    });
  });

  it("still waits for a pick's photos after the member leaves and comes back (#8182)", async () => {
    const chat = chatOf();
    let land: (result: unknown) => void = () => undefined;
    state.pick = new Promise((resolve) => {
      land = resolve;
    });
    await act(async () => {
      tree = create(<Probe chat={chat} />);
    });
    await act(async () => seen!.pickPhotos!());
    act(() => tree!.unmount());
    await act(async () => {
      tree = create(<Probe chat={chat} />);
    });
    expect(seen!.picking).toBe(true);
    // No second pick over the first.
    await act(async () => seen!.pickPhotos!());
    expect(state.picks).toHaveLength(1);
    await act(async () =>
      land({
        status: "picked",
        photos: [
          { previewUri: "file:///a.jpg", width: 1, height: 2, asset: {} },
        ],
      }),
    );
    expect(chat.addPhotos).toHaveBeenCalledOnce();
    expect(seen!.picking).toBe(false);
  });

  it("stops holding Send a minute after the screen went, for a pick that never lands (#8182)", async () => {
    vi.useFakeTimers();
    try {
      state.pick = new Promise(() => undefined);
      await act(async () => {
        tree = create(<Probe chat={chatOf()} />);
      });
      await act(async () => seen!.pickPhotos!());
      act(() => tree!.unmount());
      await act(async () => {
        tree = create(<Probe chat={chatOf()} />);
      });
      expect(seen!.picking).toBe(true);
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(seen!.picking).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps only the photos the message still holds when they land, and says so (#8182)", async () => {
    const chat = chatOf();
    const attach = await mount(chat);
    stagePhotos(
      stagedPhotosScope("member-a", "ch1"),
      ["x", "y"].map((uri) => ({
        ...pickedPhoto(uri),
        upload: () => new Promise<never>(() => undefined),
      })),
      stagedPhotosEra(),
    );
    state.pick = {
      status: "picked",
      photos: ["a", "b"].map((name) => ({
        previewUri: name,
        width: 1,
        height: 2,
        asset: {},
      })),
    };
    await act(async () => attach.pickPhotos!());
    expect(vi.mocked(chat.addPhotos).mock.calls[0]![0]).toHaveLength(1);
    expect(state.toasts).toEqual([COMPOSER_WORDS.tooMany(3)]);
  });

  it("waits Photo, and the camera with it, while a pick's photos are still coming", async () => {
    state.pick = new Promise(() => undefined);
    await act(async () => {
      tree = create(<Probe chat={chatOf()} />);
    });
    await act(async () => seen!.pickPhotos!());
    expect(seen!.photoOff).toBe(COMPOSER_WORDS.photosComing);
  });

  it("says why a pick was refused", async () => {
    state.pick = { status: "refused", reason: "Allow photo access." };
    const attach = await mount(chatOf());
    await act(async () => attach.pickPhotos!());
    expect(state.toasts).toEqual(["Allow photo access."]);
  });

  it("names the limit in the shared words once the message is full", async () => {
    const attach = await mount(
      chatOf({ photos: [photo("a"), photo("b"), photo("c")] }),
    );
    expect(attach.photoOff).toBe("Up to 3");
    await act(async () => attach.pickPhotos!());
    expect(state.picks).toEqual([]);
  });

  it("picks and takes photos offline, to go up once the phone is back, and greys GIF (#9543)", async () => {
    state.offline = true;
    const attach = await mount(chatOf());
    expect(attach.photoOff).toBeNull();
    expect(attach.offline).toBe(true);
    expect(attach.gif!.off).toBe("Reconnect first");
    await act(async () => attach.pickPhotos!());
    expect(state.picks).toHaveLength(1);
    await act(async () => attach.takePhoto!());
    expect(state.shots).toEqual(["ch1"]);
  });

  it("sends a GIF as the reply staged above the field (#6990)", async () => {
    const giveBack = vi.fn();
    const takeReply = vi.fn(() => ({ replyToId: "root1", giveBack }));
    const chat = chatOf();
    await act(async () => {
      tree = create(<Probe chat={chat} takeReply={takeReply} />);
    });
    await act(async () => seen!.gif!.send({ id: "g1" } as never));
    expect(chat.sendGif).toHaveBeenCalledWith(
      { id: "g1", provider: "KLIPY" },
      { replyToId: "root1" },
    );
    expect(giveBack).not.toHaveBeenCalled();
  });

  it("gives the reply back when its GIF couldn't queue (#6990)", async () => {
    const giveBack = vi.fn();
    const chat = chatOf({
      sendGif: vi.fn(async () => ({ ok: false as const, error: "No room." })),
    });
    await act(async () => {
      tree = create(
        <Probe
          chat={chat}
          takeReply={() => ({ replyToId: "root1", giveBack })}
        />,
      );
    });
    await act(async () => seen!.gif!.send({ id: "g1" } as never));
    expect(giveBack).toHaveBeenCalledOnce();
    expect(state.toasts).toEqual(["No room."]);
  });

  it("tells the screen as a GIF goes, so the list goes to the newest", async () => {
    const onSent = vi.fn();
    await act(async () => {
      tree = create(<Probe chat={chatOf()} onSent={onSent} />);
    });
    await act(async () => seen!.gif!.send({ id: "g1" } as never));
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it("offers GIFs only where the server has them, and says when one couldn't queue", async () => {
    state.gifsAvailable = false;
    expect((await mount(chatOf())).gif).toBeNull();
    act(() => tree?.unmount());

    state.gifsAvailable = true;
    const chat = chatOf({
      sendGif: vi.fn(async () => ({ ok: false as const, error: "No room." })),
    });
    const attach = await mount(chat);
    await act(async () => attach.gif!.send({ id: "g1" } as never));
    expect(chat.sendGif).toHaveBeenCalledWith(
      { id: "g1", provider: "KLIPY" },
      { replyToId: null },
    );
    expect(state.toasts).toEqual(["No room."]);
  });
});

/**
 * A message waiting to be forwarded (#7028), as web's Forward cases
 * (`conversation.spec`, #6524): it waits inside the box over the field with a
 * remove, the note is the field's own words, and Send forwards the two.
 */
describe("a message waiting to be forwarded on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const TARGET = {
    kind: "forward" as const,
    messageId: "m1",
    name: "Maya Kim",
    text: "Rides leave at six",
  };
  const draw = async (props: Partial<Parameters<typeof Composer>[0]> = {}) => {
    const ui = (
      <FrappUi>
        <Composer
          placeholder="Message # Brothers"
          draft=""
          onDraft={vi.fn()}
          onSend={vi.fn()}
          canSend
          error={null}
          mentions={null}
          target={TARGET}
          onCancelTarget={vi.fn()}
          onForward={vi.fn(async () => undefined)}
          {...props}
        />
      </FrappUi>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
  };
  const byLabel = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );
  const press = async (label: string) => {
    const [node] = byLabel(label);
    expect(node, label).toBeDefined();
    await act(async () => node!.props.onPress?.({ nativeEvent: {} }));
  };
  const sendButton = () => byLabel(COMPOSER_WORDS.send)[0]!;
  const field = () => byLabel("Message # Brothers")[0]!;
  const said = () => screenText(tree!);

  it("names who wrote it and its one line, in the shared words", async () => {
    await draw();
    expect(said()).toContain(COMPOSER_WORDS.forwardingFrom);
    expect(said()).toContain("Maya Kim");
    expect(said()).toContain("Rides leave at six");
    // Where its author can't be named, the quote doesn't try.
    await draw({ target: { ...TARGET, name: null } });
    expect(said()).toContain(COMPOSER_WORDS.forwarding);
    expect(said()).not.toContain(COMPOSER_WORDS.forwardingFrom);
  });

  it("draws no quote with nothing waiting, and no Send", async () => {
    await draw({ target: null });
    expect(byLabel(COMPOSER_WORDS.stopForwarding)).toHaveLength(0);
    expect(sendButton()).toBeUndefined();
  });

  it("is removed by its own button, and nothing is forwarded", async () => {
    const onCancelTarget = vi.fn();
    const onForward = vi.fn(async () => undefined);
    await draw({ onCancelTarget, onForward });
    await press(COMPOSER_WORDS.stopForwarding);
    expect(onCancelTarget).toHaveBeenCalledOnce();
    expect(onForward).not.toHaveBeenCalled();
  });

  it("goes with no note at all", async () => {
    const onForward = vi.fn(async () => undefined);
    const onSend = vi.fn();
    const onCancelTarget = vi.fn();
    await draw({ onForward, onSend, onCancelTarget });
    expect(sendButton().props.disabled).toBeFalsy();
    await press(COMPOSER_WORDS.send);
    expect(onForward).toHaveBeenCalledWith("m1", "", []);
    // Never as a message of its own.
    expect(onSend).not.toHaveBeenCalled();
    expect(onCancelTarget).toHaveBeenCalledOnce();
  });

  it("sends the draft as its note, then empties it", async () => {
    const onForward = vi.fn(async () => undefined);
    const onDraft = vi.fn();
    state.refreshedMentions = [];
    await draw({ draft: "  For Friday  ", onForward, onDraft });
    await press(COMPOSER_WORDS.send);
    expect(onForward).toHaveBeenCalledWith("m1", "For Friday", []);
    expect(onDraft).toHaveBeenCalledWith("");
    // A forward that landed refreshes the tasks its note links (#7062).
    expect(state.refreshedMentions).toEqual(["For Friday"]);
  });

  it("refreshes no task's mentions for a forward that didn't land (#7062)", async () => {
    state.refreshedMentions = [];
    await draw({
      draft: "For Friday",
      onForward: vi.fn(async () => {
        throw new Error("refused");
      }),
    });
    await press(COMPOSER_WORDS.send);
    expect(state.refreshedMentions).toEqual([]);
  });

  it("steps the plus aside, and keeps waiting photos out of the forward", async () => {
    const attach = attachOf({ photos: [photo("a", "uploading")] });
    await draw({ attach });
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.uploading(uploadName(0)))).toHaveLength(0);
    // A photo still going up doesn't hold a forward, which carries none.
    expect(sendButton().props.disabled).toBeFalsy();
    // Drawn again once nothing waits.
    await draw({ attach, target: null });
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
  });

  it("stays waiting with its note when it fails, and says why in the picker's words", async () => {
    const onCancelTarget = vi.fn();
    const onDraft = vi.fn();
    const onForward = vi.fn(async () => {
      throw Object.assign(new Error("gone"), { status: 404 });
    });
    await draw({ draft: "For Friday", onForward, onCancelTarget, onDraft });
    state.toasts = [];
    state.errors = [];
    await press(COMPOSER_WORDS.send);
    // Said once in an error toast (#8544); a refusal offers no Try again.
    expect(state.toasts).toEqual([FORWARD_UNAVAILABLE_BODY]);
    expect(state.errors[0]!.retry).toBeUndefined();
    expect(said()).not.toContain(FORWARD_UNAVAILABLE_BODY);
    expect(onCancelTarget).not.toHaveBeenCalled();
    expect(onDraft).not.toHaveBeenCalled();
    expect(byLabel(COMPOSER_WORDS.stopForwarding)).toHaveLength(1);
    // Send again tries again.
    await press(COMPOSER_WORDS.send);
    expect(onForward).toHaveBeenCalledTimes(2);
  });

  it("holds the field and the remove while it is on its way", async () => {
    let land = () => undefined as void;
    const onForward = vi.fn(
      () => new Promise<void>((resolve) => (land = resolve)),
    );
    const onCancelTarget = vi.fn();
    await draw({ onForward, onCancelTarget });
    await press(COMPOSER_WORDS.send);
    expect(field().props.editable).toBe(false);
    expect(sendButton().props.disabled).toBe(true);
    const [remove] = byLabel(COMPOSER_WORDS.stopForwarding);
    // A screen reader hears it can't be pressed.
    expect(remove!.props.disabled).toBe(true);
    expect(remove!.props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => land());
    expect(onCancelTarget).toHaveBeenCalledOnce();
    expect(field().props.editable).toBe(true);
  });

  it("sends the people picked in the note with it", async () => {
    const onForward = vi.fn(async () => undefined);
    const pick = { user_id: "u7", label: "Maya Kim" };
    await draw({
      draft: "For @Maya Kim",
      draftPicks: { people: [pick], links: [] },
      onDraftPicksChange: vi.fn(),
      onForward,
    });
    await press(COMPOSER_WORDS.send);
    expect(onForward).toHaveBeenCalledWith("m1", "For @Maya Kim", [pick]);
  });

  it("keeps a message picked while another was on its way", async () => {
    let land = () => undefined as void;
    const onForward = vi.fn(
      () => new Promise<void>((resolve) => (land = resolve)),
    );
    const onCancelTarget = vi.fn();
    const onDraft = vi.fn();
    await draw({ draft: "For Friday", onForward, onCancelTarget, onDraft });
    await press(COMPOSER_WORDS.send);
    // Another message is picked for this conversation before the answer.
    await draw({
      draft: "For Friday",
      onForward,
      onCancelTarget,
      onDraft,
      target: { ...TARGET, messageId: "m2", text: "Bring cones" },
    });
    await act(async () => land());
    // The note went with the first; the second still waits.
    expect(onDraft).toHaveBeenCalledWith("");
    expect(onCancelTarget).not.toHaveBeenCalled();
    expect(said()).toContain("Bring cones");
  });

  it("holds a note past a message's limit with the API's own line, before anything is sent", async () => {
    const onForward = vi.fn(async () => undefined);
    await draw({
      draft: "a".repeat(CHAT_MESSAGE_CONTENT_MAX_LENGTH + 1),
      onForward,
    });
    await press(COMPOSER_WORDS.send);
    expect(onForward).not.toHaveBeenCalled();
    expect(said()).toContain(
      tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
    );
  });

  it("waits offline with the line that says a forward has no outbox", async () => {
    const onForward = vi.fn(async () => undefined);
    await draw({ onForward, hold: COMPOSER_WORDS.forwardOffline });
    expect(said()).toContain(COMPOSER_WORDS.forwardOffline);
    expect(sendButton().props.disabled).toBe(true);
    // The quote and its remove stay.
    expect(byLabel(COMPOSER_WORDS.stopForwarding)).toHaveLength(1);
  });
});

/**
 * #6990: a reply or an edit picked from a message's sheet waits in the
 * place Forward uses, in web's words.
 */
describe("a reply or an edit waiting above the field on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const REPLY = {
    kind: "reply" as const,
    messageId: "m1",
    name: "Maya Kim",
    text: "Rides leave at six",
  };
  const EDIT = {
    kind: "edit" as const,
    messageId: "m2",
    text: "Count me in",
  };
  const draw = async (props: Partial<Parameters<typeof Composer>[0]> = {}) => {
    const ui = (
      <FrappUi>
        <Composer
          placeholder="Message # Brothers"
          draft=""
          onDraft={vi.fn()}
          onSend={vi.fn()}
          canSend
          error={null}
          mentions={null}
          target={REPLY}
          onCancelTarget={vi.fn()}
          onSaveEdit={vi.fn(async () => undefined)}
          attach={attachOf()}
          {...props}
        />
      </FrappUi>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
  };
  const byLabel = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );
  const press = async (label: string) => {
    const [node] = byLabel(label);
    expect(node, label).toBeDefined();
    await act(async () => node!.props.onPress?.({ nativeEvent: {} }));
  };
  const field = () => byLabel("Message # Brothers")[0]!;
  const type = async (words: string) =>
    act(async () => field().props.onChangeText(words));
  const said = () => screenText(tree!);

  it("names who is replied to and their one line, with its own remove", async () => {
    const onCancelTarget = vi.fn();
    await draw({ onCancelTarget });
    expect(said()).toContain(COMPOSER_WORDS.replyingTo);
    expect(said()).toContain("Maya Kim");
    expect(said()).toContain("Rides leave at six");
    // A reply still takes photos and a GIF.
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(1);
    await press(COMPOSER_WORDS.stopReplying);
    expect(onCancelTarget).toHaveBeenCalledOnce();
  });

  it("draws the replied-to author as their quote will: small face, role colour (#8205)", async () => {
    await draw({
      target: {
        ...REPLY,
        author: { src: null, tint: null, roleColor: "#f0739a" },
      },
    });
    expect(said()).toContain(COMPOSER_WORDS.replyingTo);
    const faces = tree!.root.findAll(
      (node) => node.type === Face && node.props.size === "tiny",
    );
    expect(faces).toHaveLength(1);
    expect(faces[0]!.props.name).toBe("Maya Kim");
    const [name] = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.children.join("") === "Maya Kim",
    );
    const style = flatStyle(name!.props.style) as Record<string, unknown>;
    expect(style.color).toBe("#f0739a");
  });

  it("sends the draft as an ordinary send, the screen carrying the reply", async () => {
    const onSend = vi.fn();
    state.refreshedMentions = [];
    await draw({ draft: "On my way", onSend });
    await press(COMPOSER_WORDS.send);
    expect(onSend).toHaveBeenCalledWith({
      body: "On my way",
      mentionPicks: [],
      rolePicks: [],
      restoreText: "On my way",
    });
    // A send refreshes the tasks its words link, as web's (#7062).
    expect(state.refreshedMentions).toEqual(["On my way"]);
  });

  it("fills the field with the message's words, and Send becomes Save", async () => {
    await draw({ target: EDIT, draft: "Half a thought" });
    expect(said()).toContain(COMPOSER_WORDS.editing);
    expect(field().props.value).toBe("Count me in");
    expect(byLabel(COMPOSER_WORDS.saveEdit)).toHaveLength(1);
    expect(byLabel(COMPOSER_WORDS.send)).toHaveLength(0);
    // The plus steps aside, as it does for a forward.
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
    expect(byLabel(COMPOSER_WORDS.stopEditing)).toHaveLength(1);
  });

  it("holds an over-long edit before anything is sent, and drops the line once a reply is picked (#8837)", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const line = tooLongRefusal(
      "your message",
      CHAT_MESSAGE_CONTENT_MAX_LENGTH,
    );
    await draw({ target: EDIT, onSaveEdit });
    await type("a".repeat(CHAT_MESSAGE_CONTENT_MAX_LENGTH + 1));
    await press(COMPOSER_WORDS.saveEdit);
    expect(onSaveEdit).not.toHaveBeenCalled();
    expect(said()).toContain(line);
    // The line was about the edit, not the reply picked over it.
    await draw({ target: REPLY, onSaveEdit });
    expect(said()).not.toContain(line);
  });

  it("saves the change, leaves the draft alone, and closes", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    const onDraft = vi.fn();
    await draw({
      target: EDIT,
      draft: "Half a thought",
      onSaveEdit,
      onCancelTarget,
      onDraft,
    });
    await type("Count me in, with a car");
    expect(onDraft).not.toHaveBeenCalled();
    state.refreshedMentions = [];
    await press(COMPOSER_WORDS.saveEdit);
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m2",
      "Count me in, with a car",
      [],
      [],
    );
    expect(onCancelTarget).toHaveBeenCalledOnce();
    // A saved edit refreshes the tasks its words link (#7062).
    expect(state.refreshedMentions).toEqual(["Count me in, with a car"]);
    // The draft comes back when the edit has gone.
    await draw({ target: null, draft: "Half a thought", onDraft });
    expect(field().props.value).toBe("Half a thought");
  });

  it("closes an unchanged save without a request", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    await draw({ target: EDIT, onSaveEdit, onCancelTarget });
    await type("  Count me in ");
    await press(COMPOSER_WORDS.saveEdit);
    expect(onSaveEdit).not.toHaveBeenCalled();
    expect(onCancelTarget).toHaveBeenCalledOnce();
  });

  it("holds an emptied edit and says why on a press", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    await draw({ target: EDIT, onSaveEdit });
    await type("   ");
    const save = byLabel(COMPOSER_WORDS.saveEdit)[0]!;
    expect(save.props.accessibilityState.disabled).toBe(true);
    expect(save.props.accessibilityHint).toBe(COMPOSER_WORDS.nothingToSend);
    await press(COMPOSER_WORDS.saveEdit);
    expect(onSaveEdit).not.toHaveBeenCalled();
    expect(said()).toContain(COMPOSER_WORDS.nothingToSend);
  });

  it("stays open with why when the save is refused", async () => {
    const onSaveEdit = vi.fn(async () => {
      throw new Error("refused");
    });
    const onCancelTarget = vi.fn();
    await draw({ target: EDIT, onSaveEdit, onCancelTarget });
    await type("Count me out");
    state.toasts = [];
    await press(COMPOSER_WORDS.saveEdit);
    expect(onCancelTarget).not.toHaveBeenCalled();
    expect(said()).toContain(COMPOSER_WORDS.editing);
    expect(field().props.value).toBe("Count me out");
    expect(
      byLabel(COMPOSER_WORDS.saveEdit)[0]!.props.accessibilityState,
    ).toEqual({ disabled: false });
    // Said once in an error toast, never over the box (#8544).
    expect(state.toasts).toEqual([
      composerSendFailure(COMPOSER_WORDS.editFailed, new Error("refused")).line,
    ]);
    // Nothing answered, so the same save can go again.
    expect(state.errors.at(-1)!.retry).toBeDefined();
  });

  it("shows a linked task as its label, and saves it as its token", async () => {
    const TASK = "11111111-1111-4111-8111-111111111111";
    const onSaveEdit = vi.fn(async () => undefined);
    await draw({
      target: { ...EDIT, text: `see ${taskMentionToken(TASK)}` },
      onSaveEdit,
    });
    expect(field().props.value).toBe("see +Ride list");
    await type("see +Ride list, today");
    await press(COMPOSER_WORDS.saveEdit);
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m2",
      `see ${taskMentionToken(TASK)}, today`,
      [],
      [],
    );
  });

  it("keeps an edit's picks apart from the draft's", async () => {
    const onDraftPicksChange = vi.fn();
    const onSaveEdit = vi.fn(async () => undefined);
    const draftPick = { user_id: "u7", label: "Maya Kim" };
    await draw({
      target: EDIT,
      draft: "For @Maya Kim",
      draftPicks: { people: [draftPick], links: [] },
      onDraftPicksChange,
      onSaveEdit,
    });
    await type("Count me in, @Maya Kim");
    await press(COMPOSER_WORDS.saveEdit);
    // The draft's pick of Maya isn't the edit's: nobody was picked here.
    expect(onSaveEdit).toHaveBeenCalledWith(
      "m2",
      "Count me in, @Maya Kim",
      [],
      [],
    );
    expect(onDraftPicksChange).not.toHaveBeenCalled();
  });
});

describe("a thread reply's attach (useThreadAttach)", () => {
  let seen: ReturnType<typeof useThreadAttach> | null = null;
  let tree: ReactTestRenderer | undefined;
  function Probe(props: {
    sendGif: Parameters<typeof useThreadAttach>[0]["sendGif"];
    onSent: () => void;
    notSent: (error: string | null) => void;
  }) {
    seen = useThreadAttach({
      channelId: "ch-1",
      rootId: "root-1",
      sendGif: props.sendGif,
      onSent: props.onSent,
      notSent: props.notSent,
    });
    return null;
  }
  beforeEach(() => {
    state.offline = false;
    state.gifsAvailable = true;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    seen = null;
  });

  it("offers photos and GIF, keeps the list at its end as a GIF goes, and says why one didn't send", async () => {
    const sendGif = vi.fn(async () => ({ error: "No signal." }));
    const onSent = vi.fn();
    const notSent = vi.fn();
    await act(async () => {
      tree = create(
        <Probe sendGif={sendGif} onSent={onSent} notSent={notSent} />,
      );
    });
    expect(seen!.attach.pickPhotos).toEqual(expect.any(Function));
    expect(seen!.attach.takePhoto).toEqual(expect.any(Function));
    expect(seen!.attach.create).toBeNull();
    await act(async () => seen!.attach.gif!.send({ id: "g1" } as never));
    expect(onSent).toHaveBeenCalledOnce();
    expect(sendGif).toHaveBeenCalledWith({ id: "g1", provider: "KLIPY" });
    expect(notSent).toHaveBeenCalledWith("No signal.");
  });

  it("still offers photos when GIF search isn't set up", async () => {
    state.gifsAvailable = false;
    await act(async () => {
      tree = create(
        <Probe sendGif={vi.fn()} onSent={vi.fn()} notSent={vi.fn()} />,
      );
    });
    expect(seen!.attach.pickPhotos).toEqual(expect.any(Function));
    expect(seen!.attach.gif).toBeNull();
  });

  it("stages picked photos with forThread: true and yields them from takeReady", async () => {
    state.uploads = [];
    state.pick = {
      status: "picked",
      photos: [
        {
          uri: "file:///thread-pic.jpg",
          previewUri: "file:///thread-pic.jpg",
          fileName: "thread-pic.jpg",
          mimeType: "image/jpeg",
          fileSize: 1024,
          width: 200,
          height: 150,
        },
      ],
    };
    await act(async () => {
      tree = create(
        <Probe sendGif={vi.fn()} onSent={vi.fn()} notSent={vi.fn()} />,
      );
    });
    await act(async () => {
      await seen!.attach.pickPhotos!();
    });
    expect(state.uploads).toContainEqual({
      channelId: "ch-1",
      uri: "file:///thread-pic.jpg",
      forThread: true,
    });
    expect(seen!.attach.photos).toHaveLength(1);
    expect(seen!.attach.photos[0]?.status).toBe("ready");

    let ready: ReturnType<NonNullable<typeof seen>["takeReady"]> = [];
    await act(async () => {
      ready = seen!.takeReady();
    });
    expect(ready).toEqual([
      expect.objectContaining({
        storagePath: "chapters/ch-1/thread-pic.jpg",
        filename: "thread-pic.jpg",
        contentType: "image/jpeg",
      }),
    ]);
    expect(seen!.attach.photos).toHaveLength(0);
  });

  it("scopes camera capture and recovery to channelId|rootId and greys offline with Reconnect first", async () => {
    state.shots = [];
    state.uploads = [];
    state.shot = { status: "cancelled" };
    state.recovered = [
      {
        uri: "file:///recovered-thread.jpg",
        previewUri: "file:///recovered-thread.jpg",
        fileName: "recovered-thread.jpg",
        mimeType: "image/jpeg",
        fileSize: 512,
        width: 100,
        height: 100,
      },
    ];
    await act(async () => {
      tree = create(
        <Probe sendGif={vi.fn()} onSent={vi.fn()} notSent={vi.fn()} />,
      );
    });
    await act(async () => {
      await seen!.attach.takePhoto!();
    });
    expect(state.shots).toContain("ch-1|root-1");

    await act(async () => {
      await seen!.attach.recoverShot!();
    });
    expect(state.shots).toContain("recover:ch-1|root-1");
    expect(state.uploads).toContainEqual({
      channelId: "ch-1",
      uri: "file:///recovered-thread.jpg",
      forThread: true,
    });
    expect(seen!.attach.photos).toHaveLength(1);

    // Offline greys Photo, with the camera, and GIF with "Reconnect first", as in channels.
    state.offline = true;
    await act(async () => {
      tree!.update(
        <Probe sendGif={vi.fn()} onSent={vi.fn()} notSent={vi.fn()} />,
      );
    });
    expect(seen!.attach.photoOff).toBe("Reconnect first");
    expect(seen!.attach.gif!.off).toBe("Reconnect first");
  });
});

/**
 * The state contract (#7626): the phone's composer drawn in every state of
 * the shared list, with the parts, their order, Send's state, what a press
 * does and its glyph that web's composer is held to as well
 * (`apps/web/frapp/chat/composer-files.spec.tsx`). A shell that drifts
 * fails here, in the required test job.
 */
describe("the phone's composer against the shared composer states", () => {
  let tree: ReactTestRenderer | undefined;
  /** The last state drawn, to draw again after something changed. */
  let drawn: (() => ReactElement) | null = null;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const drawState = async (s: ComposerState) => {
    const { input } = s;
    state.dictation.phase =
      input.dictation === "listening"
        ? "listening"
        : input.dictation === "tidying"
          ? "cleaning"
          : "idle";
    const handlers = {
      onSend: vi.fn(),
      onSaveEdit: vi.fn(async () => undefined),
      onForward: vi.fn(async () => undefined),
      onCancelTarget: vi.fn(),
      post: vi.fn(),
    };
    const sendCard = vi.fn(async () => undefined);
    const attach = attachOf({
      photos: Array.from({ length: input.files }, (_, i) =>
        photo(
          `p${i}`,
          i < input.failed.length
            ? "failed"
            : input.uploading
              ? "uploading"
              : "ready",
        ),
      ),
      pickPhotos: input.adds.photos ? vi.fn() : null,
      takePhoto: input.adds.photos ? vi.fn() : null,
      gif: input.adds.gif
        ? { provider: "KLIPY", send: vi.fn(), off: null }
        : null,
      sendsAhead: input.sendsAhead,
    });
    const make = () => (
      <FrappUi>
        <Composer
          placeholder="Message # Brothers"
          draft={input.target === "edit" ? "" : input.text}
          onDraft={vi.fn()}
          canSend={input.canSend}
          error={null}
          mentions={null}
          hold={input.hold}
          needs={input.needs}
          busy={input.busy}
          attach={attach}
          target={composerStateTarget(input.target)}
          askPost={
            input.target === "ask"
              ? {
                  lines: [],
                  warned: false,
                  posting: false,
                  post: handlers.post,
                }
              : null
          }
          dictation={{ key: "c1", tidy: true }}
          card={{ onEdit: vi.fn(), onRemove: vi.fn(), onSend: sendCard }}
          {...handlers}
        />
      </FrappUi>
    );
    const ui = make();
    drawn = make;
    await act(async () => {
      tree = create(ui);
    });
    const field = () =>
      tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "composer-field",
      );
    // An edit opens on the message's words; the state's are typed over them.
    if (input.target === "edit") {
      await act(async () => field().props.onChangeText(input.text));
    }
    if (input.focused && input.dictation === "idle") {
      await act(async () => field().props.onFocus());
    }
    return { ...handlers, card: sendCard };
  };
  const inOrder = (ids: readonly string[]) =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          ids.includes(node.props.testID as string),
      )
      .map((node) => node.props.testID as string);
  const send = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "send-button.frame",
    );
  it.each(statesFor("phone").map((s) => [s.name, s] as const))(
    "%s",
    async (_name, s) => {
      const handlers = await drawState(s);
      const part = {
        drop: "composer-drop",
        error: "composer-error",
        status: "composer-status",
        dictated: "composer-dictated",
        box: "drop-well",
      };
      expect(inOrder(Object.values(part))).toEqual(
        s.expect.parts.map((name) => part[name]),
      );
      // The photos waiting sit inside the box, over the words (#8179).
      const bar = tree!.root.find(
        (node) => typeof node.type === "string" && node.props.testID === "drop",
      );
      expect(
        bar.findAll((node) => node.props.testID === "composer-uploads").length >
          0,
      ).toBe(s.expect.uploads ?? false);
      // What is replied to or changed sits inside the box too, first in it,
      // never as a strip over it (Paul, 2026-12-22, #8755).
      expect(inOrder(["composer-quote"])).toHaveLength(s.expect.quote ? 1 : 0);
      expect(
        bar.findAll((node) => node.props.testID === "composer-quote").length >
          0,
      ).toBe(s.expect.quote ?? false);
      if (s.expect.quote) {
        expect(
          inOrder(["composer-quote", "composer-uploads", "drop-well"])[0],
        ).toBe("composer-quote");
      }
      // A card waits inside the box too, never as a strip over it (#8187).
      expect(
        bar.findAll((node) => node.props.testID === "composer-card").length > 0,
      ).toBe(s.expect.card ?? false);
      const box = {
        plus: "composer-plus",
        field: "composer-field",
        mic: "composer-mic",
        send: "send-button.frame",
        cancel: "composer-cancel",
        heard: "composer-heard",
        level: "composer-level",
        stop: "composer-stop",
      };
      expect(inOrder(Object.values(box))).toEqual(
        s.expect.box.phone.map((part) => box[part]),
      );
      // One row of parts, whatever is written (#9140): the words and what they are
      // written with are in the well, Stop and Send after it.
      const drawnWell = tree!.root.find(
        (node) =>
          typeof node.type === "string" && node.props.testID === "drop-well",
      );
      const well = drawnWell
        .findAll(
          (node) =>
            typeof node.type === "string" &&
            Object.values(box).includes(node.props.testID as string),
        )
        .map((node) => node.props.testID as string);
      expect(well).toEqual(
        s.expect.box.phone
          .filter((name) => !["cancel", "heard", "stop", "send"].includes(name))
          .map((name) => box[name]),
      );
      const plus = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "button" &&
          (node.props.accessibilityLabel === COMPOSER_WORDS.add ||
            node.props.accessibilityLabel === COMPOSER_WORDS.sendGif),
      );
      for (const node of plus) {
        const drawn = flatStyle(node.props.style);
        expect([drawn.width, drawn.height]).toEqual([
          size[COMPOSER_SIZED_PARTS.phone.plus],
          size[COMPOSER_SIZED_PARTS.phone.plus],
        ]);
      }
      expect(flatStyle(drawnWell.props.style).minHeight).toBe(
        size[COMPOSER_SIZED_PARTS.phone.box],
      );
      if (!s.expect.box.phone.includes("send")) return;
      expect(send().props.accessibilityState.disabled).toBe(
        s.expect.send === "off",
      );
      expect(send().findByType(Symbol).props.name).toBe(
        composerAnatomy.glyph[s.expect.glyph],
      );
      // Only an inert Send sets `disabled`, which React Native would read
      // over `accessibilityState` (#7626 review).
      expect(send().props.disabled).toBe(
        s.expect.press === "wait" ? true : undefined,
      );

      await act(async () => send().props.onPress());
      if (s.input.dictation !== "idle") {
        // Dictating, Send stops listening and sends once the words land.
        expect(state.dictation.finish).toHaveBeenCalledTimes(
          s.input.dictation === "listening" ? 1 : 0,
        );
        expect(handlers.onSend).not.toHaveBeenCalled();
        state.dictation.phase = "idle";
        await act(async () => {
          tree!.update(drawn!());
        });
      }
      const said = screenText(tree!);
      const calls = {
        send: handlers.onSend,
        save: handlers.onSaveEdit,
        forward: handlers.onForward,
        post: handlers.post,
        card: handlers.card,
      };
      const went = Object.values(calls).reduce(
        (sum, handler) => sum + handler.mock.calls.length,
        0,
      );
      switch (s.expect.press) {
        case "send":
          expect(
            calls[composerStateSends(s.input.target)],
          ).toHaveBeenCalledOnce();
          expect(went).toBe(1);
          break;
        case "needs":
          expect(went).toBe(0);
          expect(said).toContain(s.input.needs!);
          break;
        case "say":
          expect(went).toBe(0);
          expect(inOrder(["composer-status"])).toHaveLength(1);
          break;
        case "wait":
          expect(went).toBe(0);
          break;
      }
    },
  );
});

/**
 * Dictation, the camera and the box's two shapes in the phone's composer
 * (#7627, #7628, #6503): what the shared states can't say.
 */
describe("the phone composer's mic, camera and two rows", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    state.toasts = [];
  });
  type Props = Partial<Parameters<typeof Composer>[0]>;
  const ui = (over: Props) => (
    <FrappUi>
      <Composer
        placeholder="Message # Brothers"
        draft=""
        onDraft={vi.fn()}
        onSend={vi.fn()}
        canSend
        error={null}
        mentions={null}
        dictation={{ key: "c1", tidy: true }}
        {...over}
      />
    </FrappUi>
  );
  const draw = async (over: Props = {}) => {
    await act(async () => {
      tree = create(ui(over));
    });
  };
  const byId = (id: string) =>
    tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === id,
    );

  it("tidies a channel's words and never a direct conversation's (#5826)", async () => {
    await draw();
    expect(state.dictation.options!.clean).toBe(tidy);
    await act(async () => {
      tree!.update(ui({ dictation: { key: "d1", tidy: false } }));
    });
    expect(state.dictation.options!.clean).not.toBe(tidy);
    await expect(
      state.dictation.options!.clean("um hi", {
        signal: new AbortController().signal,
      }),
    ).resolves.toBeNull();
  });

  it("draws no mic where the screen offers none, or the phone can't dictate", async () => {
    await draw({ dictation: null });
    expect(byId("composer-mic")).toHaveLength(0);
    act(() => tree!.unmount());
    state.dictation.available = false;
    await draw();
    expect(byId("composer-mic")).toHaveLength(0);
  });

  it("drops a dictation when the conversation or what waits over the field changes", async () => {
    await draw();
    expect(state.dictation.cancel).not.toHaveBeenCalled();
    await act(async () => {
      tree!.update(ui({ dictation: { key: "c2", tidy: true } }));
    });
    expect(state.dictation.cancel).toHaveBeenCalledOnce();
    await act(async () => {
      tree!.update(
        ui({
          dictation: { key: "c2", tidy: true },
          target: { kind: "reply", messageId: "m1", name: "Alex", text: "Hi" },
        }),
      );
    });
    expect(state.dictation.cancel).toHaveBeenCalledTimes(2);
  });

  /** The mic in the well, which stays beside Send once there are words. */
  const dictateMore = async () => {
    await act(async () => byId("composer-mic")[0]!.props.onPress());
  };

  it("starts listening from the mic while nothing is written", async () => {
    await draw({ attach: attachOf({}) });
    await dictateMore();
    expect(state.dictation.start).toHaveBeenCalledOnce();
  });

  it("dictates on to what is written from the mic beside Send, where the cursor was (#9544)", async () => {
    const onDraft = vi.fn();
    const attach = attachOf({});
    await draw({ onDraft, attach, draft: "Who drives? Bring cones." });
    await act(async () =>
      byId("composer-field")[0]!.props.onSelectionChange({
        nativeEvent: { selection: { start: 12, end: 12 } },
      }),
    );
    await dictateMore();
    expect(state.dictation.start).toHaveBeenCalledOnce();
    await act(async () => state.dictation.options!.onText("Rides at six."));
    expect(onDraft).toHaveBeenLastCalledWith(
      "Who drives? Rides at six. Bring cones.",
    );
    // Nothing over the box to put the words back as heard (Paul, 2026-12-21).
    expect(byId("composer-dictated")).toHaveLength(0);
    // The next try goes on after these words, not where the first began.
    await act(async () => {
      tree!.update(
        ui({
          onDraft,
          attach,
          draft: "Who drives? Rides at six. Bring cones.",
        }),
      );
    });
    await dictateMore();
    await act(async () =>
      state.dictation.options!.onText("Bring the trailer."),
    );
    expect(onDraft).toHaveBeenLastCalledWith(
      "Who drives? Rides at six. Bring the trailer. Bring cones.",
    );
  });

  it("puts the words after what is written while the field has had no cursor", async () => {
    const onDraft = vi.fn();
    await draw({ onDraft, attach: attachOf({}), draft: "Who drives?" });
    await dictateMore();
    await act(async () => state.dictation.options!.onText("Rides at six."));
    expect(onDraft).toHaveBeenLastCalledWith("Who drives? Rides at six.");
  });

  it("says why a try ended short over the box, with Open Settings for a refused microphone", async () => {
    state.dictation.notice = "denied";
    await draw();
    expect(byId("composer-dictated")).toHaveLength(1);
    expect(screenText(tree!)).toContain(DICTATION_COPY.notice.denied);
    expect(screenText(tree!)).toContain(DICTATION_COPY.openSettings);
  });

  it("while listening: the words over cancel, the voice, Stop and Send, as Claude's app draws it", async () => {
    state.dictation.phase = "listening";
    state.dictation.words = "rides at";
    await draw({ draft: "Who's driving?" });
    expect(byId("composer-field")).toHaveLength(0);
    // What was written, then the words as they come.
    expect(screenText(tree!)).toContain("Who's driving?");
    expect(screenText(tree!)).toContain("rides at");
    expect(byId("composer-level")).toHaveLength(1);
    // Stop keeps the words and sends nothing.
    await act(async () => byId("composer-stop")[0]!.props.onPress());
    expect(state.dictation.finish).toHaveBeenCalledOnce();
    await act(async () => byId("composer-cancel")[0]!.props.onPress());
    expect(state.dictation.cancel).toHaveBeenCalledOnce();
  });

  it("sends from Send while listening once the words land, and not after a cancel", async () => {
    const onSend = vi.fn();
    state.dictation.phase = "listening";
    await draw({ draft: "", onSend });
    const send = () =>
      tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === "send-button.frame",
      );
    await act(async () => send().props.onPress());
    expect(state.dictation.finish).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    // The words land as dictation ends.
    state.dictation.phase = "idle";
    await act(async () => {
      tree!.update(ui({ draft: "Rides at six.", onSend }));
    });
    expect(onSend).toHaveBeenCalledOnce();
    expect(onSend.mock.calls[0]![0]).toMatchObject({ body: "Rides at six." });
    // A cancel after Send drops the send with the words.
    state.dictation.phase = "listening";
    await act(async () => {
      tree!.update(ui({ draft: "", onSend }));
    });
    await act(async () => send().props.onPress());
    await act(async () => byId("composer-cancel")[0]!.props.onPress());
    state.dictation.phase = "idle";
    await act(async () => {
      tree!.update(ui({ draft: "", onSend }));
    });
    expect(onSend).toHaveBeenCalledOnce();
    // Nor after the channel changed in place: its draft is not what Send meant.
    state.dictation.phase = "listening";
    await act(async () => {
      tree!.update(
        ui({ draft: "", onSend, dictation: { key: "c1", tidy: true } }),
      );
    });
    await act(async () => send().props.onPress());
    state.dictation.phase = "idle";
    await act(async () => {
      tree!.update(
        ui({
          draft: "Another channel's draft.",
          onSend,
          dictation: { key: "c2", tidy: true },
        }),
      );
    });
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("keeps the same field, still mounted, as a reply comes and goes (#8755)", async () => {
    await draw({ draft: "Rides at" });
    const field = byId("composer-field")[0]!;
    const show = (target: ComposerTarget | null) =>
      act(async () => tree!.update(ui({ draft: "Rides at", target })));
    await show({ kind: "reply", messageId: "m1", name: "Maya", text: "When?" });
    expect(byId("composer-quote")).toHaveLength(1);
    expect(byId("composer-field")[0]).toBe(field);
    await show(null);
    expect(byId("composer-quote")).toHaveLength(0);
    expect(byId("composer-field")[0]).toBe(field);
  });

  it("draws the placeholder on one line however long, and none of the field's own (Paul, 2026-12-14)", async () => {
    await draw({
      placeholder: "Message # A channel whose name runs far past one line",
    });
    const placeholder = byId("drop-placeholder")[0]!;
    expect(placeholder.props.numberOfLines).toBe(1);
    expect(byId("composer-field")[0]!.props.placeholder).toBeUndefined();
    // Gone once there are words.
    await act(async () => {
      tree!.update(ui({ draft: "hi" }));
    });
    expect(byId("drop-placeholder")).toHaveLength(0);
  });

  it("keeps the mic in the well as Send comes with the first word (#9544)", async () => {
    const attach = attachOf({ pickPhotos: vi.fn() });
    await draw({ attach });
    expect(byId("composer-mic")).toHaveLength(1);
    expect(byId("send-button.frame")).toHaveLength(0);
    const field = byId("composer-field")[0]!;
    await act(async () => {
      tree!.update(ui({ attach, draft: "h" }));
    });
    const well = byId("drop-well")[0]!;
    expect(
      well.findAll((node) => node.props.testID === "composer-mic"),
    ).not.toHaveLength(0);
    // Send stands after the well, so the mic is beside it.
    expect(
      well.findAll((node) => node.props.testID === "send-button.frame"),
    ).toHaveLength(0);
    expect(byId("send-button.frame")).toHaveLength(1);
    // The same field, still mounted: it keeps its focus on the phone.
    expect(byId("composer-field")[0]).toBe(field);
  });

  it("doesn't start listening on the second tap of Send", async () => {
    vi.useFakeTimers();
    try {
      await draw({ draft: "On my way" });
      await act(async () => byId("send-button.frame")[0]!.props.onPress());
      await act(async () => tree!.update(ui({ draft: "" })));
      await act(async () => byId("composer-mic")[0]!.props.onPress());
      expect(state.dictation.start).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
      await act(async () => byId("composer-mic")[0]!.props.onPress());
      expect(state.dictation.start).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stands Stop apart from Send (Paul, 2026-12-14)", async () => {
    state.dictation.phase = "listening";
    await draw();
    const style = byId("composer-stop")[0]!.props.style;
    const drawn = flatStyle(
      typeof style === "function" ? style({ pressed: false }) : style,
    );
    expect(drawn.marginRight).toBe(composerAnatomy.stopApart);
    expect(composerAnatomy.stopApart).toBeGreaterThan(0);
  });

  it("tells an iPhone's empty field it is one line tall, and leaves its height to the words once there are some (#8533)", async () => {
    // Sent from two lines, the phone's field kept their height with nothing
    // in it, and its cursor stood a line over the placeholder.
    const { Platform } = await import("react-native");
    const os = Platform.OS;
    const height = () =>
      flatStyle(byId("composer-field")[0]!.props.style).height;
    const redraw = (draft: string) =>
      act(async () => {
        tree!.update(ui({ draft }));
      });
    try {
      (Platform as { OS: string }).OS = "ios";
      await draw({ draft: "Practice moved to six.\nBring both jerseys." });
      expect(height()).toBeUndefined();
      await redraw("");
      expect(height()).toBe(composerAnatomy.control);
      await redraw("h");
      expect(height()).toBeUndefined();
      // Android sizes its own, and larger type by less than its scale.
      (Platform as { OS: string }).OS = "android";
      await redraw("");
      expect(height()).toBeUndefined();
    } finally {
      (Platform as { OS: string }).OS = os;
    }
  });

  it("lets go of the field before listening, so its blur reaches the @ list", async () => {
    const blur = vi.fn();
    await act(async () => {
      tree = create(ui({}), {
        createNodeMock: (element) =>
          (element.props as { testID?: string }).testID === "composer-field"
            ? { blur }
            : {},
      });
    });
    await act(async () => byId("composer-mic")[0]!.props.onPress());
    expect(blur).toHaveBeenCalledOnce();
    expect(state.dictation.start).toHaveBeenCalledOnce();
  });

  it("never animates the box's frame, so it stays on its foot over the keyboard", async () => {
    // An animated frame grows from its top while the box stands on its
    // foot: the box lifted off the keyboard, or sank under it, until the
    // animation caught up (Paul, 2026-12-19, with a photo and an @ list).
    await draw();
    expect(byId("drop")[0]!.props.layout).toBeUndefined();
    expect(byId("drop")[0]!.props.entering).toBeUndefined();
  });

  it("keeps the well's corners at one line's as the draft grows, never a capsule (#7560)", async () => {
    await draw({ draft: "A long note. ".repeat(40) });
    // Six lines stand 132 tall, so round ends would be a radius of 66 or more
    // and eat into the words; the corner stops at one line's.
    const well = flatStyle(byId("drop-well")[0]!.props.style);
    expect(well.borderRadius).toBeLessThanOrEqual(30);
  });

  it("stands clear of the home bar, and a gap over the keyboard once it is up (Paul, 2026-12-19: no gap)", async () => {
    // The sums are `ScreenBottomEdge`'s own spec's; this is that the box
    // stands on it, with a gap. In points, not read back from the theme.
    const under = () =>
      flatStyle(byId("composer")[0]!.props.style).paddingBottom;
    state.inset = 34;
    try {
      await draw();
      expect(under()).toBe(34);
      act(() => tree!.unmount());
      vi.mocked(Keyboard.isVisible).mockReturnValue(true);
      await draw();
      expect(under()).toBe(8);
    } finally {
      state.inset = 0;
      vi.mocked(Keyboard.isVisible).mockReturnValue(false);
    }
  });

  it("sets the words a point over a message's and grows to six lines", async () => {
    await draw();
    const style = flatStyle(byId("composer-field")[0]!.props.style);
    expect(style.fontSize).toBe(16);
    expect(style.maxHeight).toBe(composerAnatomy.fieldMax);
    expect(composerAnatomy.maxLines).toBe(6);
    expect(composerAnatomy.fieldMax).toBe(
      composerAnatomy.maxLines * 22 + 2 * composerAnatomy.fieldPad,
    );
  });
});

/**
 * `@Frapp` in the phone's channel composer (3E9, #7370): asked, never
 * posted, for a member with Ask; held while that isn't known, or from a
 * thread's reply; and an answer waiting in the box posts with Send.
 */
describe("asking Frapp from the phone's composer", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  type Props = Partial<Parameters<typeof Composer>[0]>;
  const draw = async (over: Props = {}) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Composer
            placeholder="Message # Brothers"
            draft="@Frapp when is formal?"
            onDraft={vi.fn()}
            onSend={vi.fn()}
            canSend
            error={null}
            mentions={null}
            {...over}
          />
        </FrappUi>,
      );
    });
  };
  const sendButton = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "send-button.frame",
    );
  const pressSend = () => act(async () => sendButton().props.onPress());

  it("says first that only the asker will see it, then asks and posts nothing", async () => {
    const onSend = vi.fn();
    const onDraft = vi.fn();
    const send = vi.fn();
    await draw({
      onSend,
      onDraft,
      ask: { access: "yes", busy: false, send },
    });
    expect(screenText(tree!)).toContain(ASK_COPY.only_you_hint);
    expect(sendButton().props.accessibilityLabel).toBe(
      ASK_COPY.send_from_channel,
    );
    await pressSend();
    expect(send).toHaveBeenCalledWith("when is formal?");
    expect(onSend).not.toHaveBeenCalled();
    expect(onDraft).toHaveBeenLastCalledWith("");
  });

  it("holds it while it isn't known whether the member has Ask", async () => {
    const onSend = vi.fn();
    const send = vi.fn();
    await draw({ onSend, ask: { access: "unknown", busy: false, send } });
    await pressSend();
    expect(send).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(ASK_COPY.ask_unknown);
  });

  it("holds it in a thread's reply, with where to ask instead", async () => {
    const onSend = vi.fn();
    await draw({ onSend, ask: { access: "yes", busy: false } });
    await pressSend();
    expect(onSend).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(ASK_COPY.not_in_reply);
  });

  it("posts @Frapp as words for a member without Ask", async () => {
    const onSend = vi.fn();
    await draw({ onSend, ask: { access: "no", busy: false } });
    await pressSend();
    expect(onSend).toHaveBeenCalledOnce();
  });

  it("posts an answer waiting in the box with what was written, Post anyway when warned", async () => {
    const post = vi.fn();
    await draw({
      draft: "bring a date",
      target: {
        kind: "ask",
        turnId: "t1",
        question: "when is formal?",
        text: "Formal is Saturday, April 11.",
      },
      askPost: {
        lines: ["Not everyone here can open: Cabinet."],
        warned: true,
        posting: false,
        post,
      },
    });
    const words = screenText(tree!);
    expect(words).toContain("Formal is Saturday, April 11.");
    expect(words).toContain("Not everyone here can open: Cabinet.");
    expect(sendButton().props.accessibilityLabel).toBe(
      ASK_POST_COPY.post_anyway,
    );
    await pressSend();
    expect(post).toHaveBeenCalledWith("bring a date", []);
  });

  it("holds @Frapp in the note beside an answer or a forward, and in New message", async () => {
    const post = vi.fn();
    await draw({
      draft: "@Frapp who else is going?",
      ask: { access: "yes", busy: false, send: vi.fn() },
      target: {
        kind: "ask",
        turnId: "t1",
        question: "when is formal?",
        text: "Saturday.",
      },
      askPost: { lines: [], warned: false, posting: false, post },
    });
    await pressSend();
    expect(post).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(ASK_COPY.not_in_note);
    act(() => tree!.unmount());

    const onForward = vi.fn(async () => undefined);
    await draw({
      ask: { access: "yes", busy: false, send: vi.fn() },
      target: { kind: "forward", messageId: "m1", name: "Sam", text: "Hi" },
      onForward,
    });
    // Send forwards; it never reads as asking Frapp.
    expect(sendButton().props.accessibilityLabel).toBe(COMPOSER_WORDS.send);
    await pressSend();
    expect(onForward).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(ASK_COPY.not_in_note);
    act(() => tree!.unmount());

    const onSend = vi.fn();
    await draw({ onSend, ask: { access: "yes", busy: false, where: "new" } });
    await pressSend();
    expect(onSend).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(ASK_COPY.not_in_new);
  });
});

describe("Send later from the phone's composer (R15Messages)", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const REPLY = {
    kind: "reply" as const,
    messageId: "m1",
    name: "Maya Kim",
    text: "Rides leave at six",
  };
  /** The composer with its draft kept, as the channel keeps it. */
  function Harness({
    start,
    sendLater,
    props,
  }: {
    start: string;
    sendLater: ComposerSendLater;
    props: Partial<Parameters<typeof Composer>[0]>;
  }) {
    const [draft, setDraft] = useState(start);
    return (
      <Composer
        placeholder="Message # Brothers"
        draft={draft}
        onDraft={setDraft}
        onSend={vi.fn()}
        canSend
        error={null}
        mentions={null}
        attach={attachOf()}
        sendLater={sendLater}
        {...props}
      />
    );
  }
  const draw = async (
    start: string,
    sendLater: ComposerSendLater,
    props: Partial<Parameters<typeof Composer>[0]> = {},
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Harness start={start} sendLater={sendLater} props={props} />
        </FrappUi>,
      );
    });
  };
  const sendButton = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "send-button.frame",
    );
  const field = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === "Message # Brothers",
    );
  const hold = async () => act(async () => sendButton().props.onLongPress());
  const pick = async (label: string) => {
    const [row] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menuitem" &&
        node.props.accessibilityLabel === label,
    );
    expect(row, label).toBeDefined();
    await act(async () => row!.props.onPress());
  };

  it("opens from a held Send, which a screen reader offers as an action", async () => {
    await draw("On my way", { offline: false, schedule: vi.fn() });
    expect(sendButton().props.accessibilityActions).toEqual([
      { name: "longpress", label: SCHEDULE_COPY.sendLater },
    ]);
    await hold();
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.inAnHour);
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.pickDayAndTime);
  });

  it("isn't offered with nothing to send, or for an edit", async () => {
    await draw("", { offline: false, schedule: vi.fn() });
    expect(
      tree!.root.findAll((node) => node.props.testID === "send-button.frame"),
    ).toHaveLength(0);
    act(() => tree?.unmount());
    await draw(
      "Half a thought",
      { offline: false, schedule: vi.fn() },
      {
        target: { kind: "edit", messageId: "m2", text: "Count me in" },
        onSaveEdit: vi.fn(async () => undefined),
      },
    );
    expect(sendButton().props.onLongPress).toBeUndefined();
  });

  it("schedules the words and the reply, empties the box and lets the reply go", async () => {
    const schedule = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    await draw(
      "On my way",
      { offline: false, schedule },
      { target: REPLY, onCancelTarget },
    );
    await hold();
    state.refreshedMentions = [];
    await pick(SCHEDULE_COPY.inAnHour);
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "On my way",
        attachments: [],
        mentionPicks: [],
        rolePicks: [],
        replyToId: "m1",
      }),
    );
    expect(field().props.value).toBe("");
    expect(onCancelTarget).toHaveBeenCalledOnce();
    // Scheduled, it refreshes the tasks its words link, as web's (#7062).
    expect(state.refreshedMentions).toEqual(["On my way"]);
  });

  it("says what can't be scheduled in an error toast, and keeps the words", async () => {
    state.errors = [];
    const schedule = vi.fn(async () => undefined);
    await draw("On my way", { offline: true, schedule });
    await hold();
    await pick(SCHEDULE_COPY.inAnHour);
    expect(schedule).not.toHaveBeenCalled();
    expect(state.errors.at(-1)?.line).toBe(SCHEDULE_COPY.offline);
    expect(field().props.value).toBe("On my way");
  });

  const uploaded = (key: string) => ({
    ...photo(key),
    attachment: {
      storagePath: `chat/c1/${key}.jpg`,
      filename: `${key}.jpg`,
      contentType: "image/jpeg",
    },
  });
  /** A schedule that answers when the test says. */
  const heldSchedule = () => {
    const settle: { ok: () => void; fail: (error: Error) => void } = {
      ok: () => undefined,
      fail: () => undefined,
    };
    const schedule = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          settle.ok = resolve;
          settle.fail = reject;
        }),
    );
    return { schedule, settle };
  };

  it("leaves a photo that didn't upload to its toast, never a line over the box, and offers no Send later until it is fixed (#8179, #8544)", async () => {
    const schedule = vi.fn(async () => undefined);
    await draw(
      "On my way",
      { offline: false, schedule },
      { attach: attachOf({ photos: [photo("p1", "failed")] }) },
    );
    // Grey, words and all, until the photo is fixed or removed.
    expect(sendButton().props.accessibilityState.disabled).toBe(true);
    expect(sendButton().props.onLongPress).toBeUndefined();
    expect(schedule).not.toHaveBeenCalled();
    // `usePhotoNotices` says it (`photo-notices.spec.tsx`).
    expect(screenText(tree!)).not.toContain(COMPOSER_WORDS.photosFailed(1));
  });

  it("holds Send while it is out, and takes its photos as it goes, so a look elsewhere can't leave them to send again (#8182)", async () => {
    const { schedule, settle } = heldSchedule();
    const attach = attachOf({ photos: [uploaded("p1")] });
    vi.mocked(attach.tray.take).mockReturnValue([uploaded("p1")]);
    await draw("On my way", { offline: false, schedule }, { attach });
    await hold();
    await pick(SCHEDULE_COPY.inAnHour);
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [expect.objectContaining({ filename: "p1.jpg" })],
      }),
    );
    expect(field().props.value).toBe("");
    // Before it answers.
    expect(attach.tray.take).toHaveBeenCalledOnce();
    expect(sendButton().props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    await act(async () => settle.ok());
    expect(attach.tray.putBack).not.toHaveBeenCalled();
  });

  it("puts the photos back with the words when the schedule fails", async () => {
    const { schedule, settle } = heldSchedule();
    const attach = attachOf({ photos: [uploaded("p1")] });
    vi.mocked(attach.tray.take).mockReturnValue([uploaded("p1")]);
    await draw("On my way", { offline: false, schedule }, { attach });
    await hold();
    await pick(SCHEDULE_COPY.inAnHour);
    await act(async () => settle.fail(new Error("refused")));
    expect(attach.tray.putBack).toHaveBeenCalledWith([uploaded("p1")]);
    expect(field().props.value).toBe("On my way");
  });

  it("says a failure that lands after the composer has gone in a toast, with the words", async () => {
    state.toasts = [];
    const { schedule, settle } = heldSchedule();
    await draw("On my way", { offline: false, schedule });
    await hold();
    await pick(SCHEDULE_COPY.inAnHour);
    act(() => tree?.unmount());
    tree = undefined;
    await act(async () => settle.fail(new Error("refused")));
    expect(state.toasts).toEqual([
      SCHEDULE_COPY.notScheduled(errorCopy(new Error("refused")), "On my way"),
    ]);
  });

  it("puts the words back when the schedule fails, and says it didn't go", async () => {
    state.errors = [];
    const schedule = vi.fn(async () => {
      throw new Error("refused");
    });
    await draw("On my way", { offline: false, schedule });
    await hold();
    await pick(SCHEDULE_COPY.inAnHour);
    expect(schedule).toHaveBeenCalledOnce();
    expect(field().props.value).toBe("On my way");
    expect(state.errors.at(-1)?.line).toContain(`${SCHEDULE_COPY.failed}.`);
  });
});

/**
 * The card waiting in the phone's box (#8187): its pencil and X, Send with
 * the words as its note, and Couldn't send with Retry, keeping both.
 */
describe("the card waiting in the phone's box", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const card = composerStateTarget("card");
  const draw = async (
    controls: {
      onEdit?: () => void;
      onRemove?: () => void;
      onSend: (note: string) => Promise<void>;
    },
    words = "Rides at six?",
  ) => {
    function Host() {
      const [draft, setDraft] = useState(words);
      return (
        <FrappUi>
          <Composer
            placeholder="Message # Brothers"
            draft={draft}
            onDraft={setDraft}
            onSend={vi.fn()}
            canSend
            error={null}
            mentions={null}
            target={card}
            card={{
              onEdit: controls.onEdit ?? vi.fn(),
              onRemove: controls.onRemove ?? vi.fn(),
              onSend: controls.onSend,
            }}
          />
        </FrappUi>
      );
    }
    await act(async () => {
      tree = create(<Host />);
    });
  };
  const button = (label: string) => {
    const node = tree!.root.find(
      (each) =>
        typeof each.type === "string" &&
        each.props.accessibilityLabel === label &&
        typeof each.props.onPress === "function",
    );
    return node;
  };
  const sendButton = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "send-button.frame",
    );
  const field = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" && node.props.testID === "composer-field",
    );

  it("says Add a message under the card, and its pencil and X are always there", async () => {
    const onEdit = vi.fn();
    const onRemove = vi.fn();
    await draw({ onEdit, onRemove, onSend: vi.fn(async () => undefined) }, "");
    const hint = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.testID === "drop-placeholder",
    );
    expect(hint.children).toContain(COMPOSER_CARD_WORDS.placeholder);
    // The card itself and its pencil both open it to change it; a screen
    // reader has the pencil.
    const card = tree!.root.findAllByProps({ testID: "composer-card" })[0]!;
    const edits = card.findAll(
      (each) =>
        typeof each.type === "string" &&
        typeof each.props.onPress === "function" &&
        (each.props.accessible === false ||
          each.props.accessibilityLabel === COMPOSER_CARD_WORDS.edit("poll")),
    );
    expect(edits).toHaveLength(2);
    for (const edit of edits) await act(async () => edit.props.onPress());
    expect(onEdit).toHaveBeenCalledTimes(2);
    await act(async () =>
      button(COMPOSER_CARD_WORDS.remove("poll")).props.onPress(),
    );
    expect(onRemove).toHaveBeenCalledOnce();
  });

  const gifWaiting = (
    name: string,
    over: Partial<NonNullable<ComponentProps<typeof Composer>["card"]>> = {},
    attach: ComposerAttach = attachOf(),
  ) => (
    <FrappUi>
      <Composer
        placeholder="Message # Brothers"
        draft=""
        onDraft={vi.fn()}
        onSend={vi.fn()}
        canSend
        error={null}
        mentions={null}
        attach={attach}
        target={{
          kind: "card",
          card: gifComposerCard({
            id: name,
            url: `https://static.klipy.com/${name}.gif`,
            width: 320,
            height: 180,
            title: name,
          } as Parameters<typeof gifComposerCard>[0]),
        }}
        card={{
          onEdit: vi.fn(),
          onRemove: vi.fn(),
          onSend: async () => undefined,
          ...over,
        }}
      />
    </FrappUi>
  );

  it("draws a GIF as a photo waits: a press picks another, its X takes it off", async () => {
    const onRemove = vi.fn();
    await act(async () => {
      tree = create(gifWaiting("wave", { onRemove }));
    });
    // `button` finds one of each: no pencil beside the picture.
    await act(async () =>
      button(COMPOSER_CARD_WORDS.changeGif).props.onPress(),
    );
    expect(
      tree!.root.findAll(
        (node) => node.props.accessibilityLabel === GIF_PICKER_WORDS.label,
      ),
    ).not.toHaveLength(0);
    await act(async () =>
      button(COMPOSER_CARD_WORDS.remove("GIF")).props.onPress(),
    );
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("holds the GIF it has while the plus's GIF row waits for the network", async () => {
    await act(async () => {
      tree = create(
        gifWaiting(
          "wave",
          {},
          attachOf({
            gif: { provider: "KLIPY", send: vi.fn(), off: "Reconnect first" },
          }),
        ),
      );
    });
    const change = tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === COMPOSER_CARD_WORDS.changeGif &&
        node.props.accessibilityRole === "button",
    );
    expect(change).not.toHaveLength(0);
    for (const each of change) expect(each.props.onPress ?? null).toBeNull();
    // It can still be taken off.
    expect(button(COMPOSER_CARD_WORDS.remove("GIF"))).toBeTruthy();
  });

  it("drops a failed Send's line when another GIF takes its place", async () => {
    const onSend = () => Promise.reject(new Error("down"));
    await act(async () => {
      tree = create(gifWaiting("wave", { onSend }));
    });
    state.errors = [];
    state.down = [];
    await act(async () => sendButton().props.onPress());
    expect(state.errors.at(-1)!.line).toContain(
      COMPOSER_CARD_WORDS.couldntSend,
    );
    expect(state.down).toEqual([]);
    await act(async () => tree!.update(gifWaiting("clap", { onSend })));
    expect(state.down).toHaveLength(1);
  });

  it("sends the card with the words as its note, then clears the words", async () => {
    const onSend = vi.fn<(note: string) => Promise<void>>(
      async () => undefined,
    );
    await draw({ onSend });
    await act(async () => sendButton().props.onPress());
    expect(onSend.mock.calls[0]![0]).toBe("Rides at six?");
    expect(field().props.value).toBe("");
  });

  it("says Couldn't send and keeps the card and the words; Retry sends again", async () => {
    const onSend = vi
      .fn<(note: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValueOnce(undefined);
    state.toasts = [];
    state.errors = [];
    await draw({ onSend });
    await act(async () => sendButton().props.onPress());
    // Said once in an error toast with Try again (#8544).
    expect(state.toasts).toEqual([`${COMPOSER_CARD_WORDS.couldntSend}. down.`]);
    expect(screenText(tree!)).not.toContain(COMPOSER_CARD_WORDS.couldntSend);
    expect(field().props.value).toBe("Rides at six?");
    await act(async () => state.errors[0]!.retry!());
    expect(onSend).toHaveBeenCalledTimes(2);
    expect(field().props.value).toBe("");
  });

  it("offers Remove, never Retry, when the API refused the card (#8279)", async () => {
    const onRemove = vi.fn();
    const onSend = vi.fn<(note: string) => Promise<void>>(() =>
      Promise.reject(
        composerCardSendError({
          error: "You can't post in this channel",
          cause: { statusCode: 403 },
        }),
      ),
    );
    state.toasts = [];
    state.errors = [];
    await draw({ onSend, onRemove });
    await act(async () => sendButton().props.onPress());
    expect(state.toasts).toEqual([
      `${COMPOSER_CARD_WORDS.couldntSend}. You can't post in this channel.`,
    ]);
    // A refusal would be refused again: no Try again, and the card keeps
    // its own remove.
    expect(state.errors[0]!.retry).toBeUndefined();
    expect(onSend).toHaveBeenCalledOnce();
  });
});

/**
 * An iPhone makes the correction it was holding as Send is tapped, so the
 * change comes just behind the press (#9105): the message went out without it
 * and the box filled again with it.
 */
describe("a correction made as Send is tapped", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(Keyboard.isVisible).mockReturnValue(false);
    vi.useRealTimers();
  });

  type Props = Partial<ComponentProps<typeof Composer>>;
  /** The composer as a channel holds it: its hook empties the draft. */
  function Channel({ start, onSend, ...props }: Props & { start: string }) {
    const [draft, setDraft] = useState(start);
    return (
      <Composer
        placeholder="Message # Brothers"
        draft={draft}
        onDraft={setDraft}
        canSend
        error={null}
        mentions={null}
        {...props}
        onSend={(message) => {
          onSend?.(message);
          setDraft("");
        }}
      />
    );
  }
  const draw = (start: string, props: Props) =>
    act(async () => {
      tree = create(
        <FrappUi>
          <Channel start={start} {...props} />
        </FrappUi>,
        { createNodeMock: () => ({ focus: vi.fn(), clear: vi.fn() }) },
      );
    });
  const field = () =>
    tree!.root.find(
      (node) =>
        typeof node.type === "string" && node.props.testID === "composer-field",
    );
  const change = (words: string) =>
    act(async () => field().props.onChangeText(words));
  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  /** The tap, the keyboard's correction right behind it, and the send. */
  const tapSend = async (corrected: string) => {
    await act(async () => {
      tree!.root
        .find(
          (node) =>
            typeof node.type === "string" &&
            node.props.testID === "send-button.frame",
        )
        .props.onPress();
      field().props.onChangeText(corrected);
    });
    await wait(100);
  };

  const TYPED = "Race to the nearest mcdonalds";
  const CORRECTED = "Race to the nearest McDonald’s";

  it("sends the message with it, once, and leaves the box empty", async () => {
    const onSend = vi.fn();
    await draw(TYPED, { onSend });
    await tapSend(CORRECTED);
    expect(onSend).toHaveBeenCalledOnce();
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: CORRECTED }),
    );
    expect(field().props.value).toBe("");
  });

  it("saves an edit with it", async () => {
    const onSaveEdit = vi.fn(async () => undefined);
    const onCancelTarget = vi.fn();
    await draw("", {
      target: { kind: "edit", messageId: "m1", text: "Race" },
      onSaveEdit,
      onCancelTarget,
    });
    await change(TYPED);
    await tapSend(CORRECTED);
    expect(onSaveEdit).toHaveBeenCalledExactlyOnceWith("m1", CORRECTED, [], []);
    // Nothing was typed while it saved, so it closes (#8849).
    expect(onCancelTarget).toHaveBeenCalledOnce();
  });

  it("forwards a message with it in the note", async () => {
    const onForward = vi.fn(async () => undefined);
    await draw(TYPED, {
      target: {
        kind: "forward",
        messageId: "m1",
        name: "Maya Kim",
        text: "Food?",
      },
      onForward,
      onCancelTarget: vi.fn(),
    });
    await tapSend(CORRECTED);
    expect(onForward).toHaveBeenCalledExactlyOnceWith("m1", CORRECTED, []);
    expect(field().props.value).toBe("");
  });

  it("asks Frapp with it", async () => {
    const send = vi.fn();
    await draw("@Frapp who drives to mcdonalds", {
      ask: { access: "yes", busy: false, send },
    });
    await tapSend("@Frapp who drives to McDonald’s");
    expect(send).toHaveBeenCalledExactlyOnceWith("who drives to McDonald’s");
    expect(field().props.value).toBe("");
  });

  it("turns away one that comes later still, then takes the next message", async () => {
    await draw(TYPED, { onSend: vi.fn() });
    await tapSend(TYPED);
    await wait(400);
    await change(CORRECTED);
    expect(field().props.value).toBe("");
    await change("O");
    expect(field().props.value).toBe("O");
  });
});
