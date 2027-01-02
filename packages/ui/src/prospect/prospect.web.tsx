import { asDrawn } from "../look/slot";
import { webLook } from "../look/web";
import { Rating } from "../rating/rating.web";
import type { ProspectLook } from "./prospect.look";
import {
  openedProspectPicks,
  prospectCardPicks,
  stepsOf,
  type OpenedProspectProps,
  type ProspectCardProps,
  type ProspectFaceProps,
  type StageDotProps,
} from "./prospect.model";

const uiClass = webLook<ProspectLook>("prospect");

/** Theirs, round, in their stage's color: a row's. */
export function ProspectFace({ initials, color, small }: ProspectFaceProps) {
  const size = small ? "small" : undefined;
  return (
    <span aria-hidden="true" className={uiClass("face", { color, size })}>
      <span className={uiClass("faceWords", { size })}>{initials}</span>
    </span>
  );
}

/** A stage, before its name. */
export function StageDot({ color }: StageDotProps) {
  return <span aria-hidden="true" className={uiClass("dot", { color })} />;
}

/** Somebody who waits on you. What a press does is the caller's, around it. */
export function ProspectCard(props: ProspectCardProps) {
  const { initials, name, line, end } = props;
  const { color, size, line: late } = prospectCardPicks(props);
  return (
    <span className={uiClass("frame", { size })}>
      <span aria-hidden="true" className={uiClass("stub", { color, size })}>
        <span className={uiClass("initials", { size })}>{initials}</span>
      </span>
      <span className={uiClass("body", { color, size })}>
        <span className={uiClass("words")}>
          <span className={uiClass("name", { size })}>{name}</span>
          {line ? (
            <span className={uiClass("line", { size, line: late })}>
              {line}
            </span>
          ) : null}
        </span>
        {end ? <span className={uiClass("end")}>{end}</span> : null}
      </span>
    </span>
  );
}

/** In a narrow pane the end gives its room, and its size, to a long name. */
const FOLD = {
  side: "fr:@max-property-fold:w-ticket-stub-small",
  title: "fr:max-w-full fr:break-words fr:@max-property-fold:text-title",
} as const;

/** Who they are and how far they have come, over everything else on their page. */
export function OpenedProspect({
  initials,
  name,
  by,
  rating,
  track,
  stands,
  ...props
}: OpenedProspectProps) {
  const { color, cut, size, corner } = openedProspectPicks(props);
  return (
    <div className={uiClass("sheet", {}, "fr:@container")}>
      <div
        aria-hidden="true"
        className={uiClass("side", { color, size }, FOLD.side)}
        style={cut ? { backgroundColor: cut.stub } : undefined}
      >
        <span className={uiClass("sideWords", { size })}>{initials}</span>
      </div>
      <div
        className={uiClass("main", { color })}
        style={cut ? { backgroundImage: cut.light } : undefined}
      >
        <div className={uiClass("head", { corner })}>
          <h2 className={uiClass("title", {}, FOLD.title)}>{name}</h2>
          {by ? <p className={uiClass("by")}>{by}</p> : null}
        </div>
        {rating ? <Rating {...rating} on="card" /> : null}
        {track
          ? (track.around ?? asDrawn)(
              <span className={uiClass("track")}>
                <span aria-hidden="true" className={uiClass("steps")}>
                  {stepsOf(track).map((come, step) => (
                    <span
                      key={step}
                      className={uiClass("step", {
                        color,
                        step: come ? undefined : "ahead",
                      })}
                    />
                  ))}
                </span>
                <span className={uiClass("stages")}>
                  <span className={uiClass("stageNow")}>
                    <span className={uiClass("stage")}>{track.stage}</span>
                    {track.mark}
                  </span>
                  {track.next ? (
                    <span className={uiClass("next")}>{track.next}</span>
                  ) : null}
                </span>
              </span>,
            )
          : null}
        {stands ? <p className={uiClass("stands")}>{stands}</p> : null}
      </div>
      {props.menu ? <div className={uiClass("menu")}>{props.menu}</div> : null}
    </div>
  );
}
