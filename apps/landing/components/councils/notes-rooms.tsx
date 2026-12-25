import { Lock } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import { Person } from "../building/bust";
import { COUNCIL_CLOTH } from "./chapters";
import styles from "./notes-rooms.module.css";
import candChapter from "./pictures/cand-chapter.webp";
import candCouncil from "./pictures/cand-council.webp";

function OneRoom({
  className,
  who,
  picture,
  alt,
  closed,
  things,
  people,
}: {
  className?: string;
  who: string;
  picture: StaticImageData;
  alt: string;
  closed: string;
  things: readonly string[];
  people: readonly (readonly [who: string, shirt: string])[];
}) {
  return (
    <div className={`${styles.room} ${className}`}>
      <div className={styles.inside}>
        <h3>{who}</h3>
        <div className={styles.screen}>
          <Image src={picture} alt={alt} unoptimized />
        </div>
        <h4>{closed}</h4>
        <ul>
          {things.map((thing) => (
            <li key={thing}>
              <Lock size={17} strokeWidth={1.75} aria-hidden="true" />
              {thing}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.people}>
        {people.map(([initials, shirt]) => (
          <Person key={initials} who={initials} shirt={shirt} />
        ))}
      </div>
    </div>
  );
}

/** Two rooms with a wall between them, and the same student on the screen in each. */
export function NotesRooms() {
  return (
    <section className={styles.notes} aria-labelledby="notes-title">
      <h2 id="notes-title">Chapter notes stay private</h2>
      <div className={styles.rooms}>
        <OneRoom
          className={styles.council}
          who="What the council sees"
          picture={candCouncil}
          alt="The council's page for Owen Nguyen, with three chapters picked and none joined yet"
          closed="Closed to the council"
          things={["Notes", "Ratings", "Votes", "Chat"]}
          people={[
            ["JR", COUNCIL_CLOTH],
            ["NC", "#c99a2e"],
          ]}
        />
        <OneRoom
          className={styles.chapter}
          who="What Delta Rho sees"
          picture={candChapter}
          alt="Delta Rho's page for Owen Nguyen, with members' notes, a stage, an owner and ratings"
          closed="Closed to Delta Rho"
          things={["Owen's other picks"]}
          people={[
            ["MH", "#7362cc"],
            ["LS", "#4c9a68"],
            ["BK", "#b0487a"],
          ]}
        />
      </div>
    </section>
  );
}
