-- Speed › API no longer reads the app's databases (#7943). Paul, 2026-12-14: no console login reads them, so the role
-- these tables were filled through (`console_reader`, supabase/migrations 20261214200518) is gone and the hourly read
-- with it. Drops the two tables of the databases' statements and the "database" rows of the load reads.
drop table if exists console.db_top_queries;
drop table if exists console.db_query_totals;
delete from console.api_load_reads where source = 'database';
alter table console.api_load_reads drop constraint if exists api_load_reads_source_check;
alter table console.api_load_reads add constraint api_load_reads_source_check check (source in ('cloud-run', 'members'));
