import {
  appLinksResponse,
  appleAppSiteAssociation,
  deploymentNativeApp,
} from "@/lib/app-links";

/** iOS universal links: which of this site's addresses open the app (#4002,
 * #6050), naming this deployment's own app. Built in `lib/app-links.ts`. */
export const dynamic = "force-static";

export function GET(): Response {
  return appLinksResponse(
    appleAppSiteAssociation(
      process.env.NEXT_PUBLIC_APPLE_TEAM_ID,
      deploymentNativeApp(),
    ),
  );
}
