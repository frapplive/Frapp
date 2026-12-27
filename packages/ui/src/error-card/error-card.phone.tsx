import { useErrorCardRecord } from "@repo/hooks/error-card-record";
import { color, size } from "@repo/theme/phone";
import { Text, View } from "react-native";
import { Button } from "../button/button.phone";
import { useOwnInset } from "../edge/edge.phone";
import { phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { errorCardLook } from "./error-card.look";
import {
  type ErrorCardProps,
  errorSays,
  RETRY_TRACK,
} from "./error-card.model";

const ui = phoneLook(errorCardLook);

/**
 * The error card: in plain words what happened and what to do, with one quiet
 * button to try again; never a status code or a server's message. A part of a
 * screen that failed to load draws this where it would have been, so it never
 * reads as empty or zero.
 */
export function ErrorCard(props: ErrorCardProps) {
  useErrorCardRecord(props.error);
  const { title, line, retry, onRetry } = errorSays(props);
  const marginHorizontal = useOwnInset(size.screenInset);
  const frame = ui("frame");
  return (
    <View
      {...frame}
      style={[frame.style, { marginHorizontal }]}
      accessibilityRole="alert"
    >
      <Symbol name="problem" tint={color.bad} />
      <View {...ui("words")}>
        <Text {...ui("title")}>{title}</Text>
        {line ? <Text {...ui("line")}>{line}</Text> : null}
      </View>
      {onRetry ? (
        <Button
          size="small"
          label={retry}
          track={RETRY_TRACK}
          pending={props.retrying}
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}
