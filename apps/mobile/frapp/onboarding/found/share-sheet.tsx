import { useMemo, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { useFounderChapterLink, type House as HouseRead } from "@repo/hooks";
import { foundingShareText } from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import { seatCounts } from "@repo/validation/house";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, radius, size, space, text } from "../../theme";
import { useFailureToast } from "../../ui/failure-toast";
import { Field, TextField } from "../../ui/field";
import { Sheet } from "../../ui/sheet";
import { errorToast } from "../../ui/toast";
import { House } from "../house";
import { useCopying } from "../../ui/copy";
import { CopyWordsButton } from "../../ui/copy-button";

/** The preview card's house is drawn at this share of the sheet's width. */
const PREVIEW_HOUSE_SHARE = 0.6;

/**
 * The founder's own copy of the chapter link as an address
 * (`useFounderChapterLink`, shared with web), as web's `useFoundingLink`.
 * The flow asks for it once, as soon as the chapter exists, and hands it to
 * the screens that use it: the chapter being set up ticks its row with it,
 * and Bring them in opens with it ready. An address that can't be built (a
 * public `http:` origin) reads as failed, never a crash.
 */
export function useFoundingLink(enabled: boolean): {
  url: string | null;
  state: "ready" | "waiting" | "failed";
} {
  const link = useFounderChapterLink(enabled);
  return useMemo(() => {
    if (!link.token) return { url: null, state: link.state };
    try {
      return { url: webJoinUrl(link.token), state: "ready" as const };
    } catch {
      return { url: null, state: "failed" as const };
    }
  }, [link.token, link.state]);
}

/**
 * Bring them in, on the phone (`mf3`): a sheet over the dimmed house with a
 * preview of what the link shows (the house, "Marcus saved you a seat at
 * Northfield"), the message already written, and Share the link. The phone's
 * own share sheet carries it to GroupMe, Messages, Instagram or wherever the
 * chapter talks, so one button stands where the board names GroupMe; Copy
 * the link is beside it. A link that went out leads on to watching them
 * move in (`onShared`); a copied one counts too (`onCopied`), so closing the
 * sheet after it goes there as well, as web's More ways to share does.
 */
export function ShareSheet({
  open,
  name,
  founder,
  house,
  mark,
  logoUrl,
  link,
  onClose,
  onShared,
  onCopied,
}: {
  open: boolean;
  name: string;
  /** The founder's own name, for "Marcus saved you a seat". */
  founder: string | null;
  house: HouseRead | undefined;
  /** The mark's chapter (`foundingMarkChapter`); `name` is the words'. */
  mark: { name: string; branding: Record<string, unknown> };
  logoUrl: string | null;
  link: ReturnType<typeof useFoundingLink>;
  onClose: () => void;
  onShared: () => void;
  /** The link went to the clipboard: it's out, so closing leads on. */
  onCopied: () => void;
}) {
  const [message, setMessage] = useState<string>(FOUND_WORDS.message);
  const [sharing, setSharing] = useState(false);
  const [cardWidth, setCardWidth] = useState(0);
  const copying = useCopying(open);
  // The buttons stay grey, with the same words, once it is closed.
  useFailureToast(
    open && link.state === "failed" ? FOUND_WORDS.linkFailed : null,
    { track: "share-sheet: link failed" },
  );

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
      errorToast({ line: FOUND_WORDS.shareFailed });
    } finally {
      setSharing(false);
    }
  };

  const copy = () => {
    const { url } = link;
    if (!url) return;
    void copying
      .copy(url, () => url, "Copy chapter link")
      .then((took) => {
        if (took) onCopied();
      });
  };

  const unready = link.url ? null : FOUND_WORDS.noLinkWord;
  return (
    <Sheet
      open={open}
      onClose={() => {
        // Closing throws an edit away (after asking), so the next open
        // starts from the chapter's own message, not the discarded one.
        setMessage(FOUND_WORDS.message);
        onClose();
      }}
      title={FOUND_WORDS.shareTitle}
      changed={message !== FOUND_WORDS.message}
      commit={{
        label: FOUND_WORDS.share,
        unmet: unready,
        pending: sharing,
        onPress: () => void share(),
      }}
      options={
        <CopyWordsButton
          label={FOUND_WORDS.copy}
          shown={link.url ? copying.shownFor(link.url) : null}
          unmet={unready}
          onCopy={copy}
        />
      }
    >
      <View style={styles.content}>
        <View
          style={styles.card}
          onLayout={(event) => setCardWidth(event.nativeEvent.layout.width)}
        >
          <View style={styles.cardHouse}>
            <House
              counts={house ? seatCounts(house) : null}
              state={house ? "lit" : "empty"}
              width={cardWidth * PREVIEW_HOUSE_SHARE}
              chapter={{ ...mark, logoUrl }}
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
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: space[4], paddingBottom: space[2] },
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
