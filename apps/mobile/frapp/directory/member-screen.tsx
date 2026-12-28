import { Pressable, StyleSheet, Text, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { messageRowDescription } from "@repo/chat-core/message-member";
import {
  DIRECTORY_WORDS as WORDS,
  useDirectory,
  useMemberDisplayNames,
  type Directory,
} from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import {
  memberCardPoints,
  memberContactCopy,
  memberHistoryAsked,
  useMemberBody,
  useMemberMessage,
  useMemberPage,
  useMemberPointsHistory,
  type MemberMenuIcon,
  type MemberPageMember,
  type MemberPlainActions,
} from "@repo/hooks/member-page";
import { memberCardStatus, nameCardColour } from "@repo/hooks/name-card";
import { useMemberByUserId } from "@repo/hooks/use-members";
import { usePointWords } from "@repo/hooks/use-point-words";
import { color, size, space, text } from "@repo/theme/phone";
import { NameCard } from "@repo/ui/phone/name-card";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { useChapterModules } from "../chat/chapter-modules";
import { TABS, channelPath, memberPointsPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import type { BarMain } from "@repo/ui/phone/bar-main";
import { Face } from "@repo/ui/phone/face";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import { PaneButtons } from "../ui/pane-buttons";
import { pressTag } from "@repo/ui/phone/press-name";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";
import { MemberAsks } from "./member-asks";
import { MemberBars } from "./member-bars";
import { MemberFacts, memberContacts } from "./member-facts";
import { MEMBER_SAY } from "./member-say";
import { copyText } from "@repo/ui/phone/copy";

/**
 * Another member (#9146), the one way to read them: who they are on a name
 * card, how to reach them, and what they share. Message is the bar's own
 * button, and everything else is behind "..." on the card (`MemberAsks`).
 * What it says is `@repo/hooks/member-page`'s, which web's card reads too.
 */
export function MemberScreen({ userId }: { userId: string }) {
  const modules = useChapterModules();
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  const router = useRouter();
  const open = useShellNav();
  const row = dir.rowFor(userId);
  const own = useMemberByUserId(userId).data;
  const messaging = useMemberMessage({
    userId,
    viewerId: dir.viewerId,
    name: row?.name ?? own?.display_name ?? "",
    openChannel: (channelId) => open(channelPath(channelId)),
    say: MEMBER_SAY,
  });
  const page = useMemberPage(userId, dir, MEMBER_MENU_ICONS, {
    tasksOn: modules.status === "ready" && modules.isEnabled("tasks"),
    say: MEMBER_SAY,
    plain: {
      message: messaging.state.kind === "ready" ? messaging.message : undefined,
      copy: contactCopy({ ...row?.member, ...own }),
    },
  });
  const { read, member } = page;
  // A link or a notification can name you: your own page is your Profile.
  if (userId === dir.viewerId) return <Redirect href={TABS.profile.path} />;
  const leave = () =>
    router.canGoBack() ? router.back() : router.replace(TABS.chapter.path);

  return (
    <>
      <Screen
        refreshable
        bar={{ main: member ? messageButton(messaging) : null }}
      >
        {member ? (
          <Member member={member} page={page} dir={dir} messaging={messaging} />
        ) : page.missing === "gone" ? (
          <EmptyLine line={WORDS.memberGone} />
        ) : page.missing === "failed" ? (
          <ErrorCard
            title={WORDS.memberFailed}
            error={read.error}
            onRetry={() => void read.refetch()}
            retrying={read.isFetching}
          />
        ) : (
          <MemberBars />
        )}
      </Screen>
      <MemberAsks page={page} userId={userId} dir={dir} onRemoved={leave} />
    </>
  );
}

type Messaging = ReturnType<typeof useMemberMessage>;

/** Message, where they can be messaged: never yourself or someone you blocked. */
function messageButton({ state, pending, message }: Messaging): BarMain | null {
  if (state.kind === "hidden") return null;
  return {
    label: WORDS.message,
    symbol: "message",
    pending: pending || state.kind === "checking",
    unmet:
      state.kind === "waitingForNetwork" ? messageRowDescription(state) : null,
    onPress: message,
  };
}

const MEMBER_MENU_ICONS = {
  role: "roles",
  adjust: "points",
  restore: "retry",
  ring: "phoneApp",
  edit: "edit",
  message: "message",
  copy: "copy",
  remove: "leave",
  // As a message's menu draws them (`message-menu.tsx`).
  timeOut: "timeOut",
  mute: "mute",
  block: "block",
} as const satisfies Record<MemberMenuIcon, SymbolName>;

/**
 * "..."'s Copy for a viewer with nothing rarer to do: the number the page
 * shows, else the email.
 */
function contactCopy(
  member: Parameters<typeof memberContactCopy>[0],
): MemberPlainActions["copy"] {
  const contact = memberContactCopy(member);
  if (!contact) return undefined;
  const { label, value, failed } = contact;
  return {
    label,
    track: "Copy contact",
    onSelect: () =>
      copyText(value, MEMBER_CONTACT_COPY.copied, "Copy contact", failed),
  };
}

function Member({
  member,
  page,
  dir,
  messaging,
}: {
  member: MemberPageMember;
  page: ReturnType<typeof useMemberPage<SymbolName>>;
  dir: Directory;
  messaging: Messaging;
}) {
  const words = usePointWords();
  const faces = useMemberDisplayNames();
  const open = useShellNav();
  const userId = member.user_id;
  const { status, line } = usePresenceOf(userId);
  const canSetRoles = dir.can.giveRole && page.givable.length > 0;
  const body = useMemberBody(
    member,
    dir,
    canSetRoles ? () => page.setAsking("role") : undefined,
  );
  const history = useMemberPointsHistory(
    userId,
    memberHistoryAsked(member, dir),
  );
  const points = memberCardPoints(body.points, history.shown);
  return (
    <View style={styles.page}>
      <View style={styles.card}>
        <NameCard
          color={nameCardColour(userId)}
          face={
            <Face
              size="card"
              name={page.name}
              src={faces.avatarFor(userId)}
              tint={faces.avatarTintFor(userId)}
            />
          }
          name={page.name}
          line={body.line}
          status={memberCardStatus({
            timedOut: page.timedOut,
            status,
            line,
            isAlumni: member.is_alumni,
          })}
          bio={body.bio}
          roles={body.roles}
          more={body.more?.label}
          around={{
            more: (chip) => (
              <Pressable
                {...pressTag("member-screen: more roles")}
                accessibilityRole="button"
                hitSlop={ROLES_REACH}
                onPress={body.more?.press}
              >
                {chip}
              </Pressable>
            ),
          }}
          menu={
            page.entries.length > 0 ? (
              <HeaderMenu
                surface="card"
                label={WORDS.memberActions(page.name)}
                entries={page.entries}
              />
            ) : null
          }
        />
      </View>
      {messaging.state.kind === "retry" ? (
        <Text style={styles.line}>
          {messageRowDescription(messaging.state)}
        </Text>
      ) : null}
      <PaneButtons buttons={memberContacts(body)} />
      <MemberFacts
        facts={body.facts}
        details={[...body.details, ...page.standing]}
        points={
          points && {
            label: WORDS.points(words),
            ...points,
            onOpen: history.shown
              ? () => open(memberPointsPath(userId))
              : undefined,
          }
        }
      />
    </View>
  );
}

/** The last chip answers a touch across 44. */
const ROLES_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  page: { gap: space[4] },
  card: { paddingHorizontal: size.screenInset },
  line: {
    ...text("meta"),
    paddingHorizontal: size.screenInset,
    color: color.textMuted,
  },
});
