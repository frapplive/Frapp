import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  SCHOOL_SEARCH_MIN_LENGTH,
  useDebouncedValue,
  useSchoolSearch,
  type ChapterCouncilRow,
  type SchoolSummary,
} from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import {
  affiliationAskingWords,
  councilRowMeta,
  councilRowStep,
  useSchoolAndCouncil,
} from "@repo/hooks/school-and-council";
import {
  CHAPTER_AFFILIATIONS_COPY as COPY,
  CONTROL_WORDS,
  COUNCIL_CHAPTERS_COPY,
  OFFLINE_WORD,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space, timing } from "../theme";
import { AboutMark } from "../ui/about-mark";
import { Button, IconButton } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { TextField } from "../ui/field";
import { ViewOnly } from "../ui/locked";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { tellAs } from "../ui/toast";
import { CouncilMatches } from "./council-matches";

/**
 * Chapter profile › School and council's School and Councils on the phone
 * (#7712, #7900), mirroring web's
 * `apps/web/frapp/settings/chapter-profile-affiliations.tsx`: the same
 * sections, words, order and gates, from `@repo/hooks/school-and-council`.
 * Today's phone has no School and council screen; this brings web's to it.
 * Pick your school opens a sheet with a search, as the phone's pickers do.
 */
export function SchoolAndCouncil() {
  const page = useSchoolAndCouncil(
    tellAs("chapter-profile-affiliations: line"),
  );
  const { isOffline } = useConnection();
  const [picking, setPicking] = useState(false);
  if (!page.reads) return null;
  const { query } = page;
  if (query.isError && !query.data) {
    return (
      <ErrorCard
        title={COPY.loadFailedTitle}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (!query.data) {
    return (
      <Skeleton label={COPY.title}>
        <Group>
          <SkeletonRow lead="none" size="base" />
          <SkeletonRow lead="none" size="base" />
        </Group>
      </Skeleton>
    );
  }
  const { schools, activeSchool, councils } = page.lists;
  const manages = page.manages;
  const unmet = isOffline ? OFFLINE_WORD : null;
  const asked = page.asking ? affiliationAskingWords(page.asking) : null;
  return (
    <View style={styles.sections}>
      <View testID={settingTestId("school-and-council")} style={styles.section}>
        <SectionHeader
          title={COPY.school}
          action={manages ? undefined : <ViewOnly />}
        />
        {schools.length === 0 ? (
          <EmptyLine
            line={COPY.noSchool}
            action={
              manages ? (
                <Button
                  size="small"
                  label={COPY.pickSchool}
                  pending={page.isBusy("link-school")}
                  unmet={unmet}
                  onPress={() => setPicking(true)}
                />
              ) : undefined
            }
          />
        ) : (
          <Group>
            {schools.map((link) => {
              const busy = page.isBusy(link.link_id);
              const proposed = link.status === "proposed";
              let trailing = null;
              if (manages && proposed) {
                trailing = (
                  <View style={styles.actions}>
                    <Button
                      size="small"
                      variant="main"
                      label={COPY.confirm}
                      pending={busy}
                      unmet={unmet}
                      onPress={() => page.confirmSchool(link.link_id)}
                    />
                    <Button
                      size="small"
                      label={COPY.notOurSchool}
                      pending={busy}
                      unmet={unmet}
                      onPress={() => page.notOurSchool(link.link_id)}
                    />
                  </View>
                );
              } else if (manages) {
                trailing = (
                  <IconButton
                    track="chapter-profile-affiliations: leave school"
                    size="small"
                    symbol="close"
                    label={`${COPY.leaveSchool}: ${link.school.name}`}
                    onPress={() =>
                      busy || isOffline
                        ? undefined
                        : page.ask({
                            kind: "unlink",
                            linkId: link.link_id,
                            name: link.school.name,
                          })
                    }
                  />
                );
              }
              return (
                <Row
                  key={link.link_id}
                  title={link.school.name}
                  meta={proposed ? COPY.proposedSchool : link.school.short_name}
                  trailing={trailing ?? undefined}
                />
              );
            })}
          </Group>
        )}
      </View>

      <View style={styles.section}>
        <SectionHeader
          title={COPY.councils}
          action={
            <View style={styles.actions}>
              {manages ? null : <ViewOnly />}
              <AboutMark word={COPY.councilsHint} />
            </View>
          }
        />
        {!activeSchool ? (
          <EmptyLine line={COPY.confirmSchoolFirst} />
        ) : councils.length === 0 ? (
          <EmptyLine line={COPY.noCouncils} />
        ) : (
          <Group>
            {councils.map((row) => (
              <CouncilRow
                key={row.council.id}
                row={row}
                manages={manages}
                answers={page.answers}
                busy={page.councilBusy(row)}
                unmet={unmet}
                onAsk={() => page.askToJoin(row.council.id)}
                onDecide={(status) =>
                  row.link ? page.decideCouncil(row.link.id, status) : undefined
                }
                onLeave={() =>
                  row.link && !isOffline
                    ? page.ask({
                        kind: "leave",
                        linkId: row.link.id,
                        name: row.council.name,
                      })
                    : undefined
                }
              />
            ))}
          </Group>
        )}
      </View>

      {page.lists.joined ? <CouncilMatches manages={manages} /> : null}

      <SchoolPickerSheet
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(school) => {
          setPicking(false);
          page.pickSchool(school.id);
        }}
      />
      <Dialog
        track="chapter-profile-affiliations: asked title"
        open={page.asking !== null}
        onClose={() => page.ask(null)}
        title={asked?.title ?? ""}
        line={asked?.line}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onPress={() => page.ask(null)}
            />
            <Button
              track="chapter-profile-affiliations: confirm"
              variant="danger"
              label={asked?.confirm ?? ""}
              onPress={page.confirm}
            />
          </>
        }
      />
    </View>
  );
}

/** A council at the school, as web's `CouncilRow`. */
function CouncilRow({
  row,
  manages,
  answers,
  busy,
  unmet,
  onAsk,
  onDecide,
  onLeave,
}: {
  row: ChapterCouncilRow;
  /** The school, and asking to join a council. */
  manages: boolean;
  /** Answering, canceling and leaving one. */
  answers: boolean;
  busy: boolean;
  unmet: string | null;
  onAsk: () => void;
  onDecide: (status: "accepted" | "declined" | "ended") => void;
  onLeave: () => void;
}) {
  const step = councilRowStep(row);
  const name = row.council.name;
  let trailing = null;
  if (manages && step === "ask") {
    trailing = (
      <Button
        size="small"
        label={COPY.askToJoin}
        accessibilityLabel={`${COPY.askToJoin}: ${name}`}
        pending={busy}
        unmet={unmet}
        onPress={onAsk}
      />
    );
  } else if (answers && step === "cancel") {
    trailing = (
      <Button
        size="small"
        label={COPY.cancelRequest}
        accessibilityLabel={`${COPY.cancelRequest}: ${name}`}
        pending={busy}
        unmet={unmet}
        onPress={() => onDecide("ended")}
      />
    );
  } else if (answers && step === "answer") {
    trailing = (
      <View style={styles.actions}>
        <Button
          size="small"
          variant="main"
          label={COUNCIL_CHAPTERS_COPY.accept}
          accessibilityLabel={`${COUNCIL_CHAPTERS_COPY.accept}: ${name}`}
          pending={busy}
          unmet={unmet}
          onPress={() => onDecide("accepted")}
        />
        <Button
          size="small"
          label={COUNCIL_CHAPTERS_COPY.decline}
          accessibilityLabel={`${COUNCIL_CHAPTERS_COPY.decline}: ${name}`}
          pending={busy}
          unmet={unmet}
          onPress={() => onDecide("declined")}
        />
      </View>
    );
  } else if (answers && step === "leave") {
    trailing = (
      <IconButton
        track="chapter-profile-affiliations: leave"
        size="small"
        symbol="leave"
        label={`${COPY.leave}: ${name}`}
        onPress={() => (busy ? undefined : onLeave())}
      />
    );
  }
  return (
    <Row
      title={name}
      meta={councilRowMeta(row) || undefined}
      trailing={trailing ?? undefined}
    />
  );
}

/** Pick your school: web's search popover as a sheet with a search field. */
function SchoolPickerSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (school: SchoolSummary) => void;
}) {
  const [letters, setLetters] = useState("");
  const query = useDebouncedValue(letters, timing.searchDebounce);
  const search = useSchoolSearch(query, { enabled: open });
  const tooShort = query.trim().length < SCHOOL_SEARCH_MIN_LENGTH;
  const items = tooShort ? [] : (search.data ?? []);
  const status = tooShort
    ? COPY.typeMore
    : search.isPending
      ? COPY.searching
      : search.isError && !search.data
        ? COPY.searchFailed
        : null;
  const close = () => {
    setLetters("");
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={COPY.pickSchool} height="tall">
      <View style={styles.sheet}>
        <TextField
          value={letters}
          onChangeText={setLetters}
          placeholder={COPY.findSchool}
          accessibilityLabel={COPY.findSchool}
          autoCorrect={false}
          returnKeyType="search"
        />
        {status ? <EmptyLine line={status} /> : null}
        {items.length > 0 ? (
          <Group>
            {items.map((school) => (
              <Row
                key={school.id}
                title={school.name}
                meta={school.short_name}
                onOpen={() => {
                  setLetters("");
                  onPick(school);
                }}
              />
            ))}
          </Group>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[6] },
  section: { gap: space[1] },
  actions: { flexDirection: "row", alignItems: "center", gap: space[1] },
  sheet: { gap: space[2] },
});
