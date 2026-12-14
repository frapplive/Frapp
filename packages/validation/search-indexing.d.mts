export type SearchSurface = "landing" | "web";
export declare const SEARCH_INDEXING: Readonly<Record<SearchSurface, boolean>>;
export declare function searchRobotsMetadata(
  surface: SearchSurface,
): { readonly index: false; readonly follow: false } | undefined;
export declare function searchIndexingHeaders(surface: SearchSurface): Array<{
  source: string;
  headers: Array<{ key: string; value: string }>;
}>;
