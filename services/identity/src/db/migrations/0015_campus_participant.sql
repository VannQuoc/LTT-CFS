ALTER TABLE erasure_completions DROP CONSTRAINT erasure_completions_service_check;
ALTER TABLE erasure_completions ADD CHECK (
  service IN ('content', 'community', 'settings', 'moderation', 'notification', 'media', 'campus')
);
ALTER TABLE data_exports ADD COLUMN include_campus boolean NOT NULL DEFAULT false;
