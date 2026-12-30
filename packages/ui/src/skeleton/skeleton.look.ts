import { look } from "../look/look";

/**
 * Loading, in the shape of what loads: a bar where each line of words will be
 * and a block where a card, a ticket or a control will. Still, not shimmering:
 * the look has four kinds of motion and none of them loops.
 */
export const skeletonLook = look({
  name: "skeleton",
  variants: {
    width: ["short", "medium", "long", "full"],
    line: ["meta", "display"],
    role: [
      "pageName",
      "displayLarge",
      "display",
      "heading",
      "title",
      "body",
      "label",
      "meta",
    ],
    centered: ["line"],
    face: ["small", "base", "large", "strip", "card"],
    shape: ["thing", "file"],
    row: ["base", "compact"],
    ticket: ["next", "small", "meeting", "plate"],
    control: ["base", "small", "chip", "switch"],
    across: ["half", "picker", "pill", "time", "mark"],
    over: ["day"],
  },
  parts: {
    line: {
      base: {
        height: 2.5,
        borderRadius: "bar",
        backgroundColor: "fillActive",
      },
      when: {
        width: {
          short: { width: "quarter" },
          medium: { width: "twoFifths" },
          long: { width: "threeFifths" },
          full: { width: "full" },
        },
        line: { meta: { height: 2 }, display: { height: 5 } },
      },
    },
    /** A line of words, as tall as the words will be. */
    words: {
      // Its bar is a share of its width, so it has one in a centered column.
      base: { alignSelf: "stretch", justifyContent: "center" },
      when: {
        role: {
          pageName: { height: "line.pageName" },
          displayLarge: { height: "line.displayLarge" },
          display: { height: "line.display" },
          heading: { height: "line.heading" },
          title: { height: "line.title" },
          body: { height: "line.body" },
          label: { height: "line.label" },
          meta: { height: "line.meta" },
        },
        centered: { line: { alignItems: "center" } },
      },
    },
    face: {
      base: {
        width: "faceMedium",
        height: "faceMedium",
        borderRadius: "full",
        backgroundColor: "fillActive",
      },
      when: {
        face: {
          small: { width: "faceSmall", height: "faceSmall" },
          base: { width: "face", height: "face" },
          large: { width: "faceLarge", height: "faceLarge" },
          strip: { width: "faceStrip", height: "faceStrip" },
          card: { width: "faceCard", height: "faceCard" },
        },
        shape: {
          thing: { borderRadius: "tile" },
          file: {
            width: "fileTile",
            height: "fileTileTall",
            borderRadius: "chip",
          },
        },
      },
    },
    /** A task's circle. */
    ring: {
      base: {
        width: "icon",
        height: "icon",
        borderRadius: "full",
        borderWidth: "pen",
        borderColor: "fillActive",
      },
    },
    row: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        minHeight: "rowLarge",
      },
      when: {
        row: {
          base: { minHeight: "row" },
          compact: { minHeight: "rowCompact" },
        },
      },
    },
    about: { base: { flex: 1 } },
    ticket: {
      base: {
        height: "ticket",
        borderRadius: "control",
        backgroundColor: "fillHover",
      },
      when: {
        ticket: {
          next: { height: "ticketNext" },
          small: { height: "ticketSmall" },
          meeting: { height: "ticketDayTall" },
          plate: { height: "ticketDay" },
        },
      },
    },
    tasks: { base: { gap: 2.5 } },
    task: {
      base: {
        height: "taskCard",
        borderRadius: "group",
        backgroundColor: "fillHover",
      },
    },
    class: {
      base: {
        height: "classCard",
        borderRadius: "group",
        backgroundColor: "fillHover",
      },
    },
    /** A name card: a face beside its name, its line and its status. */
    nameCard: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3.5,
        paddingVertical: 4,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "pane",
        backgroundColor: "fillHover",
      },
    },
    /** One record's page: its head over its first section. */
    record: { base: { gap: 5 } },
    recordPart: { base: { gap: 1 } },
    control: {
      base: {
        width: "full",
        height: "controlLarge",
        borderRadius: "button",
        backgroundColor: "fillHover",
      },
      when: {
        control: {
          base: { height: "control" },
          small: { height: "controlSmall" },
          chip: { height: "chip" },
          switch: { height: "icon" },
        },
        across: {
          half: { width: "half" },
          picker: { width: "answerColumn" },
          pill: { width: "timeColumn" },
          time: { width: 12 },
          mark: { width: "control" },
        },
      },
    },
    /** A section's title, as tall as `SectionHeader`. */
    heading: {
      base: { height: "controlSmall", justifyContent: "center" },
      when: { over: { day: { height: "line.label" } } },
    },
  },
});
export type SkeletonLook = typeof skeletonLook;
