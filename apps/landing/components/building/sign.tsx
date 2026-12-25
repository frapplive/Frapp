import styles from "./sign.module.css";

/** A sign on two posts, with a page's last button under it, so the nav steps aside here. */
export function Sign({
  plate,
  children,
}: {
  plate?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.sign} data-nav-end>
      <div ref={plate} className={styles.plate}>
        <div>{children}</div>
      </div>
    </div>
  );
}
