import { Redirect, useLocalSearchParams } from "expo-router";
import { arrivedByLink } from "@/lib/links/link-arrival";
import { minutesDocumentsHref } from "@/lib/more/document-links";

/**
 * The Minutes list's old address (#4415, #5290). Since #5949 a meeting's
 * posted minutes are filed as documents, so the list is gone and this route
 * forwards to Documents opened on the Minutes file type, as web's `/meetings`
 * lands on `/documents?type=minutes` (`spec/ui/mobile/screens.md` § Minutes).
 * It stays because the stack layout registers it and a link or push already
 * sent may name it. `Redirect` replaces it, so going back from Documents
 * doesn't stop on this empty route. An arrival from outside carries its
 * mark on, so Documents hands it to the new Resources' Minutes for an
 * account whose preview switch answers on (3C13, #7305).
 */
export default function MinutesRoute() {
  const params = useLocalSearchParams<{ from?: string | string[] }>();
  return <Redirect href={minutesDocumentsHref(arrivedByLink(params.from))} />;
}
