import { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  fileRowWords,
  fileTile,
  placeAudience,
  resourceAudienceOpen,
  resourceFolderLine,
  useNowDate,
  type FileTileLook,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind, type FileKind } from "@repo/hooks/document-library";
import { paper } from "@repo/theme/paper";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { AddButton, type AddButtonProps } from "@repo/ui/phone/add-button";
import { FileTile } from "@repo/ui/phone/file-tile";
import { moreLabel } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { resourcesPath } from "../shell/places";
import { IconButton } from "@repo/ui/phone/icon-button";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";
import { type MenuEntry, useThingMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/** What kind of file it is, by its letters, or a symbol where it has none. */
export function KindTile({
  says,
  color: tint,
  symbol = "document",
}: FileTileLook & { symbol?: SymbolName }) {
  return (
    <FileTile
      says={says ?? { mark: <Symbol name={symbol} tint={paper.ink} /> }}
      color={tint}
    />
  );
}

/** A file's lead, wherever a file is listed. */
export function FileLead({ kind }: { kind: FileKind }) {
  return (
    <KindTile
      {...fileTile(kind)}
      symbol={kind === "minutes" ? "minutes" : "document"}
    />
  );
}

/** A folder's lead. */
function FolderLead() {
  return <Face name={null} shape="thing" size="medium" symbol="folder" />;
}

/** On what is pinned for the chapter. */
function PinMark() {
  return <Symbol name="pin" size="small" tint={color.textMuted} />;
}

/**
 * Who a folder (or a set of minutes) is for, as a mark (#7891): the lock on
 * a limited list, the open mark on one open to the whole chapter, which
 * folders start without since #7889. The words beside it say who.
 */
export function AudienceMark({
  open,
  tint = color.textMuted,
}: {
  open: boolean;
  tint?: string;
}) {
  return <Symbol name={open ? "everyone" : "lock"} size="small" tint={tint} />;
}

/** Steps into a place: pushed, so the phone's Back steps out. */
export function openPlace(key: string | null) {
  router.push(asRoute(resourcesPath(key)));
}

/**
 * A folder's row: what it holds, and who sees it where it stands away from
 * the folder it is in.
 */
export function ResourceFolderRow({
  place,
  audience,
  showAudience = true,
  pinned = false,
  entries,
}: {
  place: ResourcesPlace;
  audience: ResourcesData["audience"];
  showAudience?: boolean;
  pinned?: boolean;
  entries: readonly MenuEntry[];
}) {
  const marked = showAudience && place.folder;
  return (
    <Row
      track="Resource folder"
      lead={<FolderLead />}
      title={place.label}
      meta={resourceFolderLine(
        place.facts,
        showAudience ? placeAudience(place, audience) : null,
      )}
      trailing={
        <View style={styles.trailing}>
          {pinned ? <PinMark /> : null}
          {marked ? (
            <AudienceMark
              open={resourceAudienceOpen(place.folder?.who_can_see)}
            />
          ) : null}
          <RowArrow />
        </View>
      }
      onOpen={() => openPlace(place.key)}
      menu={entries}
      more
    />
  );
}

/** A file's row: a tap opens it, a long press its menu. */
export function ResourceFileRow({
  doc,
  where = null,
  pinned = false,
  entries,
  onOpen,
}: {
  doc: ResourceDocumentRow;
  /** The folder it is in, where its row stands away from it. */
  where?: string | null;
  pinned?: boolean;
  entries: readonly MenuEntry[];
  onOpen: () => void;
}) {
  const { title, meta, label } = fileRowWords(doc, {
    where,
    now: useNowDate(),
  });
  return (
    <Row
      track="Resource file"
      wrap
      lead={<FileLead kind={fileKind(doc)} />}
      title={title}
      meta={meta}
      label={pinned ? `${label}, ${RESOURCES_WORDS.pinnedMark}` : label}
      trailing={pinned ? <PinMark /> : undefined}
      onOpen={onOpen}
      menu={entries}
      more
    />
  );
}

/** The last row of a list that holds more: all of them, here or on their own page. */
export function AllRow({
  track,
  words,
  here = false,
  onOpen,
}: {
  track: string;
  words: string;
  /** They show in the same list. */
  here?: boolean;
  onOpen: () => void;
}) {
  return (
    <Row
      track={track}
      size="base"
      title={words}
      trailing={here ? undefined : <RowArrow />}
      onOpen={onOpen}
    />
  );
}

/**
 * A folder's name over its files on Resources' own page: a press opens it, its
 * ⋯ and a hold are its menu, and a mark says who sees it, in words too where
 * that isn't everyone.
 */
export function FolderHeading({
  place,
  audience,
  pinned = false,
  entries,
  add,
}: {
  place: ResourcesPlace;
  audience: ResourcesData["audience"];
  pinned?: boolean;
  entries: readonly MenuEntry[];
  /** What its plus adds to it (`folderAdds`). */
  add: Pick<AddButtonProps, "label" | "adds">;
}) {
  const box = useRef<View>(null);
  const thing = useThingMenu(entries, { label: place.label, box });
  const who = placeAudience(place, audience);
  const open = !!place.folder && resourceAudienceOpen(place.folder.who_can_see);
  return (
    <View style={styles.headingLine}>
      <Pressable
        ref={box}
        {...pressTag("Resource folder heading")}
        accessibilityRole="button"
        accessibilityLabel={[
          place.label,
          resourceFolderLine(place.facts, who),
          pinned && RESOURCES_WORDS.pinnedMark,
        ]
          .filter(Boolean)
          .join(", ")}
        {...thing.actions}
        onPress={() => openPlace(place.key)}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          styles.heading,
          (pressed || thing.isOpen) && styles.pressed,
        ]}
      >
        <Text style={styles.name} numberOfLines={1}>
          {emojiText(place.label, "body")}
        </Text>
        <Text style={styles.count}>
          {place.facts.files.toLocaleString("en-US")}
        </Text>
        <RowArrow />
        {pinned ? <PinMark /> : null}
        {who ? (
          <View style={[styles.who, !open && styles.whoSays]}>
            <AudienceMark open={open} />
            {open ? null : (
              <Text style={styles.count} numberOfLines={1}>
                {who}
              </Text>
            )}
          </View>
        ) : null}
      </Pressable>
      <AddButton {...add} surface="plain" />
      {thing.has ? (
        <IconButton
          symbol="more"
          label={moreLabel(place.label)}
          track="Resource folder heading: more"
          size="small"
          held={thing.isOpen}
          onPress={thing.open}
        />
      ) : null}
      {thing.node}
    </View>
  );
}

const styles = StyleSheet.create({
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  headingLine: {
    flexDirection: "row",
    alignItems: "center",
    // Two small buttons stand here, and a finger answers past each.
    gap: space[3],
    paddingLeft: size.screenInset,
    paddingRight: size.screenInset + size.controlInset,
  },
  heading: {
    flex: 1,
    minHeight: size.touch,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  pressed: { opacity: opacity.pressed },
  name: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  count: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    marginLeft: "auto",
  },
  // The words give way beside a long name; the mark never does.
  whoSays: { flexShrink: 1 },
});
