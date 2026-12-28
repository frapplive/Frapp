import type { GifChoice } from "./gif-grid.model";

const gif = (id: string, title: string, width: number, height: number) => ({
  id,
  title,
  preview: { url: `https://gifs.example/${id}.webp`, width, height },
});
const GIFS: readonly GifChoice[] = [
  gif("wave", "Wave", 200, 150),
  gif("dance", "Dance", 150, 200),
  gif("clap", "", 200, 200),
];

/** The grid in each state it can be in, by which GIFs are kept. */
export const gifGridStates: Record<
  string,
  { gifs: readonly GifChoice[]; starred: readonly string[]; waiting?: boolean }
> = {
  "a search, with one kept": { gifs: GIFS, starred: ["dance"] },
  "the last search, while the next one loads": {
    gifs: GIFS.slice(0, 2),
    starred: [],
    waiting: true,
  },
};
