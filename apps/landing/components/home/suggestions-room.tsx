import { ArrowUp, MessageCircle, Plus } from "lucide-react";
import { RecordedLink } from "../site/recorded-link";
import { SUGGESTIONS } from "../building/suggestions";
import words from "../building/words.module.css";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import styles from "./suggestions-room.module.css";

/** The board's own, and one more to fill the wall, made up like them. */
const NOTES = [
  ...SUGGESTIONS.map(({ title }) => title),
  "Tell me how long the drive is",
];

/** The front hall: the suggestions board, as notes pinned by the door. */
export function SuggestionsRoom({
  suggestionsUrl,
}: {
  suggestionsUrl: string;
}) {
  return (
    <Room
      name="suggestions"
      className={styles.hall}
      labelledBy="suggestions-title"
    >
      <div className={`${rooms.inside} ${styles.columns}`}>
        <div className={styles.words}>
          <h2 id="suggestions-title">
            If your chapter needs something Frapp doesn&apos;t do, you can ask
            for it
          </h2>
          <p className={words.say}>
            You can suggest something, or comment on and upvote what other
            chapters asked for. We use it to develop Frapp.
          </p>
        </div>
        <div className={styles.board}>
          <div
            className={styles.notes}
            role="img"
            aria-label={`Notes pinned to a board: ${NOTES.join(", ")}. Each one can be upvoted and commented on.`}
          >
            {NOTES.map((note, i) => (
              <div key={note} className={styles.note}>
                <b>{note}</b>
                <div className={styles.actions}>
                  <span
                    className={styles.upvote}
                    data-on={i === 0 || undefined}
                  >
                    <ArrowUp size={17} strokeWidth={2.3} />
                  </span>
                  <MessageCircle size={19} strokeWidth={1.75} />
                </div>
              </div>
            ))}
          </div>
          <RecordedLink
            className={styles.add}
            href={suggestionsUrl}
            cta="suggest"
            surface="front-hall"
          >
            <Plus size={20} strokeWidth={2.2} aria-hidden="true" />
            Suggest something
          </RecordedLink>
        </div>
      </div>
    </Room>
  );
}
