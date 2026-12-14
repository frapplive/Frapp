-- Takes back the two console_reader functions 20261214165014 added for Beta Watch.
-- Paul, 2026-12-14: no console login reads the app databases (staging or production),
-- so nothing may call them and the channel-text read goes with them.
drop function if exists console_reader.dev_channel_messages(timestamptz);
drop function if exists console_reader.table_scans();
