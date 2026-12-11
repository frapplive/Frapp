import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  joinFirstName,
  useCurrentUser,
  useListChapters,
  usePendingInvites,
} from "@repo/hooks";
import { JOIN_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { HOME_PATH } from "../../shell/places";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import { JoinFrame, JoinHeading, JoinHolding } from "./join-frame";
import { joinFlowPath } from "./join-paths";
import { endJoinFlow } from "./join-preview";
import { OtherLinkForm } from "./other-link-form";

/** Today's chapter wizard, until 4.3 builds the founder's house. */
const CREATE_CHAPTER_PATH = "/create-chapter";
/** Today's sign-in, for a visit here with no invite and no account. */
const SIGN_IN_PATH = "/sign-in";

/**
 * `/x/join` with no invite in hand, on the phone (`N-InviteStates`' last,
 * "Signed in, no chapter"): web's `no-chapter.tsx`. Frapp is speaking, so
 * the house is the gold outline. Any invite sent to the account's verified
 * email shows first, each opening its own house; then Paste a link; then a
 * quiet Start a chapter, so a brother can't start a second Northfield by
 * accident. A member here for another chapter gets "Open <chapter>" in its
 * place. Replaces today's s02 question for a previewer.
 */
export function NoChapter() {
  const router = useRouter();
  const { status, userId } = useAuthSession();
  const signedIn = status === "authenticated";
  const me = useCurrentUser({ enabled: signedIn });
  const chapters = useListChapters({ enabled: signedIn });
  const offers = usePendingInvites(signedIn ? userId : null);
  const [pasting, setPasting] = useState(false);

  // Only an invite opens joining signed out; with none, sign in first.
  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  if (signedIn && chapters.isError) {
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width) => <House state="outline" width={width} />}
        panel={
          <ErrorCard
            error={chapters.error}
            retrying={chapters.isFetching}
            onRetry={() => void chapters.refetch()}
          />
        }
      />
    );
  }
  // The offers' read is allowed to fail: Paste a link still works.
  const settled =
    signedIn &&
    !chapters.isPending &&
    !me.isPending &&
    (!userId || !offers.isPending || offers.isError);
  if (!settled) return <JoinHolding />;

  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const first = joinFirstName(
    (me.data as { display_name?: string | null } | undefined)?.display_name,
  );
  const current =
    (memberships[0] as { chapter?: { name?: string | null } } | undefined)
      ?.chapter?.name ?? null;
  const waiting = offers.data ?? [];

  return (
    <JoinFrame
      label={JOIN_WORDS.noChapterTitle(first)}
      heading={
        <JoinHeading
          gold
          eyebrow={JOIN_WORDS.noChapterEyebrow}
          title={
            current ? JOIN_WORDS.anotherTitle : JOIN_WORDS.noChapterTitle(first)
          }
          line={current ? JOIN_WORDS.anotherLine(current) : null}
        />
      }
      house={(width) => <House state="outline" width={width} />}
      panel={
        <>
          {waiting.length > 0 ? (
            <Group>
              {waiting.map((offer) => (
                <Row
                  key={offer.token}
                  lead={<Face name={offer.chapter_name} shape="thing" />}
                  title={offer.chapter_name}
                  meta={JOIN_WORDS.inviteFrom(offer.invited_by ?? null)}
                  trailing={
                    <Button
                      size="base"
                      variant="main"
                      label={JOIN_WORDS.joinInvite}
                      onPress={() => router.push(joinFlowPath(offer.token))}
                    />
                  }
                />
              ))}
            </Group>
          ) : null}
          {pasting ? (
            <OtherLinkForm autoFocus />
          ) : (
            <Button
              wide
              label={JOIN_WORDS.pasteLink}
              onPress={() => setPasting(true)}
            />
          )}
          {current ? (
            <Button
              wide
              label={JOIN_WORDS.open(current)}
              onPress={() => {
                endJoinFlow();
                router.replace(HOME_PATH);
              }}
            />
          ) : (
            <Button
              wide
              label={JOIN_WORDS.startChapter}
              onPress={() => {
                endJoinFlow();
                router.push(CREATE_CHAPTER_PATH);
              }}
            />
          )}
        </>
      }
    />
  );
}
