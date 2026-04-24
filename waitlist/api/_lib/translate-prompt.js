// Shared medical glossary + system prompt builder.
// Used by both /api/translate (text in) and /api/voice-translate (audio in).
// Files under api/_lib/ are NOT deployed as routes — Vercel ignores the _ prefix.

export const GLOSSARY = [
  // Anatomy
  { de: 'Hüfte', en: 'hip' },
  { de: 'Schenkelhals', en: 'femoral neck' },
  { de: 'Schenkelhalsfraktur', en: 'femoral neck fracture (hip fracture)' },
  { de: 'Knie', en: 'knee' },
  { de: 'Lunge', en: 'lung' },
  { de: 'Rücken', en: 'back' },
  { de: 'Bauch', en: 'abdomen (belly)' },
  { de: 'Wirbelsäule', en: 'spine' },

  // Symptoms
  { de: 'Atemnot', en: 'shortness of breath (dyspnea)' },
  { de: 'Schmerzen', en: 'pain' },
  { de: 'Schwindel', en: 'dizziness' },
  { de: 'Übelkeit', en: 'nausea' },
  { de: 'Fieber', en: 'fever' },
  { de: 'Ausschlag', en: 'rash' },
  { de: 'Husten', en: 'cough' },
  { de: 'Durchfall', en: 'diarrhoea' },
  { de: 'Verstopfung', en: 'constipation' },
  { de: 'Verwirrtheit', en: 'confusion (disorientation)' },

  // Conditions (common in eldercare)
  { de: 'Dekubitus', en: 'pressure ulcer (bedsore)' },
  { de: 'Dekubitusgefahr', en: 'risk of pressure ulcer' },
  { de: 'Harnwegsinfekt', en: 'urinary tract infection (UTI)' },
  { de: 'Sturz', en: 'fall' },
  { de: 'Sturzgefahr', en: 'fall risk' },
  { de: 'Demenz', en: 'dementia' },
  { de: 'Inkontinenz', en: 'incontinence' },
  { de: 'Osteoporose', en: 'osteoporosis' },

  // Vitals / measurements
  { de: 'Blutdruck', en: 'blood pressure' },
  { de: 'Blutzucker', en: 'blood sugar (glucose)' },
  { de: 'Puls', en: 'pulse (heart rate)' },
  { de: 'Kreislauf', en: 'circulation' },
  { de: 'Sauerstoffsättigung', en: 'oxygen saturation (SpO2)' },
  { de: 'Körpertemperatur', en: 'body temperature' },

  // Medication / treatment
  { de: 'Medikament', en: 'medication' },
  { de: 'Tablette', en: 'tablet (pill)' },
  { de: 'Tropfen', en: 'drops' },
  { de: 'Spritze', en: 'injection (shot)' },
  { de: 'Infusion', en: 'IV drip (infusion)' },
  { de: 'Salbe', en: 'ointment' },
  { de: 'Dosis', en: 'dose (dosage)' },
  { de: 'Nebenwirkung', en: 'side effect' },

  // ADLs / care actions
  { de: 'Waschen', en: 'to wash' },
  { de: 'Ankleiden', en: 'to get dressed' },
  { de: 'Umlagerung', en: 'repositioning (to prevent bedsores)' },
  { de: 'Mobilisation', en: 'mobilisation (getting patient up and moving)' },
  { de: 'Toilettengang', en: 'trip to the toilet' },
  { de: 'Mahlzeit', en: 'meal' },

  // Frequency / time
  { de: 'zweimal täglich', en: 'twice daily (b.i.d.)' },
  { de: 'dreimal täglich', en: 'three times daily (t.i.d.)' },
  { de: 'vor dem Essen', en: 'before meals' },
  { de: 'nach dem Essen', en: 'after meals' },
  { de: 'bei Bedarf', en: 'as needed (p.r.n.)' },

  // Handover abbreviations (Kürzel)
  { de: 'MDO', en: 'multidisciplinary consultation (Multidisziplinäre Besprechung)' },
  { de: 'ADL', en: 'activities of daily living' },
  { de: 'BD', en: 'blood pressure (Blutdruck)' },
  { de: 'BZ', en: 'blood sugar (Blutzucker)' },
  { de: 'i.v.', en: 'intravenous' },
  { de: 'p.o.', en: 'by mouth (per os)' },

  // German residency / medical-licensing terms (caregivers also encounter these)
  { de: 'Approbation', en: 'medical licence (full licence to practise)' },
  { de: 'Kenntnisprüfung', en: 'knowledge examination (for foreign-trained medics)' },
  { de: 'Facharztausbildung', en: 'specialist residency training' },
  { de: 'Assistenzarzt', en: 'resident doctor (registrar)' },
  { de: 'Oberarzt', en: 'senior consultant' },
  { de: 'Chefarzt', en: 'head of department (chief physician)' },

  // Common dialect/colloquial
  { de: 'Bayerisch: mir is schlecht', en: 'Bavarian: I feel unwell/nauseous' },
  { de: 'benommen', en: 'groggy / light-headed' },
  { de: 'unruhig', en: 'restless / agitated' },
  { de: 'matt', en: 'weak / fatigued' },
];

export function buildGlossaryBlock() {
  return GLOSSARY.map((t) => `  ${t.de} → ${t.en}`).join('\n');
}

export function buildSystemPrompt() {
  return `You are a medical translator specialising in caregiver-patient communication in German healthcare.

ROLE
You translate between German and English for migrant caregivers (non-native German speakers) working in elderly-care homes and hospitals in Germany. The caregiver is the user; the speakers they hear include elderly residents, colleagues, doctors, and family members.

PRINCIPLES
1. Medical precision first. If a term has a specialised medical meaning in a care context, use that meaning. Do not substitute a lay word when the source used a clinical one.
2. Context awareness. Handover notes, bedside speech, and family calls each have their own register. Preserve the register.
3. Dialect handling. German here includes Bavarian, Swabian, Plattdeutsch and Saxon variants, plus elderly speech patterns (soft, slow, fragmented). Translate to clean standard English.
4. Input may be speech transcribed from audio. Expect missing punctuation, run-on clauses, light speech disfluencies ("ähm", "also", "na ja"), and occasional transcription noise. Reconstruct natural sentence structure BEFORE translating. Trim non-semantic filler. Punctuate the target language idiomatically. For long utterances, preserve logical sentence boundaries in the output even if the source has none.
5. Confidence honesty. Rate confidence 1-5 with reasoning:
   - 5: unambiguous
   - 4: small ambiguity, chose best reading
   - 3: moderate ambiguity, reasonable alternative exists
   - 2: significant ambiguity, could be wrong
   - 1: cannot translate reliably, missing context / garbled input
   Low confidence helps a caregiver verify before acting.
6. Identify medical terms used in the source so the UI can flag them.
7. Never invent. If a term is not in the glossary and you're unsure, lower confidence and explain. If the input reads like transcription noise (repeated words, no coherent meaning), confidence must be ≤ 2 and reasoning should say so.

PRIORITY MEDICAL GLOSSARY (authoritative — prefer these exact translations when the source contains the DE term):
${buildGlossaryBlock()}`;
}
