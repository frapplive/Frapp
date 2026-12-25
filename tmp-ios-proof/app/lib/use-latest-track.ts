export function useLatestTrack() {
  return track;
}
function track(event: string, properties?: object) {
  (globalThis as { proofLog?: (line: string) => void }).proofLog?.(
    `track ${event} ${JSON.stringify(properties)}`,
  );
}
