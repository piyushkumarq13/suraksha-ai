-- Prompt 6: AI call in-call actions. Additive columns only.
--  * needs_human_escalation — set by the escalate_to_human() call tool; surfaced
--    as a priority item on the district command dashboard.
--  * call_ended_reason — set when the AI ends the call itself (end_call tool) vs
--    the citizen hanging up, so the audit trail distinguishes the two.
ALTER TABLE call_sessions ADD COLUMN needs_human_escalation INTEGER NOT NULL DEFAULT 0;
ALTER TABLE call_sessions ADD COLUMN call_ended_reason TEXT;
