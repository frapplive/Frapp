import { useIsFocused } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import {
  houseSpot,
  useScreenOnHouse,
  type HouseBehind,
  type HouseStage,
} from "@repo/hooks/house-behind";
import { HouseLink } from "@repo/house-scene/link";
import type { HouseEvent, HouseFrame, HouseView } from "@repo/house-scene/view";
import {
  HOUSE_BASE_URL,
  housePage,
  houseScript,
  readHouseEvent,
} from "@/lib/house/house-page";
import { launchGate } from "@/lib/launch/launch-gate";
import { ownPage } from "@/lib/own-page";
import { useReduceMotion } from "@/lib/use-reduce-motion";
import { loadWebView, type WebViewHandle } from "@/lib/webview";
import { color, motion, opacity, timing } from "../theme";
import { reportHouseFailure, reportHousePace } from "./house-report";
import { houseStill, stillPlace, type HouseStill } from "./house-still";

/** How many times the page may be lost before the still picture stays. */
const TRIES = 3;

/** What this screen's words leave free of the window. */
type Lot = Pick<HouseFrame, "top" | "bottom">;

type House = HouseBehind & {
  /** Where a still picture of the house has to stand. */
  stand: (lot: Lot) => void;
  /** The letters on the house that is up, once the drawing has said. */
  letters: string | null | undefined;
  /** Whether it has been told once, so there is a house to leave as it is. */
  placed: boolean;
};

const HouseContext = createContext<House | null>(null);

/**
 * The house behind the screens before the app: one drawing for all of them,
 * so going from one to the next is a walk and not a new picture. It is the
 * shared canvas (`packages/house-scene`) in a WebView, and every word, field
 * and button is native, on top of it.
 *
 * Mounted once, by `StartLayout`. The page loads when the first screen asks
 * for the house (`useHouse`) and stays until the member is in the app.
 *
 * `door` is the way into the app from signing in: `opening`, then `open` once
 * the member is through it. Android closes the page the moment these screens
 * are taken down, so the app would fade in over the dark and not over the
 * light inside the door. A picture of that light lies over the page by then.
 */
export function HouseProvider({
  door = null,
  children,
}: {
  door?: "opening" | "open" | null;
  children: ReactNode;
}) {
  const canDraw = useMemo(() => loadWebView() !== null && !!housePage(), []);
  const [asked, setAsked] = useState(false);
  const [inFront, setInFront] = useState(0);
  const [inside, setInside] = useState<boolean | null>(null);
  const [standing, setStanding] = useState<string | null>(null);
  const [letters, setLetters] = useState<string | null>();
  const [lot, setLot] = useState<Lot | null>(null);
  const [page, setPage] = useState({ lost: 0, drawn: false });
  const web = useRef<WebViewHandle | null>(null);
  const [link] = useState(() => new HouseLink());
  const stage: HouseStage =
    !canDraw || page.lost >= TRIES ? "gone" : page.drawn ? "up" : "opening";

  const reduced = useReduceMotion();
  useEffect(() => link.move(reduced), [link, reduced]);
  // Another kind of screen is over it: nothing to draw.
  useEffect(() => link.pause(inFront === 0), [link, inFront]);

  const holding = asked && stage === "opening" && page.lost === 0;
  useEffect(() => {
    if (!holding) return;
    const release = launchGate.hold();
    const timer = setTimeout(release, timing.houseLaunchWait);
    return () => {
      clearTimeout(timer);
      release();
    };
  }, [holding]);

  const enter = useCallback((isInside: boolean | null) => {
    setAsked(true);
    // Not known yet leaves the picture that is up where it is.
    setInside((last) => isInside ?? last);
    setInFront((count) => count + 1);
    return () => setInFront((count) => count - 1);
  }, []);

  const lose = useCallback(
    (reason: string) => {
      link.closed();
      reportHouseFailure(reason);
      setPage(({ lost }) => ({ lost: lost + 1, drawn: false }));
    },
    [link],
  );

  const hear = useCallback(
    (event: HouseEvent) => {
      switch (event.type) {
        case "ready":
          return link.opened((commands) =>
            web.current?.injectJavaScript(houseScript(commands)),
          );
        case "settled":
          setLetters(event.letters);
          return setStanding(houseSpot(event));
        case "drawn":
          return setPage(({ lost }) => ({ lost, drawn: true }));
        case "pace":
          return reportHousePace(event);
        case "failed":
          return lose(event.message);
      }
    },
    [link, lose],
  );

  const stand = useCallback(
    (next: Lot) =>
      setLot((last) =>
        last && last.top === next.top && last.bottom === next.bottom
          ? last
          : next,
      ),
    [],
  );

  const placed = lot !== null;
  const house = useMemo(
    () => ({ link, stage, standing, letters, enter, stand, placed }),
    [link, stage, standing, letters, enter, stand, placed],
  );

  return (
    <HouseContext.Provider value={house}>
      {asked ? (
        <View
          style={styles.behind}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {stage === "gone" ? null : (
            // A page that was lost is never opened again: a new one is.
            <HousePage key={page.lost} web={web} hear={hear} lose={lose} />
          )}
          {stage === "up" || inside === null || !lot ? null : (
            <Still of={inside ? "room" : "street"} lot={lot} leaves />
          )}
          {Platform.OS === "android" && door && stage === "up" && lot ? (
            // Before it is needed: a picture takes a moment to load.
            <Still of="light" lot={lot} waits={door === "opening"} />
          ) : null}
        </View>
      ) : null}
      {children}
    </HouseContext.Provider>
  );
}

/** The drawing's page. It takes no touches, and nothing in it is read out. */
function HousePage({
  web,
  hear,
  lose,
}: {
  web: RefObject<WebViewHandle | null>;
  hear: (event: HouseEvent) => void;
  lose: (reason: string) => void;
}) {
  const WebView = loadWebView()?.WebView;
  const html = housePage();
  const page = useMemo(() => html && ownPage(html, HOUSE_BASE_URL), [html]);
  if (!WebView || !page) return null;
  return (
    <WebView
      ref={web}
      {...page}
      testID="house-page"
      style={styles.page}
      scrollEnabled={false}
      bounces={false}
      onMessage={({ nativeEvent }) => {
        const event = readHouseEvent(nativeEvent.data);
        if (event) hear(event);
      }}
      onContentProcessDidTerminate={() => lose("terminated")}
      onRenderProcessGone={() => lose("terminated")}
    />
  );
}

/**
 * The house as a picture, for before the drawing is up and where it can't be.
 * It is Frapp's own whoever's the drawing will be: the words are never on the
 * bare dark, and a chapter's letters and color come over it as it is drawn.
 */
function Still({
  of,
  lot,
  leaves = false,
  waits = false,
}: {
  of: HouseStill;
  lot: Lot;
  /** Fades away over the drawing that takes its place. */
  leaves?: boolean;
  /** Loaded, and not shown yet. */
  waits?: boolean;
}) {
  const window = useWindowDimensions();
  // Its own box, as the drawing goes by: Android's window can leave out its bars.
  const [box, setBox] = useState<{ width: number; height: number }>();
  return (
    <Animated.View
      testID={of === "light" ? "house-light" : "house-still"}
      style={[styles.behind, waits ? styles.waits : null]}
      onLayout={({ nativeEvent }) => setBox(nativeEvent.layout)}
      exiting={leaves ? FadeOut.duration(motion.standard.duration) : undefined}
    >
      <Image
        source={houseStill(box ?? window, of)}
        style={stillPlace(box ?? window, lot, of)}
        fadeDuration={0}
      />
    </Animated.View>
  );
}

/**
 * The house behind this screen (`useScreenOnHouse`), while it is in front.
 *
 * `held`: the keyboard is about to change what is left free. The house stays
 * as it is until that is known, and then moves once, but for the walk into a
 * room, which doesn't wait.
 */
export function useHouse(
  wanted: HouseView | null,
  leaves: HouseFrame | null,
  held = false,
) {
  const house = useContext(HouseContext);
  const inFront = useIsFocused();
  const stays = held && !!house?.placed;
  const view = stays && wanted?.place !== "room" ? null : wanted;
  const free = stays ? null : leaves;
  const { top, bottom } = free ?? {};
  useEffect(() => {
    if (inFront && top !== undefined && bottom !== undefined)
      house?.stand({ top, bottom });
  }, [house, inFront, top, bottom]);
  // Another house is another picture, and stands where the words leave it room
  // only once it is up. Inside, a room has no words before you are in it.
  const another =
    !!view && view.place !== "room" && view.letters !== house?.letters;
  return {
    ...useScreenOnHouse(house, inFront, view, free),
    /** Whether it is this step's house that is drawn, and not another, a picture of one or nothing yet. */
    drawn: !house || (house.stage === "up" && !another),
  };
}

const styles = StyleSheet.create({
  behind: { ...StyleSheet.absoluteFill, backgroundColor: color.ground },
  page: { flex: 1, backgroundColor: color.ground },
  waits: { opacity: opacity.hidden },
});
