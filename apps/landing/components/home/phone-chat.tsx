"use client";

import Image from "next/image";
import { useState } from "react";
import { useSeen, useSequence } from "../scenes/motion";
import styles from "./phone-chat.module.css";
import { PhoneFrame } from "../building/phone-frame";
import composer from "./pictures/chat-composer.webp";
import messages from "./pictures/chat-messages.webp";
import top from "./pictures/chat-top.webp";

const LABEL =
  "Frapp chat on a phone. Cole asks when formal is and Maya says they voted on it. She asks Frapp, and it answers Saturday, April 10 at the Riverhouse, voted on November 15, with its source. Then Devin asks you where your chapter keeps this stuff.";

/** The app's own chat, whose last message, the one that pings you, arrives while you look. */
export function PhoneChat({ className }: { className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [arrived, setArrived] = useState(false);
  useSequence(seen, [[1500, () => setArrived(true)]]);
  return (
    <div ref={ref} className={className}>
      <PhoneFrame time="8:06" label={LABEL}>
        <Image className={styles.top} src={top} alt="" unoptimized preload />
        <div className={styles.messages} data-arrived={arrived || undefined}>
          <Image src={messages} alt="" unoptimized preload />
        </div>
        <Image src={composer} alt="" unoptimized preload />
      </PhoneFrame>
    </div>
  );
}
