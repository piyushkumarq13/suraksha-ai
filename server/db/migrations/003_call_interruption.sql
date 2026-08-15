-- Prompt 5: mark an AI call message as interrupted by citizen barge-in.
-- Additive column only; existing rows default to "not interrupted".
ALTER TABLE call_messages ADD COLUMN was_interrupted INTEGER NOT NULL DEFAULT 0;