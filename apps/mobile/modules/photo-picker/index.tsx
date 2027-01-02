import { requireNativeView, requireOptionalNativeModule } from "expo";
import {
  useImperativeHandle,
  useRef,
  type ComponentType,
  type ReactNode,
  type Ref,
} from "react";
import { Platform, type StyleProp, type ViewStyle } from "react-native";

/**
 * The phone's own photo library, drawn inside a Frapp screen (#9544): iOS's
 * `PHPickerViewController` as a child view controller, Android's embedded
 * photo picker on a surface. Both run in the system's process and hand over
 * only what the member taps, so neither needs photo access.
 *
 * Each tap says {@link LibraryPick} at once, with the `uri` its file is on
 * its way to. Files land in the app's cache directory under `photo-library/`.
 *
 * The file itself is not the view's to tell of. A message goes the moment it
 * is sent, and its photos finish wherever the member is by then, so a file
 * lands whether or not its number still shows and whether or not the library
 * is still on the screen. {@link listenForLibraryFiles} hears of each one,
 * and only {@link dropLibraryFile} stops one. `uri` is new for every pick,
 * and is the key.
 *
 * The native module is optional on purpose: Expo Go, the web preview and a
 * binary built before it run this JS too. {@link isPhotoLibraryAvailable}
 * answers for all of them, and the native view is asked for only after it
 * says yes, because asking for a view the binary lacks draws an empty box
 * instead of throwing.
 */

export type LibraryPick = {
  id: string;
  kind: "photo" | "video";
  uri: string;
  fileName: string;
  mimeType: string;
};

export type LibraryFile = LibraryPick & {
  width: number;
  height: number;
  fileSize: number;
  /** ms, a video's */
  duration: number | null;
  /** As expo-image-picker's `exif`, only the capture-time keys. */
  exif: Record<string, unknown> | null;
};

export type LibraryFailure = {
  id: string;
  uri: string;
  reason: "gone" | "space" | "unreadable";
  detail?: string;
};

export type PhotoLibraryRef = { deselect: (ids: string[]) => Promise<void> };

type PhotoLibraryProps = {
  ref?: Ref<PhotoLibraryRef>;
  style?: StyleProp<ViewStyle>;
  /**
   * How many may be selected in it in total, at least 1. Android reads it
   * once, as the library first opens.
   */
  limit: number;
  /** The pulled-up state. */
  expanded: boolean;
  /** False while it is off the screen. */
  shown: boolean;
  /** At the tap; `uri` is where the file will be. */
  onPick: (picks: LibraryPick[]) => void;
  /** Deselected in the library by the member. */
  onUnpick: (ids: string[]) => void;
  /** Android's own Done. */
  onDone: () => void;
  /** The system's picker can't be shown: fall back. */
  onUnavailable: (reason: string) => void;
};

type NativeModule = {
  isInlineAvailable?: () => boolean;
  dropFile?: (uri: string) => void;
  addListener?: <T>(
    name: string,
    heard: (event: T) => void,
  ) => { remove: () => void };
};

type NativeEvent<T> = { nativeEvent: T };

/** A field the file doesn't have is left out of the native event. */
type NativeFile = LibraryPick & {
  width: number;
  height: number;
  fileSize: number;
  duration?: number;
  exif?: Record<string, unknown>;
};

type NativeViewProps = {
  ref?: Ref<PhotoLibraryRef>;
  style?: StyleProp<ViewStyle>;
  limit: number;
  expanded: boolean;
  shown: boolean;
  onPick: (event: NativeEvent<{ picks: LibraryPick[] }>) => void;
  onUnpick: (event: NativeEvent<{ ids: string[] }>) => void;
  onDone: () => void;
  onUnavailable: (event: NativeEvent<{ reason: string }>) => void;
};

const MODULE = "FrappPhotoPicker";
const VIEW = "FrappPhotoPickerView";

/** Asked once; `false` too once the system's picker has failed this run. */
let available: boolean | undefined;
let nativeView: ComponentType<NativeViewProps> | undefined;

function nativeModule(): NativeModule | null {
  if (Platform.OS === "web") return null;
  try {
    return requireOptionalNativeModule<NativeModule>(MODULE);
  } catch {
    return null;
  }
}

function askNative(): boolean {
  try {
    return nativeModule()?.isInlineAvailable?.() === true;
  } catch {
    return false;
  }
}

// Field by field: a native event can carry more than its module put in it.
function libraryPick(pick: LibraryPick): LibraryPick {
  return {
    id: pick.id,
    kind: pick.kind,
    uri: pick.uri,
    fileName: pick.fileName,
    mimeType: pick.mimeType,
  };
}

function libraryFile(file: NativeFile): LibraryFile {
  return {
    ...libraryPick(file),
    width: file.width,
    height: file.height,
    fileSize: file.fileSize,
    duration: file.duration ?? null,
    exif: file.exif ?? null,
  };
}

/**
 * Whether this phone can draw its library inside the app. False on the web,
 * in Expo Go, before iOS 17, on an Android phone without the embedded picker,
 * and for the rest of the run once the picker has said it can't be shown.
 */
export function isPhotoLibraryAvailable(): boolean {
  available ??= askNative();
  return available;
}

/**
 * Hears of every picked file, for the life of the app, whichever screen is
 * up. Returns how to stop listening.
 */
export function listenForLibraryFiles(heard: {
  onReady: (file: LibraryFile) => void;
  onFail: (failure: LibraryFailure) => void;
}): () => void {
  const native = nativeModule();
  if (typeof native?.addListener !== "function") return () => {};
  const subscriptions = [
    native.addListener<NativeFile>("onFileReady", (file) =>
      heard.onReady(libraryFile(file)),
    ),
    native.addListener<LibraryFailure>(
      "onFileFail",
      ({ id, uri, reason, detail }) =>
        heard.onFail(
          detail === undefined
            ? { id, uri, reason }
            : { id, uri, reason, detail },
        ),
    ),
  ];
  return () => {
    for (const subscription of subscriptions) subscription.remove();
  };
}

/**
 * Stops a file on its way; nothing is said of it after, and nothing of it is
 * left. Harmless for one that has landed or was never picked.
 */
export function dropLibraryFile(uri: string): void {
  try {
    nativeModule()?.dropFile?.(uri);
  } catch {
    // Nothing on its way to stop.
  }
}

export function PhotoLibrary({
  ref,
  style,
  limit,
  expanded,
  shown,
  onPick,
  onUnpick,
  onDone,
  onUnavailable,
}: PhotoLibraryProps): ReactNode {
  const native = useRef<PhotoLibraryRef>(null);

  useImperativeHandle(
    ref,
    () => ({
      // Only takes numbers off: it never stops a file.
      deselect: async (ids) => {
        if (ids.length === 0) return;
        try {
          await native.current?.deselect(ids);
        } catch {
          // The view went away between the call and its answer, and its
          // selection with it.
        }
      },
    }),
    [],
  );

  if (!isPhotoLibraryAvailable()) return null;
  nativeView ??= requireNativeView<NativeViewProps>(MODULE, VIEW);
  const NativeView = nativeView;

  return (
    <NativeView
      ref={native}
      style={style}
      limit={Math.max(1, Math.floor(limit))}
      expanded={expanded}
      shown={shown}
      onPick={(event) => onPick(event.nativeEvent.picks.map(libraryPick))}
      onUnpick={(event) => onUnpick(event.nativeEvent.ids)}
      onDone={() => onDone()}
      onUnavailable={(event) => {
        available = false;
        onUnavailable(event.nativeEvent.reason);
      }}
    />
  );
}

/** Tests only. */
export function resetPhotoLibraryForTests(): void {
  available = undefined;
  nativeView = undefined;
}
