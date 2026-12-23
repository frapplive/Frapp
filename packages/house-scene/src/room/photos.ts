import type { HousePerson } from "../view";

/** Big enough for the largest frame on the sharpest phone. */
const WIDE = 168;
const HIGH = 214;

/**
 * The pictures members added, cut to the shape of a frame. A picture that is
 * still on its way, or never comes, leaves the person's initials up.
 */
export class Photos {
  private readonly cut = new Map<string, HTMLCanvasElement | null>();

  /** `changed` runs when a picture is in, so a scene that is standing still is drawn again. */
  constructor(private readonly changed: () => void) {}

  of({ photo }: Pick<HousePerson, "photo">): HTMLCanvasElement | null {
    if (!photo) return null;
    const ready = this.cut.get(photo);
    if (ready !== undefined) return ready;
    this.cut.set(photo, null);
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      this.cut.set(photo, frameful(image));
      this.changed();
    };
    image.src = photo;
    return null;
  }
}

/** The middle of the picture, as much of it as fills a frame. */
function frameful(image: HTMLImageElement): HTMLCanvasElement | null {
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = HIGH;
  const ctx = canvas.getContext("2d");
  if (!ctx || !width || !height) return null;
  const scale = Math.max(WIDE / width, HIGH / height);
  ctx.drawImage(
    image,
    (WIDE - width * scale) / 2,
    (HIGH - height * scale) / 2,
    width * scale,
    height * scale,
  );
  return canvas;
}
