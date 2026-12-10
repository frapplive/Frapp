import { DIRECTORY_ORDER_SORT } from "@repo/hooks/directory-list";
import { directoryPath } from "../shell/places";

/**
 * Opening the Directory on its fraternal order (#6529): the order view's
 * home, which Settings' "Order and classes are in the Directory" row opens.
 * Apart from `./order-view` so a link to it doesn't load the editor.
 */

/** The Directory's name for the sort it opens on. */
export const DIRECTORY_SORT_PARAM = "sort";

/** The sort that draws the order view. */
export const ORDER_SORT = DIRECTORY_ORDER_SORT;

/** `/x/directory?sort=order%3Aasc`. */
export function directoryOrderPath(): string {
  return `${directoryPath()}?${DIRECTORY_SORT_PARAM}=${encodeURIComponent(ORDER_SORT)}`;
}
