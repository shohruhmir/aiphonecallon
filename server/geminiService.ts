import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { CallSummary, RagDocument, Scenario, Utterance } from '../src/types';
import { normalizeUzbekTextForTts, redactSensitivePii } from './uzbekNormalizer';

// Standard Gemini client for text, structured JSON, and audio transcription
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS (required by speechMetadata/speechConfig)
export const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface DialogTurnRequest {
  callerMessage: string;
  history: { speaker: 'caller' | 'ai'; text: string }[];
  scenario: Scenario;
  ragDocs: RagDocument[];
  currentSlots: Record<string, string>;
  repromptCount: number;
  currentStateId: string;
  preferredLanguage?: 'uz' | 'ru' | 'auto';
}

export interface DialogTurnResponse {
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
  tokensUsed: number;
}

export async function runDialogTurn(req: DialogTurnRequest): Promise<DialogTurnResponse> {
  const start = Date.now();
  const redactedCaller = redactSensitivePii(req.callerMessage);

  const ragContext = req.ragDocs
    .map((doc) => `[${doc.id} | ${doc.title} (${doc.category})]\nUZ: ${doc.contentUz}\nRU: ${doc.contentRu}`)
    .join('\n\n');

  const intentsList = req.scenario.intents
    .map((i) => `- ${i.name}: ${i.description} (kalit so'zlar: ${i.keywords.join(', ')})`)
    .join('\n');

  const nodesList = req.scenario.nodes
    .map((n) => `- ${n.id} (${n.type}): ${n.title}`)
    .join('\n');

  const systemInstruction = `Siz "AI Call Assistant" telefoniya tizimining rasmiy dialog yadrosisiz (FR-D-04, FR-D-08, FR-D-12).
Qoidalar:
1. Siz SUN'IY INTELLEKT yordamchisisiz. Hech qachon o'zingizni tirik inson sifatida tanishtirmang (FR-D-12).
2. Faqat quyidagi Bilim Bazasi (RAG) doirasida javob bering. Agar savol bilim bazasida bo'lmasa yoki murakkab shikoyat bo'lsa, to'qib chiqarmang — "shouldHandoff": true qiling va muloyimlik bilan operatorga ulashni ayting (FR-D-04).
3. Tilni avtomatik aniqlang (FR-D-08): agar abonent rus tilida gapirsa — ruscha, o'zbek tilida gapirsa — o'zbekcha (lotin) javob bering.
4. Agar abonent "${req.scenario.handoffKeywords.join('", "')}" so'zlaridan birini ishlatsa, darhol "shouldHandoff": true qiling (FR-D-09).
5. Agar abonent jim bo'lsa yoki tushunarsiz javob bersa, repromptIncrement = true qiling. Hozirgi qayta so'rash soni: ${req.repromptCount}, maksimum: ${req.scenario.maxReprompts}. Agar ${req.repromptCount + 1} >= ${req.scenario.maxReprompts} bo'lsa, operatorga uzating ("shouldHandoff": true).
6. Javob qisqa, tabiiy telefon nutqiga mos (1–3 gap) bo'lsin, chunki TTS orqali o'qiladi.

Stsenariy FSM tugunlari:
${nodesList}

Biznes-intentlar:
${intentsList}

Bilim Bazasi (RAG):
${ragContext}`;

  const conversationHistory = req.history
    .map((h) => `${h.speaker === 'caller' ? 'Abonent' : 'AI'}: ${h.text}`)
    .join('\n');

  const prompt = `Joriy FSM holati: ${req.currentStateId}
Yig'ilgan slotlar: ${JSON.stringify(req.currentSlots)}
Oldingi suhbat:
${conversationHistory || "(Suhbat endi boshlandi)"}

Abonentning hozirgi gapi: "${redactedCaller}"

Tahlil qiling va JSON formatida javob qaytaring.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          replyText: { type: Type.STRING, description: 'Abonentga aytiladigan telefon javobi (1-3 gap)' },
          detectedLanguage: { type: Type.STRING, description: 'uz yoki ru' },
          intent: { type: Type.STRING, description: 'Aniqlangan intent nomi' },
          confidence: { type: Type.NUMBER, description: '0.0 dan 1.0 gacha ishonch darajasi' },
          slotsList: {
            type: Type.ARRAY,
            description: 'Topilgan slotlar ro‘yxati (ism, telefon, manzil, buyurtma_raqami)',
            items: {
              type: Type.OBJECT,
              properties: {
                key: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['key', 'value'],
            },
          },
          nextNodeId: { type: Type.STRING, description: 'Keyingi FSM node id' },
          shouldHandoff: { type: Type.BOOLEAN, description: 'Operatorga uzatish kerakmi' },
          handoffReason: { type: Type.STRING, description: 'Uzatish sababi yoki bo‘sh matn' },
          ragSourceUsed: { type: Type.STRING, description: 'Ishlatilgan RAG hujjat ID yoki nom, yoki bo‘sh' },
          repromptIncrement: { type: Type.BOOLEAN, description: 'Abonent jim yoki tushunarsiz gapirgan bo‘lsa true' },
        },
        required: [
          'replyText',
          'detectedLanguage',
          'intent',
          'confidence',
          'slotsList',
          'nextNodeId',
          'shouldHandoff',
          'handoffReason',
          'ragSourceUsed',
          'repromptIncrement',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    replyText: string;
    detectedLanguage: string;
    intent: string;
    confidence: number;
    slotsList: { key: string; value: string }[];
    nextNodeId: string;
    shouldHandoff: boolean;
    handoffReason: string;
    ragSourceUsed: string;
    repromptIncrement: boolean;
  };

  const extractedSlots: Record<string, string> = { ...req.currentSlots };
  for (const item of parsed.slotsList || []) {
    if (item.key && item.value) {
      extractedSlots[item.key] = redactSensitivePii(item.value);
    }
  }

  const lang: 'uz' | 'ru' = parsed.detectedLanguage === 'ru' ? 'ru' : 'uz';
  const replyText = parsed.replyText || 'Kechirasiz, qayta ayta olasizmi?';
  const normalizedTtsText = lang === 'uz' ? normalizeUzbekTextForTts(replyText) : replyText;

  return {
    replyText,
    normalizedTtsText,
    detectedLanguage: lang,
    intent: parsed.intent || 'general_inquiry',
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.9,
    extractedSlots,
    nextNodeId: parsed.nextNodeId || 'node_condition',
    shouldHandoff: Boolean(parsed.shouldHandoff),
    handoffReason: parsed.handoffReason ? parsed.handoffReason : null,
    ragSourceUsed: parsed.ragSourceUsed ? parsed.ragSourceUsed : null,
    repromptIncrement: Boolean(parsed.repromptIncrement),
    latencyMs: Date.now() - start,
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 420,
  };
}

export async function synthesizeSpeech(
  text: string,
  voiceId: 'uz_female_01' | 'uz_male_01' | 'ru_female_01' = 'uz_female_01',
  lang: 'uz' | 'ru' = 'uz',
  voiceRole: 'operator' | 'assistant' = 'operator',
  voiceStyle: 'warm' | 'calm' | 'tired' | 'angry' = 'warm'
): Promise<{ base64Wav: string; normalizedText: string; latencyMs: number }> {
  const start = Date.now();
  const normalizedText = lang === 'uz' ? normalizeUzbekTextForTts(text) : text;

  const voiceMap: Record<string, string> = {
    uz_female_01: 'Kore',
    uz_male_01: 'Charon',
    ru_female_01: 'Zephyr',
  };

  const styleMapRu: Record<string, string> = {
    warm: 'тёплый, дружелюбный тон',
    calm: 'спокойный, ровный тон',
    tired: 'слегка уставший тон',
    angry: 'строгий, сердитый тон',
  };
  const styleMapUz: Record<string, string> = {
    warm: 'iliq, samimiy ohangda',
    calm: 'xotirjam, vazmin ohangda',
    tired: 'biroz charchagan ohangda',
    angry: 'jiddiy, jahldor ohangda',
  };

  const roleRu = voiceRole === 'operator' ? 'оператор колл-центра' : 'голосовой ассистент';
  const roleUz = voiceRole === 'operator' ? 'koll-markaz operatori' : 'ovozli yordamchi';

  const stylePrompt =
    lang === 'ru'
      ? `Чёткий голос (${roleRu}) на русском языке, ${styleMapRu[voiceStyle] || styleMapRu.warm}`
      : `Aniq o'zbek tilidagi ${roleUz}, ${styleMapUz[voiceStyle] || styleMapUz.warm}`;

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: normalizedText,
            speechMetadata: {
              style: stylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voiceMap[voiceId] || 'Kore',
          },
        },
      },
    },
  });

  const base64Wav = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Wav) {
    throw new Error('TTS audio generation returned empty payload');
  }

  return {
    base64Wav,
    normalizedText,
    latencyMs: Date.now() - start,
  };
}

export async function transcribeAudio(
  base64Audio: string,
  mimeType: string
): Promise<{ text: string; redactedText: string; latencyMs: number }> {
  const start = Date.now();
  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Audio,
          },
        },
        {
          text: "Transcribe this phone call audio accurately in Uzbek (Latin script) or Russian, preserving exact numbers and order IDs.",
        },
      ],
    },
  });

  const rawText = (response.text ?? '').trim();
  return {
    text: rawText,
    redactedText: redactSensitivePii(rawText),
    latencyMs: Date.now() - start,
  };
}

export async function summarizeCall(
  callId: string,
  utterances: Pick<Utterance, 'speaker' | 'redactedText'>[],
  fallbackOutcome: CallSummary['outcome']
): Promise<CallSummary> {
  const transcript = utterances
    .map((u) => `${u.speaker.toUpperCase()}: ${u.redactedText}`)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Quyidagi telefon suhbati transkripti asosida qisqa tahliliy xulosa tuzing:\n\n${transcript}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: { type: Type.STRING },
          summary: { type: Type.STRING, description: "O'zbek tilida 1-2 gaplik aniq xulosa" },
          sentiment: { type: Type.STRING, description: 'positive, neutral, yoki negative' },
          outcome: {
            type: Type.STRING,
            description: 'ai_resolved, transferred, callback_requested, voicemail, spam_blocked, yoki dropped',
          },
          slotsList: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                key: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['key', 'value'],
            },
          },
        },
        required: ['intent', 'summary', 'sentiment', 'outcome', 'slotsList'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    intent: string;
    summary: string;
    sentiment: string;
    outcome: string;
    slotsList: { key: string; value: string }[];
  };

  const slots: Record<string, string> = {};
  for (const item of parsed.slotsList || []) {
    if (item.key && item.value) slots[item.key] = item.value;
  }

  const validSentiment =
    parsed.sentiment === 'positive' || parsed.sentiment === 'negative' ? parsed.sentiment : 'neutral';

  const validOutcomes = [
    'ai_resolved',
    'transferred',
    'callback_requested',
    'voicemail',
    'spam_blocked',
    'dropped',
  ];

  const outcome = validOutcomes.includes(parsed.outcome)
    ? (parsed.outcome as CallSummary['outcome'])
    : fallbackOutcome;

  return {
    callId,
    intent: parsed.intent || 'general_inquiry',
    slots,
    summary: parsed.summary || 'Suhbat yakunlandi.',
    sentiment: validSentiment,
    outcome,
  };
}
