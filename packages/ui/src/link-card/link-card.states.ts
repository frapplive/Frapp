import type { LinkCardProps, LinkCardVideo } from "./link-card.model";

const page = {
  site: "campusnews.example",
  title: "Homecoming week: every event in one place",
  about: "The parade steps off at ten on Saturday, and the game is at noon.",
};
const video: LinkCardVideo = {
  portrait: false,
  says: "Play Formal recap",
  onPlay: () => {},
  player: null,
};

/** `picture` says whether it has one: each app draws its own sample. */
export const linkCardStates: Record<
  string,
  {
    props: Omit<LinkCardProps, "picture">;
    picture: "there" | "coming" | "none";
  }
> = {
  "a page with a picture": { props: page, picture: "there" },
  "its picture still on the way": { props: page, picture: "coming" },
  "a page without a picture": { props: page, picture: "none" },
  "a page with only its title": {
    props: { ...page, about: null },
    picture: "none",
  },
  "a page with no title": {
    props: { ...page, title: null },
    picture: "none",
  },
  "a video": {
    props: { site: "YouTube", title: "Formal recap", about: null, video },
    picture: "there",
  },
  "a tall video": {
    props: {
      site: "TikTok",
      title: "Formal recap",
      about: null,
      video: { ...video, portrait: true },
    },
    picture: "there",
  },
};
