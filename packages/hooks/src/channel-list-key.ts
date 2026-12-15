/**
 * The query key `useChannels` caches the channel list under. Its own module
 * so a hook that only marks the list stale (`useSetChannelBackground`) needn't
 * import `use-chat`, which reaches it back through `gone-record`.
 */
export const CHANNEL_LIST_KEY = ["channels"] as const;
