/**
 * The borderless title a form opens on: its first and largest field, one line
 * however many it wraps to.
 */
export type FormTitleProps = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** What it says while it is blank, when that isn't its name. */
  placeholder?: string;
  maxLength: number;
  /** Large and light, the name a page is about. */
  display?: boolean;
};
