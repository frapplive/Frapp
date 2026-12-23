/**
 * The category of recruitment's own notifications: a follow-up due, a
 * prospect gone quiet (#5934), word that its cards stopped (#5985), and a
 * vote on bids that opened to its voters or closed for its starter (#7674).
 * It has no switch in the notification settings, as a chat reminder's
 * `reminder` has none: each one is work someone took on or a vote the chapter
 * waits on them for, so muting it would mean dropping that, not the noise.
 * Not in `NOTIFICATION_CATEGORIES`, so no stored row can mute it.
 */
export const RUSH_NOTIFICATION_CATEGORY = 'rush';
