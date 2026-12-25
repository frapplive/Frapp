"use client";

import Image from "next/image";
import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { prefersStill, useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { KeyHolders } from "./key-holders";
import styles from "./keys-room.module.css";
import budget from "./pictures/budget-access.webp";
import bylaws from "./pictures/bylaws-access.webp";
import recruitment from "./pictures/recruitment-access.webp";
import { AccessPipe } from "./pipes";

/** A drawer for each folder: who can open it, and how many of the four people that is, from the top. */
const FOLDERS = [
  {
    name: "Budget",
    picture: budget,
    keys: 2,
    access:
      "The exec board can manage Budget, officers and chairs can view it, and members and new members have no access.",
  },
  {
    name: "Recruitment",
    picture: recruitment,
    keys: 3,
    access:
      "The exec board can manage Recruitment, officers and chairs can edit it, members can view it, and new members have no access.",
  },
  {
    name: "Bylaws",
    picture: bylaws,
    keys: 4,
    access: "The exec board can manage Bylaws, and everyone else can view it.",
  },
] as const;
const RECRUITMENT = 1;

/** A cabinet with a drawer for each folder. Open one to see who has a key to it, and what its settings say. */
export function KeysRoom() {
  const [open, setOpen] = useState(0);
  const [opened, setOpened] = useState(false);
  const { ref, stop } = useFirstPress<HTMLDivElement>(
    { share: 0.8, wait: 2_600, goesIn: false },
    () => {
      if (!prefersStill()) setOpen(RECRUITMENT);
    },
  );
  const { keys, access } = FOLDERS[open]!;
  return (
    <Room className={styles.vault} labelledBy="keys-title">
      <div className={rooms.inside}>
        <AccessPipe className={styles.columns} open={open}>
          <h2 id="keys-title">Pick who can open each folder</h2>
          <KeyHolders
            size="wide"
            className={`${styles.people} ${styles.wide}`}
            keys={keys}
          />
          <KeyHolders
            size="narrow"
            className={`${styles.people} ${styles.narrow}`}
            keys={keys}
          />
          <div ref={ref} className={styles.cabinet} onFocus={stop}>
            {FOLDERS.map(({ name }, i) => (
              <button
                key={name}
                type="button"
                className={styles.drawer}
                aria-pressed={i === open}
                data-pipe={`drawer-${i}`}
                onClick={() => {
                  captureLandingCta("open-drawer", "scene");
                  stop();
                  setOpened(true);
                  setOpen(i);
                }}
              >
                <i className={styles.files} />
                <span className={styles.front}>
                  <b>{name}</b>
                  <i />
                </span>
              </button>
            ))}
          </div>
          <div className={styles.access} data-pipe="access">
            {FOLDERS.map(({ name, picture, access }, i) => (
              <Image
                key={name}
                src={picture}
                alt={access}
                unoptimized
                data-shown={i === open || undefined}
              />
            ))}
          </div>
          <span className="sr-only" role="status">
            {opened ? access : null}
          </span>
        </AccessPipe>
      </div>
    </Room>
  );
}
