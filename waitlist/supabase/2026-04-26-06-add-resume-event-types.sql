-- =====================================================================
-- Kaya — extend public.ui_event_type for the patient-resume flow.
--
-- Adds two new values:
--
--   session_started — emitted by /app/consent/ when a consent submit
--                     creates a new session in localStorage. Payload:
--                     { resumed: bool } — true if the consent form was
--                     opened with pre-fill query params (i.e. from a
--                     resume tile), false for a brand-new patient.
--
--   patient_switch  — emitted by /app/ when the caregiver taps a resume
--                     tile while a session is already active. The active
--                     session is auto-closed (no confirm modal at POC,
--                     per founder direction 2026-04-26: "in POC just
--                     close — keep the flow super simple").
--
-- Both events flow through pipeline_health automatically (the source
-- 'ui_events' is already heartbeat-monitored). No new tables, no new
-- endpoint — they reuse POST /api/ui-event.
--
-- Validates the patient-as-homepage redesign with one signal:
-- ratio of session_started events with resumed=true to total
-- session_started events. ≥30% over 1 week / 50 starts = redesign was
-- the right call; <30% = caregivers do one-patient-per-session despite
-- the rounds intuition, redesign needs rethink.
-- =====================================================================

alter type public.ui_event_type add value if not exists 'session_started';
alter type public.ui_event_type add value if not exists 'patient_switch';
