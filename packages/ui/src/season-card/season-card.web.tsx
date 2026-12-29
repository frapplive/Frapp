import { wide } from "../look/share";
import { webLook } from "../look/web";
import type { SeasonCardLook } from "./season-card.look";
import {
  BLANK,
  SEASON_COMING,
  seasonCardDrawn,
  type SeasonCardProps,
  type SeasonDrawn,
} from "./season-card.model";

const uiClass = webLook<SeasonCardLook>("season-card");

/** A season's numbers and where today is in it. Its name is on top, or at the left where there is room. */
export const SeasonCard = (props: SeasonCardProps) => (
  <Card {...seasonCardDrawn(props)} />
);

/** The card while its season loads, for inside a `Skeleton`. */
export const SeasonCardComing = () => (
  <div aria-hidden="true">
    <Card {...SEASON_COMING} />
  </div>
);

function Card({ term, stats, line, opened, standing }: SeasonDrawn) {
  return (
    <section
      aria-label={term}
      className={uiClass("frame", {}, "fr:@container/season")}
    >
      <div className={uiClass("cut", {}, "fr:@season-wide/season:flex-row")}>
        <div
          className={uiClass(
            "end",
            {},
            // As wide as its longest word, which is never cut in two.
            "fr:@season-wide/season:w-min fr:@season-wide/season:min-w-ticket-stub-next",
          )}
        >
          <h2 className={uiClass("term", {}, "fr:break-words")}>{term}</h2>
        </div>
        <div
          className={uiClass(
            "rest",
            {},
            "fr:min-w-0 fr:@season-wide/season:flex-1 fr:@season-wide/season:flex-row fr:@season-wide/season:items-center fr:@season-wide/season:gap-10",
          )}
        >
          <dl
            className={uiClass(
              "stats",
              {},
              "fr:@season-wide/season:gap-7 fr:@season-wide/season:whitespace-nowrap",
            )}
          >
            {stats.map((stat) => (
              <div
                key={stat.key}
                data-stat={stat.key}
                className={uiClass(
                  "stat",
                  {},
                  "fr:min-w-0 fr:flex-col-reverse fr:justify-end fr:@season-wide/season:flex-none",
                )}
              >
                <dt className={uiClass("says")}>{stat.label}</dt>
                <dd className={uiClass("number", {}, "fr:tabular-nums")}>
                  {stat.value?.toLocaleString() ?? BLANK}
                </dd>
              </div>
            ))}
          </dl>
          <div
            className={uiClass(
              "timeline",
              {},
              "fr:@season-wide/season:w-auto fr:@season-wide/season:min-w-0 fr:@season-wide/season:flex-1",
            )}
          >
            {line ? (
              <div
                aria-hidden="true"
                className={uiClass("line", {}, "fr:relative")}
              >
                <div className={uiClass("rail")}>
                  {line.gone === null ? null : (
                    <div
                      className={uiClass("gone")}
                      style={{ width: wide(line.gone) }}
                    />
                  )}
                </div>
                {line.bids ? (
                  <div
                    className={uiClass("bids")}
                    style={{
                      left: wide(line.bids.start),
                      width: wide(line.bids.width),
                    }}
                  />
                ) : null}
                {line.gone === null ? null : (
                  <div
                    className={uiClass("today", {}, "fr:-ml-2")}
                    style={{ left: wide(line.gone) }}
                  />
                )}
              </div>
            ) : null}
            <div className={uiClass("days")}>
              {opened ? <p className={uiClass("day")}>{opened}</p> : null}
              <p className={uiClass(opened ? "until" : "day")}>{standing}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
