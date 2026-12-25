"use client";

import { useState } from "react";
import { Conversation } from "../building/conversation";
import { useSeen, useSequence } from "../building/motion";
import messages from "./pictures/chat-messages.webp";
import top from "./pictures/chat-top.webp";

const LABEL =
  "Frapp chat on a phone. Cole asks when formal is and Maya says they voted on it. She asks Frapp, and it answers Saturday, April 10 at the Riverhouse, voted on November 15, with its source. Then Devin asks you where your chapter keeps this stuff.";

/** How many of the phone's points Devin's message takes. */
const LAST = 48;

/** The app's own chat, whose last message, the one that pings you, arrives while you look. */
export function PhoneChat({ className }: { className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [arrived, setArrived] = useState(false);
  useSequence(seen, [[1500, () => setArrived(true)]]);
  return (
    <div ref={ref} className={className}>
      <Conversation
        time="8:06"
        label={LABEL}
        to="# general"
        top={top}
        messages={messages}
        below={arrived ? 0 : LAST}
        preload
      />
    </div>
  );
}
