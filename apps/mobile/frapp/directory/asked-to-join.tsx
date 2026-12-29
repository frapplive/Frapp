import { StyleSheet, View } from "react-native";
import {
  joinRequestName,
  useJoinRequests,
} from "@repo/hooks/use-join-requests";
import { CONTROL_WORDS, JOIN_REQUEST_WORDS as WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group } from "@repo/ui/phone/group";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { tellAs } from "@repo/ui/phone/toast";
import { ReadJoinRequestNotices } from "../shell/read-notices";

/**
 * Who asked to join the council, over its members, for whoever can answer
 * (#8757), web's `frapp/directory/asked-to-join.tsx`: their name and the
 * school address they proved, Decline and Accept. Nothing while nobody asks.
 */
export function AskedToJoin() {
  const asks = useJoinRequests(tellAs("directory: asked to join"));
  if (asks.loading) return null;
  if (asks.failed) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={asks.error}
        onRetry={asks.retry}
        retrying={asks.retrying}
      />
    );
  }
  return (
    <>
      <ReadJoinRequestNotices shows={asks.shows} />
      {asks.count > 0 ? (
        <View>
          <SectionHeader
            title={WORDS.section}
            count={asks.count}
            action={
              asks.showAll ? (
                <LinkButton
                  label={asks.showAll.label}
                  track="asked-to-join: show all"
                  onPress={asks.showAll.open}
                />
              ) : undefined
            }
          />
          <Group>
            {asks.rows.map((row) => {
              const name = joinRequestName(row);
              return (
                <Row
                  key={row.id}
                  wrap
                  title={name}
                  meta={row.name ? (row.school_email ?? undefined) : undefined}
                  trailing={
                    <View style={styles.answers}>
                      <Button
                        label={WORDS.decline}
                        says={`${WORDS.decline} ${name}`}
                        size="small"
                        pending={asks.answering(row)}
                        onPress={() => asks.decline(row)}
                      />
                      <Button
                        label={WORDS.accept}
                        says={`${WORDS.accept} ${name}`}
                        size="small"
                        pending={asks.answering(row)}
                        onPress={() => asks.accept(row)}
                      />
                    </View>
                  }
                />
              );
            })}
          </Group>
        </View>
      ) : null}
      <Dialog
        track="asked-to-join: decline"
        open={asks.declining !== null}
        onClose={() => asks.declining?.cancel()}
        title={asks.declining?.title ?? ""}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={() => asks.declining?.cancel()}
            />
            <Button
              variant="danger"
              label={WORDS.decline}
              onPress={() => asks.declining?.confirm()}
            />
          </>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  answers: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
