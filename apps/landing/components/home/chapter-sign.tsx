"use client";

import { useEffect, useRef, useState } from "react";
import { SetupForm, UNNAMED_CHAPTER } from "../site/setup-form";
import styles from "./chapter-sign.module.css";

const SMALLEST = 13;

/** The biggest size the name fits the sign at, from the one the stylesheet gives it. */
function fitName(name: HTMLElement, sign: HTMLElement) {
  name.style.fontSize = "";
  let size = parseFloat(getComputedStyle(name).fontSize);
  const spills = () =>
    name.offsetWidth > name.parentElement!.clientWidth ||
    name.offsetHeight > sign.clientHeight - 16;
  while (size > SMALLEST && spills()) {
    size -= 1;
    name.style.fontSize = `${size}px`;
  }
}

/** The sign by the building's door, which takes the name typed under it. */
export function ChapterSign({ startUrl }: { startUrl: string }) {
  const [name, setName] = useState("");
  const sign = useRef<HTMLDivElement>(null);
  const lettering = useRef<HTMLSpanElement>(null);
  const shown = name.trim() || UNNAMED_CHAPTER;
  useEffect(() => {
    const plate = sign.current;
    const text = lettering.current;
    if (!plate || !text || !("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(() => fitName(text, plate));
    observer.observe(plate);
    return () => observer.disconnect();
  }, [shown]);
  return (
    <>
      <div className={styles.sign} data-nav-end>
        <div ref={sign} className={styles.plate}>
          <div>
            <span ref={lettering}>{shown}</span>
          </div>
        </div>
      </div>
      <SetupForm
        className={styles.setup}
        startUrl={startUrl}
        name={name}
        onName={setName}
      />
    </>
  );
}
