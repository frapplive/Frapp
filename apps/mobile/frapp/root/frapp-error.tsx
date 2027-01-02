import { Component, useEffect, type ReactElement, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import * as Sentry from "@sentry/react-native";
import { usePathname, type ErrorBoundaryProps } from "expo-router";
import { createReportOnce } from "@repo/observability";
import { FRAPP_ERROR_WORDS } from "@repo/validation";
import { forgetKeptShell } from "@/lib/launch/kept-shell";
import { noteCrash } from "@/lib/rating/rating-record";
import { GateFrame } from "../gate/gate-frame";
import { UntilChecked } from "../gate/until-checked";
import { MovesItsScreen, type FrontOf } from "../shell/moves-its-screen";
import { size } from "@repo/theme/phone";
import { BarPlaceContext, OPENED } from "@repo/ui/phone/bar-host";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";

/**
 * The new Frapp's own error screen on the phone (3H, #7693; board
 * P3HPhoneError): a signed-in screen that throws lands here. The root
 * layout's own fallback is `components/route-error.tsx`. The words are web's (`FRAPP_ERROR_WORDS` in `@repo/validation`), so a failure
 * reads one way on both apps.
 *
 * Its rules (#3378): each screen
 * of the new stack and each of its tabs sits in its own boundary
 * (`frappStackScreenLayout`, `frappTabScreenLayout`), so the rest of the app
 * keeps working; its Back, or the bar's tabs, is the way out;
 * each error object reaches Sentry once, tagged with the boundary and the
 * route; the fallback clears when the screen is opened for something else
 * or the member leaves it. `FrappLayoutError` is the stack's layout itself
 * failing, drawn in place of the layout.
 *
 * The same layouts hold a screen with no kept copy to its still shape until
 * the access check passes (`UntilChecked`, #8691).
 */
/** Which boundary caught it, as the `error_boundary` tag. */
type FrappBoundaryKind = "frapp-layout" | "frapp-screen" | "frapp-tab";

const reportFrappError = createReportOnce<{
  boundary: FrappBoundaryKind;
  routePath?: string;
}>((error, { boundary, routePath }) => {
  void noteCrash();
  // What this phone kept may be what broke the screen, and it outlives an
  // update, so the next launch starts without it.
  void forgetKeptShell();
  Sentry.captureException(error, {
    tags: {
      error_boundary: boundary,
      ...(routePath ? { route_path: routePath } : {}),
    },
  });
});

function FrappErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <ErrorCard
      title={FRAPP_ERROR_WORDS.broke}
      body={FRAPP_ERROR_WORDS.brokeLine}
      onRetry={onRetry}
    />
  );
}

/**
 * expo-router's `ErrorBoundary` for the new stack's layout: the layout and
 * its providers are gone, so it draws on the gate's frame, which needs
 * nothing above it but the safe area, with the kit's house colour. Retry
 * mounts the layout again.
 */
export function FrappLayoutError({ error, retry }: ErrorBoundaryProps) {
  const routePath = usePathname();
  useEffect(() => {
    reportFrappError(error, {
      boundary: "frapp-layout",
      routePath: routePath || undefined,
    });
  }, [error, routePath]);
  return (
    <GateFrame>
      <FrappErrorCard onRetry={() => void retry()} />
    </GateFrame>
  );
}

/** One screen's fallback. Its Back, or the bar's tabs, is the way out. */
function FrappScreenError({ retry }: { retry: () => void }) {
  return (
    <Screen>
      <View style={styles.card}>
        <FrappErrorCard onRetry={retry} />
      </View>
    </Screen>
  );
}

/** What `screenLayout` hands a screen's boundary of its navigation object. */
type ScreenEvents = {
  addListener: (event: "blur" | "focus", callback: () => void) => () => void;
};

type ScreenLayoutProps = {
  route: { name: string; params?: object };
  navigation: ScreenEvents & FrontOf;
  children: ReactNode;
};

/**
 * The new stack's `screenLayout`: every pushed screen in its own boundary,
 * with a way back. Module-level, as today's is: an inline arrow would be a new
 * layout on every render and rebuild every mounted screen.
 */
export function frappStackScreenLayout(props: ScreenLayoutProps): ReactElement {
  return (
    <BarPlaceContext value={OPENED}>
      {boundaryFor(props, "frapp-screen")}
    </BarPlaceContext>
  );
}

/** The new tabs' `screenLayout`. */
export function frappTabScreenLayout(props: ScreenLayoutProps): ReactElement {
  return (
    <BarPlaceContext value={props.route.name}>
      {boundaryFor(props, "frapp-tab")}
    </BarPlaceContext>
  );
}

function boundaryFor(
  { route, navigation, children }: ScreenLayoutProps,
  kind: "frapp-screen" | "frapp-tab",
): ReactElement {
  return (
    <FrappScreenBoundary
      route={route.name}
      resetKey={paramsKey(route.params)}
      kind={kind}
      navigation={navigation}
    >
      <UntilChecked route={route.name} params={route.params}>
        <MovesItsScreen navigation={navigation}>{children}</MovesItsScreen>
      </UntilChecked>
    </FrappScreenBoundary>
  );
}

/** A route's params as a string, so a changed param reads as a changed key. */
function paramsKey(params: object | undefined): string {
  try {
    return JSON.stringify(params ?? null);
  } catch {
    return "";
  }
}

type BoundaryProps = {
  route: string;
  resetKey: string;
  kind: "frapp-screen" | "frapp-tab";
  navigation?: ScreenEvents;
  children: ReactNode;
};

type BoundaryState = { failed: boolean };

/**
 * A class because only a class catches a render error. `failed` stands on
 * its own so a thrown `undefined` still shows the fallback.
 */
class FrappScreenBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  private unsubscribe: (() => void) | null = null;

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidMount(): void {
    // Blur, never focus: a focus can come in the same move that made the
    // screen throw, and retrying there renders the failure straight back.
    this.unsubscribe =
      this.props.navigation?.addListener("blur", () => {
        if (this.state.failed) this.retry();
      }) ?? null;
  }

  componentWillUnmount(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  componentDidCatch(error: unknown): void {
    reportFrappError(error, {
      boundary: this.props.kind,
      routePath: `/${this.props.route}`,
    });
  }

  componentDidUpdate(prev: BoundaryProps, prevState: BoundaryState): void {
    // Only a fallback already showing resets: the commit that caught a throw
    // from new params would otherwise render the failure straight back.
    if (
      prevState.failed &&
      this.state.failed &&
      prev.resetKey !== this.props.resetKey
    ) {
      this.retry();
    }
  }

  retry = (): void => {
    this.setState({ failed: false });
  };

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return <FrappScreenError retry={this.retry} />;
  }
}

const styles = StyleSheet.create({
  card: { paddingTop: size.screenInset },
});
