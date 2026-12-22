import { type ReactNode, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useLinkMinutes,
  type LinkMinutes,
  type LinkMinutesForm,
} from "@repo/hooks/link-minutes";
import type { MinutesEditor } from "@repo/hooks/minutes-editor";
import { NEW_MINUTES_WORDS } from "@repo/hooks/new-minutes";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { MINUTES_LINK_COPY, TOAST_UNDO_WORD } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { color, opacity, size, space, text } from "../theme";
import { Beside, type Box, openBeside } from "../ui/beside";
import { Button } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { PickerPill } from "../ui/picker";
import { Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";

const C = MINUTES_LINK_COPY;

/**
 * Link a meeting (#8302), where the date goes on minutes with no meeting: a
 * pill, its sheet of meetings without minutes, and the sheet's Add it to
 * the calendar step. What each does is `useLinkMinutes`
 * (`@repo/hooks/link-minutes`), which web's
 * `apps/web/frapp/minutes/link-meeting.tsx` draws too.
 */
export function LinkMeeting({
  meeting,
  editor,
  onUndone,
}: {
  meeting: MeetingMinutes;
  /** The editor holding these minutes; posted minutes on their screen have none. */
  editor?: MinutesEditor;
  onUndone?: () => void;
}) {
  const link = useLinkMinutes({
    meeting,
    editor,
    onUndone,
    say: ({ line, track, undo, failed, again }) =>
      failed
        ? errorToast({ line, track, retry: again })
        : toast({
            line,
            track,
            action: undo
              ? {
                  label: TOAST_UNDO_WORD,
                  track: "link-minutes: undo",
                  onAction: undo,
                }
              : undefined,
          }),
  });
  const adding = link.step === "add";
  return (
    <>
      <View style={styles.pill}>
        <Button
          variant="quietOn"
          size="base"
          symbol="calendar"
          label={C.link}
          onPress={() => link.setOpen(true)}
        />
      </View>
      <Sheet
        open={link.open}
        onClose={() => link.setOpen(false)}
        title={adding ? C.add : C.link}
        onStepBack={adding ? link.toPick : undefined}
        edge={adding ? "inset" : "flush"}
      >
        {adding ? (
          <AddStep form={link.form} linking={link.linking} />
        ) : (
          <PickStep link={link} />
        )}
      </Sheet>
    </>
  );
}

function PickStep({ link }: { link: LinkMinutes }) {
  return (
    <View
      style={link.linking && styles.held}
      pointerEvents={link.linking ? "none" : "auto"}
    >
      {link.failed ? (
        <View style={styles.inset}>
          <ErrorCard
            title={NEW_MINUTES_WORDS.cantLoad}
            error={link.failed.error}
            retrying={link.failed.retrying}
            onRetry={link.failed.retry}
          />
        </View>
      ) : link.rows === null ? (
        <Skeleton label={NEW_MINUTES_WORDS.loading}>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : link.rows.length === 0 ? (
        <EmptyLine line={C.none} />
      ) : (
        link.rows.map((row) => (
          <Row
            key={row.eventId}
            track="link-minutes: meeting"
            lead={<Symbol name="calendar" tint={color.textMuted} />}
            title={row.name}
            meta={row.when}
            onOpen={() => link.pick(row)}
          />
        ))
      )}
      {link.showOlder ? (
        <View style={styles.older}>
          <LinkButton
            label={NEW_MINUTES_WORDS.showOlder}
            onPress={link.showOlder}
          />
        </View>
      ) : null}
      {link.toAdd ? (
        <>
          <View style={styles.rule} />
          <Row
            track="link-minutes: add"
            lead={<Symbol name="plus" tint={color.textMuted} />}
            title={C.add}
            onOpen={link.toAdd}
          />
        </>
      ) : null}
    </View>
  );
}

function AddStep({
  form,
  linking,
}: {
  form: LinkMinutesForm;
  linking: boolean;
}) {
  const { draft } = form;
  return (
    <View style={styles.form}>
      <AddRow label={C.name}>
        <View style={styles.fill}>
          <TextField
            size="base"
            autoFocus
            accessibilityLabel={C.name}
            placeholder={C.namePlaceholder}
            value={draft.name}
            onChangeText={form.setName}
          />
        </View>
      </AddRow>
      <AddRow label={C.day}>
        <DateField label={C.day} value={draft.date} onChange={form.setDate} />
      </AddRow>
      <AddRow label={C.time}>
        <TimeField
          label={C.starts}
          value={draft.startTime}
          onChange={form.setStart}
        />
        <Text style={styles.name}>{C.to}</Text>
        <TimeField
          label={C.ends}
          value={draft.endTime}
          anchor={draft.startTime}
          onChange={form.setEnd}
        />
      </AddRow>
      <AddRow label={C.invited}>
        <InvitedPill form={form} />
      </AddRow>
      <View style={styles.commit}>
        <Button
          variant="main"
          size="base"
          label={C.addAndLink}
          unmet={form.unmet}
          pending={linking}
          onPress={form.submit}
        />
      </View>
    </View>
  );
}

/** Who is invited, its finder opening beside it. */
function InvitedPill({ form }: { form: LinkMinutesForm }) {
  const pill = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          label={C.invited}
          shown={form.invitedLine}
          held={at !== null}
          onPress={() => openBeside(pill.current, setAt)}
        />
      </View>
      <Beside wide at={at} label={C.invited} onClose={() => setAt(null)}>
        <WhoFinder
          label={C.invited}
          choices={form.choices}
          loading={form.choicesLoading}
          picked={form.invites}
          onToggle={form.toggleRole}
          everyone={form.everyone}
        />
      </Beside>
    </>
  );
}

/** The row's name in its own column, its controls lined up beside it. */
function AddRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.name, styles.column]}>{label}</Text>
      <View style={styles.controls}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: "flex-start", paddingVertical: space[1] },
  inset: { paddingHorizontal: size.screenInset },
  // Under the names, past the symbols' column.
  older: {
    alignSelf: "flex-start",
    paddingVertical: space[2],
    paddingLeft: size.controlInset + size.icon + space[3],
  },
  rule: {
    borderTopWidth: 1,
    marginVertical: space[1.5],
    marginHorizontal: size.screenInset,
    borderTopColor: color.line,
  },
  form: { gap: space[2.5], paddingTop: space[1] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  column: { width: size.askFactLabel },
  name: { ...text("label"), color: color.textMuted },
  controls: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  fill: { flex: 1 },
  held: { opacity: opacity.disabled },
  anchor: { alignSelf: "flex-start", maxWidth: "100%" },
  commit: { alignSelf: "flex-end", paddingTop: space[2] },
});
