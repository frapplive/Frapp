import { webLook } from "../look/web";
import { asDrawn } from "../look/slot";
import type { NameCardLook } from "./name-card.look";
import type { NameCardProps, NameCardStatus } from "./name-card.model";
import { PaperChip } from "../paper-chip/paper-chip.web";

const uiClass = webLook<NameCardLook>("name-card");
/** Words beside a dot wrap inside the card. */
const SHRINKS_CLASS = "fr:shrink";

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
    <div className={uiClass("frame", { color })}>
      <div className={uiClass("head")}>
        {face}
        <div className={uiClass("who", { beside: menu ? "menu" : "nothing" })}>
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
