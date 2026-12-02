/**
 * One channel's settings screen (#6031), as every door to it pushes it: a
 * channel row's Edit channel, the thread header's channel menu (#6535), the channel
 * start's Edit channel or Add a description, and Announcements' channel row.
 *
 * `focus: "description"` opens it with the description field focused, as
 * web's Add a description does (`channelDescriptionPath`).
 */
export function channelSettingsRoute(
  channelId: string,
  options: { focus?: "description" } = {},
) {
  return {
    pathname: "/channel-settings" as const,
    params: options.focus ? { channelId, focus: options.focus } : { channelId },
  };
}
