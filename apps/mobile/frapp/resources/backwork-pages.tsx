import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useQuery } from "@tanstack/react-query";
import { BACKWORK_UPLOAD_WORDS as W, RESOURCES_WORDS } from "@repo/hooks";
import {
  MIN_BOX_SIZE,
  boxFromCorners,
  clampBox,
  type Box,
  type BoxesByPage,
} from "@repo/redact/geometry";
import type { PageSize } from "@repo/redact/page-asks";
import { color, opacity, space } from "@repo/theme/phone";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { pressTag } from "@repo/ui/phone/press-name";
import { useScrollLock } from "@repo/ui/phone/scroll-lock";
import { touchReach } from "@repo/ui/phone/touch";
import { ZoomPhoto } from "@repo/ui/phone/zoom-photo";
import type { PhoneDevice, PhoneFile } from "@/lib/backwork/device";
import { useScrollToView } from "../ui/screen";
import { FileSkeleton } from "./pdf-file";

/** What the page draws is the file's own, so none of it outlives the screen. */
const READ = { gcTime: 0, staleTime: Infinity, retry: false } as const;

/** Pages drawn this many screens above and below the one in sight. */
const SCREENS_NEAR = 2;

/** A finger swiped along a name covers a line this tall, in page units. */
const SWIPE_HEIGHT = 16;

/** What covers names on the pages, for a file it can be done on. */
export type Covering = {
  boxes: BoxesByPage;
  /** The boxes on one page, as someone leaves them. */
  onChange: (page: number, boxes: Box[]) => void;
  /** One was taken off, which a stray touch can do. */
  onUncovered: (page: number, before: Box[]) => void;
  /** The next drag covers what it passes over. */
  drawing: boolean;
  onDrawn: () => void;
};

/**
 * A file's pages down the screen, each as wide as it: pinch or double-tap to
 * zoom, tap a box to take it off. Only the pages near the one in sight are
 * held, because each is a large picture.
 */
export function BackworkPages({
  file,
  device,
  screen,
  startAt,
  covering,
  children,
}: {
  file: PhoneFile;
  device: PhoneDevice;
  /** How many screens down the file is scrolled. */
  screen: number;
  /** The page to open on. */
  startAt: number | null;
  covering?: Covering;
  /** Under the first page. */
  children: ReactNode;
}) {
  const sizes = useQuery({
    ...READ,
    queryKey: ["backwork-upload", "pages", file.key],
    queryFn: ({ signal }) => device.pages(file, signal),
  });
  const { width, height } = useWindowDimensions();
  const [zoomed, setZoomed] = useState(false);
  const lock = useScrollLock();
  const held = zoomed || !!covering?.drawing;
  useEffect(() => {
    lock(held);
    return () => lock(false);
  }, [lock, held]);

  const scrollTo = useScrollToView();
  const first = useRef<View>(null);
  const opened = useRef(false);

  if (!sizes.data) {
    return (
      <>
        {sizes.isError ? (
          <ErrorCard
            title={RESOURCES_WORDS.cantShowFile}
            error={sizes.error}
            retrying={sizes.isFetching}
            onRetry={() => void sizes.refetch()}
          />
        ) : (
          <FileSkeleton />
        )}
        {children}
      </>
    );
  }
  const tall = (size: PageSize) => (width * size.height) / size.width;
  const tops = sizes.data.reduce<number[]>(
    (all, size) => [...all, all.at(-1)! + tall(size) + space[3]],
    [0],
  );
  return sizes.data.map((size, at) => {
    const number = at + 1;
    const near =
      tops[at]! < (screen + 1 + SCREENS_NEAR) * height &&
      tops[at + 1]! > (screen - SCREENS_NEAR) * height;
    return (
      <View key={number} style={styles.stack}>
        <View
          ref={number === startAt ? first : undefined}
          style={[styles.page, { width, height: tall(size) }]}
          onLayout={() => {
            if (number !== startAt || number === 1 || opened.current) return;
            opened.current = true;
            scrollTo(first.current);
          }}
        >
          {near ? (
            <Page
              file={file}
              device={device}
              number={number}
              size={size}
              width={width}
              covering={covering}
              onZoomed={setZoomed}
            />
          ) : null}
        </View>
        {number === 1 ? children : null}
      </View>
    );
  });
}

function Page({
  file,
  device,
  number,
  size,
  width,
  covering,
  onZoomed,
}: {
  file: PhoneFile;
  device: PhoneDevice;
  number: number;
  size: PageSize;
  width: number;
  covering?: Covering;
  onZoomed: (zoomed: boolean) => void;
}) {
  const picture = useQuery({
    ...READ,
    queryKey: ["backwork-upload", "page", file.key, number],
    queryFn: ({ signal }) => device.page(file, number, signal),
  });
  if (picture.isError) {
    return (
      <ErrorCard
        title={RESOURCES_WORDS.cantShowFile}
        error={picture.error}
        retrying={picture.isFetching}
        onRetry={() => void picture.refetch()}
      />
    );
  }
  if (!picture.data) return null;
  return (
    <ZoomPhoto inScroll natural={size} onZoomedChange={onZoomed}>
      <Image
        source={{ uri: picture.data }}
        accessibilityIgnoresInvertColors
        accessibilityLabel={`${file.name}, ${number}`}
        style={StyleSheet.absoluteFill}
      />
      {covering ? (
        <Boxes number={number} size={size} width={width} covering={covering} />
      ) : null}
    </ZoomPhoto>
  );
}

const NONE: Box[] = [];

/** The names covered on one page, and the drag that covers another. */
function Boxes({
  number,
  size,
  width,
  covering: { boxes: all, onChange, onUncovered, drawing, onDrawn },
}: {
  number: number;
  size: PageSize;
  width: number;
  covering: Covering;
}) {
  const boxes = all[number] ?? NONE;
  const scale = width / size.width;
  const [drawn, setDrawn] = useState<Box | null>(null);
  const drag = useMemo(() => {
    const boxOf = (event: {
      x: number;
      y: number;
      translationX: number;
      translationY: number;
    }): Box => {
      const to = { x: event.x / scale, y: event.y / scale };
      const from = {
        x: to.x - event.translationX / scale,
        y: to.y - event.translationY / scale,
      };
      const box = boxFromCorners(from, to);
      const short = Math.max(0, SWIPE_HEIGHT - box.height);
      return clampBox(
        { ...box, y: box.y - short / 2, height: box.height + short },
        size.width,
        size.height,
      );
    };
    return Gesture.Pan()
      .minDistance(1)
      .maxPointers(1)
      .runOnJS(true)
      .onUpdate((event) => setDrawn(boxOf(event)))
      .onEnd((event) => {
        const box = boxOf(event);
        if (box.width < MIN_BOX_SIZE) return;
        onChange(number, [...boxes, box]);
        onDrawn();
      })
      .onFinalize(() => setDrawn(null));
  }, [scale, size, boxes, number, onChange, onDrawn]);

  const place = (box: Box) => ({
    left: box.x * scale,
    top: box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  });
  return (
    <>
      {boxes.map((box, at) => (
        <Pressable
          key={at}
          {...pressTag("Uncover name")}
          accessibilityRole="button"
          accessibilityLabel={W.uncover}
          hitSlop={touchReach(box.height * scale, { width: box.width * scale })}
          onPress={() => {
            onUncovered(number, boxes);
            onChange(
              number,
              boxes.filter((_, other) => other !== at),
            );
          }}
          style={({ pressed }) => [
            styles.box,
            place(box),
            pressed && styles.pressed,
          ]}
        />
      ))}
      {drawing ? (
        <GestureDetector gesture={drag}>
          <View
            testID="cover-layer"
            collapsable={false}
            style={StyleSheet.absoluteFill}
          >
            {drawn ? <View style={[styles.box, place(drawn)]} /> : null}
          </View>
        </GestureDetector>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  page: { overflow: "hidden", backgroundColor: color.raised },
  box: {
    position: "absolute",
    // Square, as it is burned in: round corners would show what it covers.
    backgroundColor: color.redaction,
  },
  pressed: { opacity: opacity.pressed },
});
