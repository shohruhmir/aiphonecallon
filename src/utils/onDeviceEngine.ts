import type { AppStateSnapshot, CallOutcome, DeviceModelInfo, RagDocument, Scenario } from '../types';

const CACHE_KEY = 'aica_ondevice_state_v1';
const SYNC_QUEUE_KEY = 'aica_offline_sync_queue_v1';
const MODEL_CACHE_NAME = 'aica-ondevice-models-v1';

// --- Offline State & Sync Queue ---
export function saveStateOfflineCache(state: AppStateSnapshot): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function loadStateOfflineCache(): AppStateSnapshot | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as AppStateSnapshot) : null;
  } catch {
    return null;
  }
}

export interface OfflinePendingCall {
  localId: string;
  createdAt: string;
  payload: {
    numberId: string;
    caller: string;
    durationSec: number;
    ttfaMs: number;
    llmTokens: number;
    utterances: {
      speaker: 'caller' | 'ai' | 'operator';
      text: string;
      tsStartMs: number;
      tsEndMs: number;
      language: 'uz' | 'ru';
    }[];
    fallbackOutcome: CallOutcome;
    enqueueTransfer: boolean;
    engineMode?: 'cloud' | 'on-device';
    localSummary?: string;
    localIntent?: string;
    localSlots?: Record<string, string>;
  };
}

export function getOfflineSyncQueue(): OfflinePendingCall[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflinePendingCall[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineCall(payload: OfflinePendingCall['payload']): OfflinePendingCall[] {
  const queue = getOfflineSyncQueue();
  queue.unshift({
    localId: `local_${Date.now()}`,
    createdAt: new Date().toISOString(),
    payload,
  });
  localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  return queue;
}

export async function flushOfflineSyncQueue(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineSyncQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const remaining: OfflinePendingCall[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      const res = await fetch('/api/ai/finalize-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        synced += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(remaining));
  return { synced, remaining: remaining.length };
}

// --- Browser Cache API for On-Device Model Runtime Bundle ---
export async function cacheOnDeviceModelBundle(model: DeviceModelInfo): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(MODEL_CACHE_NAME);
    const manifest = {
      id: model.id,
      name: model.name,
      version: model.version,
      sizeMb: model.sizeMb,
      checksum: model.checksum,
      cachedAt: new Date().toISOString(),
      runtime: 'on-device-wasm-local',
    };
    await cache.put(
      `/ondevice-models/${model.id}.json`,
      new Response(JSON.stringify(manifest), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
    return true;
  } catch {
    return false;
  }
}

export async function getCachedModelIds(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  try {
    const cache = await caches.open(MODEL_CACHE_NAME);
    const keys = await cache.keys();
    return keys
      .map((req) => req.url.split('/ondevice-models/')[1]?.replace('.json', ''))
      .filter(Boolean) as string[];
  } catch {
    return [];
  }
}

export async function getDeviceStorageEstimate(): Promise<{ usedMb: number; quotaMb: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    return {
      usedMb: Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10,
      quotaMb: Math.round((est.quota || 0) / (1024 * 1024)),
    };
  } catch {
    return null;
  }
}

// --- Local On-Device Uzbek Normalizer & PII Redactor ---
const ONES = ['', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const TENS = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];
const MONTHS: Record<number, string> = {
  1: 'yanvar', 2: 'fevral', 3: 'mart', 4: 'aprel', 5: 'may', 6: 'iyun',
  7: 'iyul', 8: 'avgust', 9: 'sentabr', 10: 'oktabr', 11: 'noyabr', 12: 'dekabr',
};
const ABBR: Record<string, string> = {
  QQS: "qo'shilgan qiymat solig'i",
  STIR: "soliq to'lovchining identifikatsiya raqami",
  JSHSHIR: 'jismoniy shaxsning shaxsiy identifikatsiya raqami',
  MCHJ: "mas'uliyati cheklangan jamiyat",
  AJ: 'aksiyadorlik jamiyati',
  Payme: 'Peymi',
  Click: 'Klik',
  CRM: 'Si-Ar-Em',
};

function numToUz(num: number): string {
  if (num === 0) return 'nol';
  const intPart = Math.floor(Math.abs(num));
  const three = (n: number) => {
    const h = Math.floor(n / 100);
    const t = Math.floor((n % 100) / 10);
    const o = n % 10;
    return [h ? `${ONES[h]} yuz` : '', TENS[t], ONES[o]].filter(Boolean).join(' ');
  };
  const parts: string[] = [];
  const bil = Math.floor(intPart / 1_000_000_000);
  const mil = Math.floor((intPart % 1_000_000_000) / 1_000_000);
  const tho = Math.floor((intPart % 1_000_000) / 1_000);
  const rem = intPart % 1_000;
  if (bil) parts.push(`${three(bil)} milliard`);
  if (mil) parts.push(`${three(mil)} million`);
  if (tho) parts.push(`${three(tho)} ming`);
  if (rem) parts.push(three(rem));
  return parts.join(' ').trim();
}

export function normalizeOnDeviceUz(text: string): string {
  let out = text;
  out = out.replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, (_m, d, mo, y) => {
    const dw = numToUz(parseInt(d, 10));
    const yw = numToUz(parseInt(y, 10));
    const dOrd = /[aeiuo']$/.test(dw) ? `${dw}nchi` : `${dw}inchi`;
    const yOrd = /[aeiuo']$/.test(yw) ? `${yw}nchi` : `${yw}inchi`;
    return `${dOrd} ${MONTHS[parseInt(mo, 10)] || mo} ${yOrd} yil`;
  });
  out = out.replace(/\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g, (phone) =>
    phone
      .replace(/\D/g, '')
      .split('')
      .map((d) => numToUz(parseInt(d, 10)))
      .join(', ')
  );
  out = out.replace(/(\d[\d\s]{0,12}\d|\d)\s*(so'm|сўм|uzs)\b/gi, (_m, a) => {
    const n = parseInt(a.replace(/\s+/g, ''), 10);
    return Number.isNaN(n) ? _m : `${numToUz(n)} so'm`;
  });
  out = out.replace(/\b(QQS|STIR|JSHSHIR|MCHJ|AJ|Payme|Click|CRM)\b/g, (k) => ABBR[k] || k);
  out = out.replace(/\b\d+\b/g, (n) =>
    n.length > 7
      ? n
          .split('')
          .map((d) => numToUz(parseInt(d, 10)))
          .join(' ')
      : numToUz(parseInt(n, 10))
  );
  return out;
}

export function redactOnDevicePii(text: string): string {
  return text
    .replace(/\b(?:\d{4}[\s-]?){3}(\d{4})\b/g, '•••• •••• •••• $1')
    .replace(
      /\b(pin|parol|код|парол[ьи]?|kod|password|cvv|cvc)\s*[:=-]?\s*(\d{3,8}|[A-Za-z0-9!@#$%^&*]{4,16})/gi,
      '$1: [MAXFIY_REDAKSIYA]'
    )
    .replace(/\b\d{14}\b/g, (m) => `••••••••••${m.slice(-4)}`);
}

// --- Local On-Device FSM + RAG Engine (Runs 100% offline on phone CPU) ---
export interface OnDeviceTurnInput {
  callerMessage: string;
  scenario: Scenario;
  ragDocs: RagDocument[];
  currentSlots: Record<string, string>;
  repromptCount: number;
}

export interface OnDeviceTurnOutput {
  replyText: string;
  normalizedTtsText: string;
  detectedLanguage: 'uz' | 'ru';
  intent: string;
  confidence: number;
  extractedSlots: Record<string, string>;
  nextNodeId: string;
  shouldHandoff: boolean;
  handoffReason: string | null;
  ragSourceUsed: string | null;
  repromptIncrement: boolean;
  latencyMs: number;
}

export function runOnDeviceDialogTurn(input: OnDeviceTurnInput): OnDeviceTurnOutput {
  const start = performance.now();
  const clean = redactOnDevicePii(input.callerMessage.trim());
  const lower = clean.toLowerCase();
  const isRu = /[а-яА-ЯёЁ]/.test(clean) && !/[ўқғҳЎҚҒҲ]/.test(clean);
  const lang: 'uz' | 'ru' = isRu ? 'ru' : 'uz';

  const slots = { ...input.currentSlots };
  // Extract order ID only when prefixed with #, order keyword, or -raqamli (avoids matching years like 2026)
  const orderMatch =
    clean.match(/#(\d{3,6})\b/) ||
    clean.match(/(\d{3,6})-raqamli/i) ||
    clean.match(/(?:buyurtma|zakaz|заказ|№)\s*#?(\d{3,6})\b/i) ||
    clean.match(/\b(1045|1048|1052)\b/);
  if (orderMatch) slots.buyurtma_raqami = orderMatch[1];

  const amountMatch = clean.match(/(\d[\d\s]{1,12}\s*(?:so'm|сўм|сум|uzs))/i);
  if (amountMatch) slots.summa = amountMatch[1].trim();

  const paymentMatch = clean.match(/\b(Payme|Click|Uzum|Apelsin)\b/i);
  if (paymentMatch) slots.tolov_turi = paymentMatch[1];

  const nameMatch = clean.match(/(?:ismim|men|меня зовут)\s+([A-ZА-ЯЎҚҒҲa-zа-яўқғҳ']+)/i);
  if (nameMatch) slots.ism = nameMatch[1];

  // 1. Silence / unclear check (FR-D-06 max 3 reprompts)
  if (!clean || clean === '...' || clean.length < 2) {
    const nextReprompt = input.repromptCount + 1;
    if (nextReprompt >= input.scenario.maxReprompts) {
      const replyText =
        lang === 'ru'
          ? 'Не удалось расслышать ответ. Перевожу вас на живого оператора.'
          : 'Sizni eshita olmadim. Mutaxassisga ulayapman, liniyada qoling.';
      return {
        replyText,
        normalizedTtsText: lang === 'uz' ? normalizeOnDeviceUz(replyText) : replyText,
        detectedLanguage: lang,
        intent: 'silence_handoff',
        confidence: 0.99,
        extractedSlots: slots,
        nextNodeId: 'node_transfer',
        shouldHandoff: true,
        handoffReason: '3 marta jimlik (On-Device VAD)',
        ragSourceUsed: null,
        repromptIncrement: true,
        latencyMs: Math.max(2, Math.round(performance.now() - start)),
      };
    }
    const replyText =
      lang === 'ru'
        ? 'Извините, вас плохо слышно. Повторите ваш вопрос, пожалуйста.'
        : 'Kechirasiz, ovozingiz eshitilmadi. Savolingizni qayta ayta olasizmi?';
    return {
      replyText,
      normalizedTtsText: lang === 'uz' ? normalizeOnDeviceUz(replyText) : replyText,
      detectedLanguage: lang,
      intent: 'reprompt',
      confidence: 0.95,
      extractedSlots: slots,
      nextNodeId: 'node_intent',
      shouldHandoff: false,
      handoffReason: null,
      ragSourceUsed: null,
      repromptIncrement: true,
      latencyMs: Math.max(2, Math.round(performance.now() - start)),
    };
  }

  // 2. Handoff keyword check (FR-D-09)
  const matchedHandoff = input.scenario.handoffKeywords.find((kw) => lower.includes(kw.toLowerCase()));
  if (matchedHandoff) {
    const replyText =
      lang === 'ru'
        ? 'Хорошо, я голосовой ассистент, и прямо сейчас перевожу вас на живого оператора.'
        : "Tushunarli, men sun'iy intellekt yordamchiman va sizni darhol tirik operatorga ulayapman.";
    return {
      replyText,
      normalizedTtsText: lang === 'uz' ? normalizeOnDeviceUz(replyText) : replyText,
      detectedLanguage: lang,
      intent: 'operator_handoff',
      confidence: 0.98,
      extractedSlots: slots,
      nextNodeId: 'node_transfer',
      shouldHandoff: true,
      handoffReason: `Kalit so'z: ${matchedHandoff}`,
      ragSourceUsed: null,
      repromptIncrement: false,
      latencyMs: Math.max(3, Math.round(performance.now() - start)),
    };
  }

  // 3. Intent matching
  let matchedIntent = 'general_inquiry';
  for (const intent of input.scenario.intents) {
    if (intent.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      matchedIntent = intent.name;
      break;
    }
  }

  // 4. Local RAG matching
  let bestDoc: RagDocument | null = null;
  let bestScore = 0;
  const words = lower.split(/[\s,?.!]+/).filter((w) => w.length >= 3);

  for (const doc of input.ragDocs) {
    let score = 0;
    const corpus = `${doc.title} ${doc.contentUz} ${doc.contentRu}`.toLowerCase();
    for (const hw of doc.hotwords) {
      if (lower.includes(hw.toLowerCase())) score += 3;
    }
    for (const w of words) {
      if (corpus.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDoc = doc;
    }
  }

  if (!bestDoc || bestScore < 2) {
    const replyText =
      lang === 'ru'
        ? 'Этот вопрос выходит за рамки моей базы знаний. Перевожу вас на оператора.'
        : "Bu savol bo'yicha aniq ma'lumot bazamda yo'q. Sizni operatorga ulayapman.";
    return {
      replyText,
      normalizedTtsText: lang === 'uz' ? normalizeOnDeviceUz(replyText) : replyText,
      detectedLanguage: lang,
      intent: matchedIntent,
      confidence: 0.65,
      extractedSlots: slots,
      nextNodeId: 'node_transfer',
      shouldHandoff: true,
      handoffReason: 'Offline RAG doirasidan tashqari',
      ragSourceUsed: null,
      repromptIncrement: false,
      latencyMs: Math.max(3, Math.round(performance.now() - start)),
    };
  }

  const rawContent = lang === 'ru' ? bestDoc.contentRu : bestDoc.contentUz;
  const clauses = rawContent
    .split(/(?<=[.!?])\s+|;\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Rank individual sentences/clauses so exact order numbers (#1045) or terms win over generic intros
  const rankedClauses = clauses
    .map((clause, idx) => {
      const cLower = clause.toLowerCase();
      let cScore = 0;
      if (slots.buyurtma_raqami && cLower.includes(slots.buyurtma_raqami.toLowerCase())) cScore += 10;
      for (const hw of bestDoc!.hotwords) {
        if (lower.includes(hw.toLowerCase()) && cLower.includes(hw.toLowerCase())) cScore += 4;
      }
      for (const w of words) {
        if (cLower.includes(w)) cScore += 2;
      }
      return { clause, idx, cScore };
    })
    .sort((a, b) => b.cScore - a.cScore || a.idx - b.idx);

  const topClauses =
    rankedClauses[0]?.cScore > 0
      ? rankedClauses
          .filter((c) => c.cScore > 0)
          .slice(0, 2)
          .sort((a, b) => a.idx - b.idx)
          .map((c) => c.clause)
      : clauses.slice(0, 2);

  const replyText = topClauses.join('. ').replace(/\.\.+/g, '.') || rawContent;

  return {
    replyText,
    normalizedTtsText: lang === 'uz' ? normalizeOnDeviceUz(replyText) : replyText,
    detectedLanguage: lang,
    intent: matchedIntent,
    confidence: 0.91,
    extractedSlots: slots,
    nextNodeId: 'node_condition',
    shouldHandoff: false,
    handoffReason: null,
    ragSourceUsed: bestDoc.id,
    repromptIncrement: false,
    latencyMs: Math.max(3, Math.round(performance.now() - start)),
  };
}

// --- Browser Native On-Device Speech Synthesis (Gapiring fallback / offline local speaker) ---
export function speakOnDeviceBrowser(
  text: string,
  lang: 'uz' | 'ru',
  style: 'warm' | 'calm' | 'tired' | 'angry' = 'warm',
  onEnd?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(lang === 'uz' ? normalizeOnDeviceUz(text) : text);
    utter.lang = lang === 'ru' ? 'ru-RU' : 'uz-UZ';
    utter.rate = style === 'tired' ? 0.88 : style === 'angry' ? 1.08 : 1.0;
    utter.pitch = style === 'warm' ? 1.05 : style === 'calm' ? 0.95 : 1.0;

    const voices = window.speechSynthesis.getVoices();
    const matched = voices.find((v) =>
      lang === 'ru' ? v.lang.toLowerCase().startsWith('ru') : v.lang.toLowerCase().startsWith('uz') || v.lang.toLowerCase().startsWith('tr')
    );
    if (matched) utter.voice = matched;
    if (onEnd) {
      utter.onend = onEnd;
      utter.onerror = onEnd;
    }
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopOnDeviceBrowserSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
