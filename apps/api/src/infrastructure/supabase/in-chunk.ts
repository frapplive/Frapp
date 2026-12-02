/**
 * Ids per `.in()` filter: 100 UUIDs keep the request URL near 4 KB, under
 * what a proxy in front of PostgREST accepts. A read over more ids than this
 * runs once per chunk.
 */
export const IN_CHUNK = 100;
