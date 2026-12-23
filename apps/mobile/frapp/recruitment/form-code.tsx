import type { ReactNode } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { failureLine } from "@repo/hooks/error-copy";
import {
  RUSH_SIGNUPS_WORDS as WORDS,
  rushSignupUrl,
} from "@repo/hooks/rush-signups";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { errorToast } from "../ui/toast";

/** The white margin round a QR code that lets a camera find its edge. */
const QUIET_ZONE = space[3];

/**
 * A sign-up form's code held up at a table, a chapter's or a council's: its
 * QR code, big enough for a phone across from it, the link with Copy, and
 * Share, the system's share sheet. `children` sit above it (a picker).
 */
export function FormCode({
  name,
  path,
  children,
}: {
  /** What the code is for, for a screen reader. */
  name: string;
  /** The form's path with its code (`interestFormPath`). */
  path: string;
  children?: ReactNode;
}) {
  const url = rushSignupUrl(webAppOrigin(), path);
  const shown = url.replace(/^https?:\/\//, "");
  return (
    <View style={styles.card}>
      {children}
      <View
        style={styles.qr}
        accessible
        accessibilityRole="image"
        accessibilityLabel={WORDS.qrFor(name)}
      >
        {/* The library's own black on white, its quiet zone included: a
            code scans dark on light, whatever the screen's look. */}
        <QRCode value={url} size={size.qrCode} quietZone={QUIET_ZONE} ecl="M" />
      </View>
      <View style={styles.link}>
        <Text style={styles.linkWords} selectable>
          {shown}
        </Text>
        <CopyButton
          value={url}
          label={WORDS.copyLink}
          failed={WORDS.copyFailed}
        />
      </View>
      <Button
        variant="main"
        symbol="share"
        label={WORDS.share}
        onPress={() =>
          // iOS shares `url` as the link; Android only sends `message`.
          // Both at once would send the link twice on iOS.
          void Share.share(
            Platform.OS === "ios" ? { url } : { message: url },
          ).catch((error: unknown) =>
            errorToast({ line: failureLine(error, WORDS.shareFailed) }),
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  qr: {
    width: size.qrCode,
    height: size.qrCode,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.group,
    overflow: "hidden",
  },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    maxWidth: "100%",
  },
  linkWords: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
});
