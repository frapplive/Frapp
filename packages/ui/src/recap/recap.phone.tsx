import { Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { FoldLine } from "../fold-line/fold-line.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { LongPress, type MenuEntry } from "../menu/menu.phone";
import { SkeletonWords } from "../skeleton/skeleton.phone";
import { Symbol } from "../symbol/symbol.phone";
import { UnreadCount } from "../unread/unread.phone";
import { recapLook } from "./recap.look";
import {
  LOADING_LINES,
  linePicks,
  mentionsSaid,
  type RecapFootProps,
  type RecapLineProps,
  type RecapLoadingProps,
  type RecapProps,
} from "./recap.model";

const ui = phoneLook(recapLook);
const NO_MENU: readonly MenuEntry[] = [];

/** What happened while they were away, over what is there now. */
export function Recap({ small, title, since, close, children }: RecapProps) {
  const size = small ? "small" : undefined;
  return (
    <View {...ui("card")}>
      <View {...ui("head", { size })}>
        <View {...ui("named", { size })}>
          <Text {...ui("title", { size })} accessibilityRole="header">
            {title}
          </Text>
          <Text {...ui("quiet", { size })}>{since}</Text>
        </View>
        <IconButton
          symbol="close"
          size="small"
          label={close.label}
          onPress={close.onPress}
        />
      </View>
      {children}
    </View>
  );
}

/** One thing that happened. A press opens it, and a long press its menu. */
export function RecapLine({
  symbol,
  says,
  from,
  channel,
  track,
  menu = NO_MENU,
  onPress,
  ...props
}: RecapLineProps<MenuEntry>) {
  const { size, ink, says: named } = linePicks({ ...props, channel });
  const line = ui("line", { size });
  const mark = ui("symbol", { size, ink });
  const role = size ? "label" : "body";
  return (
    <LongPress
      track={track}
      label={[says, mentionsSaid(channel), from].filter(Boolean).join(", ")}
      entries={menu}
      onPress={onPress}
      style={line.style}
    >
      <View {...mark}>
        <Symbol name={symbol} size="small" tint={colorsOf(mark).color} />
      </View>
      <View {...ui("words")}>
        <Text
          {...ui("says", { size, says: named })}
          numberOfLines={channel ? 1 : undefined}
        >
          {emojiText(says, role)}
        </Text>
        {from ? (
          <Text {...ui("quiet", { size })} numberOfLines={1}>
            {emojiText(from, size ? "small" : "meta")}
          </Text>
        ) : null}
      </View>
      {channel?.mentions ? (
        <View {...ui("count")}>
          <UnreadCount count={channel.mentions} />
        </View>
      ) : null}
    </LongPress>
  );
}

/** What shows the rest of the lines, and who wrote them. */
export function RecapFoot({ small, more, whose }: RecapFootProps) {
  const size = small ? "small" : undefined;
  return (
    <View {...ui("foot", { size })}>
      <View {...ui("more")}>
        {more ? <FoldLine {...more} small={small} /> : null}
      </View>
      <Text {...ui("whose")}>{whose}</Text>
    </View>
  );
}

/**
 * The card's lines at the size they will take, so nothing under it moves when
 * they land. Not the kit's `Skeleton`: that holds the screen as not ready, and
 * what is under the card is there to use the whole time.
 */
export function RecapLoading({ small, label }: RecapLoadingProps) {
  const size = small ? "small" : undefined;
  const role = small ? "label" : "body";
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      {LOADING_LINES.map((at) => (
        <View key={at} {...ui("line", { size })}>
          <View {...ui("symbol", { size })}>
            <View {...ui("mark")} />
          </View>
          <View {...ui("words")}>
            <SkeletonWords size={role} width="full" />
            <SkeletonWords size={role} width="medium" />
            <View {...ui("blank", { size })} />
          </View>
        </View>
      ))}
    </View>
  );
}
