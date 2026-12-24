import styles from "./chat-message.module.css";

/** One message, the way the app's chat draws it. `ping` lights the ones that name you. */
export function ChatMessage({
  face,
  tint = { back: "#17151c", front: "#fff" },
  from,
  time,
  ping = false,
  children,
}: {
  face: React.ReactNode;
  tint?: { back: string; front: string };
  from: string;
  time: React.ReactNode;
  ping?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={ping ? `${styles.message} ${styles.ping}` : styles.message}>
      <span
        className={styles.face}
        style={{ background: tint.back, color: tint.front }}
        aria-hidden="true"
      >
        {face}
      </span>
      <div>
        <p className={styles.from}>
          <b>{from}</b>
          {time}
        </p>
        <p className={styles.text}>{children}</p>
      </div>
    </div>
  );
}
