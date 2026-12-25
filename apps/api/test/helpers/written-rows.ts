import type { Row } from '@repo/observability';

/** The rows a chunk of stdout holds, as whatever reads the log finds them; none in a log line. */
export function rowsIn(chunk: unknown): Row[] {
  return String(chunk)
    .split('\n')
    .filter((line) => line.startsWith('{"lake":1'))
    .flatMap(
      (line) =>
        JSON.parse((JSON.parse(line) as { rows: string }).rows) as Row[],
    );
}

/** Every row written while `run` runs. */
export async function rowsWritten(run: () => unknown): Promise<Row[]> {
  const rows: Row[] = [];
  const write = jest
    .spyOn(process.stdout, 'write')
    .mockImplementation((chunk, _encoding, taken) => {
      rows.push(...rowsIn(chunk));
      taken?.();
      return true;
    });
  try {
    await run();
  } finally {
    write.mockRestore();
  }
  return rows;
}
