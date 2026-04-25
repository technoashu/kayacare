// Kaya session state — localStorage only, never sent to a server.
//
// A "session" is one caregiver-patient interaction bracketed by explicit
// consent. We record the caregiver's acknowledgement that consent was
// obtained verbally, plus minimal patient identification (initials only,
// no full names). Everything lives in the caregiver's own browser.
//
// Rationale: per-session consent is a GDPR Art 9 requirement when
// processing voice that may contain health information. Kaya doesn't
// persist the audio, but the *act of asking* is what distinguishes a
// clinical tool from a toy translator.
//
// Storage key: kaya.session (current), kaya.sessions.history (last 20
// ended sessions for the dashboard "past sessions" list — localStorage
// only, never sent to a server, GDPR stays clean because data lives on
// the caregiver's own device).

const SESSION_KEY  = 'kaya.session';
const HISTORY_KEY  = 'kaya.sessions.history';
const HISTORY_CAP  = 20;

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function startSession({
  patientInitials,
  caregiverName = '',
  patientLang = 'de',
  patientGender = null,       // 'female' | 'male' | 'non_binary' | 'private' | null
  careContext = '',           // free text, up to 500 chars — anything to remember
  consentType = 'verbal',     // 'verbal' | 'proxy'
  proxyAgreedBy = '',         // free text, only set if consentType === 'proxy'
}) {
  const session = {
    id: 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    patientInitials: patientInitials.trim().slice(0, 12),
    caregiverName:   caregiverName.trim().slice(0, 40),
    patientLang,
    patientGender,
    careContext:     (careContext || '').trim().slice(0, 500),
    consentType,
    proxyAgreedBy:   (proxyAgreedBy || '').trim().slice(0, 80),
    startedAt:       Date.now(),
    translationCount: 0,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function endSession() {
  const s = getSession();
  if (!s) return null;
  const summary = {
    ...s,
    endedAt: Date.now(),
    durationMs: Date.now() - s.startedAt,
  };
  localStorage.removeItem(SESSION_KEY);
  archiveToHistory(summary);
  return summary;
}

// Push a closed session to the rolling history (newest first, capped at
// HISTORY_CAP). Best-effort — silent on storage errors so a quota issue
// can't break endSession. Strips the free-text careContext on archive
// since past notes are not surfaced in the UI today and shouldn't sit
// around indefinitely.
function archiveToHistory(summary) {
  try {
    const existing = getSessionHistory();
    const lean = {
      id:               summary.id,
      patientInitials:  summary.patientInitials,
      patientLang:      summary.patientLang,
      patientGender:    summary.patientGender,
      consentType:      summary.consentType,
      startedAt:        summary.startedAt,
      endedAt:          summary.endedAt,
      durationMs:       summary.durationMs,
      translationCount: summary.translationCount || 0,
    };
    const next = [lean, ...existing].slice(0, HISTORY_CAP);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch { /* best-effort — never break end-session */ }
}

export function getSessionHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearSessionHistory() {
  try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
}

// Increment translation count on the current session. No-op if no session.
// Called from the translator and practice pages after each successful call.
export function bumpTranslationCount() {
  const s = getSession();
  if (!s) return;
  s.translationCount = (s.translationCount || 0) + 1;
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Render the active session banner into a host element. Returns a destroy
// fn that stops the timer and removes listeners. Banner auto-refreshes the
// duration every second. If there's no active session, renders a softer
// "start a session" prompt instead.
export function mountSessionBanner(hostEl, { onEndSession } = {}) {
  let tickHandle = null;

  const render = () => {
    const s = getSession();
    if (!s) {
      hostEl.innerHTML = `
        <div class="session-banner session-banner--inactive">
          <div class="session-banner__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </div>
          <div class="session-banner__main">
            <div class="session-banner__label">No active patient session</div>
            <div class="session-banner__sub">Start a patient session to record verbal consent on your device.</div>
          </div>
          <a href="/app/consent/" class="session-banner__cta">Start a session →</a>
        </div>`;
      if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
      return;
    }

    const dur = formatDuration(Date.now() - s.startedAt);
    hostEl.innerHTML = `
      <div class="session-banner session-banner--active">
        <div class="session-banner__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
        <div class="session-banner__main">
          <div class="session-banner__label">Session with ${escapeHtml(s.patientInitials)}</div>
          <div class="session-banner__sub"><span class="session-banner__timer">${dur}</span> · ${s.translationCount} translations · ${s.patientLang.toUpperCase()} speaker</div>
        </div>
        <button type="button" class="session-banner__cta session-banner__cta--end" data-action="end">End</button>
      </div>`;

    const endBtn = hostEl.querySelector('[data-action="end"]');
    endBtn?.addEventListener('click', () => {
      const summary = endSession();
      if (onEndSession) onEndSession(summary);
      render();
    });

    if (!tickHandle) {
      tickHandle = setInterval(() => {
        const t = hostEl.querySelector('.session-banner__timer');
        const cur = getSession();
        if (!cur) { render(); return; }
        if (t) t.textContent = formatDuration(Date.now() - cur.startedAt);
      }, 1000);
    }
  };

  render();
  return () => { if (tickHandle) clearInterval(tickHandle); };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
