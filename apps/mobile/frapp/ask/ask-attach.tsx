import { StyleSheet, View } from "react-native";
import { useAskAttachChoices, type useAskAttachments } from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  type AskAttachedKind,
  type AskAttachedShown,
} from "@repo/validation";
import { color, space } from "../theme";
import { Chip } from "../ui/chip";
import {
  FieldPlus,
  Menu,
  type MenuEntry,
  useMenuOverKeyboard,
} from "../ui/menu";
import { PickerList } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { Symbol, type SymbolName } from "../ui/symbol";

/** What Ask's field carries with a question (`useAskAttachments`). */
export type AskAttachments = ReturnType<typeof useAskAttachments>;

/** Each kind's symbol: on its menu row, its chip and its question's chip. */
export const ATTACH_SYMBOL: Record<AskAttachedKind, SymbolName> = {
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
 * The field's plus (Paul, 2026-12-19: "let user ... attach chats or events
 * as they want"): Chat, Event and Task over it, as the chat composer's plus
 * opens its menu, each opening its searchable sheet (`AskAttachSheet`).
 * Once the field holds all one question carries, its rows say so.
 */
export function AskAttachPlus({
  kinds,
  full,
  onChoose,
}: {
  /** What it offers (`useAskAttachKinds`): no Event or Task with that part off. */
  kinds: readonly AskAttachedKind[];
  full: boolean;
  onChoose: (kind: AskAttachedKind) => void;
}) {
  const menu = useMenuOverKeyboard();
  const entries: MenuEntry[] = kinds.map((kind) => ({
    label: ASK_ATTACH_COPY.kind[kind],
    icon: ATTACH_SYMBOL[kind],
    disabled: full,
    ...(full ? { detail: ASK_ATTACH_COPY.full } : {}),
    onSelect: () => onChoose(kind),
  }));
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
});
