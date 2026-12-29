import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  countsLookUnread,
  sidebarUnreadCounts,
  unreadAnnouncement,
  useAllUnread,
  useMemberDisplayNames,
  useSidebarPreferences,
  useViewerUserId,
} from "@repo/hooks";
import {
  useConversationFace,
  type ConversationFace,
} from "@repo/hooks/conversation-face";
import { firstNameOf, isOneToOne, MESSAGES_PAGE_WORDS } from "@repo/validation";
import { useGuardedBySwipe } from "@repo/ui/phone/swipe-claim";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";
import { type MenuEntry, useThingMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { SkeletonFace } from "@repo/ui/phone/skeleton";
import { UnreadDot } from "@repo/ui/phone/unread";
import {
  type ListedConversation,
  useConversationMenus,
  useListedConversations,
} from "./messages-list";

/** How many are a thumb's reach away; the rest are in Messages. */
const MOST = 12;

/**
 * The people atop Chat (#9142), as iMessage pins them: the member's direct
 * conversations in Messages' own order, each a face and a first name. The
 * first with something new says it in a bubble, and the others wear a dot. A
 * press opens the conversation, and a hold its own menu. With none, nothing.
 * While the channels under it show Unread only, so does it.
 */
export function PeopleStrip({
  onOpen,
}: {
  onOpen: (channelId: string) => void;
}) {
  const { ordered, titleOf, previewOf, query } = useListedConversations();
  const facesOf = useFaces();
  const unread = useAllUnread();
  const counts = sidebarUnreadCounts({
    data: unread.data,
    isError: unread.isError,
  });
  const newIn = (channelId: string) => {
    const each = counts?.get(channelId);
    return each && countsLookUnread(true, each, false) ? each : null;
  };
  const menus = useConversationMenus({
    onOpen,
    titleOf,
    isUnread: (channelId) => newIn(channelId) !== null,
  });
  const { unreadOnly } = useSidebarPreferences().filters;
  const shown = ordered
    .filter(({ id }) => !unreadOnly || !counts || newIn(id) !== null)
    .slice(0, MOST);
  if (query.data === undefined || shown.length === 0) return null;
  const speaks = shown.find((channel) => newIn(channel.id))?.id;
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="list"
        accessibilityLabel={MESSAGES_PAGE_WORDS.title}
        contentContainerStyle={styles.strip}
      >
        {shown.map((channel) => {
          const fresh = newIn(channel.id);
          return (
            <Person
              key={channel.id}
              title={titleOf(channel)}
              direct={isOneToOne(channel)}
              faces={facesOf(channel)}
              bubble={channel.id === speaks ? previewOf(channel) : null}
              unread={fresh && unreadAnnouncement(fresh, true)}
              menu={menus.entriesFor(channel)}
              onOpen={() => onOpen(channel.id)}
            />
          );
        })}
      </ScrollView>
      {menus.node}
    </View>
  );
}

type NamedFace = ConversationFace & { name: string | null };

/** Whose faces one wears: the other person's, or a group's first two. */
function useFaces(): (channel: ListedConversation) => readonly NamedFace[] {
  const viewerId = useViewerUserId();
  const names = useMemberDisplayNames();
  const faceOf = useConversationFace();
  return (channel) => {
    const one = faceOf(channel);
    // Named by the conversation, which is named for them.
    if (one) return [{ ...one, name: null }];
    if (isOneToOne(channel)) return [];
    return (channel.member_ids ?? [])
      .filter((id) => id !== viewerId)
      .slice(0, 2)
      .map((id) => ({
        name: names.nameFor(id) ?? null,
        src: names.avatarFor(id),
        tint: names.avatarTintFor(id),
      }));
  };
}

function Person({
  title,
  direct,
  faces,
  bubble,
  unread,
  menu,
  onOpen,
}: {
  title: string;
  direct: boolean;
  faces: readonly NamedFace[];
  /** The new line itself, over the face. */
  bubble: string | null;
  /** What is new in it, in words, `null` when nothing is. */
  unread: string | null;
  menu: readonly MenuEntry[];
  onOpen: () => void;
}) {
  const open = useGuardedBySwipe(onOpen) ?? undefined;
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: title, box });
  const draw = ({ name, ...face }: NamedFace, faceSize: "medium" | "strip") => (
    <Face name={name ?? title} {...face} size={faceSize} />
  );
  return (
    <>
      <Pressable
        ref={box}
        {...pressTag("Person atop Chat")}
        accessibilityRole="button"
        accessibilityLabel={[title, faces[0]?.chapter?.name, unread, bubble]
          .filter(Boolean)
          .join(", ")}
        {...thing.actions}
        onPress={open}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          styles.person,
          (pressed || thing.isOpen) && styles.pressed,
        ]}
      >
        <View
          style={styles.faces}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {faces.length > 1 ? (
            <>
              <View style={styles.back}>{draw(faces[0]!, "medium")}</View>
              <View style={styles.front}>{draw(faces[1]!, "medium")}</View>
            </>
          ) : faces[0] ? (
            draw(faces[0], "strip")
          ) : (
            <Face name={title} size="strip" />
          )}
          {bubble ? (
            <View style={styles.bubble}>
              <Text numberOfLines={1} style={styles.said}>
                {emojiText(bubble, "small")}
              </Text>
            </View>
          ) : unread ? (
            <View style={styles.dot}>
              <UnreadDot />
            </View>
          ) : null}
        </View>
        <Text
          numberOfLines={1}
          style={[styles.name, unread ? styles.nameUnread : null]}
        >
          {emojiText(direct ? (firstNameOf(title) ?? title) : title, "small")}
        </Text>
      </Pressable>
      {thing.node}
    </>
  );
}

/** The strip's place while the conversations are on their way. */
export function PeopleStripComing() {
  return (
    <View style={[styles.strip, styles.coming]}>
      {[0, 1, 2, 3].map((at) => (
        <SkeletonFace key={at} size="strip" />
      ))}
    </View>
  );
}

/** Room for a bubble over the first face, held whether or not one is there. */
const BUBBLE_ROOM = space[3.5];

/** As far as a bubble runs: over the next person's top, never their face. */
const BUBBLE_MOST = size.stripPerson * 2;

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    gap: space[3],
    paddingTop: BUBBLE_ROOM,
    paddingBottom: space[3],
    paddingHorizontal: size.screenInset,
  },
  coming: { overflow: "hidden" },
  person: { width: size.stripPerson, alignItems: "center", gap: space[1.5] },
  pressed: { opacity: opacity.pressed },
  faces: { width: size.faceStrip, height: size.faceStrip },
  back: { position: "absolute", top: 0, left: 0 },
  front: {
    position: "absolute",
    right: 0,
    bottom: 0,
    borderWidth: space[0.5],
    borderRadius: radius.full,
    borderColor: color.ground,
  },
  bubble: {
    position: "absolute",
    top: -BUBBLE_ROOM,
    left: -space[2],
    maxWidth: BUBBLE_MOST,
    paddingHorizontal: space[2],
    paddingVertical: space[0.5],
    borderRadius: radius.control,
    backgroundColor: color.raised,
  },
  said: { ...text("small", "medium"), color: color.text },
  // Cut out of the ground, as a badge is out of its face.
  dot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    padding: space[0.5],
    borderRadius: radius.full,
    backgroundColor: color.ground,
  },
  name: { ...text("small"), color: color.textMuted, maxWidth: "100%" },
  nameUnread: { ...text("small", "semibold"), color: color.text },
});
