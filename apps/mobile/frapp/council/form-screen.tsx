import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_FORM_WORDS as WORDS,
  councilFormLeftOff,
  councilFormStanding,
  type CouncilFormPlace,
} from "@repo/hooks/council-form";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import {
  useCouncilFormPage,
  useNewCouncilCode,
} from "@repo/hooks/use-council-form";
import { useCouncilRecruitmentAccess } from "@repo/hooks/use-council-recruitment-page";
import {
  CONTROL_WORDS,
  INTEREST_FORM_LABEL_MAX_LENGTH,
} from "@repo/validation";
import { FormCodeCard, shareCode } from "../recruitment/form-code";
import { WarnStrip } from "@repo/ui/phone/warn-strip";
import { ConfirmDelete } from "../settings/roles-parts";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { CouncilNotice } from "./council-notice";

/**
 * The council's own sign-up form on the phone (#8802; board rp-4), web's
 * `form-page.tsx` on the same page state (`useCouncilFormPage`), pushed from
 * its Recruitment: its code to scan (`FormCodeCard`), Share in the bar, and
 * how many people each place brought in. A place shows its own code.
 */
export function CouncilFormScreen() {
  const { access } = useShellAccess();
  const { known, allowed, manage } = useCouncilRecruitmentAccess(access);
  const page = useCouncilFormPage({
    allowed,
    manage,
    tell: tellAs("council-form"),
  });
  const { settings, shown } = page;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<CouncilFormPlace | null>(null);
  const [replacing, setReplacing] = useState(false);

  const more: MenuEntry[] =
    settings && manage
      ? [
          // Starting again is the strip's own button.
          ...(settings.form.is_open
            ? [
                {
                  label: WORDS.stop,
                  icon: "pause" as const,
                  onSelect: () => page.setOpen(false),
                },
              ]
            : []),
          {
            label: WORDS.replace,
            icon: "link",
            danger: true,
            onSelect: () => setReplacing(true),
          },
        ]
      : [];

  let body;
  if (known && !allowed) {
    body = <EmptyLine line={COUNCIL_RECRUITMENT_WORDS.noAccess} />;
  } else if (!settings || !shown) {
    body = page.query.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={page.query.error}
        retrying={page.query.isFetching}
        onRetry={() => void page.query.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  } else {
    const standing = councilFormStanding(settings);
    const leftOff = councilFormLeftOff(settings);
    const stopped = !settings.form.is_open;
    const removable = manage && settings.labels.length > 0;
    body = (
      <View style={styles.body}>
        {standing || leftOff ? (
          <View style={[styles.inset, styles.strips]}>
            {standing ? (
              <WarnStrip
                symbol={stopped ? "pause" : "calendar"}
                lead={standing}
                action={
                  stopped && manage ? (
                    <Button
                      size="small"
                      label={WORDS.start}
                      pending={page.changing}
                      onPress={() => page.setOpen(true)}
                    />
                  ) : undefined
                }
              />
            ) : null}
            {leftOff ? <WarnStrip symbol="home" lead={leftOff} /> : null}
          </View>
        ) : null}
        <FormCodeCard name={shown.name} path={shown.path} />
        <View style={styles.section}>
          <SectionHeader
            title={WORDS.places}
            count={page.total ?? undefined}
            action={
              page.canAddCode ? (
                <LinkButton
                  label={WORDS.newCode}
                  onPress={() => setAdding(true)}
                />
              ) : undefined
            }
          />
          <Group>
            {page.places.map((place) => (
              <Row
                key={place.key}
                size="base"
                title={place.name}
                track="council-form: place"
                current={place.key === page.shownKey}
                onOpen={place.path ? () => page.show(place.key) : undefined}
                menu={
                  manage && place.codeId
                    ? [
                        {
                          label: WORDS.removeCode,
                          icon: "delete",
                          danger: true,
                          onSelect: () => setRemoving(place),
                        },
                      ]
                    : undefined
                }
                more
                trailing={
                  <>
                    {page.total !== null ? (
                      <Text style={styles.count}>
                        {place.count.toLocaleString("en-US")}
                      </Text>
                    ) : page.notCounted ? (
                      <Text
                        style={styles.count}
                        accessibilityLabel={WORDS.notCounted}
                      >
                        –
                      </Text>
                    ) : null}
                    {/* The counts stay in one column beside a row with no "...". */}
                    {removable && !(manage && place.codeId) ? (
                      <View style={styles.noMenu} />
                    ) : null}
                  </>
                }
              />
            ))}
          </Group>
        </View>
      </View>
    );
  }

  return (
    <Screen
      bar={{
        backTo: COUNCIL_RECRUITMENT_WORDS.title,
        main: shown ? shareCode(shown.path) : null,
      }}
      refreshable
      keep="council-recruitment:form"
      header={<Header title={WORDS.title} more={more} />}
    >
      <CouncilNotice />
      <View style={styles.strips}>
        <ReadOnlyRow />
        {body}
      </View>
      {adding ? (
        <NewCode
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            setAdding(false);
            if (id) page.show(id);
          }}
        />
      ) : null}
      <ConfirmDelete
        open={removing !== null}
        track="council-form: remove code"
        words={{
          title: removing ? WORDS.removeCodeTitle(removing.name) : "",
          action: WORDS.removeCode,
        }}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing?.codeId) page.removeCode(removing.codeId);
          setRemoving(null);
        }}
      />
      <ConfirmDelete
        open={replacing}
        track="council-form: replace link"
        words={{
          title: WORDS.replaceTitle,
          body: WORDS.replaceLine,
          action: WORDS.replace,
        }}
        pending={page.replacing}
        onClose={() => setReplacing(false)}
        onConfirm={() => page.replaceLink(() => setReplacing(false))}
      />
    </Screen>
  );
}

function NewCode({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (id: string | null) => void;
}) {
  const code = useNewCouncilCode(onAdded);
  useFailureToast(code.failure, {
    track: "council-form: add code failed",
    retry: code.save,
  });
  const close = () => {
    if (!code.pending) onClose();
  };
  return (
    <Dialog
      open
      title={WORDS.newCode}
      onClose={close}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            variant="main"
            label={WORDS.addCode}
            pending={code.pending}
            unmet={code.unmet}
            onPress={code.save}
          />
        </>
      }
    >
      <Field label={WORDS.newCodeField} error={code.problem}>
        <TextField
          value={code.place}
          autoFocus
          autoComplete="off"
          maxLength={INTEREST_FORM_LABEL_MAX_LENGTH}
          placeholder={WORDS.newCodePlaceholder}
          onChangeText={code.set}
          onSubmitEditing={code.save}
        />
      </Field>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[6], paddingBottom: space[6] },
  inset: { paddingHorizontal: size.screenInset },
  strips: { gap: space[2] },
  section: { gap: space[1] },
  noMenu: { width: size.control },
  count: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
