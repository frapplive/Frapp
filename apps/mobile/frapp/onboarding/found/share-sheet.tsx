import { useEffect, useRef, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import {
  houseInputFrom,
  useCreateChapterLink,
  useMyChapterLinkShare,
  type House as HouseRead,
} from "@repo/hooks";
import { foundingShareText } from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, radius, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { Sheet } from "../../ui/sheet";
import { toast } from "../../ui/toast";
import { House } from "../house";
import { PanelLine } from "../join/join-frame";

/** The preview card's house is drawn at this share of the sheet's width. */
const PREVIEW_HOUSE_SHARE = 0.6;

/**
 * The founder's link: their own copy of the chapter link
 * (`useMyChapterLinkShare`), so whoever opens it sees who saved them a seat.
 * A chapter just opened has no chapter link yet, and only an officer makes
 * one, which the founder is: so the first answer of "none" makes it, once,
 * and the read answers again with the founder's copy. Null until there is a
 * link to share.
 */
export function useFounderLink(enabled: boolean): {
  url: string | null;
  failed: boolean;
} {
  const mine = useMyChapterLinkShare({ enabled });
  const { mutate: makeLink, isError: makeFailed } = useCreateChapterLink();
  const asked = useRef(false);
  const none = enabled && mine.isSuccess && mine.data === null;
  useEffect(() => {
    if (!none || asked.current) return;
    asked.current = true;
    makeLink(undefined);
  }, [none, makeLink]);
  const token = mine.data?.token ?? null;
  return {
    url: token ? webJoinUrl(token) : null,
    failed: mine.isError || makeFailed,
  };
}

/**
 * Bring them in, on the phone (`mf3`): a sheet over the dimmed house with a
 * preview of what the link shows (the house, "Marcus saved you a seat at
 * Northfield"), the message already written, and Share the link. The phone's
 * own share sheet carries it to GroupMe, Messages, Instagram or wherever the
 * chapter talks, so one button stands where the board names GroupMe; Copy
 * the link is beside it. A link that went out leads on to watching them
 * move in (`onShared`).
 */
export function ShareSheet({
  open,
  name,
  founder,
  house,
  branding,
  logoUrl,
  onClose,
  onShared,
}: {
  open: boolean;
  name: string;
  /** The founder's own name, for "Marcus saved you a seat". */
  founder: string | null;
  house: HouseRead | undefined;
  branding: Record<string, unknown>;
  logoUrl: string | null;
  onClose: () => void;
  onShared: () => void;
}) {
  const [message, setMessage] = useState<string>(FOUND_WORDS.message);
  const [sharing, setSharing] = useState(false);
  const [cardWidth, setCardWidth] = useState(0);
  const link = useFounderLink(open);

  const share = async () => {
    if (!link.url || sharing) return;
    setSharing(true);
    try {
      const result = await Share.share({
        message: foundingShareText(message, link.url),
      });
      // iOS says when the sheet was closed without sending; Android always
      // answers shared, which is as much as it knows.
      if (result.action !== Share.dismissedAction) onShared();
    } catch {
      toast({ line: FOUND_WORDS.shareFailed });
    } finally {
      setSharing(false);
    }
  };

  const copy = () => {
    if (!link.url) return;
    Clipboard.setStringAsync(link.url).then(
      () => toast({ line: FOUND_WORDS.copied }),
      () => toast({ line: FOUND_WORDS.shareFailed }),
    );
  };

  const unready = link.url ? null : FOUND_WORDS.noLink;
  return (
    <Sheet open={open} onClose={onClose} label={FOUND_WORDS.shareTitle}>
      <View style={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {FOUND_WORDS.shareTitle}
        </Text>
        <View
          style={styles.card}
          onLayout={(event) => setCardWidth(event.nativeEvent.layout.width)}
        >
          <View style={styles.cardHouse}>
            <House
              input={house ? houseInputFrom(house) : null}
              state={house ? "lit" : "blueprint"}
              width={cardWidth * PREVIEW_HOUSE_SHARE}
              chapter={{ name, branding, logoUrl }}
            />
          </View>
          <View style={styles.cardWords}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {FOUND_WORDS.previewTitle(founder, name)}
            </Text>
            <Text style={styles.cardLine}>{FOUND_WORDS.previewLine}</Text>
          </View>
        </View>
        <Field label={FOUND_WORDS.messageLabel}>
          <TextField value={message} onChangeText={setMessage} />
        </Field>
        {link.failed && !link.url ? (
          <PanelLine tone="bad">{FOUND_WORDS.linkFailed}</PanelLine>
        ) : null}
        <Button
          wide
          variant="main"
          label={FOUND_WORDS.share}
          unmet={unready}
          pending={sharing}
          onPress={() => void share()}
        />
        <Button wide label={FOUND_WORDS.copy} unmet={unready} onPress={copy} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: space[4],
    paddingHorizontal: size.screenInset,
    paddingTop: space[2],
  },
  title: { ...text("heading", "semibold"), color: color.text },
  card: {
    overflow: "hidden",
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  cardHouse: {
    alignItems: "center",
    paddingTop: space[4],
    backgroundColor: color.ground,
  },
  cardWords: { gap: space[1], padding: size.panePad },
  cardTitle: { ...text("body", "semibold"), color: color.text },
  cardLine: { ...text("meta"), color: color.textMuted },
});
