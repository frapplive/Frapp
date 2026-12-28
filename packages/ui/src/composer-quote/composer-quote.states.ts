import type { ComposerQuoteProps } from "./composer-quote.model";

/** Every state it can be in, and the words it says, in order. */
export const composerQuoteStates: Record<
  string,
  { props: Omit<ComposerQuoteProps, "onRemove">; says: string[]; face: boolean }
> = {
  "a reply, with its author's face": {
    props: {
      quote: {
        lead: "Replying to",
        name: "Jordan Hale",
        author: { src: null, tint: null, roleColor: null },
        line: "Rides at six?",
        remove: "Stop replying",
      },
      notes: [],
      waits: false,
    },
    says: ["Replying to", "Jordan Hale", "Rides at six?"],
    face: true,
  },
  "an edit, whose words are in the field": {
    props: {
      quote: {
        lead: "Editing your message",
        name: null,
        author: null,
        line: null,
        remove: "Stop editing",
      },
      notes: [],
      waits: false,
    },
    says: ["Editing your message"],
    face: false,
  },
  "a forward on its way": {
    props: {
      quote: {
        lead: "Forwarding from",
        name: "Jordan Hale",
        author: null,
        line: "Rides at six?",
        remove: "Stop forwarding",
      },
      notes: [],
      waits: true,
    },
    says: ["Forwarding from", "Jordan Hale", "Rides at six?"],
    face: false,
  },
  "an answer, with who will see what": {
    props: {
      quote: {
        lead: "Frapp ·",
        name: "When is the formal?",
        author: null,
        line: "Friday, December 11.",
        remove: "Don't post",
      },
      notes: ["2 of 30 here can't open its document."],
      waits: false,
    },
    says: [
      "Frapp ·",
      "When is the formal?",
      "Friday, December 11.",
      "2 of 30 here can't open its document.",
    ],
    face: false,
  },
};
