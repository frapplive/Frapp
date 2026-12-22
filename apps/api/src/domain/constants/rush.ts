/**
 * The category of recruitment's own notifications: a follow-up due, a
 * prospect gone quiet (#5934), and word that its cards stopped (#5985). It
 * has no switch in the notification settings, as a chat reminder's `reminder`
 * has none: each one is work someone took on, so muting it would mean
 * dropping the work, not the noise. Not in `NOTIFICATION_CATEGORIES`, so no
 * stored row can mute it.
 */
export const RUSH_NOTIFICATION_CATEGORY = 'rush';
