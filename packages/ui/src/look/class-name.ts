/** `eventRow` → `event-row`: a look's own names, as CSS spells them. */
const kebab = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** The class a part of a look wears on web. */
export const partClass = (look: string, part: string) =>
  `ui-${look}-${kebab(part)}`;

/** The class it wears beside that for one option of one variant. */
export const pickClass = (at: string, variant: string, option: string) =>
  `${at}--${kebab(variant)}-${kebab(option)}`;
