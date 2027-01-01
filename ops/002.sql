BEGIN;
CREATE TABLE IF NOT EXISTS archive_migrations(version int PRIMARY KEY,applied timestamptz DEFAULT now());
CREATE OR REPLACE FUNCTION protect_journal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable journal'; END $$;
DROP TRIGGER IF EXISTS protect_journal ON decision;
CREATE TRIGGER protect_journal BEFORE UPDATE OR DELETE ON decision FOR EACH ROW EXECUTE FUNCTION protect_journal();
CREATE INDEX IF NOT EXISTS history_lookup ON decision(folio, version DESC) INCLUDE(actor,"at");
INSERT INTO archive_migrations(version) VALUES (2) ON CONFLICT DO NOTHING;
COMMIT;
