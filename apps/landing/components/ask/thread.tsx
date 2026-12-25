import Image from "next/image";
import { PhoneFrame } from "../building/phone-frame";
import foot from "./pictures/thread-foot.webp";
import top from "./pictures/thread-top.webp";
import type { Question } from "./questions";
import styles from "./thread.module.css";

/** The phone's own points: its size, and what the bars over and under the thread leave for it. */
const PHONE = { width: 402, height: 874 };
const THREAD = { top: 110, bottom: 780 };
const OVER_A_QUESTION = 10;

const tall = (picture: { width: number; height: number }) =>
  (picture.height / picture.width) * PHONE.width;

/** How tall a question is with its answer. */
const exchange = ({ pictures: [asked, answer] }: Question) =>
  OVER_A_QUESTION + tall(asked) + tall(answer);

/** How far down the phone the middle of the last question is, as a share. */
export const bubbleAt = ({ pictures: [asked, answer] }: Question) =>
  (THREAD.bottom - tall(answer) - tall(asked) / 2) / PHONE.height;

/** How far down its answer ends where it's the only one on the phone. */
export const answerEndsAt = (question: Question) =>
  (THREAD.top + exchange(question)) / PHONE.height;

/** A question that's been asked, and which one it was. */
export type Asked = { question: Question; turn: number };

export const saidOf = ({ asked, answer }: Question) => `${asked}. ${answer}`;

/** Frapp Intelligence on your phone, with what you just asked at the end. */
export function Thread({ asked }: { asked: readonly Asked[] }) {
  return (
    <PhoneFrame
      time="9:41"
      label={`Frapp Intelligence on your phone. ${saidOf(asked.at(-1)!.question)}`}
    >
      <Image className={styles.top} src={top} alt="" unoptimized preload />
      <div className={styles.thread}>
        {asked.map(({ question, turn }) => (
          <div
            key={turn}
            className={styles.exchange}
            data-new={turn >= asked.length || undefined}
            style={{ "--tall": exchange(question) } as React.CSSProperties}
          >
            {question.pictures.map((picture) => (
              <Image
                key={picture.src}
                src={picture}
                alt=""
                unoptimized
                loading="eager"
              />
            ))}
          </div>
        ))}
      </div>
      <Image
        className={styles.foot}
        src={foot}
        alt=""
        unoptimized
        loading="eager"
      />
    </PhoneFrame>
  );
}
