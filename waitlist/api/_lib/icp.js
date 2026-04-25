// Kaya ICP definition — Slice D.
//
// ICP = migrant caregivers in Germany. Languages indicating a non-native
// German background (per the persona definition in PROJECT.md) crossed
// with the German levels A1–B2 (beginner | daily | medical).
//
// LOCKED list: changing any entry here requires re-running the 1.4 ICP
// match query over historical data. Don't add/remove silently.
//
// Both sets are exported so query/dashboard code can introspect the
// universe without hard-coding it twice.

export const ICP_PRIMARY_LANGUAGES = new Set([
  // South Asia
  'hi', 'ta', 'te', 'ml', 'kn', 'mr', 'bn', 'ur', 'gu', 'pa', 'as', 'mni', 'ne',
  // SE Asia (Filipino especially per persona)
  'tl', 'ceb', 'ilo', 'vi', 'id', 'th',
  // Arabic / MENA
  'ar', 'fa', 'tr',
  // Africa (Swahili)
  'sw',
  // Eastern Europe
  'pl', 'hu', 'ro', 'uk', 'ru', 'bg',
  // Latin America / Iberia
  'es', 'pt', 'pt-BR',
]);

// ICP German levels = A1–B2 ≈ beginner | daily | medical.
// 'confident' = the safety-check crowd (above ICP). 'skip' = unknown.
export const ICP_GERMAN_LEVELS = new Set(['beginner', 'daily', 'medical']);

export function isICP({ primary_language, german_level }) {
  return ICP_PRIMARY_LANGUAGES.has(primary_language)
      && ICP_GERMAN_LEVELS.has(german_level);
}
