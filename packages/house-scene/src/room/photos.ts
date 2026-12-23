/** Big enough for the largest frame on the sharpest phone. */
const WIDE = 168;
const HIGH = 214;

/** A picture that didn't come is asked for again after a while: in milliseconds, twice. */
const AGAIN = [2_000, 8_000];

/** What is in one person's frame. */
type Print = {
  /** Where the newest picture is. */
  address: string;
  /** The last one to come, which stays up until the newest does. */
  cut: HTMLCanvasElement | null;
  image: HTMLImageElement | null;
};

/**
 * The pictures members added, cut to the shape of a frame. A picture that is
 * still on its way, or never comes, leaves up what was there: the person's
 * last one, or their initials. An address is no more than that: the same
 * picture gets a new one every half hour.
 */
export class Photos {
  private readonly prints = new Map<string, Print>();

  /** `changed` runs when a picture is in, so a scene that is standing still is drawn again. */
  constructor(private readonly changed: () => void) {}

  /** What goes in the frame of `who`, or null for their initials. */
  of(who: string, address: string | null): HTMLCanvasElement | null {
    if (!address) {
      this.prints.delete(who);
      return null;
    }
    const last = this.prints.get(who);
    if (last?.address === address) return last.cut;
    const print: Print = {
      address,
      cut: last?.cut ?? null,
      image: last?.image ?? null,
    };
    this.prints.set(who, print);
    this.load(who, print, 0);
    return print.cut;
  }

  /** Cuts them all again, after a phone threw its canvases away. */
  cutAgain(): void {
    for (const print of this.prints.values())
      if (print.image) print.cut = frameful(print.image);
  }

  private load(who: string, print: Print, tries: number): void {
    const wanted = () => this.prints.get(who) === print;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (!wanted()) return;
      print.image = image;
      print.cut = frameful(image);
      this.changed();
    };
    image.onerror = () => {
      const wait = AGAIN[tries];
      if (wait !== undefined)
        setTimeout(() => {
          if (wanted()) this.load(who, print, tries + 1);
        }, wait);
    };
    image.src = print.address;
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
