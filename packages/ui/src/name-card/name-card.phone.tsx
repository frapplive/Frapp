import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { asDrawn } from "../look/slot";
import { nameCardLook } from "./name-card.look";
import type { NameCardProps, NameCardStatus } from "./name-card.model";
import { PaperChip } from "../paper-chip/paper-chip.phone";

const ui = phoneLook(nameCardLook);

/** Who someone is, in their own color. What a press does is the caller's. */
export function NameCard({
  color,
  face,
  name,
  line,
  status,
  bio,
  roles = [],
  more,
  menu,
  around = {},
}: NameCardProps) {
  return (
    <View {...ui("frame", { color })}>
      <View {...ui("head")}>
        {face}
        <View {...ui("who", { beside: menu ? "menu" : "nothing" })}>
          <Text {...ui("name")} accessibilityRole="header">
            {name}
          </Text>
          {line ? <Text {...ui("line")}>{line}</Text> : null}
          {status
            ? (around.status ?? asDrawn)(<Status status={status} />)
            : null}
        </View>
      </View>
      {bio ? <Text {...ui("bio")}>{bio}</Text> : null}
      {roles.length > 0 || more
        ? (around.roles ?? asDrawn)(
            <View {...ui("roles")}>
              {roles.map((role) => (
                <PaperChip
                  key={role.id}
                  size="small"
                  word={role.name}
                  roleColor={role.color}
                />
              ))}
              {more
                ? (around.more ?? asDrawn)(
                    <PaperChip size="small" word={more} />,
                  )
                : null}
            </View>,
          )
        : null}
      {menu ? <View {...ui("menu")}>{menu}</View> : null}
    </View>
  );
}

function Status({ status: { word, tone, mark } }: { status: NameCardStatus }) {
  return (
    <View {...ui("status")}>
      <View {...ui("tone", { tone })} />
      <Text {...ui("statusWord")} style={[ui("statusWord").style, SHRINKS]}>
        {word}
      </Text>
      {mark}
    </View>
  );
}

/** Words beside a dot wrap inside the card, where a view's own never shrink. */
const SHRINKS = { flexShrink: 1 } as const;
