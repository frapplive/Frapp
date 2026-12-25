import styles from "./laptop.module.css";

/** An open laptop, as wide as `className` makes it, with a picture on its screen. */
export function Laptop({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <div className={styles.lid}>{children}</div>
      <div className={styles.base} />
    </div>
  );
}
