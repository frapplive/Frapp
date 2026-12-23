import { ArrowUp, MessageCircle, Plus } from "lucide-react";
import { RecordedLink } from "../site/recorded-link";
import words from "../building/words.module.css";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import styles from "./suggestions-room.module.css";

/** Made up, and none of them something Frapp already does or has promised. */
const NOTES = [
  "Keep score for intramurals",
  "Print the month so we can hang it up",
  "One playlist everybody can add to for the bus",
  "A packing list on an event",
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
            Anybody in your chapter can sign in with their Frapp account and
            suggest something, or comment on and upvote what other chapters
            asked for. We read it and use it to develop Frapp.
          </p>
        </div>
        <div className={styles.board}>
          <div
            className={styles.notes}
            role="img"
            aria-label="Notes pinned to a board, such as keep score for intramurals, print the month so we can hang it up, and a packing list on an event. Each one can be upvoted and commented on."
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
