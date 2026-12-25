import Image, { type StaticImageData } from "next/image";
import styles from "./stacked.module.css";

type Shot = { picture: StaticImageData; alt: string };

/** The same part of the app at different times, one picture over another, with only the one `shown` to be seen. */
export function Stacked({
  shots,
  shown,
  className,
}: {
  shots: readonly Shot[];
  shown: number | null;
  className?: string;
}) {
  return (
    <div className={`${styles.stacked} ${className ?? ""}`}>
      {shots.map(({ picture, alt }, i) => (
        <Image
          key={picture.src}
          src={picture}
          alt={alt}
          unoptimized
          data-shown={i === shown || undefined}
        />
      ))}
    </div>
  );
}
