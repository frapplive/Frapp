/**
 * The house of rooms' words (#6559), the same on web and the phone: what a
 * screen reader hears for the house, since its rooms are drawn, not read.
 * Every count is the chapter's own (`layoutHouse`'s `home` and `total`).
 */
export function houseWords(home: number, total: number) {
  return {
    /** The lit house: "30 of 47 are home". */
    home:
      total === 0
        ? "The chapter's house, empty so far"
        : `The chapter's house: ${home} of ${total} are home`,
    /** The blueprint and the gold outline: nobody in it yet. */
    outline: "The outline of a house, empty so far",
    /** `lightsOn`, Frapp's house on the sign-in screen. */
    lightsOn: "A house, its lights coming on one by one",
  };
}
