"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useFrappClient } from "./use-frapp-client";

export type DesktopDownloads = components["schemas"]["DesktopDownloadsDto"];
export type DesktopPlatform = keyof DesktopDownloads;

/**
 * The desktop installer this environment offers for each kind of computer
 * (`GET /v1/desktop/downloads`, #6423), for the web app's Get the desktop
 * app bar. A platform is null until a version has been released to everyone
 * on it. A release is rare, so the answer stays fresh for an hour, and a
 * failed read is not retried: the bar is a suggestion and simply stays away.
 */
export function useDesktopDownloads(
  options: { enabled?: boolean; refetchInterval?: number } = {},
) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["desktop-downloads"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/desktop/downloads", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: options.enabled ?? true,
    // The desktop app stays open for weeks, so it asks again (#6593).
    refetchInterval: options.refetchInterval,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
}
