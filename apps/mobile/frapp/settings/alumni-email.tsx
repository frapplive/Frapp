import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ACCOUNT_PAGE_WORDS as WORDS } from "@repo/hooks/settings-user-pages";
import {
  useAlumniEmail,
  useAlumniEmailForm,
  useRemoveAlumniEmail,
} from "@repo/hooks/use-alumni-email";
import { failureLine } from "@repo/hooks/error-copy";
import {
  ALUMNI_EMAIL_CODE_LENGTH,
  schoolCodeSentLine,
  schoolResendWaitLine,
} from "@repo/validation";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { CodeBoxes } from "../ui/code-boxes";
import { Field, TextField } from "../ui/field";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { ConfirmDelete } from "./roles-parts";

/**
 * Your email after graduation (#8922), in Settings › Account: web's
 * `apps/web/frapp/settings/alumni-email.tsx` on the phone. One row with the
 * address and its tick, whose press offers Change and Remove as a sign-in
 * method's offers Unlink, or Add while there is none.
 */
export function AlumniEmailGroup() {
  const saved = useAlumniEmail();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const remove = useRemoveAlumniEmail();
  const form = useAlumniEmailForm({
    onSaved: () => {
      setOpen(false);
      toast({ line: WORDS.alumniEmailSaved, track: "alumni-email: saved" });
    },
    sayFailed: (line) => errorToast({ line, track: "alumni-email: failed" }),
  });
  const start = () => {
    form.reset();
    setOpen(true);
  };

  const removeIt = () => {
    setAsking(false);
    remove.mutate(undefined, {
      onSuccess: () =>
        toast({
          line: WORDS.alumniEmailRemoved,
          track: "alumni-email: removed",
        }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, WORDS.alumniEmailRemoveFailed),
          track: "alumni-email: remove failed",
        }),
    });
  };

  return (
    <View>
      <SectionHeader title={WORDS.alumniEmail} />
      {saved.status === "loading" ? (
        <Skeleton label={WORDS.alumniEmail}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : saved.status === "error" ? (
        <ErrorCard
          title={WORDS.alumniEmailLoadFailed}
          error={saved.error}
          onRetry={saved.retry}
        />
      ) : (
        <Group setting="alumni-email">
          <Row
            size="base"
            lead={<Symbol name="email" tint={color.textMuted} />}
            title={saved.email ?? WORDS.alumniEmailNone}
            label={
              saved.email
                ? `${saved.email}, ${WORDS.alumniEmailConfirmed}`
                : undefined
            }
            onOpen={saved.email ? () => setMenu(true) : undefined}
            trailing={
              saved.email ? (
                <StatusSymbol status="done" word={WORDS.alumniEmailConfirmed} />
              ) : (
                <Button
                  size="small"
                  label={WORDS.alumniEmailAdd}
                  onPress={start}
                />
              )
            }
          />
        </Group>
      )}
      <MenuSheet
        track="alumni-email: change or remove"
        open={menu}
        onClose={() => setMenu(false)}
        title={WORDS.alumniEmail}
        label={WORDS.alumniEmail}
        entries={[
          { label: WORDS.alumniEmailChange, icon: "edit", onSelect: start },
          {
            label: WORDS.alumniEmailRemove,
            icon: "delete",
            danger: true,
            disabled: remove.isPending,
            onSelect: () => setAsking(true),
          },
        ]}
      />
      <ConfirmDelete
        open={asking}
        onClose={() => setAsking(false)}
        track="alumni-email: remove"
        words={{
          title: WORDS.alumniEmailRemoveTitle,
          body: WORDS.alumniEmailRemoveBody(saved.email ?? ""),
          action: WORDS.alumniEmailRemove,
        }}
        onConfirm={removeIt}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={WORDS.alumniEmail}
        changed={form.changed}
        onStepBack={form.sentTo === null ? undefined : form.useAnother}
        commit={{
          label: form.main.label,
          track: "alumni-email: main",
          unmet: form.main.unmet,
          pending: form.pending,
          onPress: form.main.press,
        }}
      >
        {form.sentTo === null ? (
          <View style={styles.address}>
            <Field label={WORDS.alumniEmailField} error={form.error}>
              <TextField
                autoFocus
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="send"
                placeholder={WORDS.alumniEmailPlaceholder}
                value={form.email}
                onChangeText={form.setEmail}
                onSubmitEditing={form.main.press}
              />
            </Field>
            {form.wait > 0 ? (
              <Text style={styles.line}>{schoolResendWaitLine(form.wait)}</Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.code}>
            <Text style={styles.line}>{schoolCodeSentLine(form.sentTo)}</Text>
            <View style={styles.boxes}>
              <CodeBoxes
                value={form.code}
                length={ALUMNI_EMAIL_CODE_LENGTH}
                label={WORDS.alumniEmailCode}
                autoFocus
                invalid={form.error !== null}
                checking={form.checking}
                onChange={form.setCode}
                onComplete={form.check}
              />
            </View>
            {form.error ? (
              <Text accessibilityLiveRegion="polite" style={styles.error}>
                {form.error}
              </Text>
            ) : null}
            {form.wait > 0 ? (
              <Text style={styles.line}>{schoolResendWaitLine(form.wait)}</Text>
            ) : (
              <Button
                variant="plain"
                size="small"
                label={WORDS.alumniEmailResend}
                pending={form.pending}
                onPress={form.resend}
              />
            )}
          </View>
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  address: { gap: space[3] },
  code: { alignItems: "center", gap: space[3] },
  boxes: { alignSelf: "stretch" },
  line: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  error: { ...text("meta"), color: color.bad, textAlign: "center" },
});
