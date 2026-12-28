import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import {
  useAskAttachChoices,
  type AskPhotoAttached,
  type useAskAttachments,
} from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  type AskAttachedKind,
  type AskAttachedShown,
} from "@repo/validation";
import { ComposerUploads } from "../chat/composer-uploads";
import { color, composerAnatomy, radius, space } from "@repo/theme/phone";
import { Chip } from "@repo/ui/phone/chip";
import { FieldPlus, useMenuOverKeyboard } from "../ui/field-plus";
import { Menu, type MenuEntry } from "@repo/ui/phone/menu";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import { PickerList } from "@repo/ui/phone/picker";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/** What Ask's field carries with a question (`useAskAttachments`). */
export type AskAttachments = ReturnType<typeof useAskAttachments>;

/** Each kind's symbol: on its menu row, its chip and its question's chip. */
const ATTACH_SYMBOL: Record<AskAttachedKind, SymbolName> = {
  channel: "channel",
  event: "event",
  task: "task",
};

/**
 * The records a question carries, as chips at the top of the field (with an
 * X each) or over the question it went with (without). Web's
 * `AskAttachedChips` mirrored.
 */
export function AskAttachedChips({
  chips,
  onRemove,
  end = false,
}: {
  chips: readonly AskAttachedShown[];
  onRemove?: (chip: AskAttachedShown) => void;
  /** Over a question: to the right, with the bubble. */
  end?: boolean;
}) {
  if (chips.length === 0) return null;
  return (
    <View
      accessibilityLabel={ASK_ATTACH_COPY.attached}
      style={[styles.chips, end && styles.chipsEnd]}
    >
      {chips.map((chip) => (
        <Chip
          key={`${chip.kind}:${chip.id}`}
          label={chip.name}
          lead={
            <Symbol
              name={ATTACH_SYMBOL[chip.kind]}
              size="small"
              tint={color.textMuted}
            />
          }
          {...(onRemove
            ? {
                onRemove: () => onRemove(chip),
                removeLabel: ASK_ATTACH_COPY.remove(chip.name),
              }
            : {})}
        />
      ))}
    </View>
  );
}

/**
 * The photos on the field (#8327), drawn as the chat composer's waiting
 * photos are (`ComposerUploads`): grey with a ring while one goes up, the
 * retry symbol on one that didn't, which a tap tries again, each with its X.
 */
export function AskFieldPhotos({
  photos,
  pending = false,
}: {
  photos: AskAttachments["photos"];
  /** Photos are on their way from the library or the camera. */
  pending?: boolean;
}) {
  if (photos.chips.length === 0 && !pending) return null;
  return (
    <ComposerUploads
      pending={pending}
      photos={photos.chips.map((chip) => ({
        key: chip.key,
        previewUri: chip.url,
        width: null,
        height: null,
        status: chip.status,
        progress: 0,
        attachment: null,
        reason: chip.status === "failed" ? ASK_ATTACH_COPY.photoFailed : null,
        retryable: chip.status === "failed",
      }))}
      onRemove={photos.remove}
      onRetry={photos.retry}
    />
  );
}

/** The photos a question went with, over it (#8327), as small squares. */
export function AskQuestionPhotos({
  photos,
}: {
  photos: readonly AskPhotoAttached[] | undefined;
}) {
  if (!photos?.length) return null;
  return (
    <View
      accessibilityLabel={ASK_ATTACH_COPY.attached}
      style={[styles.chips, styles.chipsEnd]}
    >
      {photos.map((photo) => (
        <Image
          key={photo.url}
          source={{ uri: photo.url }}
          style={styles.photo}
          contentFit="cover"
          accessible
          accessibilityRole="image"
          accessibilityLabel={ASK_ATTACH_COPY.photoName}
        />
      ))}
    </View>
  );
}

/**
 * The field's plus (Paul, 2026-12-19: "let user ... attach chats or events
 * as they want", "let user send images"): Photo, Take a photo, then Chat,
 * Event and Task over it, as the chat composer's plus opens its menu. The
 * photo rows open the library and the camera; the others each open their
 * searchable sheet (`AskAttachSheet`). Once the field holds all one question
 * carries, its rows say so.
 */
export function AskAttachPlus({
  kinds,
  full,
  photosFull,
  onChoose,
  onPhoto,
  onDictate,
}: {
  /** What it offers (`useAskAttachKinds`): no Event or Task with that part off. */
  kinds: readonly AskAttachedKind[];
  full: boolean;
  /** The question holds its most photos. */
  photosFull: boolean;
  onChoose: (kind: AskAttachedKind) => void;
  onPhoto: (source: "library" | "camera") => void;
  /** Says more on to what is written, where the mic has given way to Send. */
  onDictate: (() => void) | null;
}) {
  const menu = useMenuOverKeyboard();
  const photoRow = (
    label: string,
    icon: SymbolName,
    source: "library" | "camera",
  ): MenuEntry => ({
    label,
    track: `ask-attach: ${source === "camera" ? "Take a photo" : "Photo"}`,
    icon,
    disabled: photosFull,
    ...(photosFull ? { detail: ASK_ATTACH_COPY.photosFull } : {}),
    onSelect: () => onPhoto(source),
  });
  const entries: MenuEntry[] = [
    photoRow(ASK_ATTACH_COPY.photo, "photo", "library"),
    photoRow(ASK_ATTACH_COPY.takePhoto, "camera", "camera"),
    ...(onDictate
      ? [
          {
            label: DICTATION_COPY.dictate,
            icon: "mic" as const,
            onSelect: onDictate,
          },
        ]
      : []),
    ...kinds.map((kind) => ({
      label: ASK_ATTACH_COPY.kind[kind],
      icon: ATTACH_SYMBOL[kind],
      disabled: full,
      ...(full ? { detail: ASK_ATTACH_COPY.full } : {}),
      onSelect: () => onChoose(kind),
    })),
  ];
  return (
    <>
      <FieldPlus
        button={menu.button}
        testID="ask-plus"
        label={ASK_ATTACH_COPY.attach}
        open={menu.at !== null}
        onPress={menu.open}
      />
      <Menu
        at={menu.at}
        entries={entries}
        onClose={menu.close}
        side="above"
        label={ASK_ATTACH_COPY.attach}
      />
    </>
  );
}

/**
 * One kind's sheet: a search line, then the member's chats, events (coming
 * up, then earlier) or tasks, the picker's own list. A pick puts the record
 * on the field and closes it; what the field already holds is ticked.
 */
export function AskAttachSheet({
  kind,
  attach,
  onClose,
}: {
  kind: AskAttachedKind | null;
  attach: AskAttachments;
  onClose: () => void;
}) {
  return (
    <Sheet
      scrolls={false}
      edge="flush"
      open={kind !== null}
      onClose={onClose}
      title={kind ? ASK_ATTACH_COPY.title[kind] : ""}
    >
      {kind ? (
        <AttachList
          kind={kind}
          has={attach.has}
          onPick={(choice) => {
            attach.add(choice);
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function AttachList({
  kind,
  has,
  onPick,
}: {
  kind: AskAttachedKind;
  has: AskAttachments["has"];
  onPick: (choice: AskAttachedShown) => void;
}) {
  const { rows, loading } = useAskAttachChoices(kind);
  return (
    <PickerList
      value={null}
      search={ASK_ATTACH_COPY.search[kind]}
      empty={loading ? "" : ASK_ATTACH_COPY.empty[kind]}
      options={rows.map((choice) => ({
        value: choice.id,
        label: choice.name,
        ...(choice.detail ? { detail: choice.detail } : {}),
        ...(choice.section ? { group: ASK_ATTACH_COPY[choice.section] } : {}),
      }))}
      checked={(id) => has({ kind, id })}
      onPick={(id) => {
        const choice = rows.find((row) => row.id === id);
        if (choice) onPick({ kind, id: choice.id, name: choice.name });
      }}
    />
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  chipsEnd: { justifyContent: "flex-end", alignSelf: "flex-end" },
  photo: {
    width: composerAnatomy.uploadTile,
    height: composerAnatomy.uploadTile,
    borderRadius: radius.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
    backgroundColor: color.fillActive,
  },
});
