import type { MetadataRoute } from "next";
import { RELEASE_NOTES } from "@repo/validation";
import { FEATURES, ROUTES } from "../lib/site";

const baseUrl = "https://frapp.live";

type Entry = MetadataRoute.Sitemap[number];

const page = (
  path: string,
  priority: number,
  changeFrequency: Entry["changeFrequency"] = "monthly",
): Entry => ({
  url: path === "/" ? `${baseUrl}/` : `${baseUrl}${path}`,
  lastModified: new Date(),
  changeFrequency,
  priority,
});

/** Every page a visitor can land on. `/joined` is left out: it is noindex. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    page(ROUTES.home, 1, "weekly"),
    ...FEATURES.map((f) => page(f.href, 0.8)),
    page(ROUTES.chapters, 0.8, "weekly"),
    page(ROUTES.apps, 0.7),
    page(ROUTES.compareGroupMe, 0.7),
    page(ROUTES.compareDiscord, 0.7),
    page(ROUTES.about, 0.7),
    {
      // Dated by its newest entry, so a crawler sees it change when one lands.
      url: `${baseUrl}${ROUTES.changelog}`,
      lastModified: RELEASE_NOTES[0]
        ? new Date(`${RELEASE_NOTES[0].date}T00:00:00Z`)
        : new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    page(ROUTES.terms, 0.5),
    page(ROUTES.privacy, 0.5),
    page(ROUTES.ferpa, 0.5),
    page(ROUTES.support, 0.5),
  ];
}
