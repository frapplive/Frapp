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
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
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
import { color, motion, timing } from "../theme";
import { reportHouseFailure, reportHousePace } from "./house-report";
import { houseStill, stillPlace } from "./house-still";

/** How many times the page may be lost before the still picture stays. */
const TRIES = 3;

/** What this screen's words leave free of the window, and whether the house is a chapter's own. */
type Lot = Pick<HouseFrame, "top" | "bottom"> & { lettered: boolean };

type House = HouseBehind & {
  /** Where a still picture of the house has to stand. */
  stand: (lot: Lot) => void;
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
 */
export function HouseProvider({ children }: { children: ReactNode }) {
  const canDraw = useMemo(() => loadWebView() !== null && !!housePage(), []);
  const [asked, setAsked] = useState(false);
  const [inFront, setInFront] = useState(0);
  const [inside, setInside] = useState<boolean | null>(null);
  const [standing, setStanding] = useState<string | null>(null);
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
    setInside(isInside);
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
        last &&
        last.top === next.top &&
        last.bottom === next.bottom &&
        last.lettered === next.lettered
          ? last
          : next,
      ),
    [],
  );

  const house = useMemo(
    () => ({ link, stage, standing, enter, stand }),
    [link, stage, standing, enter, stand],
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
            <Still
              inside={inside}
              lot={lot}
              // The pictures are of Frapp's own house. A chapter's is worth
              // a short wait in the dark, and not another one first.
              wait={lot.lettered && stage === "opening"}
            />
          )}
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

/** The house as a picture, for before the drawing is up and where it can't be. */
function Still({
  inside,
  lot,
  wait,
}: {
  inside: boolean;
  lot: Lot;
  wait: boolean;
}) {
  const window = useWindowDimensions();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), timing.houseDarkWait);
    return () => clearTimeout(timer);
  }, []);
  const dark = wait && !waited;
  // Its own box, as the drawing goes by: Android's window can leave out its bars.
  const [box, setBox] = useState<{ width: number; height: number }>();
  return (
    <Animated.View
      testID={dark ? "house-dark" : "house-still"}
      style={styles.behind}
      onLayout={({ nativeEvent }) => setBox(nativeEvent.layout)}
      exiting={FadeOut.duration(motion.standard.duration)}
    >
      {dark ? null : (
        <Image
          source={houseStill(box ?? window, inside)}
          style={stillPlace(box ?? window, lot, inside)}
          fadeDuration={0}
        />
      )}
    </Animated.View>
  );
}

/** The house behind this screen (`useScreenOnHouse`), while it is in front. */
export function useHouse(view: HouseView | null, free: HouseFrame | null) {
  const house = useContext(HouseContext);
  const inFront = useIsFocused();
  const { top, bottom } = free ?? {};
  const lettered = !!view?.letters;
  useEffect(() => {
    if (inFront && top !== undefined && bottom !== undefined)
      house?.stand({ top, bottom, lettered });
  }, [house, inFront, top, bottom, lettered]);
  return {
    ...useScreenOnHouse(house, inFront, view, free),
    /** Whether it is the drawing that is up, and not a picture of the house or nothing yet. */
    drawn: !house || house.stage === "up",
  };
}

const styles = StyleSheet.create({
  behind: { ...StyleSheet.absoluteFill, backgroundColor: color.ground },
  page: { flex: 1, backgroundColor: color.ground },
});
