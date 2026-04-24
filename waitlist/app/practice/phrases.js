// Hand-curated German phrases a migrant caregiver actually hears in a care
// home or hospital. Phrased the way elderly patients / colleagues really say
// them — short, imperative, sometimes fragmented — not textbook German.
//
// `en` is the *reference meaning* used for scoring. It's deliberately a
// natural paraphrase, not a word-for-word translation — we're scoring
// comprehension, not literal translation skill.
//
// `tip` surfaces the one medical/idiomatic landmine in the phrase. Shown
// after the user submits, whether they got it right or not.

export const PRACTICE_PHRASES = [
  // --- Handover (between shifts) ---
  {
    id: 'h1', category: 'Handover',
    de: 'Frau Müller hatte heute Nacht Atemnot.',
    en: 'Mrs Müller had shortness of breath last night.',
    tip: '"Atemnot" is the clinical word for dyspnea — not just "out of breath". Flag it.',
  },
  {
    id: 'h2', category: 'Handover',
    de: 'Herr Schmidt ist heute Morgen gestürzt.',
    en: 'Mr Schmidt fell this morning.',
    tip: 'Any fall gets documented. "gestürzt" = fell.',
  },
  {
    id: 'h3', category: 'Handover',
    de: 'Die Bewohnerin in Zimmer 12 hat Fieber.',
    en: 'The resident in room 12 has a fever.',
    tip: '"Bewohnerin" = female resident. Care homes use this, not "Patientin".',
  },
  {
    id: 'h4', category: 'Handover',
    de: 'Der Blutdruck war erhöht, 170 zu 95.',
    en: 'Blood pressure was elevated, 170 over 95.',
    tip: '"Blutdruck" = BP. "zu" here is "over" — 170/95.',
  },

  // --- Patient symptoms (what the patient tells you) ---
  {
    id: 's1', category: 'Symptoms',
    de: 'Mir ist schlecht und schwindlig.',
    en: 'I feel nauseous and dizzy.',
    tip: '"Mir ist schlecht" = "I feel sick/nauseous", not "I am bad".',
  },
  {
    id: 's2', category: 'Symptoms',
    de: 'Ich habe starke Schmerzen im Rücken.',
    en: 'I have strong pain in my back.',
    tip: '"Schmerzen" = pain. Ask: scharf (sharp), dumpf (dull), brennend (burning)?',
  },
  {
    id: 's3', category: 'Symptoms',
    de: 'Ich kann heute nicht aufstehen.',
    en: "I can't get up today.",
    tip: '"aufstehen" = get up / stand up. Often a mobility or pain flag — investigate.',
  },
  {
    id: 's4', category: 'Symptoms',
    de: 'Mir ist kalt, ich brauche eine Decke.',
    en: "I'm cold, I need a blanket.",
    tip: '"Decke" = blanket. Elderly residents cool quickly — keep blankets in reach.',
  },

  // --- Medication instructions ---
  {
    id: 'm1', category: 'Medication',
    de: 'Die Tablette nehmen Sie bitte nach dem Essen.',
    en: 'Please take the tablet after meals.',
    tip: '"nach dem Essen" = after meals. Opposite: "auf nüchternen Magen" = on an empty stomach.',
  },
  {
    id: 'm2', category: 'Medication',
    de: 'Zweimal täglich, morgens und abends.',
    en: 'Twice daily, morning and evening.',
    tip: '"täglich" = daily. On charts you\'ll also see "b.i.d." for twice daily.',
  },
  {
    id: 'm3', category: 'Medication',
    de: 'Sie haben eine neue Salbe verschrieben bekommen.',
    en: 'You have been prescribed a new ointment.',
    tip: '"Salbe" = ointment (topical). "verschrieben" = prescribed.',
  },
  {
    id: 'm4', category: 'Medication',
    de: 'Nicht auf nüchternen Magen.',
    en: 'Not on an empty stomach.',
    tip: '"nüchtern" = fasting / empty. Critical for meds that irritate the stomach.',
  },

  // --- Mobility / ADLs ---
  {
    id: 'b1', category: 'Mobility',
    de: 'Können Sie sich bitte auf die Seite drehen?',
    en: 'Can you please turn on your side?',
    tip: 'Repositioning is routine — prevents bedsores (Dekubitus).',
  },
  {
    id: 'b2', category: 'Mobility',
    de: 'Wir müssen umlagern, sonst gibt es Dekubitus.',
    en: 'We need to reposition, otherwise there will be a bedsore.',
    tip: '"Umlagern" = repositioning. "Dekubitus" = pressure ulcer / bedsore.',
  },
  {
    id: 'b3', category: 'Mobility',
    de: 'Ich helfe Ihnen beim Aufstehen.',
    en: "I'll help you get up.",
    tip: 'Standard transfer phrase — always announce before lifting.',
  },
  {
    id: 'b4', category: 'Mobility',
    de: 'Halten Sie sich am Geländer fest.',
    en: 'Hold on to the railing.',
    tip: '"Geländer" = railing / handrail. Fall-prevention phrase.',
  },

  // --- Emergencies / doctor ---
  {
    id: 'e1', category: 'Emergency',
    de: 'Rufen Sie bitte sofort den Arzt.',
    en: 'Please call the doctor immediately.',
    tip: '"sofort" = immediately. When you hear this, act — don\'t wait for handover.',
  },
  {
    id: 'e2', category: 'Emergency',
    de: 'Die Sauerstoffsättigung ist auf 88 gefallen.',
    en: 'The oxygen saturation has fallen to 88.',
    tip: '"Sauerstoffsättigung" = SpO2. Anything below 92 usually needs action.',
  },
  {
    id: 'e3', category: 'Emergency',
    de: 'Sie hat einen Verdacht auf Harnwegsinfekt.',
    en: 'There is a suspected urinary tract infection.',
    tip: '"Verdacht auf" = suspected. "Harnwegsinfekt" = UTI — common in elderly care.',
  },
  {
    id: 'e4', category: 'Emergency',
    de: 'Bitte dokumentieren Sie das in der Patientenakte.',
    en: 'Please document this in the patient record.',
    tip: '"Patientenakte" = patient file. Everything clinical gets written down.',
  },
];
