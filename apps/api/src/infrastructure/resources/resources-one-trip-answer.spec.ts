import { isBetaOffModule } from '@repo/validation';
import {
  documentsListArgs,
  readDocumentsAnswer,
  readFoldersAnswer,
  titlePattern,
} from './resources-one-trip-answer';
import { resourcesReadPath } from './resources-read-path';
import { isLocalDatabase, resourcesPoolConfig } from './pg-resources.reader';

describe('one-trip Resources reads (#7606)', () => {
  it('sends the search as today read sends it through PostgREST', () => {
    expect(titlePattern('50%_x')).toBe('%50\\%\\_x%');
    // PostgREST reads `*` in an ilike value as `%`; kept, so answers match.
    expect(titlePattern('a*b')).toBe('%a%b%');
  });

  it('tells "every folder" from "the top level"', () => {
    expect(documentsListArgs('c', 'u', { withMinutes: true })).toEqual([
      'c',
      'u',
      false,
      null,
      null,
      true,
    ]);
    expect(
      documentsListArgs('c', 'u', { folder: null, withMinutes: false }),
    ).toEqual(['c', 'u', true, null, null, false]);
    expect(
      documentsListArgs('c', 'u', {
        folder: 'Open',
        search: 'bylaws',
        withMinutes: true,
      }),
    ).toEqual(['c', 'u', true, 'Open', '%bylaws%', true]);
  });

  it('hides a held folder the reader cannot see, and sorts newest first', () => {
    const row = (id: string, created_at: string, held: string | null) =>
      ({ id, created_at, drive_held_folder_id: held }) as never;
    const answer = readDocumentsAnswer({
      documents: [
        {
          row: row('b', '2026-11-01T00:00:00+00:00', 'f1'),
          hide_held_folder: true,
        },
        {
          row: row('a', '2026-11-02T00:00:00+00:00', 'f2'),
          hide_held_folder: false,
        },
      ],
      minutes: [],
    });
    expect(
      answer.documents.map((doc) => [doc.id, doc.drive_held_folder_id]),
    ).toEqual([
      ['a', 'f2'],
      ['b', null],
    ]);
  });

  it('puts the level after the folder row, in display order', () => {
    const folders = readFoldersAnswer([
      {
        row: { id: '2', name: 'B', sort_order: 0 },
        my_level: 'edit',
        my_can_add: true,
      },
      {
        row: { id: '1', name: 'A', sort_order: 0 },
        my_level: 'view',
        my_can_add: false,
      },
    ]);
    expect(folders).toEqual([
      {
        id: '1',
        name: 'A',
        sort_order: 0,
        my_level: 'view',
        my_can_add: false,
      },
      { id: '2', name: 'B', sort_order: 0, my_level: 'edit', my_can_add: true },
    ]);
  });

  it('runs today unless the switch names a or b', () => {
    expect(resourcesReadPath(undefined)).toBe('today');
    expect(resourcesReadPath('A')).toBe('a');
    expect(resourcesReadPath(' b ')).toBe('b');
    expect(resourcesReadPath('pg')).toBe('today');
  });

  // The SQL reads Meetings as on unless the chapter turned it off; a beta-off
  // Meetings would need the SQL told too.
  it('has Meetings on for the beta, as the SQL assumes', () => {
    expect(isBetaOffModule('meetings')).toBe(false);
  });

  it('connects without TLS only on this machine, and drops TLS from the URL', () => {
    expect(isLocalDatabase('postgresql://u:p@127.0.0.1:54322/postgres')).toBe(
      true,
    );
    const hosted = resourcesPoolConfig(
      'postgresql://u:p@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require',
      null,
    );
    expect(hosted.connectionString).not.toContain('sslmode');
    expect(hosted.ssl).toEqual({ rejectUnauthorized: false });
    expect(
      resourcesPoolConfig('postgresql://u:p@db.example:6543/postgres', 'CA')
        .ssl,
    ).toEqual({ ca: 'CA', rejectUnauthorized: true });
  });
});
