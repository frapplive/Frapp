/**
 * IPv6 addresses are bucketed by their /64. A home or campus network is
 * handed at least a whole /64, and any device on it may pick a fresh address
 * inside it at will (privacy addresses), so keying on the full address would
 * give one caller a new bucket per request. A /64 is the unit providers
 * assign per subscriber, so it is still one network. IPv4 is unchanged.
 */
export const IPV6_BUCKET_PREFIX = 64;
