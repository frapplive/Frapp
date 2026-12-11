import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolConfig } from 'pg';
import type {
  IResourcesOneTripReader,
  OneTripDocuments,
  OneTripDocumentsQuery,
  OneTripFolder,
} from '#domain/repositories/resources-one-trip-reader.interface';
import { countedTrip, noteReadPath } from '../observability/request-trips';
import {
  documentsListArgs,
  readDocumentsAnswer,
  readFoldersAnswer,
} from './resources-one-trip-answer';
import {
  DOCUMENT_FOLDERS_STATEMENT,
  DOCUMENTS_LIST_STATEMENT,
} from './resources-pg-statements';

/**
 * The connection string Way B reads with (#7606, PROOF ONLY): a login that is
 * a member of `resources_reader`, through Supabase's transaction pooler
 * (port 6543) on a hosted project, or the local database on this machine.
 * Never the service role's, and never a superuser's.
 */
export const RESOURCES_DATABASE_URL_ENV = 'RESOURCES_PROOF_DATABASE_URL';

/**
 * How many connections this instance may hold to the pooler. One API
 * instance runs on one vCPU; Supabase's transaction pooler multiplexes them
 * onto the database's own few connections, and a read holds one only for its
 * statement.
 */
export const RESOURCES_POOL_MAX = 5;

/** True for a database on this machine, which a developer or a test uses. */
export function isLocalDatabase(databaseUrl: string): boolean {
  let host: string;
  try {
    host = new URL(databaseUrl).hostname;
  } catch {
    return false;
  }
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

/**
 * The pool's options. TLS as `apps/console/src/db.ts` decides it: none on this
 * machine; otherwise encrypted, and the server's identity checked only when
 * Supabase's CA certificate is supplied (`RESOURCES_PROOF_DATABASE_CA`).
 * `sslmode` and the rest are dropped from the URL, since `pg` lets them
 * replace the `ssl` option beside it. No statement is named, so nothing is
 * prepared on a pooled connection that the next transaction may not get.
 */
export function resourcesPoolConfig(
  databaseUrl: string,
  ca: string | null,
): PoolConfig {
  const url = new URL(databaseUrl);
  for (const name of [
    'sslmode',
    'ssl',
    'sslcert',
    'sslkey',
    'sslrootcert',
    'uselibpqcompat',
  ]) {
    url.searchParams.delete(name);
  }
  return {
    connectionString: url.toString(),
    max: RESOURCES_POOL_MAX,
    idleTimeoutMillis: 120_000,
    connectionTimeoutMillis: 10_000,
    // A read past this is a fault, not a slow list.
    statement_timeout: 30_000,
    application_name: 'frapp-api-resources',
    ssl: isLocalDatabase(databaseUrl)
      ? false
      : ca
        ? { ca, rejectUnauthorized: true }
        : { rejectUnauthorized: false },
  };
}

/**
 * Way B (#7606, PROOF ONLY): each Resources read is one parameterized
 * statement on a direct, pooled Postgres connection, as a login that may read
 * only what the statement names. The same statement as Way A's SQL function
 * (`resources-pg-statements.ts`), without PostgREST in between.
 */
@Injectable()
export class PgResourcesReader
  implements IResourcesOneTripReader, OnModuleDestroy
{
  readonly path = 'b' as const;
  private readonly logger = new Logger(PgResourcesReader.name);
  private pool: Pool | null = null;

  /** The pool, made on the first read so an API on another path opens none. */
  private connection(): Pool {
    if (this.pool) return this.pool;
    const url = process.env[RESOURCES_DATABASE_URL_ENV];
    if (!url) {
      throw new Error(
        `${RESOURCES_DATABASE_URL_ENV} is not set; Way B can't read without it`,
      );
    }
    const pool = new Pool(
      resourcesPoolConfig(url, process.env.RESOURCES_PROOF_DATABASE_CA ?? null),
    );
    // An idle client's error (the pooler closed it) must not end the process.
    pool.on('error', (error) =>
      this.logger.warn(`Resources pool: ${error.message}`),
    );
    this.pool = pool;
    return pool;
  }

  private async one(text: string, values: unknown[]): Promise<unknown> {
    noteReadPath(this.path);
    const pool = this.connection();
    const result = await countedTrip(
      'db',
      () => pool.query<{ answer: unknown }>(text, values),
      'pg',
    );
    return result.rows[0]?.answer;
  }

  async listDocuments(
    chapterId: string,
    userId: string,
    query: OneTripDocumentsQuery,
  ): Promise<OneTripDocuments> {
    return readDocumentsAnswer(
      await this.one(
        `select (${DOCUMENTS_LIST_STATEMENT}) as answer`,
        documentsListArgs(chapterId, userId, query),
      ),
    );
  }

  async listFolders(
    chapterId: string,
    userId: string,
  ): Promise<OneTripFolder[]> {
    return readFoldersAnswer(
      await this.one(`select (${DOCUMENT_FOLDERS_STATEMENT}) as answer`, [
        chapterId,
        userId,
      ]),
    );
  }

  async onModuleDestroy(): Promise<void> {
    // Nest calls this once per token the instance is provided under (this
    // class and `RESOURCES_ONE_TRIP_READER`), and a pool ends once.
    const pool = this.pool;
    this.pool = null;
    await pool?.end();
  }
}
