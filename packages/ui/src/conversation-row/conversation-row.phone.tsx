import { useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { phoneLook } from "../look/phone";
import { type MenuEntry, useThingMenu } from "../menu/menu.phone";
import { pressTag } from "../press-name/press-name.phone";
import { ReadMark } from "../read-mark/read-mark.phone";
import { UnreadDot } from "../unread/unread.phone";
import { conversationRowLook } from "./conversation-row.look";
import {
  CONVERSATION_ROW_TRACK,
  type ConversationRowProps,
  conversationSpoken,
} from "./conversation-row.model";

const ui = phoneLook(conversationRowLook);
const by = "touch";
const at = (pressed: boolean) =>
  ui("frame", { by, press: pressed ? "fill" : undefined });

/** A direct conversation in the list of them. */
export function ConversationRow({
  menu,
  onPress,
  ...said
}: ConversationRowProps<string | number> & {
  /** What a hold opens. */
  menu?: readonly MenuEntry[];
  onPress: () => void;
}) {
  const { title, face, line, status, unread } = said;
  const { track = CONVERSATION_ROW_TRACK } = said;
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: title, box });
  const is = unread ? "unread" : undefined;
  return (
    <>
      <Pressable
        {...pressTag(track)}
        ref={box}
        testID={at(false).testID}
        accessibilityRole="button"
        accessibilityLabel={conversationSpoken(said)}
        {...thing.actions}
        onPress={onPress}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => at(pressed || thing.isOpen).style}
      >
        <Face name={title} {...face} size="medium" />
        <View {...ui("main", { by })}>
          <Text {...ui("title", { by, is })} numberOfLines={1}>
            {emojiText(title, "bodyLarge")}
          </Text>
          {line === null ? null : (
            <View {...ui("line")}>
              {status ? <ReadMark status={status} /> : null}
              <Text {...ui("last", { is })} numberOfLines={1}>
                {emojiText(line, "meta")}
              </Text>
            </View>
          )}
        </View>
        {unread ? <UnreadDot /> : null}
      </Pressable>
      {thing.node}
    </>
  );
}
