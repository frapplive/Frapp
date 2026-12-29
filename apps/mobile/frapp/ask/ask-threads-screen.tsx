import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  askHistoryRowMeta,
  useAskThreads,
  type AskThreadRow,
} from "@repo/hooks";
import { ASK_MADE_SYMBOLS } from "@repo/hooks/ask-symbols";
import {
  askThreadName,
  useAllAskThreads,
} from "@repo/hooks/use-all-ask-threads";
import {
  ASK_COPY,
  ASK_THREADS_COPY,
  ASK_HISTORY_RENAME_MAX_LENGTH,
} from "@repo/validation";
import { TABS, askThreadPath } from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { Field, TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";
import { useMayAsk } from "./ask-access";

/**
 * Every thread the member has with Frapp Intelligence, on the phone (#7369,
 * #8548; R11Phones frames 3 and 4, R15Ask's empty list and delete confirm),
 * pushed over one of them (`showing`) by its header's button. Web's list
 * mirrored, in its words and order.
 *
 * Grouped by the day each was last asked in, newest first: opening one moves
 * nothing. A press opens it; a press and hold, or its ⋯, opens its menu
 * beside it, with Rename and then Delete last. Past 15 threads a search
 * field stands in the bar.
 */
export function AskThreadsScreen({ showing }: { showing: string | null }) {
  const router = useRouter();
  const access = useMayAsk();
  const { startThread, openThread } = useAskThreads();
  const threads = useAllAskThreads({ enabled: access === "yes", errorToast });
  const { shows, failed, rename, remove } = threads;

  // A member without Frapp Intelligence has no threads, and no screen of it.
  useFocusEffect(
    useCallback(() => {
      if (access === "no") router.dismissTo(TABS.chat.path);
    }, [access, router]),
  );

  // Down to the thread's screen, on the thread picked: back from it goes to
  // where Frapp Intelligence was opened, not through the ones looked at.
  const show = (key: string) => router.dismissTo(askThreadPath(key));
  const open = (row: AskThreadRow) => {
    // The one under this list is as they left it: opening it would read it
    // again over what is there.
    if (row.key !== showing) openThread(row);
    show(row.key);
  };

  return (
    <Screen
      bar={{
        main: {
          label: ASK_COPY.new_thread,
          symbol: "compose",
          onPress: () => show(startThread()),
        },
        search: threads.search,
      }}
      refreshable
      header={<Header title={ASK_THREADS_COPY.title} />}
    >
      {shows === "loading" ? (
        <Skeleton label={ASK_THREADS_COPY.title}>
          <SkeletonRow lead="none" size="large" width="long" />
          <SkeletonRow lead="none" size="large" width="medium" />
          <SkeletonRow lead="none" size="large" width="long" />
        </Skeleton>
      ) : shows === "empty" ? (
        <EmptyPlace place="askThreads" onAdd={() => show(startThread())} />
      ) : (
        <View style={styles.groups}>
          {failed ? <ErrorCard {...failed} /> : null}
          {threads.nothingFound ? (
            <NothingFound {...threads.nothingFound} />
          ) : (
            threads.days.map((day) => (
              <View key={day.key}>
                <SectionHeader title={day.label} />
                <Group>
                  {day.rows.map((row) => (
                    <ThreadListRow
                      key={row.key}
                      row={row}
                      onOpen={() => open(row)}
                      menu={threads.menuFor(row)}
                    />
                  ))}
                </Group>
              </View>
            ))
          )}
          {shows === "threads" ? (
            <Text style={styles.kept}>{ASK_THREADS_COPY.kept}</Text>
          ) : null}
        </View>
      )}
      {rename.row ? <RenameDialog row={rename.row} rename={rename} /> : null}
      <Dialog
        open={remove.row !== null}
        onClose={remove.close}
        busy={remove.pending}
        title={ASK_THREADS_COPY.deleteTitle}
        line={ASK_THREADS_COPY.deleteBody}
        actions={
          <>
            <Button
              label={ASK_THREADS_COPY.cancel}
              pending={remove.pending}
              onPress={remove.close}
            />
            <Button
              variant="danger"
              label={ASK_THREADS_COPY.confirmDelete}
              pending={remove.pending}
              onPress={remove.confirm}
            />
          </>
        }
      />
    </Screen>
  );
}

/**
 * One thread: its name on one line, when it was last asked in and how many
 * questions it holds, and a small symbol for each kind of thing it made.
 */
function ThreadListRow({
  row,
  onOpen,
  menu,
}: {
  row: AskThreadRow;
  onOpen: () => void;
  menu: readonly MenuEntry[];
}) {
  const meta = askHistoryRowMeta(row);
  // Already in the shared order: the server sends them so.
  const made = row.made;
  return (
    <Row
      title={row.title}
      meta={meta}
      label={[
        row.title,
        meta,
        ...made.map((kind) => ASK_THREADS_COPY.made[kind]),
      ].join(", ")}
      track="All threads row"
      onOpen={onOpen}
      menu={menu}
      more
      trailing={
        made.length > 0 ? (
          <View style={styles.made}>
            {made.map((kind) => (
              <Symbol
                key={kind}
                name={ASK_MADE_SYMBOLS[kind]}
                size="small"
                tint={color.textMuted}
              />
            ))}
          </View>
        ) : undefined
      }
    />
  );
}

/** Renames a thread: its name, up to 80 characters, then Save. */
function RenameDialog({
  row,
  rename,
}: {
  row: AskThreadRow;
  rename: ReturnType<typeof useAllAskThreads>["rename"];
}) {
  const [draft, setDraft] = useState(row.title);
  const save = () => {
    if (!rename.pending) rename.save(row, draft, rename.close);
  };
  return (
    <Dialog
      open
      onClose={rename.close}
      busy={rename.pending}
      title={ASK_THREADS_COPY.rename}
      actions={
        <>
          <Button
            label={ASK_THREADS_COPY.cancel}
            pending={rename.pending}
            onPress={rename.close}
          />
          <Button
            variant="main"
            label={ASK_THREADS_COPY.save}
            pending={rename.pending}
            unmet={askThreadName(draft) ? null : ASK_THREADS_COPY.renameLabel}
            onPress={save}
          />
        </>
      }
    >
      <Field label={ASK_THREADS_COPY.renameLabel}>
        <TextField
          value={draft}
          maxLength={ASK_HISTORY_RENAME_MAX_LENGTH}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={save}
          onChangeText={setDraft}
        />
      </Field>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4], paddingBottom: space[6] },
  made: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  kept: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
    paddingHorizontal: size.screenInset,
  },
});
