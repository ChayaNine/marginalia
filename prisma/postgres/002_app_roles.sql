BEGIN;
-- Server-only credentials are provisioned separately; never store a password
-- in a migration or expose this role through the browser-facing Data API.
CREATE ROLE margidoc_app NOLOGIN NOINHERIT NOCREATEROLE NOCREATEDB NOSUPERUSER NOREPLICATION NOBYPASSRLS;
CREATE ROLE margidoc_preview NOLOGIN NOINHERIT NOCREATEROLE NOCREATEDB NOSUPERUSER NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA "margidoc" TO margidoc_app, margidoc_preview;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "margidoc" TO margidoc_app;
-- A preview health check can query the table but sees no records and cannot
-- create accounts, access document contents, or modify production data.
GRANT SELECT ("id") ON "margidoc"."User" TO margidoc_preview;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['User','Session','UsageEvent','ProcessedStripeEvent','Conversation','Message','RateLimitBucket'] LOOP
    EXECUTE format('CREATE POLICY app_access ON "margidoc".%I FOR ALL TO margidoc_app USING (true) WITH CHECK (true)',t);
  END LOOP;
END $$;
-- Legacy rows have no verifiable owner. Keep them hidden even from the runtime
-- login until an administrator claims them after verifying ownership.
CREATE POLICY app_access ON "margidoc"."Document" FOR ALL TO margidoc_app
  USING ("userId" IS NOT NULL) WITH CHECK ("userId" IS NOT NULL);
CREATE POLICY app_access ON "margidoc"."QuestionSet" FOR ALL TO margidoc_app
  USING ("userId" IS NOT NULL) WITH CHECK ("userId" IS NOT NULL);
CREATE POLICY app_access ON "margidoc"."DocumentFile" FOR ALL TO margidoc_app
  USING (EXISTS (SELECT 1 FROM "margidoc"."Document" d WHERE d.id="documentId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "margidoc"."Document" d WHERE d.id="documentId"));
CREATE POLICY app_access ON "margidoc"."Chunk" FOR ALL TO margidoc_app
  USING (EXISTS (SELECT 1 FROM "margidoc"."Document" d WHERE d.id="documentId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "margidoc"."Document" d WHERE d.id="documentId"));
CREATE POLICY app_access ON "margidoc"."Question" FOR ALL TO margidoc_app
  USING (EXISTS (SELECT 1 FROM "margidoc"."QuestionSet" s WHERE s.id="questionSetId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "margidoc"."QuestionSet" s WHERE s.id="questionSetId"));
CREATE POLICY app_access ON "margidoc"."Answer" FOR ALL TO margidoc_app
  USING (EXISTS (SELECT 1 FROM "margidoc"."Question" q WHERE q.id="questionId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "margidoc"."Question" q WHERE q.id="questionId"));
CREATE POLICY app_access ON "margidoc"."Citation" FOR ALL TO margidoc_app
  USING (EXISTS (SELECT 1 FROM "margidoc"."Answer" a WHERE a.id="answerId")
     AND EXISTS (SELECT 1 FROM "margidoc"."Chunk" c WHERE c.id="chunkId"))
  WITH CHECK (EXISTS (SELECT 1 FROM "margidoc"."Answer" a WHERE a.id="answerId")
     AND EXISTS (SELECT 1 FROM "margidoc"."Chunk" c WHERE c.id="chunkId"));
COMMIT;
