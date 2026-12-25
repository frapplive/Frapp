import type { StaticImageData } from "next/image";

/** Part of one of the app's screens, with another picture of it (`narrow`) for where the page gives it less room. */
export function ScreenPicture({
  wide,
  narrow,
  narrowAt = "(max-width: 899px)",
  ...img
}: {
  wide: StaticImageData;
  narrow: StaticImageData;
  /** The media query for the narrow one, when it isn't the phone layout's. */
  narrowAt?: string;
  alt: string;
  "data-pipe"?: string;
} & Omit<React.ComponentProps<"img">, "src" | "alt">) {
  return (
    <picture>
      <source
        media={narrowAt}
        srcSet={narrow.src}
        width={narrow.width}
        height={narrow.height}
      />
      <img
        src={wide.src}
        width={wide.width}
        height={wide.height}
        loading="lazy"
        {...img}
      />
    </picture>
  );
}
