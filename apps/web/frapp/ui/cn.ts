import { clsx, type ClassValue } from "clsx";

/**
 * Joins class names. It does not merge: the new tree's classes are tokens
 * (`fr:text-body` is a size, `fr:text-text` a colour), which a merge would
 * mistake for two colours and drop one. A component's variants are whole
 * lists, so nothing needs overriding; a caller's `className` is for where the
 * thing sits (a margin, a flex share), never for how it looks.
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
