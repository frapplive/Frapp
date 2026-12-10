import type { Href } from "expo-router";
import {
  DOCUMENTS_TYPE_PARAM,
  MINUTES_TYPE_PARAM_VALUE,
} from "@repo/validation";
import {
  LINK_ARRIVAL_PARAM,
  LINK_ARRIVAL_VALUE,
} from "@/lib/links/link-arrival";

/**
 * Documents opened on the Minutes filter (#5949), the phone's twin of web's
 * `/documents?type=minutes`, with the param and value both apps share
 * (`@repo/validation` `document-links`). Where `/minutes` lands, and where a
 * meeting's minutes go back to when nothing is under them.
 */
export const MINUTES_DOCUMENTS_HREF: Href = {
  pathname: "/documents",
  params: { [DOCUMENTS_TYPE_PARAM]: MINUTES_TYPE_PARAM_VALUE },
};

/**
 * Where the Minutes list's old route forwards (`app/(app)/minutes.tsx`):
 * Documents on Minutes, carrying the link mark when the route was opened
 * from outside the app, so Documents hands it on to the new Resources'
 * Minutes as its own arrivals are (3C13, #7305; `lib/links/link-arrival.ts`).
 */
export function minutesDocumentsHref(byLink: boolean): Href {
  return byLink
    ? {
        pathname: "/documents",
        params: {
          [DOCUMENTS_TYPE_PARAM]: MINUTES_TYPE_PARAM_VALUE,
          [LINK_ARRIVAL_PARAM]: LINK_ARRIVAL_VALUE,
        },
      }
    : MINUTES_DOCUMENTS_HREF;
}
