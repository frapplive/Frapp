import { FILLED, FILLED_VARIANTS, FILLED_WHEN } from "../field-control/filled";
import { look } from "../look/look";

/** What a field and a search are both drawn on: one line, as round as a button. */
const LINE = {
  ...FILLED,
  height: "controlLarge",
  // An Android field comes with room of its own above and below.
  paddingVertical: 0,
  paddingLeft: "controlInset",
  borderRadius: "field",
} as const;
const LINE_SIZES = {
  /** In a dialog or a popover. */
  base: { height: "control" },
  /** In a row, in line with its pills. */
  small: { height: "controlSmall" },
} as const;
const TYPED_SIZES = {
  base: { typed: "label" },
  small: { typed: "label" },
} as const;
/** Big enough that Safari on an iPhone doesn't zoom in on the field it is in. */
const ON_HOUSE = "bodyLarge";

export const fieldLook = look({
  name: "field",
  variants: {
    size: ["base", "small"],
    holds: ["words"],
    off: ["disabled"],
    hover: ["control"],
    press: ["control"],
    ...FILLED_VARIANTS,
  },
  parts: {
    frame: { base: { gap: 1.5 } },
    label: {
      base: { text: "meta", color: "textMuted" },
      when: {
        // Over the picture, where muted words would be lost.
        on: { house: { color: "text" } },
        wrong: { page: { color: "bad" }, house: { color: "bad" } },
      },
    },
    error: { base: { text: "meta", color: "bad" } },
    line: {
      base: {
        ...LINE,
        paddingRight: "controlInset",
        typed: "body",
        color: "text",
      },
      when: {
        ...FILLED_WHEN,
        size: {
          base: { ...LINE_SIZES.base, ...TYPED_SIZES.base },
          small: { ...LINE_SIZES.small, ...TYPED_SIZES.small },
        },
        on: { house: { ...FILLED_WHEN.on.house, typed: ON_HOUSE } },
        off: { disabled: { opacity: "disabled" } },
      },
    },
    // Several lines are a box, not a stretched capsule.
    area: {
      base: {
        ...FILLED,
        minHeight: "fieldArea",
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
        paddingTop: 2.5,
        paddingBottom: 2.5,
        borderRadius: "control",
        text: "body",
        color: "text",
      },
      when: {
        ...FILLED_WHEN,
        // Where there is room for little else.
        on: {
          house: {
            ...FILLED_WHEN.on.house,
            minHeight: "fieldMessage",
            maxHeight: "fieldArea",
            borderRadius: "fieldGrows",
            text: ON_HOUSE,
          },
        },
        off: { disabled: { opacity: "disabled" } },
      },
    },
    search: {
      base: {
        ...LINE,
        flexDirection: "row",
        alignItems: "center",
        gap: 2.5,
        paddingRight: 2,
        color: "textFaint",
      },
      when: {
        ...FILLED_WHEN,
        size: LINE_SIZES,
        holds: { words: { color: "textMuted" } },
        off: { disabled: { opacity: "disabled" } },
      },
    },
    query: {
      base: {
        flex: 1,
        height: "full",
        paddingVertical: 0,
        typed: "body",
        color: "text",
      },
      when: { size: TYPED_SIZES, on: { house: { typed: ON_HOUSE } } },
    },
    clear: {
      base: {
        width: 7,
        height: 7,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "button",
        color: "textMuted",
      },
      when: {
        hover: { control: { backgroundColor: "fillHover", color: "text" } },
        press: { control: { backgroundColor: "fillActive" } },
      },
    },
  },
});
export type FieldLook = typeof fieldLook;
