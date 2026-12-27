import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { ScanCode } from "../scan-code/scan-code.phone";
import { codeCardLook } from "./code-card.look";
import type { CodeCardProps } from "./code-card.model";

const ui = phoneLook(codeCardLook);

/** A sign-up form's code, held up at a table. */
export function CodeCard({
  title,
  code,
  aroundCode = asDrawn,
  link,
  above,
  copy,
  actions,
}: CodeCardProps) {
  return (
    <View {...ui("frame")}>
      {above}
      <Text {...ui("title")}>{title}</Text>
      {aroundCode(<ScanCode {...code} />)}
      <View {...ui("link")}>
        <Text {...ui("address")} selectable>
          {link}
        </Text>
        {copy}
      </View>
      {actions ? <View {...ui("actions")}>{actions}</View> : null}
    </View>
  );
}
