import Image from "next/image";
import { Room } from "../building/room";
import { RoadPipes } from "./event-pipes";
import invited from "./pictures/invited.webp";
import styles from "./road.module.css";
import { BigBus, Car, SmallBus } from "./vehicles";

function Cloud({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 200 70" aria-hidden="true">
      <path
        d="M20 62q-18 0-18-16t18-16q4-24 32-24 20 0 28 16 10-10 26-6 18 4 18 18 22-4 26 10 18-2 18 10 0 8-10 8Z"
        fill="#fff"
      />
    </svg>
  );
}

function Hills() {
  return (
    <svg
      className={styles.hills}
      viewBox="0 0 1440 200"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M0 200V96q180-80 380-30t380-10 340 10 340-40v174Z"
        fill="#3f7d86"
      />
      <path d="M0 200v-60q220-50 460-14t480-16 500 20v70Z" fill="#2f6a55" />
    </svg>
  );
}

/** The road: everybody on the bus to formal, and exec in a car of their own. */
export function Road() {
  return (
    <Room className={styles.road} labelledBy="invite-title">
      {[styles.first, styles.second, styles.third].map((place) => (
        <Cloud key={place} className={`${styles.cloud} ${place}`} />
      ))}
      <Hills />
      <RoadPipes className={styles.scene}>
        <h2 id="invite-title">Invite everyone, or just some people</h2>
        <div className={styles.invited}>
          <Image
            src={invited}
            alt="Who is invited to an event: Everyone, Exec board, Members or New members."
            unoptimized
            data-pipe="invited"
          />
        </div>
        <div
          className={styles.bus}
          role="img"
          aria-label="A bus to formal, full of people"
          data-pipe="bus"
        >
          <BigBus className={styles.wide} />
          <SmallBus className={styles.narrow} />
        </div>
        <div
          className={styles.car}
          role="img"
          aria-label="A car to exec dinner with three people in it, one of them you"
          data-pipe="car"
        >
          <Car />
        </div>
      </RoadPipes>
      <div className={styles.street} aria-hidden="true" />
    </Room>
  );
}
