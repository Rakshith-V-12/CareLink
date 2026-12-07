/**
 * CareAI Assistant Service
 * ------------------------
 * Powers the CareAI Pharmacy & Health Assistant (`POST /api/careai/chat`).
 *
 * Strategy:
 *  1. Collects live, user-scoped context from CareLink's MySQL services
 *     (live pharmacy stock, doctors, and the signed-in patient/pharmacist's data).
 *  2. If `GEMINI_API_KEY` is configured in the environment, forwards the
 *     conversation + live CareLink context to Gemini (`gemini-2.5-flash`)
 *     for natural, grounded responses (with safe medical guardrails).
 *  3. Otherwise (or if the external LLM call fails), uses CareLink's
 *     built-in intent + medicine knowledge + live-DB engine so every
 *     question receives a relevant, specific, and helpful answer.
 */

const inventoryService = require('./inventoryService');
const appointmentService = require('./appointmentService');
const prescriptionService = require('./prescriptionService');
const orderService = require('./orderService');
const patientExtrasService = require('./patientExtrasService');
const userService = require('./userService');

// Common medicine general-information knowledge base (non-prescriptive)
const MEDICINE_KB = [
  {
    keys: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol', 'tylenol'],
    name: 'Paracetamol (Acetaminophen)',
    use: 'Commonly used to relieve mild-to-moderate pain (headache, body ache, toothache) and reduce fever.',
    howToTake: 'Can be taken with or without food with a glass of water. Avoid taking multiple products that also contain paracetamol (such as combination cold/flu tablets).',
    caution: 'Exceeding the recommended daily limit can harm the liver. Consult a doctor if you have liver disease or drink alcohol regularly.',
    storage: 'Store in a cool, dry place below 25°C away from moisture and direct sunlight.',
  },
  {
    keys: ['ibuprofen', 'brufen', 'advil', 'motrin', 'combiflam'],
    name: 'Ibuprofen (NSAID)',
    use: 'Used to reduce inflammation, swelling, fever, and pain such as muscle aches, headaches, or dental pain.',
    howToTake: 'Best taken with or right after food or milk to reduce stomach irritation.',
    caution: 'Avoid on an empty stomach or if you have stomach ulcers, kidney problems, or NSAID-sensitive asthma unless advised by a doctor.',
    storage: 'Keep in a cool, dry place below 25°C, tightly closed.',
  },
  {
    keys: ['amoxicillin', 'amox', 'augmentin', 'mox'],
    name: 'Amoxicillin (Antibiotic)',
    use: 'A penicillin-type antibiotic prescribed for bacterial infections (such as ear, throat, chest, or urinary tract infections). It does not treat viral infections like the common cold.',
    howToTake: 'Take evenly spaced doses and complete the full prescribed course even if you feel better early.',
    caution: 'Requires a valid doctor prescription. Inform your doctor immediately if you have a penicillin allergy or develop a skin rash.',
    storage: 'Store capsules/tablets below 25°C in a dry place. Reconstituted liquid suspensions usually require refrigeration—check the pharmacy label.',
  },
  {
    keys: ['azithromycin', 'azithral', 'zithromax', 'azee'],
    name: 'Azithromycin (Antibiotic)',
    use: 'A macrolide antibiotic prescribed for certain bacterial respiratory, ear, and skin infections.',
    howToTake: 'Usually taken once daily, with or without food, for the exact number of days prescribed by your doctor.',
    caution: 'Requires a prescription. Do not stop early or share antibiotics.',
    storage: 'Store tablets at room temperature away from heat and humidity.',
  },
  {
    keys: ['cetirizine', 'cetzine', 'zyrtec', 'okacet', 'levocetirizine'],
    name: 'Cetirizine (Antihistamine)',
    use: 'Relieves allergy symptoms such as sneezing, runny nose, watery eyes, itching, and hives.',
    howToTake: 'Usually taken once daily, often in the evening because it can cause mild drowsiness in some people.',
    caution: 'Avoid alcohol and be careful while driving if you feel sleepy after taking it.',
    storage: 'Store at room temperature in a dry place.',
  },
  {
    keys: ['omeprazole', 'pantoprazole', 'pan 40', 'pan-d', 'omez', 'rabeprazole', 'prilosec'],
    name: 'Omeprazole / Pantoprazole (PPI Antacid)',
    use: 'Reduces stomach acid to relieve acid reflux (GERD), heartburn, and stomach ulcers.',
    howToTake: 'Typically taken 30–60 minutes before a meal (usually before breakfast) swallowed whole—do not crush delayed-release capsules/tablets.',
    caution: 'Long-term use should be reviewed by a doctor.',
    storage: 'Store in a cool, dry place away from moisture.',
  },
  {
    keys: ['metformin', 'glycomet', 'glucophage'],
    name: 'Metformin',
    use: 'First-line prescription medicine used to help control blood sugar levels in Type 2 diabetes.',
    howToTake: 'Take with meals to minimize stomach upset or nausea. Swallow extended-release tablets whole.',
    caution: 'Requires a doctor’s prescription and periodic blood/kidney monitoring. Limit heavy alcohol intake.',
    storage: 'Store below 25°C in a moisture-proof container.',
  },
  {
    keys: ['insulin', 'lantus', 'novorapid', 'humalog', 'mixtard'],
    name: 'Insulin',
    use: 'A hormone therapy prescribed to regulate blood glucose levels in diabetes.',
    howToTake: 'Use the exact dose, type, and injection timing prescribed by your doctor. Rotate injection sites to prevent skin lumps.',
    caution: 'Monitor blood sugar regularly and watch for signs of low blood sugar (sweating, shakiness, dizziness). Never share pens or needles.',
    storage: 'Store unopened insulin in a refrigerator at 2°C–8°C (never freeze). Once opened, most insulin pens can be kept at room temperature (<25°C–30°C) for up to 28 days—check your specific brand label.',
  },
  {
    keys: ['amlodipine', 'amlong', 'norvasc', 'telmisartan', 'losartan'],
    name: 'Blood Pressure Medicine (e.g., Amlodipine / Losartan / Telmisartan)',
    use: 'Prescribed to lower high blood pressure (hypertension) and protect heart and kidney health.',
    howToTake: 'Take at the same time every day—even when you feel completely fine—because high blood pressure often has no symptoms.',
    caution: 'Do not stop suddenly without consulting your doctor. Stand up slowly if you feel lightheaded.',
    storage: 'Store in a cool, dry place away from direct light.',
  },
  {
    keys: ['atorvastatin', 'rosuvastatin', 'lipitor', 'atorva'],
    name: 'Atorvastatin / Rosuvastatin (Statin)',
    use: 'Prescribed to lower LDL ("bad") cholesterol and triglycerides and reduce cardiovascular risk.',
    howToTake: 'Taken once daily with or without food, as directed by your doctor.',
    caution: 'Report unexplained muscle pain, tenderness, or weakness to your doctor.',
    storage: 'Store below 25°C in a dry place.',
  },
  {
    keys: ['aspirin', 'ecosprin', 'disprin'],
    name: 'Aspirin',
    use: 'Used in low doses (as prescribed) to prevent blood clots, or in standard doses for pain/fever relief in adults.',
    howToTake: 'Take with food or water to protect the stomach lining.',
    caution: 'Not recommended for children/teenagers with viral fever (risk of Reye’s syndrome). Consult a doctor if you have bleeding disorders or ulcers.',
    storage: 'Keep tightly closed in a cool, dry place—moisture breaks down aspirin.',
  },
  {
    keys: ['vitamin d', 'vitamin d3', 'cholecalciferol', 'd3'],
    name: 'Vitamin D3 (Cholecalciferol)',
    use: 'Supports bone strength, calcium absorption, and immune health.',
    howToTake: 'Best absorbed when taken with a meal containing some healthy fats.',
    caution: 'Follow your doctor’s dosing schedule (daily or weekly) to avoid taking excess Vitamin D.',
    storage: 'Store below 25°C away from heat and light.',
  },
  {
    keys: ['vitamin c', 'ascorbic', 'limcee', 'celin'],
    name: 'Vitamin C (Ascorbic Acid)',
    use: 'Antioxidant vitamin that supports immune function, skin repair, and iron absorption.',
    howToTake: 'Can be taken with or after meals; drink plenty of water.',
    caution: 'Very high doses can occasionally cause mild stomach upset.',
    storage: 'Keep container tightly closed away from humidity.',
  },
  {
    keys: ['vitamin b12', 'methylcobalamin', 'b12', 'neurobion'],
    name: 'Vitamin B12 (Methylcobalamin)',
    use: 'Supports nerve health, red blood cell formation, and energy metabolism.',
    howToTake: 'Usually taken once daily with water, with or without food.',
    caution: 'Ask your doctor about blood level checks if you have persistent fatigue or tingling.',
    storage: 'Store in a cool, dry place protected from light.',
  },
  {
    keys: ['ors', 'electral', 'oral rehydration'],
    name: 'Oral Rehydration Salts (ORS)',
    use: 'Replaces lost water and essential electrolytes during diarrhea, vomiting, or heat dehydration.',
    howToTake: 'Dissolve the entire sachet in the exact amount of clean drinking water stated on the packet and sip frequently.',
    caution: 'Discard any unused prepared solution after 24 hours. Seek medical care if dehydration is severe.',
    storage: 'Store dry sachets in a cool, dry place.',
  },
  {
    keys: ['salbutamol', 'albuterol', 'asthalin', 'inhaler', 'budecort'],
    name: 'Inhaler (e.g., Salbutamol / Asthma Inhaler)',
    use: 'Delivers medicine directly to the airways to relieve or prevent wheezing and shortness of breath.',
    howToTake: 'Shake well (if metered-dose), exhale fully, inhale slowly while pressing, and hold your breath for ~10 seconds. Rinse your mouth after steroid inhalers.',
    caution: 'If you need a rescue inhaler much more often than usual, contact a doctor promptly.',
    storage: 'Keep at room temperature away from heat or flames; keep the cap on.',
  },
  {
    keys: ['levothyroxine', 'thyronorm', 'eltroxin', 'thyroid'],
    name: 'Levothyroxine (Thyroid Hormone)',
    use: 'Prescribed to treat an underactive thyroid (hypothyroidism).',
    howToTake: 'Take on an empty stomach first thing in the morning with plain water, 30–60 minutes before breakfast, tea/coffee, calcium, or iron supplements.',
    caution: 'Requires regular TSH blood tests so your doctor can keep the dose right.',
    storage: 'Store tightly closed in a cool, dry place away from light.',
  },
  {
    keys: ['iron', 'ferrous', 'folic acid', 'orofer', 'autrin'],
    name: 'Iron & Folic Acid Supplements',
    use: 'Helps prevent or treat iron-deficiency anemia and supports red blood cell production.',
    howToTake: 'Better absorbed with Vitamin C (e.g., citrus), and best separated from tea, coffee, or calcium supplements by ~2 hours. Take with light food if it upsets your stomach.',
    caution: 'Keep strictly out of reach of children. Dark stools are a harmless common effect.',
    storage: 'Store in a cool, dry, child-resistant container.',
  },
  {
    keys: ['antacid', 'digene', 'gelusil', 'eno', 'gaviscon'],
    name: 'Antacids',
    use: 'Provide fast, temporary relief from acidity, heartburn, and indigestion by neutralizing stomach acid.',
    howToTake: 'Take after meals or at bedtime as directed. Chew chewable tablets well before swallowing.',
    caution: 'Separate antacids from other medicines by at least 2 hours, as they can affect absorption.',
    storage: 'Store at room temperature; do not freeze liquid suspensions.',
  },
];

// Symptom guidance (never diagnoses or prescribes; always encourages booking a doctor)
const SYMPTOM_GUIDES = [
  {
    keys: ['fever', 'temperature', 'chills', 'high temp'],
    label: 'fever',
    guidance:
      'For general comfort while you arrange medical care: rest, drink plenty of fluids (water, ORS, clear soups), wear light clothing, and use a cool damp cloth on your forehead. Seek prompt care if the fever is very high (>103°F / 39.4°C), lasts more than 2–3 days, or comes with severe headache, stiff neck, rash, or confusion.',
  },
  {
    keys: ['headache', 'migraine', 'head pain', 'head hurts'],
    label: 'headache',
    guidance:
      'General self-care tips: rest in a quiet, dimly lit room, hydrate well, reduce screen glare, and try a cool or warm compress on your forehead/neck. Seek urgent care if a headache is sudden and severe ("thunderclap"), follows a head injury, or comes with vision changes, fever, or weakness.',
  },
  {
    keys: ['cough', 'cold', 'runny nose', 'sore throat', 'sneezing', 'congestion', 'flu'],
    label: 'cough, cold, or sore throat',
    guidance:
      'General comfort measures: drink warm fluids (water, herbal tea, warm salt-water gargles for a sore throat), try steam inhalation, get plenty of rest, and stay hydrated. Consult a doctor if symptoms worsen after 5–7 days, or if you have high fever, wheezing, or shortness of breath.',
  },
  {
    keys: ['stomach', 'acidity', 'heartburn', 'gastric', 'indigestion', 'bloating', 'abdominal'],
    label: 'stomach discomfort or acidity',
    guidance:
      'General tips: eat smaller, bland meals, avoid spicy/oily foods and caffeine, stay upright for 2–3 hours after eating, and sip water slowly. Book a doctor visit if pain is severe, localized (especially lower right), persistent, or accompanied by fever or vomiting.',
  },
  {
    keys: ['diarrhea', 'loose motion', 'vomiting', 'nausea', 'food poisoning'],
    label: 'nausea, vomiting, or diarrhea',
    guidance:
      'The top priority is preventing dehydration: sip Oral Rehydration Salts (ORS) or clear fluids frequently, and stick to light, bland foods (like bananas, rice, toast) once tolerated. Seek medical attention if you cannot keep fluids down, notice blood in stool, have a high fever, or symptoms last over 2 days.',
  },
  {
    keys: ['rash', 'itching', 'allergy', 'allergic', 'hives', 'skin'],
    label: 'skin rash or allergy symptoms',
    guidance:
      'Avoid scratching, use a gentle fragrance-free moisturizer or cool compress, and avoid any suspected trigger (new food, detergent, or cosmetic). Seek emergency care immediately if a rash comes with swelling of the lips/face/tongue or trouble breathing.',
  },
  {
    keys: ['dizzy', 'dizziness', 'vertigo', 'lightheaded', 'fatigue', 'tired', 'weakness'],
    label: 'dizziness or fatigue',
    guidance:
      'Sit or lie down safely until the sensation passes, hydrate well, and avoid standing up too quickly. Because dizziness and persistent fatigue have many causes (dehydration, anemia, blood pressure, ear issues), a doctor evaluation is the safest next step.',
  },
  {
    keys: ['sleep', 'insomnia', 'cant sleep', "can't sleep", 'sleepless'],
    label: 'trouble sleeping',
    guidance:
      'Helpful sleep hygiene habits: keep a consistent bedtime, avoid caffeine after mid-afternoon, dim screens 1 hour before bed, and keep your room cool and dark. If poor sleep persists for weeks, consult a doctor before starting any sleep aid.',
  },
  {
    keys: ['back pain', 'joint pain', 'knee pain', 'muscle pain', 'body ache', 'sprain', 'neck pain'],
    label: 'muscle, back, or joint pain',
    guidance:
      'Rest the affected area, apply a cold pack for fresh swelling (first 24–48 hours) or gentle warmth for stiff muscles, and avoid heavy lifting. Consult a doctor if pain follows an injury, radiates down the leg/arm, causes numbness, or does not improve.',
  },
  {
    keys: ['blood pressure', 'bp high', 'bp low', 'hypertension'],
    label: 'blood pressure',
    guidance:
      'Rest quietly for 5 minutes before re-checking your BP with a properly sized cuff, limit excess salt, and never skip or double prescribed BP medicines. Seek urgent care if BP is dangerously high (≥180/120) or accompanied by chest pain, shortness of breath, or vision changes.',
  },
  {
    keys: ['diabetes', 'blood sugar', 'glucose', 'sugar level'],
    label: 'blood sugar management',
    guidance:
      'Track your readings (fasting and post-meal), stay hydrated, eat balanced meals on schedule, and take prescribed diabetes medicines consistently. If you feel shaky, sweaty, or confused (possible low blood sugar), check your sugar immediately and take fast-acting carbs if low.',
  },
  {
    keys: ['stress', 'anxiety', 'anxious', 'panic', 'depressed', 'mental health'],
    label: 'stress or anxiety',
    guidance:
      'Try slow box breathing (inhale 4s, hold 4s, exhale 4s, hold 4s), step away from stressors for a few minutes, and talk with someone you trust. A CareLink doctor can connect you with safe, supportive professional care.',
  },
];

const EMERGENCY_KEYS = [
  'chest pain',
  'heart attack',
  'cant breathe',
  "can't breathe",
  'difficulty breathing',
  'shortness of breath',
  'stroke',
  'unconscious',
  'fainted',
  'severe bleeding',
  'overdose',
  'poisoning',
  'suicide',
  'suicidal',
  'seizure',
  'choking',
  'swollen tongue',
  'anaphylaxis',
];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'it', 'its', 'this', 'that',
  'can', 'could', 'should', 'would', 'will', 'do', 'does', 'did', 'have', 'has', 'had',
  'what', 'which', 'who', 'where', 'when', 'why', 'how', 'tell', 'about', 'give', 'show',
  'for', 'of', 'in', 'on', 'at', 'to', 'from', 'with', 'without', 'by', 'or', 'and', 'but',
  'if', 'any', 'some', 'all', 'please', 'pls', 'help', 'need', 'want', 'know', 'check',
  'medicine', 'medicines', 'med', 'meds', 'drug', 'drugs', 'tablet', 'tablets', 'capsule',
  'available', 'availability', 'stock', 'in-stock', 'price', 'cost', 'buy', 'order', 'pharmacy',
]);

function normalizeText(text) {
  return String(text || '').trim().replace(/\s+/g, ' ');
}

function includesAny(lower, keywords) {
  return keywords.some((kw) => lower.includes(kw));
}

function formatDateShort(value) {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function extractSearchTerms(lower) {
  return lower
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function findMatchingInventory(allListings, lower, kbEntry) {
  if (!Array.isArray(allListings) || allListings.length === 0) return [];
  const terms = extractSearchTerms(lower);
  const kbKeys = kbEntry ? kbEntry.keys : [];

  return allListings.filter((item) => {
    const haystack = `${item.medicine_name || ''} ${item.generic_name || ''} ${item.category || ''} ${item.pharmacy_name || ''}`.toLowerCase();
    if (kbKeys.some((k) => haystack.includes(k))) return true;
    return terms.some((t) => haystack.includes(t));
  });
}

function formatStockList(items, limit = 4) {
  return items
    .slice(0, limit)
    .map(
      (m) =>
        `• ${m.medicine_name}${m.strength ? ` (${m.strength})` : ''} — ${m.stock_quantity} in stock at ${m.pharmacy_name || 'Partner Pharmacy'}, ₹${Number(m.unit_price).toFixed(2)}${m.requires_prescription ? ' [Rx required]' : ''}`
    )
    .join('\n');
}

/**
 * Optional Gemini LLM call when GEMINI_API_KEY is configured.
 * Uses native Node 20 fetch so no extra npm dependency is required.
 */
async function tryGeminiReply({ message, history, user, contextSummary }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const systemInstruction = [
    'You are CareAI, the friendly, accurate pharmacy and healthcare assistant inside the CareLink app.',
    `The signed-in user is ${user.full_name} (role: ${user.role}).`,
    'Rules:',
    '- Be concise, warm, and genuinely helpful (usually 2–5 short sentences or brief bullet points).',
    '- You CAN share general medicine information (uses, how to take, side effects, storage, interactions), general wellness/self-care tips, CareLink app guidance, and the live CareLink database facts provided below.',
    '- You MUST NOT diagnose medical conditions or prescribe medicines or personal dosages. For symptoms or prescriptions, give safe general guidance and advise booking a CareLink doctor.',
    '- For medical emergencies (chest pain, breathing difficulty, overdose, severe bleeding, stroke signs), immediately urge calling emergency services (108 / 112 / 911).',
    '- Only cite stock quantities, prices, appointments, or prescriptions that appear in the Live CareLink Context below. Never invent stock numbers.',
    '',
    'Live CareLink Context:',
    contextSummary,
  ].join('\n');

  const contents = [];
  if (Array.isArray(history)) {
    for (const turn of history.slice(-6)) {
      if (!turn || !turn.text) continue;
      contents.push({
        role: turn.sender === 'user' ? 'user' : 'model',
        parts: [{ text: String(turn.text).slice(0, 800) }],
      });
    }
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 380,
        },
      }),
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    const replyText = json?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();
    return replyText || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function generateCareAIReply(user, rawMessage, history = []) {
  const clean = normalizeText(rawMessage);
  if (!clean) {
    return {
      reply: 'Please type a question about medicines, symptoms, stock availability, or your CareLink records.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  const lower = clean.toLowerCase();
  const isPatient = user.role === 'patient';
  const isPharmacist = user.role === 'pharmacist';

  // 1. Always check emergency red flags first (instant, no network delay)
  if (includesAny(lower, EMERGENCY_KEYS)) {
    return {
      reply:
        '⚠️ This sounds like a potential medical emergency. Please call your local emergency number immediately (108 / 112 in India, or 911) or go to the nearest emergency room right away. Do not wait for an online chat response.',
      showBookCta: false,
      source: 'safety-guard',
    };
  }

  // Fetch live inventory once (fast & lightweight) so both Gemini and built-in engine can use real data
  let allMedicines = [];
  try {
    allMedicines = await inventoryService.browseAvailableMedicines({});
  } catch {
    allMedicines = [];
  }

  // 2. If GEMINI_API_KEY is configured, gather compact live context and ask Gemini
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    const contextLines = [];
    if (allMedicines.length > 0) {
      contextLines.push(
        'Available pharmacy stock:\n' + formatStockList(allMedicines, 12)
      );
    } else {
      contextLines.push('Available pharmacy stock: No medicines currently listed.');
    }

    if (isPatient) {
      try {
        const [appts, rxs, orders, alarms] = await Promise.all([
          appointmentService.listAppointments(user).catch(() => []),
          prescriptionService.listPrescriptions(user).catch(() => []),
          orderService.listOrders(user).catch(() => []),
          patientExtrasService.listAlarms(user.profile_id).catch(() => []),
        ]);
        contextLines.push(`Patient appointments (${appts.length}): ${appts.slice(0, 3).map((a) => `${a.doctor_name} (${a.status}, ${formatDateShort(a.appointment_datetime)})`).join('; ') || 'none'}`);
        contextLines.push(`Patient prescriptions (${rxs.length}): ${rxs.slice(0, 3).map((r) => `${r.diagnosis} by ${r.doctor_name}`).join('; ') || 'none'}`);
        contextLines.push(`Patient orders (${orders.length}): ${orders.slice(0, 3).map((o) => `Order #${o.id} (${o.status}, ₹${Number(o.total_amount).toFixed(2)})`).join('; ') || 'none'}`);
        contextLines.push(`Patient medication reminders (${alarms.length}): ${alarms.slice(0, 5).map((a) => `${a.medicine_name} at ${a.alarm_time || ''} ${a.period || ''}`.trim()).join('; ') || 'none'}`);
      } catch {
        // ignore
      }
    }

    const llmReply = await tryGeminiReply({
      message: clean,
      history,
      user,
      contextSummary: contextLines.join('\n'),
    });
    if (llmReply) {
      const mentionsDoctor = /book.*doctor|consult.*doctor|appointment/i.test(llmReply);
      return {
        reply: llmReply,
        showBookCta: isPatient && mentionsDoctor,
        source: 'gemini',
      };
    }
  }

  // 3. Built-in Smart CareAI Engine (live MySQL + rich medical/pharmacy knowledge)

  // 3a. Greetings & small talk
  if (/^(hi|hello|hey|good morning|good afternoon|good evening|namaste|yo|hola)\b[!.\s]*$/i.test(clean)) {
    const firstName = (user.full_name || 'there').split(' ')[0];
    return {
      reply: isPharmacist
        ? `Hello ${firstName}! I’m CareAI. I can check your low-stock or expiring inventory, summarize pending orders, answer drug storage & safety questions, or look up general medicine info. What would you like to check?`
        : `Hello ${firstName}! I’m CareAI, your CareLink assistant. You can ask me about any medicine (uses, side effects, storage, live pharmacy stock), check your appointments/prescriptions/orders/reminders, find CareLink doctors, or ask general health questions. How can I help?`,
      showBookCta: false,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['thank you', 'thanks', 'thx', 'appreciate it'])) {
    return {
      reply: 'You’re welcome! Let me know if you have any other questions about your medicines, orders, or appointments.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['who are you', 'what can you do', 'your capabilities', 'how do you work'])) {
    return {
      reply: isPharmacist
        ? 'I’m CareAI, your CareLink pharmacy assistant. Try asking:\n• "Show my low stock medicines"\n• "Any medicines expiring soon?"\n• "Show my pending orders"\n• "How should I store insulin?"\n• "Tell me about Amoxicillin"'
        : 'I’m CareAI, your CareLink assistant! Here’s what I can help with:\n• Live pharmacy stock & prices (e.g., "Is Paracetamol available?" or "List all medicines")\n• General medicine info, storage & missed-dose tips (e.g., "Tell me about Metformin")\n• Your live records ("My appointments", "My prescriptions", "My orders", "My reminders", "My allergies")\n• Finding CareLink doctors ("Find a cardiologist" or "List doctors")\n• General self-care tips for common symptoms',
      showBookCta: false,
      source: 'built-in',
    };
  }

  // 3b. Pharmacist-specific live queries
  if (isPharmacist && includesAny(lower, ['low stock', 'out of stock', 'restock', 'expir', 'inventory', 'my stock'])) {
    try {
      const inv = await inventoryService.listPharmacyInventory(user.profile_id);
      if (inv.length === 0) {
        return {
          reply: 'Your pharmacy inventory is currently empty. You can add medicines individually or in bulk from the Inventory tab.',
          showBookCta: false,
          source: 'built-in',
        };
      }
      if (lower.includes('expir')) {
        const now = Date.now();
        const soonMs = 60 * 24 * 60 * 60 * 1000;
        const expiring = inv.filter((i) => i.expiry_date && new Date(i.expiry_date).getTime() - now <= soonMs);
        if (expiring.length === 0) {
          return {
            reply: `Good news! None of your ${inv.length} inventory items are expiring within the next 60 days.`,
            showBookCta: false,
            source: 'built-in',
          };
        }
        return {
          reply: `Expiring soon (within 60 days) — ${expiring.length} item(s):\n` +
            expiring.slice(0, 6).map((i) => `• ${i.medicine_name} (Batch ${i.batch_number || 'N/A'}) — expires ${formatDateShort(i.expiry_date)}, Qty: ${i.stock_quantity}`).join('\n'),
          showBookCta: false,
          source: 'built-in',
        };
      }
      if (lower.includes('low stock') || lower.includes('out of stock') || lower.includes('restock')) {
        const low = inv.filter((i) => Number(i.stock_quantity) <= 15);
        if (low.length === 0) {
          return {
            reply: `All ${inv.length} medicines in your inventory are well stocked (above 15 units each).`,
            showBookCta: false,
            source: 'built-in',
          };
        }
        return {
          reply: `Low-stock alert (${low.length} item(s) with ≤15 units):\n` +
            low.slice(0, 6).map((i) => `• ${i.medicine_name} — ${i.stock_quantity} left (₹${Number(i.unit_price).toFixed(2)})`).join('\n'),
          showBookCta: false,
          source: 'built-in',
        };
      }
      return {
        reply: `You currently have ${inv.length} medicine(s) in your pharmacy inventory:\n` +
          inv.slice(0, 6).map((i) => `• ${i.medicine_name} — ${i.stock_quantity} in stock, ₹${Number(i.unit_price).toFixed(2)}`).join('\n'),
        showBookCta: false,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3c. Live personal account queries: Appointments
  if (isPatient && includesAny(lower, ['my appointment', 'upcoming appointment', 'next appointment', 'booked appointment', 'my booking', 'when is my visit'])) {
    try {
      const appts = await appointmentService.listAppointments(user);
      if (appts.length === 0) {
        return {
          reply: 'You don’t have any appointments booked yet. You can book one anytime from the Book appointment tab.',
          showBookCta: true,
          source: 'built-in',
        };
      }
      const list = appts
        .slice(0, 4)
        .map((a) => `• Dr. ${a.doctor_name} (${a.doctor_specialization || 'General'}) — ${formatDateShort(a.appointment_datetime)} [${a.status}]`)
        .join('\n');
      return {
        reply: `Here are your recent/upcoming appointments (${appts.length} total):\n${list}`,
        showBookCta: false,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3d. Live personal account queries: Prescriptions
  if (isPatient && includesAny(lower, ['my prescription', 'my rx', 'prescribed to me', 'what did the doctor prescribe', 'active prescription'])) {
    try {
      const rxs = await prescriptionService.listPrescriptions(user);
      if (rxs.length === 0) {
        return {
          reply: 'You don’t have any prescriptions recorded yet. Once a CareLink doctor completes your consultation, your prescription will appear in the Prescriptions tab.',
          showBookCta: true,
          source: 'built-in',
        };
      }
      const list = rxs
        .slice(0, 3)
        .map((rx) => {
          const meds = (rx.items || []).map((i) => `${i.medicine_name} (${i.frequency || i.dosage_instructions})`).join(', ');
          return `• ${rx.diagnosis} — Dr. ${rx.doctor_name} (${formatDateShort(rx.created_at)})${meds ? `\n  Medicines: ${meds}` : ''}`;
        })
        .join('\n');
      return {
        reply: `Your recent prescriptions (${rxs.length} total):\n${list}\nYou can view or print full details in the Prescriptions tab.`,
        showBookCta: false,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3e. Live personal account queries: Orders
  if (includesAny(lower, ['my order', 'pending order', 'order status', 'where is my order', 'track order', 'delivery status'])) {
    try {
      const orders = await orderService.listOrders(user);
      if (orders.length === 0) {
        return {
          reply: isPharmacist
            ? 'You currently have no medicine orders in your queue.'
            : 'You haven’t placed any medicine orders yet. Browse live stock in the Order medicines tab to place an order.',
          showBookCta: false,
          source: 'built-in',
        };
      }
      const filtered = lower.includes('pending')
        ? orders.filter((o) => o.status === 'pending' || o.status === 'confirmed')
        : orders;
      const shown = (filtered.length > 0 ? filtered : orders).slice(0, 4);
      const list = shown
        .map((o) => `• Order #${o.id} — ${o.status.toUpperCase()} · ₹${Number(o.total_amount).toFixed(2)} (${formatDateShort(o.created_at)})`)
        .join('\n');
      return {
        reply: `Here ${shown.length === 1 ? 'is your latest order' : `are your recent orders (${orders.length} total)`}:\n${list}`,
        showBookCta: false,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3f. Live personal account queries: Reminders / Alarms
  if (isPatient && includesAny(lower, ['my reminder', 'my alarm', 'medication schedule', 'medicine schedule', 'when should i take'])) {
    try {
      const alarms = await patientExtrasService.listAlarms(user.profile_id);
      if (alarms.length === 0) {
        return {
          reply: 'You don’t have any medication reminders set yet. You can add daily alarms in the Reminders tab so CareLink notifies you on time.',
          showBookCta: false,
          source: 'built-in',
        };
      }
      const list = alarms
        .slice(0, 6)
        .map((a) => `• ${a.medicine_name}${a.dosage_note ? ` (${a.dosage_note})` : ''} — ${`${a.alarm_time || ''} ${a.period || ''}`.trim() || 'Daily'} ${a.is_taken ? '✓ Taken' : '⏰ Pending'}`)
        .join('\n');
      return {
        reply: `Your medication reminders (${alarms.length} total):\n${list}`,
        showBookCta: false,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3g. Live personal account queries: Allergies
  if (isPatient && includesAny(lower, ['my allerg', 'recorded allerg'])) {
    try {
      const profile = await userService.getUserProfile(user.id, user.role);
      const allergies = profile?.profile?.allergies;
      return {
        reply: allergies
          ? `Your recorded allergies on CareLink are: ${allergies}. Doctors automatically see this alert on your profile during consultations. You can update it anytime in My profile.`
          : 'You have no allergies recorded on your profile yet. If you have any drug or food allergies, please add them in My profile so your doctors are always alerted.',
        showBookCta: false,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3h. Find Doctors / Specializations (live MySQL query)
  if (includesAny(lower, ['find a doctor', 'find doctor', 'list doctor', 'available doctor', 'which doctor', 'cardiolog', 'dermatolog', 'pediatric', 'orthopedic', 'neurolog', 'gynecolog', 'general physician', 'ent doctor', 'ent specialist', 'psychiatr'])) {
    try {
      const doctors = await userService.listDoctors({});
      if (doctors.length === 0) {
        return {
          reply: 'No doctors are currently listed on CareLink. Please check back shortly.',
          showBookCta: false,
          source: 'built-in',
        };
      }
      const terms = extractSearchTerms(lower).filter((t) => !['doctor', 'doctors', 'find', 'list', 'available', 'book', 'appointment'].includes(t));
      const matched = terms.length > 0
        ? doctors.filter((d) => `${d.full_name} ${d.specialization || ''} ${d.clinic_name || ''}`.toLowerCase().includes(terms[0]))
        : doctors;
      const list = (matched.length > 0 ? matched : doctors)
        .slice(0, 5)
        .map((d) => `• Dr. ${d.full_name} — ${d.specialization || 'General Medicine'}${d.consultation_fee ? ` (₹${Number(d.consultation_fee).toFixed(0)})` : ''}`)
        .join('\n');
      const header = matched.length > 0 && terms.length > 0
        ? `Matching CareLink doctors:`
        : `Available doctors on CareLink (${doctors.length} total):`;
      return {
        reply: `${header}\n${list}`,
        showBookCta: isPatient,
        source: 'built-in',
      };
    } catch {
      // fall through
    }
  }

  // 3i. List ALL available medicines
  if (includesAny(lower, ['list all medicine', 'all medicines', 'what medicines do you have', 'show medicines', 'available medicines', 'medicine list', 'what is in stock', 'whats in stock', "what's in stock"])) {
    if (allMedicines.length === 0) {
      return {
        reply: 'There are currently no medicines listed in stock across partner pharmacies. Please check again soon.',
        showBookCta: false,
        source: 'built-in',
      };
    }
    return {
      reply: `Currently available in CareLink partner pharmacies (${allMedicines.length} listing(s)):\n${formatStockList(allMedicines, 6)}\nYou can browse and order any of these from the Order medicines tab.`,
      showBookCta: false,
      source: 'built-in',
    };
  }

  // 3j. Check specific medicine in Knowledge Base AND/OR Live Pharmacy Stock
  const kbMatch = MEDICINE_KB.find((entry) => includesAny(lower, entry.keys));
  const stockMatches = findMatchingInventory(allMedicines, lower, kbMatch);

  if (kbMatch || stockMatches.length > 0) {
    const parts = [];

    if (kbMatch) {
      if (includesAny(lower, ['store', 'storage', 'keep', 'fridge', 'refrigerat', 'freeze'])) {
        parts.push(`📦 Storage for ${kbMatch.name}: ${kbMatch.storage}`);
      } else if (includesAny(lower, ['side effect', 'caution', 'safe', 'warning', 'risk', 'danger', 'alcohol'])) {
        parts.push(`⚠️ Precautions for ${kbMatch.name}: ${kbMatch.caution}`);
      } else if (includesAny(lower, ['how to take', 'food', 'empty stomach', 'before meal', 'after meal', 'dosage', 'dose'])) {
        parts.push(`💊 Taking ${kbMatch.name}: ${kbMatch.howToTake}\nNote: Always follow the exact dose prescribed by your doctor.`);
      } else {
        parts.push(`💊 ${kbMatch.name}\n• Use: ${kbMatch.use}\n• How to take: ${kbMatch.howToTake}\n• Caution: ${kbMatch.caution}`);
      }
    }

    if (stockMatches.length > 0) {
      parts.push(`🏪 Live pharmacy stock:\n${formatStockList(stockMatches, 3)}`);
    } else if (includesAny(lower, ['available', 'stock', 'price', 'cost', 'buy', 'order', 'have'])) {
      parts.push(`🏪 Live stock: ${kbMatch ? kbMatch.name : 'That medicine'} is not currently listed in stock at CareLink partner pharmacies. You can check the Order medicines tab later or ask a doctor for an alternative.`);
    }

    return {
      reply: parts.join('\n\n'),
      showBookCta: isPatient && includesAny(lower, ['prescribe', 'dose', 'dosage', 'symptom']),
      source: 'built-in',
    };
  }

  // 3k. Explicit stock/price check for an unlisted medicine
  if (includesAny(lower, ['available', 'in stock', 'price of', 'cost of', 'do you have', 'do you sell'])) {
    const sample = allMedicines.slice(0, 4).map((m) => m.medicine_name).join(', ');
    return {
      reply: `I couldn’t find that specific medicine in CareLink’s live pharmacy inventory right now.${sample ? ` Currently in stock: ${sample}.` : ''} You can search all listings in the Order medicines tab.`,
      showBookCta: false,
      source: 'built-in',
    };
  }

  // 3l. Specific symptom guidance (never diagnoses/prescribes; offers Book Doctor CTA)
  const symptomMatch = SYMPTOM_GUIDES.find((s) => includesAny(lower, s.keys));
  if (symptomMatch) {
    return {
      reply: `I can’t diagnose conditions or prescribe medicine, so please consult a CareLink doctor for a proper assessment of your ${symptomMatch.label}.\n\n${symptomMatch.guidance}`,
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  // 3m. Explicit diagnosis / prescription request
  if (includesAny(lower, ['prescribe', 'diagnos', 'what medicine should i take', 'which medicine for', 'recommend a medicine', 'suggest a medicine', 'symptom', 'pain', 'sick', 'ill', 'infection'])) {
    return {
      reply: 'I can’t diagnose a medical condition or prescribe medication, as safe treatment depends on your full medical history and allergies. A CareLink doctor can evaluate your symptoms and issue a verified digital prescription.',
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  // 3n. General medicine safety topics (storage, missed dose, interactions, expiry, food, pregnancy, children)
  if (includesAny(lower, ['missed dose', 'missed a dose', 'miss a dose', 'missed my dose', 'forgot to take', 'forgot my', 'skip a dose', 'skipped dose', 'double dose'])) {
    return {
      reply: 'If you miss a dose, take it as soon as you remember—unless it is almost time for your next scheduled dose. In that case, skip the missed dose and resume your normal schedule. Never take a double dose to make up for a missed one, and check your prescription label or pharmacist for critical medicines (like insulin or blood thinners).',
      showBookCta: false,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['expired', 'expiry', 'expiration', 'past date', 'dispose', 'throw away'])) {
    return {
      reply: 'Do not take expired medicines—they can lose effectiveness or become unsafe (especially antibiotics, insulin, eye drops, and heart medicines). Dispose of them safely through a pharmacy take-back program or sealed in household trash away from children and pets—avoid flushing unless the label specifically instructs it.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['store', 'storage', 'fridge', 'refrigerat', 'heat', 'humidity', 'bathroom'])) {
    return {
      reply: 'General medicine storage tips:\n• Tablets & capsules: keep in a cool, dry place (15°C–25°C) away from bathroom steam and direct sunlight.\n• Insulin & biologics: refrigerate unopened packs at 2°C–8°C (never freeze).\n• Eye drops & liquid syrups: check the label—many expire 28 days after opening.\n• Always keep medicines in their original labeled packaging and out of children’s reach.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['interaction', 'mix', 'together', 'alcohol', 'wine', 'beer', 'drink'])) {
    return {
      reply: 'Some medicines interact with other drugs, herbal supplements, or alcohol—causing drowsiness, liver strain, or reduced effectiveness (for example, alcohol with paracetamol, antibiotics, antihistamines, or sleep/blood-pressure meds). Always share your full list of medicines with your doctor or pharmacist before combining them.',
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['side effect', 'adverse', 'reaction'])) {
    return {
      reply: 'Mild side effects (like slight nausea or drowsiness) sometimes settle as your body adjusts, while taking medicines with food can help stomach upset. Stop and seek prompt medical advice if you notice severe reactions like a rash, swelling, breathing trouble, or persistent vomiting.',
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['pregnant', 'pregnancy', 'breastfeed', 'nursing', 'trimester'])) {
    return {
      reply: 'Many over-the-counter and prescription medicines are not safe during pregnancy or breastfeeding. Always check with your doctor or obstetrician before starting, stopping, or changing any medication or supplement.',
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['child', 'kid', 'baby', 'infant', 'pediatric', 'toddler'])) {
    return {
      reply: 'Children’s medicine doses are based on body weight—not just age—and adult tablets should never be guessed or split without medical guidance. Always use the dosing syringe provided and consult a pediatrician before giving a child any new medicine.',
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['before food', 'after food', 'empty stomach', 'with food', 'with milk'])) {
    return {
      reply: 'Timing with food matters: pain relievers like ibuprofen and diabetes meds like metformin are usually taken with food to protect the stomach, while acid reducers (omeprazole/pantoprazole) and thyroid pills (levothyroxine) work best on an empty stomach 30–60 minutes before breakfast. Always check your prescription instructions.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  // 3o. CareLink App How-To Help
  if (includesAny(lower, ['how to book', 'how do i book', 'book appointment', 'book an appointment', 'schedule appointment'])) {
    return {
      reply: 'To book an appointment: open the "Book appointment" tab, pick a doctor and preferred date/time, add your reason for visit, and submit. You’ll see live status updates under Appointments.',
      showBookCta: isPatient,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['how to order', 'order medicine', 'buy medicine', 'delivery'])) {
    return {
      reply: 'To order medicines: go to the "Order medicines" tab, browse or search live pharmacy stock, add items to your cart, enter your delivery address, and place the order. You can track its status in the Orders tab.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  if (includesAny(lower, ['emergency qr', 'qr code', 'family circle', 'family member', 'consent', '24h', 'print', 'language', 'dark mode', 'theme'])) {
    return {
      reply: 'CareLink features quick guide:\n• Emergency QR & Family Circle: found in your Patient dashboard to share emergency info and add trusted family contacts.\n• Doctor Consent: doctors request 24-hour access to view your full history; you approve or deny from your dashboard.\n• Print Prescriptions: open Prescriptions and click Print on any prescription.\n• Language & Theme: use the EN/HI/KN switcher and sun/moon icon in the top bar.',
      showBookCta: false,
      source: 'built-in',
    };
  }

  // 3p. Topic-aware fallback (never repeats a generic dosage blurb!)
  return {
    reply: `I’m not sure I have specific details on "${clean.slice(0, 80)}${clean.length > 80 ? '…' : ''}" yet. Here are a few ways I can help right away:\n• Ask about a specific medicine (e.g., "Tell me about Ibuprofen" or "Is Amoxicillin available?")\n• Ask about symptoms or medication safety (e.g., "What if I missed a dose?" or "I have a headache")\n• Check your CareLink data ("My appointments", "My prescriptions", "My orders", "List doctors")`,
    showBookCta: isPatient,
    source: 'built-in',
  };
}

module.exports = { generateCareAIReply };
