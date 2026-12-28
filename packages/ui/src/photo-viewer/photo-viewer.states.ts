import type { ViewerPhoto } from "./photo-viewer.model";

const photo = (at: number): ViewerPhoto<string> => ({
  id: `photo-${at}`,
  label: `IMG_${at}.jpg`,
  original: `https://photos.example/${at}`,
  preview: `https://photos.example/${at}-small`,
});

/** One alone, and one of a few: only then has it a place and a way on. */
export const photoViewerStates: Record<
  string,
  {
    photos: readonly ViewerPhoto<string>[];
    openId: string;
    title: string;
    draws: { place: string | null };
  }
> = {
  "one photo": {
    photos: [photo(1)],
    openId: "photo-1",
    title: "Formal set-up",
    draws: { place: null },
  },
  "one of three": {
    photos: [photo(1), photo(2), photo(3)],
    openId: "photo-2",
    title: "Spring formal",
    draws: { place: "2 of 3" },
  },
};
