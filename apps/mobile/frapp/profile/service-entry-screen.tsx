import { useState, type ComponentProps, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useDeleteServiceEntry,
  useGetServiceProofUrl,
  useMemberDisplayNames,
  usePermissionList,
  useServiceEntries,
  useViewerUserId,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import {
  logAgainDraft,
  PROFILE_RECORDS_WORDS as WORDS,
  serviceEntries,
  serviceEntryMeta,
  serviceEntryTitle,
  serviceSymbol,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { can } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { errorToast, toast } from "../ui/toast";
import { useLogHoursSheet } from "./log-hours-sheet";

/**
 * What can be done to an entry, for its row's long press and its page's
 * "...": View proof when it has some, and on a waiting entry Withdraw, last
 * and in red, asked first (R15Profile). Web's `useEntryActions` in
 * `apps/web/frapp/profile/hours-tab.tsx`.
 */
export function useEntryActions(
  entry: ServiceEntryModel | null,
  onWithdrawn?: () => void,
): { entries: MenuEntry[]; viewProof: () => void; dialog: ReactNode } {
  const proofUrl = useGetServiceProofUrl();
  const remove = useDeleteServiceEntry();
  const permissions = usePermissionList();
  // The API withdraws for `service:log` or `service:approve`
  // (`@RequireAnyOfPermissions(SERVICE_LOG, SERVICE_APPROVE)`).
  const mayWithdraw =
    can("service:log", permissions) || can("service:approve", permissions);
  const [asking, setAsking] = useState(false);
  const viewProof = () => {
    if (!entry) return;
    proofUrl.mutate(entry.id, {
      onSuccess: (data) => {
        const url =
          data && typeof data === "object" && "url" in data
            ? (data as { url?: unknown }).url
            : null;
        if (typeof url === "string" && url) {
          Linking.openURL(url).catch(() =>
            errorToast({ line: WORDS.proofFailed }),
          );
        } else {
          errorToast({ line: WORDS.proofFailed });
        }
      },
      onError: (error) =>
        errorToast({
          line: failureLine(error, WORDS.proofFailed),
          track: "service-entry-screen: proof failed",
        }),
    });
  };
  const entries: MenuEntry[] = [];
  if (entry?.proofPath) {
    entries.push({
      label: WORDS.viewProof,
      icon: "attachment",
      onSelect: viewProof,
    });
  }
  if (entry?.status === "PENDING" && mayWithdraw) {
    if (entries.length > 0) entries.push("separator");
    entries.push({
      label: WORDS.withdraw,
      icon: "delete",
      danger: true,
      onSelect: () => setAsking(true),
    });
  }
  const dialog = (
    <Dialog
      open={asking && entry !== null}
      title={WORDS.withdrawTitle}
      line={WORDS.withdrawLine}
      onClose={() => (remove.isPending ? undefined : setAsking(false))}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={WORDS.cancel}
            onPress={() => setAsking(false)}
          />
          <Button
            variant="danger"
            size="base"
            label={WORDS.withdraw}
            pending={remove.isPending}
            onPress={() => {
              if (!entry) return;
              remove.mutate(entry.id, {
                onSuccess: () => {
                  setAsking(false);
                  toast({ line: WORDS.withdrawn });
                  onWithdrawn?.();
                },
                onError: (error) => {
                  setAsking(false);
                  errorToast({
                    line: failureLine(error, WORDS.withdrawFailed),
                  });
                },
              });
            }}
          />
        </>
      }
    />
  );
  return { entries, viewProof, dialog };
}

/**
 * One of your service entries (#6454 step 3D6, #7438; R15Profile, "An entry
 * not approved, on the phone"): a page pushed over Profile's Hours, back to
 * Hours. Web's `ServiceEntryPane` in `apps/web/frapp/profile/hours-tab.tsx`,
 * in its order: what you did, the day and how long, its state, who said no
 * and their words, the proof, and "Log it again".
 */
export function ServiceEntryScreen({ entryId }: { entryId: string }) {
  const router = useRouter();
  const viewerId = useViewerUserId();
  const query = useServiceEntries(viewerId ?? undefined, undefined, {
    enabled: Boolean(viewerId),
  });
  const entry =
    serviceEntries(query.data).find((each) => each.id === entryId) ?? null;
  const faces = useMemberDisplayNames();
  const actions = useEntryActions(entry, () => router.back());
  const log = useLogHoursSheet();
  const mayLog = can("service:log", usePermissionList());

  if (!entry) {
    return (
      <EntryFrame more={actions.entries}>
        {query.data !== undefined || query.isError ? (
          <EmptyLine line={WORDS.entryGone} />
        ) : (
          <Skeleton label={WORDS.loadingHours}>
            <SkeletonRow lead="none" />
          </Skeleton>
        )}
      </EntryFrame>
    );
  }

  const symbol = serviceSymbol(entry.status);
  const reviewer = entry.reviewedBy ? faces.nameFor(entry.reviewedBy) : null;
  return (
    <EntryFrame more={actions.entries}>
      <View style={styles.body}>
        <View style={styles.inset}>
          <Text style={styles.title} accessibilityRole="header">
            {serviceEntryTitle(entry)}
          </Text>
          <Text style={styles.meta}>{serviceEntryMeta(entry)}</Text>
        </View>
        <View style={[styles.inset, styles.state]}>
          <StatusSymbol status={symbol.status} word={symbol.word} />
          <Text style={styles.stateWord} importantForAccessibility="no">
            {symbol.word}
          </Text>
        </View>
        {entry.status === "REJECTED" && (reviewer || entry.reviewComment) ? (
          <View style={styles.inset}>
            <View style={styles.review}>
              {reviewer && entry.reviewedBy ? (
                <View style={styles.reviewer}>
                  <Face
                    size="small"
                    name={reviewer}
                    src={faces.avatarFor(entry.reviewedBy)}
                    tint={faces.avatarTintFor(entry.reviewedBy)}
                  />
                  <Text style={styles.reviewerName}>{reviewer}</Text>
                </View>
              ) : null}
              {entry.reviewComment ? (
                <Text style={styles.comment} selectable>
                  {entry.reviewComment}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
        {entry.proofPath ? (
          <Group>
            <Row
              size="base"
              title={WORDS.proof}
              trailing={
                <Button
                  variant="quiet"
                  size="base"
                  label={WORDS.view}
                  onPress={actions.viewProof}
                />
              }
            />
          </Group>
        ) : null}
        {entry.status === "REJECTED" && mayLog ? (
          <View style={[styles.inset, styles.start]}>
            <Button
              variant="quiet"
              size="base"
              label={WORDS.logAgain}
              onPress={() => log.open(logAgainDraft(entry))}
            />
          </View>
        ) : null}
      </View>
      {actions.dialog}
      {log.sheet}
    </EntryFrame>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingBottom: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  title: { ...text("heading"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  state: { flexDirection: "row", alignItems: "center", gap: space[1] },
  stateWord: { ...text("label"), color: color.text },
  review: {
    gap: space[2],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  reviewer: { flexDirection: "row", alignItems: "center", gap: space[2] },
  reviewerName: { ...text("label", "semibold"), color: color.text },
  comment: { ...text("body"), color: color.text },
  start: { alignItems: "flex-start" },
});

/**
 * The entry's screen with its way back to Hours, drawn inline in `header`
 * so `lib/every-screen-has-a-way-back.spec.ts` can see it.
 */
function EntryFrame({
  more,
  children,
}: {
  more: ComponentProps<typeof Header>["more"];
  children: ReactNode;
}) {
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={OWN_PROFILE_WORDS.hours}
          thing={WORDS.entryTitle}
          title={WORDS.entryTitle}
          more={more}
        />
      }
    >
      {children}
    </Screen>
  );
}
