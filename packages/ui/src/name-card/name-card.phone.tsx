import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { nameCardLook } from "./name-card.look";
import {
  asDrawn,
  roleDot,
  type NameCardProps,
  type NameCardRole,
  type NameCardStatus,
} from "./name-card.model";

const ui = phoneLook(nameCardLook);

/** Who someone is, on paper. What a press does is the caller's. */
export function NameCard({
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
    <View {...ui("frame")}>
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
                <Role key={role.id} role={role} />
              ))}
              {more
                ? (around.more ?? asDrawn)(
                    <View {...ui("role")}>
                      <Text {...ui("roleWord")}>{more}</Text>
                    </View>,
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

function Role({ role }: { role: NameCardRole }) {
  const dot = ui("roleDot");
  return (
    <View {...ui("role")}>
      <View {...dot} style={[dot.style, roleDot(role.color)]} />
      <Text {...ui("roleWord")} style={[ui("roleWord").style, SHRINKS]}>
        {role.name}
      </Text>
    </View>
  );
}

/** Words beside a dot wrap inside the card, where a view's own never shrink. */
const SHRINKS = { flexShrink: 1 } as const;
