import { useState, type ComponentProps, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useChatOnly,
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
  durationWords,
  logAgainDraft,
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
  serviceEntries,
  serviceEntryTitle,
  serviceStateDetail,
  serviceSymbol,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { formatWeekdayDay } from "@repo/formatting";
import { can } from "@repo/validation";
import { paper, ticket } from "@repo/theme/paper";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { AtInset } from "@repo/ui/phone/edge";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { type MenuEntry } from "@repo/ui/phone/menu";
import { Plate, PlateRow } from "@repo/ui/phone/plate";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { Skeleton, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { useLogHoursSheet } from "./log-hours-sheet";

/**
 * What can be done to an entry, for its row's long press and its page's
 * "...": View proof when it has some, and on a waiting entry Withdraw, last
 * and in red, asked first (R15Profile). Web's `useEntryActions` in
 * `apps/web/frapp/profile/hours-page.tsx`.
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
            label={WORDS.cancel}
            onPress={() => setAsking(false)}
          />
          <Button
            variant="danger"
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
 * Hours. Web's `ServiceEntryPane` in `apps/web/frapp/profile/hours-page.tsx`,
 * in its order: what you did on a card, then the day, how long, where it
 * stands and who said so, their words and the proof on it, and "Log it
 * again" under it.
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
  const chatOnly = useChatOnly();
  const mayLog = can("service:log", usePermissionList()) && !chatOnly;

  if (!entry) {
    return (
      <EntryFrame more={actions.entries}>
        {query.data !== undefined || query.isError ? (
          <EmptyLine line={WORDS.entryGone} />
        ) : (
          <Skeleton label={WORDS.loadingHours}>
            <SkeletonTicket />
          </Skeleton>
        )}
      </EntryFrame>
    );
  }

  const reviewer = entry.reviewedBy ? faces.nameFor(entry.reviewedBy) : null;
  return (
    <EntryFrame more={actions.entries}>
      <AtInset style={styles.body}>
        <Plate
          color={ticket[RECORD_COLORS.service].stub}
          name={serviceEntryTitle(entry)}
        >
          <PlateRow
            label={WORDS.day}
            value={formatWeekdayDay(entry.date) ?? undefined}
          />
          <PlateRow
            label={WORDS.howLong}
            value={durationWords(entry.minutes)}
          />
          <PlateRow
            label={serviceSymbol(entry.status).word}
            value={(at) => (
              <View style={styles.reviewer}>
                {reviewer && entry.reviewedBy ? (
                  <Face
                    size="small"
                    name={reviewer}
                    src={faces.avatarFor(entry.reviewedBy)}
                    tint={faces.avatarTintFor(entry.reviewedBy)}
                  />
                ) : null}
                <Text {...at} style={[at.style, styles.shrinks]}>
                  {serviceStateDetail(entry, reviewer)}
                </Text>
              </View>
            )}
          />
          {entry.status === "REJECTED" && entry.reviewComment ? (
            <PlateRow label={entry.reviewComment} />
          ) : null}
          {entry.proofPath ? (
            <PlateRow
              label={WORDS.viewProof}
              around={(row) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={WORDS.viewProof}
                  onPress={actions.viewProof}
                >
                  {row}
                </Pressable>
              )}
            >
              <Symbol name="open" size="small" tint={paper.inkLight} />
            </PlateRow>
          ) : null}
        </Plate>
        {entry.status === "REJECTED" && mayLog ? (
          <View style={styles.start}>
            <Button
              variant="quiet"
              label={WORDS.logAgain}
              onPress={() => log.open(logAgainDraft(entry))}
            />
          </View>
        ) : null}
      </AtInset>
      {actions.dialog}
      {log.sheet}
    </EntryFrame>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  reviewer: { flexDirection: "row", alignItems: "center", gap: space[2] },
  shrinks: { flexShrink: 1 },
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
      bar={{ backTo: OWN_PROFILE_WORDS.hours }}
      header={<Header title={WORDS.entryTitle} more={more} />}
    >
      {children}
    </Screen>
  );
}
