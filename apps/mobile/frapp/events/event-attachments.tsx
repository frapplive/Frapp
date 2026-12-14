import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { StyleSheet, View } from "react-native";
import { useFrappLinks } from "@repo/hooks/use-frapp-links";
import {
  FRAPP_LINK_COPY,
  frappLinkKey,
  frappLinkRow,
  type FrappLink,
  type FrappLinkKind,
} from "@repo/validation";
import { asRoute } from "@/lib/href";
import { minutesArrivalRoute } from "../resources/open-file";
import { channelPath, eventPath, resourceFilePath } from "../shell/places";
import { color, radius, size } from "../theme";
import { FactSymbol } from "../ui/fact-symbol";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Symbol, type SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";

/** Each kind's symbol; web's `event-attachments.tsx` draws the same. */
const KIND_SYMBOLS: Record<FrappLinkKind, SymbolName> = {
  link: "link",
  document: "document",
  minutes: "minutes",
  event: "event",
  message: "message",
};

const OPEN_FAILED = "Couldn't open that link. Try again in a moment.";

/** Where a record opens on the phone. */
function recordPath(link: Exclude<FrappLink, { kind: "link" }>): string {
  switch (link.kind) {
    case "document":
      return resourceFilePath(link.document_id);
    case "event":
      return eventPath(link.event_id);
    case "message":
      return channelPath(link.channel_id, link.message_id);
    case "minutes":
      // Only the minutes' id is stored: their route places them.
      return minutesArrivalRoute(link.meeting_id);
  }
}

/**
 * What is attached to an event (#7924), web's `EventAttachments`: a row
 * each, its kind's symbol, its live name and what it is (`frappLinkRow`).
 * A web link opens in the in-app browser, a record opens its screen; one
 * the reader can't open, or that is gone, has nothing to press, a lock on
 * what isn't theirs. Adding and removing come with #7974.
 */
export function EventAttachments({ links }: { links: readonly FrappLink[] }) {
  // Nothing attached, nothing drawn and nothing read.
  return links.length === 0 ? null : <AttachmentList links={links} />;
}

function AttachmentList({ links }: { links: readonly FrappLink[] }) {
  const router = useRouter();
  const { resolved, isLoading } = useFrappLinks(links);
  return (
    <View accessibilityLabel={FRAPP_LINK_COPY.attachments}>
      <SectionHeader
        title={FRAPP_LINK_COPY.attachments}
        count={String(links.length)}
      />
      <Group>
        {links.map((link) => {
          const answer =
            link.kind === "link" ? undefined : resolved.get(frappLinkKey(link));
          const row = frappLinkRow(link, answer);
          const locked = link.kind !== "link" && answer?.state === "hidden";
          // Not pressable while its name is still on its way, so a record
          // the reader can't open is never a live link before it says so.
          // One the answer never came for opens, and its page decides.
          const opens = row.opens && !(row.pending && isLoading);
          return (
            <Row
              key={link.id}
              size="base"
              emphasis={row.opens && !row.pending ? "normal" : "read"}
              lead={
                <View style={styles.tile}>
                  <Symbol
                    name={KIND_SYMBOLS[link.kind]}
                    tint={color.textMuted}
                  />
                </View>
              }
              title={row.name}
              meta={row.detail ?? undefined}
              onOpen={
                !opens
                  ? undefined
                  : link.kind === "link"
                    ? () =>
                        void WebBrowser.openBrowserAsync(link.url).catch(() =>
                          toast({ line: OPEN_FAILED }),
                        )
                    : () => router.push(asRoute(recordPath(link)))
              }
              trailing={
                locked ? (
                  <FactSymbol
                    icon="lock"
                    word={FRAPP_LINK_COPY.locked(link.kind)}
                  />
                ) : undefined
              }
            />
          );
        })}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: size.face,
    height: size.face,
    borderRadius: radius.tile,
    backgroundColor: color.fillHover,
    alignItems: "center",
    justifyContent: "center",
  },
});
