import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useLinkPreviewImage } from "@repo/hooks";
import {
  askLinkLines,
  askLinkRows,
  useAskLinkActions,
  useAskLinkTask,
  type AskLinkAction,
  type AskLinkRow,
} from "@repo/hooks/use-ask-links";
import {
  ASK_LINK_WORDS,
  moreLabel,
  type AskAnswer,
  type AskLink,
} from "@repo/validation";
import { openBodyLink, openLinkedPath } from "../chat/open-link";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { channelPath, resourceFilePath, taskPath } from "../shell/places";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { EdgeTaken } from "@repo/ui/phone/edge";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Symbol } from "@repo/ui/phone/symbol";
import { toast } from "@repo/ui/phone/toast";
import { touchReach } from "@repo/ui/phone/touch";
import { AskLinkSymbol } from "./ask-link";
import { useAskSourceOpened } from "./ask-sources";
import { LinkFilingSheet } from "./link-filing-sheet";
import { copyText } from "@repo/ui/phone/copy";

/**
 * The links in an answer, under its words (#8555, Paul 2026-12-21:
 * `spec/behavior/ai.md` § Links in an answer), web's `ask-links-card.tsx` on
 * the phone. One link has its picture and Add to Documents as a button, with
 * the rest behind the dots, which open a menu beside them ("this should be a
 * popup not a sheet based on the actions"); several take a short row each,
 * with every action behind the row's dots. Nothing happens without a press.
 */
export function AskLinksCard({
  answer,
  links,
}: {
  answer: AskAnswer;
  /** `answer.links`, under the names they read by (`useAskLinks`). */
  links: readonly AskLink[];
}) {
  const task = useAskLinkTask(answer);
  const rows = askLinkRows(links, answer.sources);
  return (
    // The answer stands at the page's inset already.
    <EdgeTaken.Provider value>
      <Group>
        {rows.map((row) => (
          <LinkItem
            key={row.link.url}
            row={row}
            task={task}
            alone={rows.length === 1}
          />
        ))}
      </Group>
    </EdgeTaken.Provider>
  );
}

function LinkItem({
  row,
  task,
  alone,
}: {
  row: AskLinkRow;
  task: ReturnType<typeof useAskLinkTask>;
  alone: boolean;
}) {
  const opened = useAskSourceOpened();
  const item = useAskLinkActions(row, task, toast);
  const [filing, setFiling] = useState(false);
  const [sending, setSending] = useState(false);

  const file = () => {
    item.clearFailure();
    setFiling(true);
  };
  const openDocument = () =>
    openLinkedPath(resourceFilePath(item.document!.id));

  const entryOf = (action: AskLinkAction): MenuEntry => {
    switch (action) {
      case "add":
        return {
          label: ASK_LINK_WORDS.addToDocuments,
          icon: "newFolder",
          onSelect: file,
        };
      case "in-documents":
        return {
          label: ASK_LINK_WORDS.inDocuments,
          icon: "check",
          onSelect: openDocument,
        };
      case "attach":
        return {
          label: ASK_LINK_WORDS.attachTo(item.task!.title),
          track: ASK_LINK_WORDS.attachToTask,
          icon: "done",
          disabled: item.attaching,
          onSelect: item.attach,
        };
      case "on-task":
        return {
          label: ASK_LINK_WORDS.onYourTask,
          icon: "check",
          onSelect: () => openLinkedPath(taskPath(item.task!.id)),
        };
      case "send":
        return {
          label: ASK_LINK_WORDS.sendInChat,
          icon: "message",
          onSelect: () => setSending(true),
        };
      case "message":
        return {
          label: ASK_LINK_WORDS.goToMessage,
          icon: "chat",
          onSelect: () => {
            opened?.();
            openLinkedPath(
              channelPath(row.message!.channelId, row.message!.messageId),
            );
          },
        };
      case "copy":
        return {
          label: ASK_LINK_WORDS.copyLink,
          icon: "link",
          onSelect: () =>
            copyText(row.link.url, ASK_LINK_WORDS.linkCopied, "Answer link"),
        };
    }
  };

  // Alone, what can be done with it in Documents is a button on the card.
  const button = alone
    ? item.actions.find(
        (action) => action === "add" || action === "in-documents",
      )
    : undefined;
  // Its row stands from the start for someone who will most likely have it,
  // so the dots and what is under them never move as it comes.
  const barred = !!button || (alone && item.awaited.documents);
  const more = (
    <MoreMenu
      label={moreLabel(row.name)}
      size="small"
      side="above"
      entries={item.actions.filter((action) => action !== button).map(entryOf)}
    />
  );

  return (
    <View>
      <Row
        track="ask-link: card"
        onOpen={() => openBodyLink(row.link.url)}
        lead={
          alone ? <LinkPicture row={row} /> : <AskLinkSymbol mark={row.mark} />
        }
        title={row.name}
        wrap={alone}
        {...askLinkLines(row, alone)}
        trailing={
          barred ? (
            <Symbol name="opens" size="small" tint={color.textMuted} />
          ) : (
            more
          )
        }
      />
      {barred ? (
        <View style={styles.actions}>
          {!button ? (
            <View />
          ) : button === "add" ? (
            <Button
              size="small"
              symbol="newFolder"
              label={ASK_LINK_WORDS.addToDocuments}
              onPress={file}
            />
          ) : (
            <DoneLink
              label={ASK_LINK_WORDS.inDocuments}
              onOpen={openDocument}
            />
          )}
          {more}
        </View>
      ) : null}
      {item.failure ? (
        <Text accessibilityRole="alert" style={styles.failure}>
          {item.failure}
        </Text>
      ) : null}
      {item.actions.includes("add") ? (
        <LinkFilingSheet
          open={filing}
          link={row.link.url}
          filing={item.filing}
          askAgain={item.askAgain}
          onClose={() => setFiling(false)}
          onAdded={(document, line) => {
            setFiling(false);
            item.added(document, line);
          }}
          onFailed={(reason) => {
            setFiling(false);
            item.failed(reason);
          }}
        />
      ) : null}
      {sending ? (
        <SendInChatPicker
          words={row.link.url}
          onClose={() => setSending(false)}
        />
      ) : null}
    </View>
  );
}

/** What was done with the link, and the way to where it went. */
function DoneLink({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <Pressable
      {...pressTag(label)}
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={touchReach(size.control)}
      onPress={onOpen}
      style={({ pressed }) => [styles.done, pressed && styles.donePressed]}
    >
      <Symbol name="check" size="small" tint={color.ok} />
      <Text style={styles.doneWords}>{label}</Text>
    </Pressable>
  );
}

/**
 * The link's preview picture, from the message it was posted in and never
 * from the site (`useLinkPreviewImage`), or its mark on a tile.
 */
function LinkPicture({ row }: { row: AskLinkRow }) {
  const { message, link, mark } = row;
  const shown = link.has_image && message !== null;
  const image = useLinkPreviewImage(
    message?.channelId ?? "",
    message?.messageId ?? "",
    link.url,
    shown,
  );
  // Held while its address is on the way, so the words never shift.
  if (shown && (image.isPending || image.data)) {
    return (
      <View style={styles.picture}>
        {image.data ? (
          <Image
            source={{ uri: image.data }}
            contentFit="cover"
            contentPosition="top"
            accessible={false}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.tile}>
      <AskLinkSymbol mark={mark} />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
    paddingLeft: size.controlInset,
    paddingRight: space[2],
    paddingVertical: space[2.5],
  },
  // Its press has room round the words, which stand at the card's own inset.
  done: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    height: size.control,
    marginLeft: -space[2],
    paddingHorizontal: space[2],
    borderRadius: radius.button,
  },
  donePressed: { backgroundColor: color.fillActive },
  doneWords: { ...text("label", "bold"), color: color.text },
  failure: {
    ...text("meta"),
    color: color.bad,
    paddingHorizontal: size.controlInset,
    paddingBottom: space[2.5],
  },
  picture: {
    width: space[12],
    height: space[16],
    borderRadius: radius.chip,
    overflow: "hidden",
    backgroundColor: color.fillActive,
  },
  tile: {
    width: space[10],
    height: space[10],
    borderRadius: radius.tile,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillActive,
  },
});
