import { webLook } from "../look/web";
import type { NameCardLook } from "./name-card.look";
import {
  asDrawn,
  roleDot,
  type NameCardProps,
  type NameCardRole,
  type NameCardStatus,
} from "./name-card.model";

const uiClass = webLook<NameCardLook>("name-card");
/** Words beside a dot wrap inside the card. */
const SHRINKS_CLASS = "fr:shrink";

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
    <div className={uiClass("frame")}>
      <div className={uiClass("head")}>
        {face}
        <div
          className={uiClass("who", { beside: menu ? "menu" : "nothing" })}
        >
          <h2 className={uiClass("name", {}, "fr:max-w-full fr:break-words")}>
            {name}
          </h2>
          {line ? <p className={uiClass("line")}>{line}</p> : null}
          {status
            ? (around.status ?? asDrawn)(<Status status={status} />)
            : null}
        </div>
      </div>
      {bio ? (
        <p className={uiClass("bio", {}, "fr:whitespace-pre-line")}>{bio}</p>
      ) : null}
      {roles.length > 0 || more
        ? (around.roles ?? asDrawn)(
            <span className={uiClass("roles")}>
              {roles.map((role) => (
                <Role key={role.id} role={role} />
              ))}
              {more
                ? (around.more ?? asDrawn)(
                    <span className={uiClass("role", {}, "fr:justify-center")}>
                      <span className={uiClass("roleWord")}>{more}</span>
                    </span>,
                  )
                : null}
            </span>,
          )
        : null}
      {menu ? <div className={uiClass("menu")}>{menu}</div> : null}
    </div>
  );
}

function Status({ status: { word, tone, mark } }: { status: NameCardStatus }) {
  return (
    <span className={uiClass("status")}>
      <span aria-hidden="true" className={uiClass("tone", { tone })} />
      <span className={uiClass("statusWord", {}, SHRINKS_CLASS)}>{word}</span>
      {mark}
    </span>
  );
}

function Role({ role }: { role: NameCardRole }) {
  return (
    <span className={uiClass("role")}>
      <span
        aria-hidden="true"
        className={uiClass("roleDot")}
        style={roleDot(role.color)}
      />
      <span className={uiClass("roleWord", {}, SHRINKS_CLASS)}>
        {role.name}
      </span>
    </span>
  );
}
