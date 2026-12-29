import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Sentry from "@sentry/react-native";
import { usePathname, type ErrorBoundaryProps } from "expo-router";
import { createReportOnce } from "@repo/observability";
import type { SignetTokens } from "@repo/theme/signet";
import { noteCrash } from "@/lib/rating/rating-record";
import { FrappThemeProvider, tint, typeRole, useFrappTheme } from "@/lib/theme";

/**
 * What a member sees when the root layout, or anything below it that no nearer
 * boundary caught, fails to render (#3378): a provider, or the sign-in stack.
 * Each signed-in screen and the layout around them have their own boundaries
 * in `frapp/root/frapp-error.tsx`.
 *
 * expo-router wraps the root layout's *module*, so this renders outside every
 * provider that layout mounts. It brings its own `FrappThemeProvider`, which
 * holds static tokens and needs nothing above it, and it draws no way back:
 * there is no session or chapter to go back to, so Retry, which mounts the
 * layout again, is the whole remedy.
 *
 * Each error object is reported once, however many times the fallback
 * remounts. The event is tagged with the boundary (`error_boundary`) and the
 * route as a path (`route_path`, such as `/sign-in`). It carries no React
 * component stack: the shared scrubber keeps only an allowlist of contexts,
 * and `react` is not on it (`packages/observability/src/sentry-scrubbing.ts`).
 */

/** Reports a caught render error, once per error object. */
const reportRouteError = createReportOnce<{
  boundary: "root";
  /** The route as a path, when the boundary knows it. */
  routePath?: string;
}>((error, { boundary, routePath }) => {
  void noteCrash();
  Sentry.captureException(error, {
    tags: {
      error_boundary: boundary,
      ...(routePath ? { route_path: routePath } : {}),
    },
  });
});

/** The app around the screen is gone. */
export const APP_ERROR_COPY = {
  title: "Something broke on our side.",
  body: "The error has been reported. Retrying usually clears it.",
  retry: "Retry",
} as const;

/**
 * The root layout's boundary: the whole app area failed, so it fills the
 * window and offers Retry alone. Works with no provider above it:
 * `usePathname` reads expo-router's own store, which the root's boundary still
 * sits inside.
 */
export function AppErrorScreen({
  error,
  retry,
  boundary,
}: ErrorBoundaryProps & {
  boundary: "root";
}) {
  const routePath = usePathname();

  useEffect(() => {
    reportRouteError(error, { boundary, routePath: routePath || undefined });
  }, [error, boundary, routePath]);

  return (
    <FrappThemeProvider>
      <ErrorCard onRetry={() => void retry()} />
    </FrappThemeProvider>
  );
}

/**
 * The card, centered in the window. Centered content clears the notch and the
 * home indicator by itself, which matters here, where no safe-area provider
 * is mounted. Its red edge is the one semantic border there is, and it never
 * takes the chapter's accent, which would say the chapter failed.
 */
function ErrorCard({ onRetry }: { onRetry: () => void }) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <View style={styles.frame}>
      <View style={styles.card}>
        {/* Decoration, hidden from screen readers: the title already says
            what went wrong. */}
        <View
          style={styles.tile}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={styles.glyph}>!</Text>
        </View>
        <Text style={styles.title}>{APP_ERROR_COPY.title}</Text>
        <Text style={styles.body}>{APP_ERROR_COPY.body}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={APP_ERROR_COPY.retry}
          hitSlop={tokens.spacing.sm}
          onPress={onRetry}
          style={({ pressed }) => [
            styles.retry,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.retryText}>{APP_ERROR_COPY.retry}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    frame: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.lg,
      backgroundColor: tokens.color.surface.background,
    },
    card: {
      borderRadius: tokens.radius.cardLarge,
      borderWidth: 1,
      borderColor: tint(tokens.color.semantic.destructive, 0.28),
      padding: tokens.spacing.lg,
      gap: tokens.spacing.sm,
      alignItems: "center",
      // One step above the page (`lib/surfaces.ts`).
      backgroundColor: tokens.color.surface.surface1,
    },
    tile: {
      width: tokens.touch.minimum,
      height: tokens.touch.minimum,
      borderRadius: tokens.radius.card,
      alignItems: "center",
      justifyContent: "center",
      // `tint`'s default alpha is 0.13, which is the danger fill.
      backgroundColor: tint(tokens.color.semantic.destructive),
    },
    glyph: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.semantic.destructive,
    },
    title: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.foreground,
      textAlign: "center",
    },
    body: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
      textAlign: "center",
      // Capped so it never runs the full card width.
      maxWidth: 220,
    },
    retry: {
      marginTop: tokens.spacing.xs,
      minHeight: tokens.touch.minimum,
      justifyContent: "center",
      borderRadius: tokens.radius.control,
      borderWidth: 1,
      borderColor: tokens.color.border.input,
      paddingHorizontal: tokens.spacing.lg,
    },
    retryText: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    pressed: {
      opacity: 0.7,
    },
  });
}
