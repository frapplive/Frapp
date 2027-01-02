import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { syncLockedChannels, type ChatDensity } from "@repo/chat-core/density";
import { useAllChannels } from "@repo/hooks";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useWaitingBackground } from "@repo/hooks/kept-chat-backgrounds";
import { useChatDensity } from "@/lib/chat/chat-density";
import { KeyboardPanelPlace } from "@/lib/keyboard-panel";
import { CHANNEL_LIST_WORDS, CHANNEL_VIEW_WORDS } from "@repo/validation";
import { color, space } from "@repo/theme/phone";
import {
  BlurTarget,
  EdgeBlur,
  GlassBackdrop,
  useBlurTarget,
} from "@repo/ui/phone/glass";
import { useWayBack } from "@repo/ui/phone/bar-host";
import {
  BACK_LINE,
  BACK_TOP,
  BackRow,
  type WayBack,
  WayBackPlace,
} from "@repo/ui/phone/way-back";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { ChatBackground } from "@repo/ui/phone/chat-background";
import { ConversationSkeleton } from "@repo/ui/phone/conversation-skeleton";
import { OnBackground } from "@repo/ui/phone/message-words";
import { Wash } from "@repo/ui/phone/wash";

/*
 * What the phone's chat screens share (#6851, #6979): the open channel's row
 * from the channel list, and a conversation's frame. Kept apart from the
 * channel screen so a screen pushed over it (Members) reads the channel
 * without pulling in its realtime and outbox.
 */

/** What the phone's chat screens read of a channel from the channel list. */
export type ScreenChannel = {
  id: string;
  name: string;
  type: string;
  /** What a channel's details say of it (#7038), as web's `ChatChannel`. */
  description?: string | null;
  category_id?: string | null;
  /** The photo album it keeps, `null` for none (#6438). */
  photo_album_id?: string | null;
  created_by?: string | null;
  created_at?: string;
  /** Who may read it and post in it; `null` is everyone. */
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
  can_post?: boolean;
  /** What an officer changes from its details (#7833). */
  is_default?: boolean;
  activity_excluded?: boolean;
  default_notification_level?: "all" | "mentions" | "off" | null;
  is_read_only?: boolean;
  is_audit_log?: boolean;
  archived_at?: string | null;
  /**
   * Its own chat background key (#3973), null when it follows the
   * chapter's default: drawn while it loads (`useConversationBackground`).
   */
  background?: string | null;
  /** Always formal (#3787): everyone sees it in Cozy. */
  display_locked?: boolean | null;
  /** A direct conversation's people, which name it. */
  member_ids?: string[] | null;
  /** A direct conversation the member hid from Messages. */
  hidden?: boolean;
  /** Between chapters: the member may remove anyone's message there. */
  can_remove?: boolean;
};

/**
 * The open channel's row in the channel list, which says what the member may
 * do there, and the list's read, for its loading and failed states. Copies
 * which channels are Always formal into the shared store, for the density
 * every row reads (`resolveChannelDensity`), as today's chat does from its
 * own list.
 */
export function useScreenChannel(channelId: string) {
  const channels = useAllChannels();
  const channel = useMemo(
    () =>
      ((channels.data ?? []) as ScreenChannel[]).find(
        (entry) => entry.id === channelId,
      ) ?? null,
    [channels.data, channelId],
  );
  useEffect(() => {
    if (channels.data) syncLockedChannels(channels.data as ScreenChannel[]);
  }, [channels.data]);
  return { channel, channels };
}

/**
 * Where the channel would be: the list loading, failing, or without it.
 *
 * A list that lacks the channel may only be older than it (a conversation
 * New message just started, #6989; a channel the member was just added to),
 * so it is read again before anything is called gone, and until that read
 * answers, or while it waits for a connection, this waits.
 */
export function ChannelMissing({
  channels,
  channelId,
}: {
  channels: ReturnType<typeof useAllChannels>;
  /**
   * The conversation being waited for, on a screen that draws its
   * background (#8037): what it resolved to last time on this phone, then
   * its own read (`useWaitingBackground`), never the chapter's default,
   * which a direct conversation would flash.
   */
  channelId?: string;
}) {
  // Drawn only while the list lacks the channel, so it never holds it here.
  const gone = useGoneAfterRecheck(channelId ?? "", channels, () => false);
  if (channels.isError) {
    return (
      <InRoom>
        <ErrorCard
          title={CHANNEL_LIST_WORDS.failed}
          error={channels.error}
          retrying={channels.isFetching}
          onRetry={() => void channels.refetch()}
        />
      </InRoom>
    );
  }
  return gone ? (
    <InRoom>
      <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />
    </InRoom>
  ) : (
    <WaitingOn channelId={channelId} />
  );
}

/**
 * How much of a conversation its floating chrome covers (#7834): its name
 * over the top, and the composer over its foot. The messages
 * scroll under both, so the list pads its ends by these and anything that
 * doesn't scroll (a loading, empty or failed state) sits inside them.
 */
export type ConversationRoom = { top: number; bottom: number };

const RoomContext = createContext<ConversationRoom>({ top: 0, bottom: 0 });

/**
 * How tall the part of the foot is that floats over the messages rather than
 * standing on the composer's room: the composer's `@` and `+` list (#8369).
 * It sits in the foot's flow, so it is inside the foot's bounds and scrolls
 * on Android, but the messages keep the room the box leaves: a list's rows
 * coming and going never move them.
 */
const FloatContext = createContext<(height: number) => void>(() => {});

/** Tells the conversation how tall the foot's floating part is (0 once it closes). */
export function useFootFloat(): (height: number) => void {
  return useContext(FloatContext);
}

/** The room the conversation's chrome takes (`ConversationRoom`). */
export function useConversationRoom(): ConversationRoom {
  return useContext(RoomContext);
}

/**
 * How tall the last header was, alone and with a line under its name: the next
 * conversation starts at that height, so nothing in it moves once its own is
 * measured.
 */
const lastHeader: { alone: number | null; lined: number | null } = {
  alone: null,
  lined: null,
};

/** Between the header and the messages. */
const HEADER_BELOW = space[2];
/**
 * How far under the header its blur is gone (`EdgeBlur`): across the gap
 * under it and a little into the messages' room, where it is faint, so the
 * first message at rest reads clear.
 */
const BLUR_BELOW = space[4];
/** How much of the foot, from its top, its blur thins over (`EdgeBlur`). */
const FOOT_THINS = space[8];

/**
 * A conversation's screen: the ground and the wash, the conversation filling
 * all of it, and its header floating over the top (#7834), so the messages
 * scroll under it, blurred under the header and the clock (`EdgeBlur`). Not
 * `Screen`, whose content is one scroll view: a conversation is its own
 * inverted list with the composer at its foot (`ConversationStage`). The
 * composer is the bar (`DropFoot`), so the shared one waits below the edge.
 * The way back is before the header's name. The composer's photo library is
 * drawn over all of it (`KeyboardPanelPlace`), since it can be pulled up over
 * the header.
 *
 * It is also where Android's glass gets something to blur, as `Screen`
 * gives it: with `ANDROID_GLASS_BLURS` on, the conversation is the blur's
 * target.
 */
export function ConversationFrame({
  header,
  backTo,
  elsewhere,
  lined = false,
  behind = <Wash />,
  children,
}: {
  /** Its name (`TopName`); a page whose title is in its content has none. */
  header?: ReactNode;
  /** Where Back goes, when the page knows: "Channels". */
  backTo?: string;
  /** What is new where Back goes, beside it: the other chats. */
  elsewhere?: WayBack["count"];
  /** Its name has a line under it from the start. */
  lined?: boolean;
  /** The light the page is in: the wash, but for Frapp Intelligence's own. */
  behind?: ReactNode;
  children: ReactNode;
}) {
  const wayBack = useWayBack({ backTo });
  const insets = useSafeAreaInsets();
  const target = useBlurTarget();
  const kind = lined ? "lined" : "alone";
  // The header's height is measured; until it is, the last one's like it, or a
  // one-line header's.
  const [headerHeight, setHeaderHeight] = useState(() => lastHeader[kind]);
  const top = (headerHeight ?? insets.top + BACK_LINE) + HEADER_BELOW;
  const room = useMemo(() => ({ top, bottom: 0 }), [top]);
  return (
    <GlassBackdrop value={target.backdrop}>
      <View style={styles.screen}>
        <KeyboardPanelPlace>
          <WayBackPlace back={wayBack && { ...wayBack, count: elsewhere }}>
            {() => (
              <>
                {/* The blur under the clock and the header: over the conversation,
            under the header, and outside the blur's target on Android. A
            screen reader skips it. */}
                <EdgeBlur height={top - HEADER_BELOW + BLUR_BELOW} />
                {/* First for a screen reader, so it starts on the title; drawn over
            the conversation and the blur by its order. */}
                <View
                  pointerEvents="box-none"
                  style={[styles.head, { paddingTop: insets.top + BACK_TOP }]}
                  onLayout={(event: LayoutChangeEvent) => {
                    const height = Math.ceil(event.nativeEvent.layout.height);
                    lastHeader[kind] = height;
                    setHeaderHeight(height);
                  }}
                  testID="conversation-header"
                >
                  {header ?? <BackRow />}
                </View>
                {/* Glass in the conversation can't blur the target it sits in:
            the composer gets its own (`ConversationStage`). */}
                <BlurTarget
                  blurs={target.blurs}
                  onTarget={target.onTarget}
                  style={styles.fill}
                >
                  <RoomContext.Provider value={room}>
                    {behind}
                    {children}
                  </RoomContext.Provider>
                </BlurTarget>
              </>
            )}
          </WayBackPlace>
        </KeyboardPanelPlace>
      </View>
    </GlassBackdrop>
  );
}

/**
 * A conversation under its chrome (#7834): what scrolls fills the whole
 * area, and the `foot` (the composer, or the line in the composer's place)
 * floats over its bottom edge. The foot is measured, and
 * its height is the room the list keeps at its foot (`useConversationRoom`),
 * so the newest message rests just over the composer and older ones pass
 * under its glass, blurred under the whole foot as they are under the
 * header (`EdgeBlur` mirrored, #8185). `backdrop` (a chat background) fills
 * the whole area, behind the messages wherever they are.
 */
export function ConversationStage({
  backdrop,
  foot,
  children,
}: {
  backdrop?: ReactNode;
  foot: ReactNode;
  children: ReactNode;
}) {
  const above = useConversationRoom();
  const [footHeight, setFootHeight] = useState(0);
  const [floatHeight, setFloatHeight] = useState(0);
  const target = useBlurTarget();
  const room = useMemo(
    () => ({ top: above.top, bottom: Math.max(0, footHeight - floatHeight) }),
    [above.top, footHeight, floatHeight],
  );
  return (
    <View style={styles.fill}>
      <RoomContext.Provider value={room}>
        {/* The messages are the composer's blur target on Android; the
            composer sits outside it, as a blur must. */}
        <BlurTarget
          blurs={target.blurs}
          onTarget={target.onTarget}
          style={styles.fill}
        >
          {backdrop}
          {children}
        </BlurTarget>
        <GlassBackdrop value={target.backdrop}>
          {/* The blur under the foot, the header's mirrored (#8185; Paul,
              2026-12-17): from the screen's bottom (behind the keyboard
              too, while it is up) full to just under the box's top, then
              thinning and gone by the foot's top, where the newest message
              rests, so nothing reads sharp around or under the composer and
              that message reads clear. Over the messages, outside their
              blur target, under the foot. */}
          {room.bottom > 0 ? (
            <EdgeBlur side="bottom" height={room.bottom} thins={FOOT_THINS} />
          ) : null}
          <View
            pointerEvents="box-none"
            style={styles.foot}
            onLayout={(event: LayoutChangeEvent) =>
              setFootHeight(Math.ceil(event.nativeEvent.layout.height))
            }
            testID="conversation-foot"
          >
            <FloatContext.Provider value={setFloatHeight}>
              {foot}
            </FloatContext.Provider>
          </View>
        </GlassBackdrop>
      </RoomContext.Provider>
    </View>
  );
}

/**
 * The conversation's room, for a scroll view drawn by a screen that renders
 * its own `ConversationFrame` and so can't read the room itself (a thread).
 */
export function WithConversationRoom({
  children,
}: {
  children: (room: ConversationRoom) => ReactNode;
}) {
  return <>{children(useConversationRoom())}</>;
}

/**
 * What doesn't scroll in a conversation (a loading, empty or failed state,
 * the New message form), kept inside the room its chrome leaves.
 */
export function InRoom({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const room = useConversationRoom();
  return (
    <View
      style={[
        styles.fill,
        { paddingTop: room.top, paddingBottom: room.bottom },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** `Waiting` over the background the conversation will draw, when known. */
function WaitingOn({ channelId }: { channelId?: string }) {
  const background = useWaitingBackground(channelId ?? null);
  const density = useChatDensity(channelId);
  return (
    <View style={styles.fill}>
      <ChatBackground background={background} />
      <OnBackground.Provider value={background !== null}>
        <Waiting density={density} />
      </OnBackground.Provider>
    </View>
  );
}

/**
 * A conversation while it loads: the message area, filled from the bottom,
 * in the density they will have.
 */
export function Waiting({ density }: { density?: ChatDensity } = {}) {
  return (
    <InRoom>
      <ConversationSkeleton density={density} />
    </InRoom>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  head: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 1 },
  // Over the blur under it (`EdgeBlur` draws at zIndex 1), as the header is.
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 1 },
});
