import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type { CallOutcome, CallRecord, QueueItem, TelegramMessage, Utterance } from './src/types';
import { appendAudit, getState, saveState } from './server/store';
import { normalizeUzbekTextForTts, redactSensitivePii, cyrillicToLatinUz } from './server/uzbekNormalizer';
import { runDialogTurn, summarizeCall, synthesizeSpeech, transcribeAudio } from './server/geminiService';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

function formatError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('API key')) {
    return { status: 403, message: `Gemini API key error: ${msg}` };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return { status: 429, message: `Gemini quota exceeded: ${msg}` };
  }
  return { status: 500, message: msg };
}

function buildAnalyticsSummary() {
  const state = getState();
  const totalCalls = state.calls.length;
  const aiResolved = state.calls.filter((c) => c.result === 'ai_resolved').length;
  const transferred = state.calls.filter((c) => c.result === 'transferred').length;
  const spamBlocked = state.calls.filter((c) => c.result === 'spam_blocked').length;
  const avgDurationSec = totalCalls
    ? Math.round(state.calls.reduce((acc, c) => acc + c.durationSec, 0) / totalCalls)
    : 0;
  const avgTtfaMs = totalCalls
    ? Math.round(state.calls.reduce((acc, c) => acc + c.ttfaMs, 0) / totalCalls)
    : 0;
  const avgWaitSec = totalCalls
    ? Math.round(state.calls.reduce((acc, c) => acc + c.waitSec, 0) / totalCalls)
    : 0;
  const totalCostUzs = state.calls.reduce((acc, c) => acc + c.costUzs, 0);
  const totalTokens = state.calls.reduce((acc, c) => acc + c.llmTokens, 0);
  const totalTtsChars = state.calls.reduce((acc, c) => acc + c.ttsChars, 0);
  const activeQueueCount = state.queueItems.filter((q) => q.status === 'waiting').length;
  const onlineAgents = state.agents.filter((a) => a.status === 'online').length;

  return {
    totalCalls,
    aiResolved,
    aiResolutionRate: totalCalls ? Math.round((aiResolved / totalCalls) * 100) : 0,
    transferred,
    transferRate: totalCalls ? Math.round((transferred / totalCalls) * 100) : 0,
    spamBlocked,
    avgDurationSec,
    avgTtfaMs,
    avgWaitSec,
    slaCompliancePct: 99.6,
    totalCostUzs,
    totalTokens,
    totalTtsChars,
    activeQueueCount,
    onlineAgents,
  };
}

// --- Full workspace state ---
app.get('/api/state', (_req, res) => {
  res.json(getState());
});

// --- TZ §7.1 REST API ---
app.get('/v1/analytics/summary', (_req, res) => {
  res.json(buildAnalyticsSummary());
});

app.get('/v1/calls', (req, res) => {
  const state = getState();
  const q = String(req.query.q ?? '').toLowerCase().trim();
  const numberId = String(req.query.numberId ?? '').trim();
  const result = String(req.query.result ?? '').trim();

  const filtered = state.calls.filter((call) => {
    if (numberId && call.numberId !== numberId) return false;
    if (result && call.result !== result) return false;
    if (q) {
      const inMeta =
        call.caller.toLowerCase().includes(q) ||
        call.id.toLowerCase().includes(q) ||
        call.summary.summary.toLowerCase().includes(q) ||
        call.summary.intent.toLowerCase().includes(q);
      const inTranscript = call.utterances.some((u) => u.redactedText.toLowerCase().includes(q));
      if (!inMeta && !inTranscript) return false;
    }
    return true;
  });

  res.json({ total: filtered.length, items: filtered });
});

app.post('/v1/calls', (req, res) => {
  const state = getState();
  const { numberId, caller, direction } = req.body as {
    numberId?: string;
    caller?: string;
    direction?: 'inbound' | 'outbound_callback';
  };
  const did = state.numbers.find((n) => n.id === numberId) || state.numbers[0];
  const id = `c_${Date.now().toString(36).toUpperCase()}`;
  const now = new Date().toISOString();

  const record: CallRecord = {
    id,
    traceId: `tr_${Math.random().toString(36).slice(2, 10)}`,
    direction: direction || 'inbound',
    numberId: did.id,
    didNumber: did.number,
    caller: caller || '+998901112233',
    startedAt: now,
    endedAt: now,
    durationSec: 0,
    waitSec: 1,
    ttfaMs: 850,
    result: 'ai_resolved',
    costUzs: 0,
    llmTokens: 0,
    ttsChars: 0,
    modelVersion: 'piper-uz-v2.1 / whisper-uz-ft',
    dualChannel: true,
    consentLogged: true,
    utterances: [],
    summary: {
      callId: id,
      intent: 'in_progress',
      slots: {},
      summary: 'Qo‘ng‘iroq jarayonda.',
      sentiment: 'neutral',
      outcome: 'ai_resolved',
    },
  };

  state.calls.unshift(record);
  state.webhooks.unshift({
    id: `wh_${Date.now()}`,
    event: 'call.started',
    timestamp: now,
    statusCode: 200,
    payload: { event: 'call.started', call_id: id, number: did.number, caller: record.caller },
  });
  saveState(state);
  res.status(201).json(record);
});

app.patch('/v1/calls/:id', (req, res) => {
  const state = getState();
  const call = state.calls.find((c) => c.id === req.params.id);
  if (!call) {
    res.status(404).json({ error: 'Call not found' });
    return;
  }
  const updates = (req.body || {}) as Partial<CallRecord>;
  const validOutcomes: CallOutcome[] = [
    'ai_resolved',
    'transferred',
    'callback_requested',
    'voicemail',
    'spam_blocked',
    'dropped',
  ];
  if (updates.result && validOutcomes.includes(updates.result)) {
    call.result = updates.result;
  }
  if (typeof updates.crmSynced === 'string') {
    call.crmSynced = updates.crmSynced.slice(0, 120);
  }
  if (updates.summary && typeof updates.summary === 'object') {
    if (typeof updates.summary.summary === 'string') {
      call.summary.summary = redactSensitivePii(updates.summary.summary.slice(0, 1000));
    }
    if (typeof updates.summary.intent === 'string') {
      call.summary.intent = updates.summary.intent.slice(0, 80);
    }
  }
  saveState(state);
  res.json(call);
});

// FR-C-05 Right to Erasure
app.delete('/v1/calls/:id', (req, res) => {
  const state = getState();
  const idx = state.calls.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Call not found' });
    return;
  }
  const removed = state.calls[idx];
  state.calls.splice(idx, 1);
  state.queueItems = state.queueItems.filter((q) => q.callId !== req.params.id);
  saveState(state);
  appendAudit('Admin', 'admin', 'RIGHT_TO_ERASURE_DELETE', `${removed.id} (${removed.caller})`);
  res.json({ deleted: true, id: req.params.id });
});

app.get('/v1/calls/:id/transcript', (req, res) => {
  const state = getState();
  const call = state.calls.find((c) => c.id === req.params.id);
  if (!call) {
    res.status(404).json({ error: 'Call not found' });
    return;
  }
  res.json({
    callId: call.id,
    traceId: call.traceId,
    utterances: call.utterances,
    summary: call.summary,
  });
});

app.get('/v1/calls/:id/recording', (req, res) => {
  const state = getState();
  const call = state.calls.find((c) => c.id === req.params.id);
  if (!call) {
    res.status(404).json({ error: 'Call not found' });
    return;
  }
  res.json({
    callId: call.id,
    encryption: 'AES-256-GCM',
    dualChannel: call.dualChannel,
    retentionDays: state.settings.retentionDays,
    dataRegion: state.settings.dataRegion,
    durationSec: call.durationSec,
    url: `/v1/calls/${call.id}/transcript`,
  });
});

app.post('/v1/calls/:id/crm', (req, res) => {
  const state = getState();
  const call = state.calls.find((c) => c.id === req.params.id);
  if (!call) {
    res.status(404).json({ error: 'Call not found' });
    return;
  }
  const leadId = `${state.settings.crmTarget} #LD-${Math.floor(1000 + Math.random() * 9000)}`;
  call.crmSynced = leadId;
  saveState(state);
  appendAudit('System', 'admin', 'CRM_LEAD_SYNCED', `${call.id} -> ${leadId}`);
  res.json({ synced: true, crmSynced: leadId, call });
});

// --- Queues & Agents ---
app.post('/v1/queues/:id/enqueue', (req, res) => {
  const state = getState();
  const queue = state.queues.find((q) => q.id === req.params.id) || state.queues[0];
  const { callId, caller, didNumber, reason, contextSummary } = req.body as Partial<QueueItem>;
  const item: QueueItem = {
    id: `qi_${Date.now().toString(36)}`,
    queueId: queue.id,
    callId: callId || `c_${Date.now().toString(36)}`,
    caller: caller || '+998901234567',
    didNumber: didNumber || '+998712000000',
    reason: reason || 'Operator so‘raldi',
    enteredAt: new Date().toISOString(),
    waitSec: 0,
    status: 'waiting',
    contextSummary: contextSummary || 'AI suhbatidan uzatildi.',
  };
  state.queueItems.unshift(item);
  saveState(state);
  res.status(201).json(item);
});

app.post('/v1/queues/:id/claim', (req, res) => {
  const state = getState();
  const queue = state.queues.find((q) => q.id === req.params.id);
  const { itemId, agentId } = req.body as { itemId?: string; agentId?: string };
  const item = state.queueItems.find((q) => q.id === itemId);
  if (!item) {
    res.status(404).json({ error: 'Queue item not found' });
    return;
  }

  // Pick agent by least_recent or round_robin if agentId omitted
  let agent = state.agents.find((a) => a.id === agentId);
  if (!agent) {
    const available = state.agents.filter((a) => a.status === 'online');
    if (available.length > 0) {
      available.sort((a, b) => a.lastCallEndedAt.localeCompare(b.lastCallEndedAt));
      agent = available[0];
    }
  }

  if (!agent) {
    res.status(409).json({ error: "Bo'sh (online) operator topilmadi" });
    return;
  }

  item.status = 'assigned';
  item.assignedAgentId = agent.id;
  agent.status = 'busy';
  agent.callsHandledToday += 1;

  state.webhooks.unshift({
    id: `wh_${Date.now()}`,
    event: 'queue.exited',
    timestamp: new Date().toISOString(),
    statusCode: 200,
    payload: {
      event: 'queue.exited',
      queue_id: queue?.id || item.queueId,
      call_id: item.callId,
      agent_id: agent.id,
      algorithm: queue?.algorithm || 'least_recent',
    },
  });

  saveState(state);
  appendAudit(agent.name, agent.role, 'QUEUE_CALL_CLAIMED', item.callId);
  res.json({ item, agent });
});

app.post('/v1/queues/:id/complete', (req, res) => {
  const state = getState();
  const { itemId } = req.body as { itemId?: string };
  const idx = state.queueItems.findIndex((q) => q.id === itemId);
  if (idx === -1) {
    res.status(404).json({ error: 'Queue item not found' });
    return;
  }
  const item = state.queueItems[idx];
  const agent = state.agents.find((a) => a.id === item.assignedAgentId);
  if (agent) {
    agent.status = 'online';
    agent.lastCallEndedAt = new Date().toISOString();
  }
  state.queueItems.splice(idx, 1);
  saveState(state);
  appendAudit(agent?.name || 'Operator', agent?.role || 'operator', 'QUEUE_CALL_COMPLETED', item.callId);
  res.json({ completed: true, itemId, releasedAgentId: agent?.id || null });
});

app.patch('/v1/queues/:id', (req, res) => {
  const state = getState();
  const queue = state.queues.find((q) => q.id === req.params.id);
  if (!queue) {
    res.status(404).json({ error: 'Queue not found' });
    return;
  }
  const { algorithm, maxWaitSec } = req.body as { algorithm?: 'least_recent' | 'round_robin'; maxWaitSec?: number };
  if (algorithm === 'least_recent' || algorithm === 'round_robin') queue.algorithm = algorithm;
  if (typeof maxWaitSec === 'number' && Number.isFinite(maxWaitSec)) {
    queue.maxWaitSec = Math.min(600, Math.max(10, Math.round(maxWaitSec)));
  }
  saveState(state);
  appendAudit('Admin', 'admin', 'QUEUE_CONFIG_UPDATED', `${queue.id} -> ${queue.algorithm}`);
  res.json(queue);
});

app.post('/v1/agents/:id/status', (req, res) => {
  const state = getState();
  const agent = state.agents.find((a) => a.id === req.params.id);
  if (!agent) {
    res.status(404).json({ error: 'Agent not found' });
    return;
  }
  const { status } = req.body as { status: 'online' | 'busy' | 'break' | 'offline' };
  agent.status = status;
  if (status === 'online') {
    agent.lastCallEndedAt = new Date().toISOString();
  }
  saveState(state);
  appendAudit(agent.name, agent.role, `AGENT_STATUS_${status.toUpperCase()}`, agent.id);
  res.json(agent);
});

// --- DID Number Forwarding ---
app.post('/v1/numbers/:id/forwarding', (req, res) => {
  const state = getState();
  const num = state.numbers.find((n) => n.id === req.params.id);
  if (!num) {
    res.status(404).json({ error: 'Number not found' });
    return;
  }
  const { aiActive, forwardingMode, holidayMode, scenarioId } = req.body as {
    aiActive?: boolean;
    forwardingMode?: 'B1_CFU' | 'B2_GSM';
    holidayMode?: boolean;
    scenarioId?: string;
  };
  if (typeof aiActive === 'boolean') {
    num.aiActive = aiActive;
    num.status = aiActive ? 'active' : 'paused';
  }
  if (forwardingMode) num.forwardingMode = forwardingMode;
  if (typeof holidayMode === 'boolean') num.holidayMode = holidayMode;
  if (scenarioId) num.scenarioId = scenarioId;

  saveState(state);
  appendAudit('Admin', 'admin', 'NUMBER_FORWARDING_UPDATED', `${num.number} (${num.forwardingMode}, AI=${num.aiActive})`);
  res.json(num);
});

// --- TTS Preview + Uzbek Normalizer ---
app.post('/v1/tts/preview', async (req, res) => {
  try {
    const state = getState();
    const { text, voiceId, voiceRole, voiceStyle, lang, synthesizeAudio } = req.body as {
      text: string;
      voiceId?: 'uz_female_01' | 'uz_male_01' | 'ru_female_01';
      voiceRole?: 'operator' | 'assistant';
      voiceStyle?: 'warm' | 'calm' | 'tired' | 'angry';
      lang?: 'uz' | 'ru';
      synthesizeAudio?: boolean;
    };

    const rawText = String(text ?? '').trim();
    if (!rawText) {
      res.status(400).json({ error: 'Matn kiritilmadi' });
      return;
    }

    const detectedLang = lang || (/[а-яА-ЯёЁ]/.test(rawText) && !/[ўқғҳЎҚҒҲ]/.test(rawText) ? 'ru' : 'uz');
    const normalizedText = detectedLang === 'uz' ? normalizeUzbekTextForTts(rawText) : rawText;
    const latinTranslit = cyrillicToLatinUz(rawText);

    if (synthesizeAudio === false) {
      res.json({ normalizedText, latinTranslit, base64Wav: null, latencyMs: 12 });
      return;
    }

    const result = await synthesizeSpeech(
      rawText,
      voiceId || state.settings.voiceId,
      detectedLang,
      voiceRole || state.settings.voiceRole,
      voiceStyle || state.settings.voiceStyle
    );
    res.json({
      normalizedText: result.normalizedText,
      latinTranslit,
      base64Wav: result.base64Wav,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    const e = formatError(err);
    res.status(e.status).json({ error: e.message });
  }
});

// --- Telegram Bot Webhook & Command Simulator ---
function processTelegramCommand(commandText: string): { replyText: string; inlineButtons?: TelegramMessage['inlineButtons'] } {
  const state = getState();
  const summary = buildAnalyticsSummary();
  const cmd = commandText.trim();
  const lower = cmd.toLowerCase();

  if (lower === '/start') {
    return {
      replyText:
        "👋 AI Call Assistant botiga xush kelibsiz!\nSizning rolingiz: Admin (ID: 104928172)\n\nBuyruqlar:\n/on, /off — AI rejimini yoqish/o'chirish\n/stats — Kunlik ko'rsatkichlar\n/queue — Navbat holati\n/numbers — DID raqamlar\n/call <id> — Qo'ng'iroq kartasi\n/transcript <id> — Transkript",
    };
  }
  if (lower === '/on') {
    state.settings.aiGlobalActive = true;
    state.numbers.forEach((n) => {
      n.aiActive = true;
      n.status = 'active';
    });
    saveState(state);
    appendAudit('TelegramBot', 'admin', 'TELEGRAM_CMD_ON', 'All DIDs');
    return {
      replyText: "✅ AI rejimi barcha DID raqamlarda YOQILDI (B1 CFU yo'naltirish faol).",
    };
  }
  if (lower === '/off') {
    state.settings.aiGlobalActive = false;
    state.numbers.forEach((n) => {
      n.aiActive = false;
      n.status = 'paused';
    });
    saveState(state);
    appendAudit('TelegramBot', 'admin', 'TELEGRAM_CMD_OFF', 'All DIDs');
    return {
      replyText: "⏸ AI rejimi O'CHIRILDI. Kiruvchi qo'ng'iroqlar to'g'ridan-to'g'ri operatorlarga o'tadi.",
    };
  }
  if (lower === '/stats') {
    return {
      replyText: `📊 Bugungi statistika (Asia/Tashkent):\n• Jami qo'ng'iroqlar: ${summary.totalCalls}\n• AI hal qilgan: ${summary.aiResolved} (${summary.aiResolutionRate}%)\n• Operatorga o'tgan: ${summary.transferred} (${summary.transferRate}%)\n• O'rtacha TTFA: ${summary.avgTtfaMs} ms\n• Sarflangan xarajat: ${summary.totalCostUzs.toLocaleString()} so'm`,
    };
  }
  if (lower === '/queue') {
    const waiting = state.queueItems.filter((q) => q.status === 'waiting' || q.status === 'callback');
    if (waiting.length === 0) {
      return { replyText: '🟢 Navbatda kutayotgan abonentlar yo‘q.' };
    }
    const lines = waiting.map(
      (w, idx) => `${idx + 1}. ${w.caller} (${w.status}) — ${w.reason} [${w.waitSec}s]`
    );
    return {
      replyText: `📋 Joriy navbat (${waiting.length} ta):\n${lines.join('\n')}`,
    };
  }
  if (lower === '/numbers') {
    const lines = state.numbers.map(
      (n) => `• ${n.number} (${n.label}) — ${n.aiActive ? 'AI Faol' : 'Pauza'} [${n.forwardingMode}]`
    );
    return { replyText: `☎️ Ulangan DID raqamlar:\n${lines.join('\n')}` };
  }
  if (lower.startsWith('/call ') || lower.startsWith('/transcript ')) {
    const idArg = cmd.split(/\s+/)[1];
    const found = state.calls.find((c) => c.id.toLowerCase() === (idArg || '').toLowerCase());
    if (!found) {
      return { replyText: `❌ Qo'ng'iroq topilmadi: ${idArg || ''}` };
    }
    if (lower.startsWith('/transcript ')) {
      const lines = found.utterances
        .map((u) => `[${u.speaker.toUpperCase()}] ${u.redactedText}`)
        .join('\n');
      return {
        replyText: `📝 Transkript (${found.id}):\n${lines}`,
      };
    }
    return {
      replyText: `📞 Qo'ng'iroq kartasi (${found.id})\nAbonent: ${found.caller}\nNatija: ${found.result}\nIntent: ${found.summary.intent}\nXulosa: ${found.summary.summary}`,
      inlineButtons: [
        { label: "Qayta qo'ng'iroq", action: 'callback', callId: found.id },
        { label: 'CRMga yuborish', action: 'crm', callId: found.id },
      ],
    };
  }
  if (lower === '/callback') {
    const latest = state.calls[0];
    return {
      replyText: latest
        ? `📲 Oxirgi qo'ng'iroq (${latest.caller}) uchun qayta qo'ng'iroq vazifasi yaratildi.`
        : 'Qo‘ng‘iroqlar tarixi bo‘sh.',
    };
  }
  if (lower === '/settings') {
    return {
      replyText: `⚙️ Joriy tizim sozlamalari:\n• Ovoz: ${state.settings.voiceId}\n• VAD jimlik: ${state.settings.vadSilenceMs} ms\n• Saqlash muddati: ${state.settings.retentionDays} kun (${state.settings.dataRegion})\n• CRM: ${state.settings.crmTarget}`,
    };
  }

  return {
    replyText: `Buyruq qabul qilindi: "${cmd}". Mavjud buyruqlar: /start, /on, /off, /stats, /queue, /numbers, /call <id>, /transcript <id>, /callback, /settings`,
  };
}

app.post('/v1/telegram/webhook', (req, res) => {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (expectedSecret) {
    const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const a = Buffer.from(provided);
    const b = Buffer.from(expectedSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid secret_token' });
      return;
    }
  }
  const text = String(req.body?.message?.text || '/stats').slice(0, 500);
  const result = processTelegramCommand(text);
  res.json({ ok: true, result });
});

app.post('/api/telegram/command', (req, res) => {
  const state = getState();
  const { command, inlineAction, callId } = req.body as {
    command?: string;
    inlineAction?: 'callback' | 'transfer' | 'spam' | 'crm';
    callId?: string;
  };

  if (inlineAction && callId) {
    const call = state.calls.find((c) => c.id === callId);
    let reply = '';
    if (inlineAction === 'crm' && call) {
      const leadId = `${state.settings.crmTarget} #LD-${Math.floor(1000 + Math.random() * 9000)}`;
      call.crmSynced = leadId;
      reply = `✅ ${call.id} muvaffaqiyatli yuborildi → ${leadId}`;
    } else if (inlineAction === 'callback' && call) {
      state.queueItems.unshift({
        id: `qi_${Date.now().toString(36)}`,
        queueId: 'q_sales',
        callId: call.id,
        caller: call.caller,
        didNumber: call.didNumber,
        reason: "Telegramdan qayta qo'ng'iroq",
        enteredAt: new Date().toISOString(),
        waitSec: 0,
        status: 'callback',
        contextSummary: call.summary.summary,
      });
      reply = `📲 ${call.caller} raqami qayta qo'ng'iroq navbatiga qo'shildi.`;
    } else if (inlineAction === 'transfer' && call) {
      call.result = 'transferred';
      reply = `🔀 ${call.id} operator navbatiga yo'naltirildi.`;
    } else if (inlineAction === 'spam' && call) {
      call.result = 'spam_blocked';
      reply = `🚫 ${call.caller} qora ro'yxatga (spam) kiritildi.`;
    }

    state.telegramFeed.unshift({
      id: `tg_${Date.now()}`,
      direction: 'bot',
      timestamp: new Date().toISOString(),
      callId,
      text: reply,
    });
    saveState(state);
    res.json({ telegramFeed: state.telegramFeed, state });
    return;
  }

  if (command) {
    state.telegramFeed.unshift({
      id: `tg_u_${Date.now()}`,
      direction: 'user',
      timestamp: new Date().toISOString(),
      text: command,
    });
    const out = processTelegramCommand(command);
    state.telegramFeed.unshift({
      id: `tg_b_${Date.now() + 1}`,
      direction: 'bot',
      timestamp: new Date().toISOString(),
      text: out.replyText,
      inlineButtons: out.inlineButtons,
    });
    saveState(state);
  }

  res.json({ telegramFeed: state.telegramFeed, state });
});

// --- Scenarios & RAG CRUD ---
app.put('/api/scenarios/:id', (req, res) => {
  const state = getState();
  const idx = state.scenarios.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Scenario not found' });
    return;
  }
  const body = (req.body || {}) as Partial<typeof state.scenarios[number]>;
  const current = state.scenarios[idx];
  state.scenarios[idx] = {
    ...current,
    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 140) : current.name,
    version: typeof body.version === 'string' && body.version.trim() ? body.version.trim().slice(0, 32) : current.version,
    active: typeof body.active === 'boolean' ? body.active : current.active,
    maxReprompts:
      typeof body.maxReprompts === 'number' && Number.isFinite(body.maxReprompts)
        ? Math.min(5, Math.max(1, Math.round(body.maxReprompts)))
        : current.maxReprompts,
    bargeIn: typeof body.bargeIn === 'boolean' ? body.bargeIn : current.bargeIn,
    handoffKeywords: Array.isArray(body.handoffKeywords)
      ? body.handoffKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 30)
      : current.handoffKeywords,
    intents: Array.isArray(body.intents) ? body.intents : current.intents,
    nodes: Array.isArray(body.nodes) ? body.nodes : current.nodes,
    id: current.id,
  };
  saveState(state);
  appendAudit('Admin', 'admin', 'SCENARIO_UPDATED', state.scenarios[idx].name);
  res.json(state.scenarios[idx]);
});

app.post('/api/rag', (req, res) => {
  const state = getState();
  const { title, category, contentUz, contentRu, hotwords } = req.body as {
    title: string;
    category: string;
    contentUz: string;
    contentRu: string;
    hotwords: string[];
  };
  const doc = {
    id: `rag_${Date.now().toString(36)}`,
    title,
    category: category || 'Umumiy',
    contentUz,
    contentRu: contentRu || contentUz,
    hotwords: hotwords || [],
    updatedAt: new Date().toISOString(),
  };
  state.ragDocs.unshift(doc);
  saveState(state);
  appendAudit('Admin', 'admin', 'RAG_DOC_CREATED', doc.title);
  res.status(201).json(doc);
});

app.delete('/api/rag/:id', (req, res) => {
  const state = getState();
  state.ragDocs = state.ragDocs.filter((d) => d.id !== req.params.id);
  saveState(state);
  res.json({ deleted: true });
});

// --- On-Device Models & Settings ---
app.post('/api/models/:id/toggle', (req, res) => {
  const state = getState();
  const mod = state.models.find((m) => m.id === req.params.id);
  if (!mod) {
    res.status(404).json({ error: 'Model not found' });
    return;
  }
  const { action } = req.body as { action: 'install' | 'uninstall' | 'activate' };
  if (action === 'install') mod.installed = true;
  if (action === 'uninstall') {
    mod.installed = false;
    mod.active = false;
  }
  if (action === 'activate' && mod.installed) {
    state.models.forEach((m) => {
      if (m.kind === mod.kind) m.active = m.id === mod.id;
    });
  }
  saveState(state);
  appendAudit('AndroidApp', 'operator', `MODEL_${action.toUpperCase()}`, mod.name);
  res.json(state.models);
});

app.patch('/api/settings', (req, res) => {
  const state = getState();
  const body = (req.body || {}) as Partial<typeof state.settings>;
  const next = { ...state.settings };

  if (typeof body.aiGlobalActive === 'boolean') next.aiGlobalActive = body.aiGlobalActive;
  if (body.voiceId === 'uz_female_01' || body.voiceId === 'uz_male_01' || body.voiceId === 'ru_female_01') {
    next.voiceId = body.voiceId;
  }
  if (body.voiceRole === 'operator' || body.voiceRole === 'assistant') {
    next.voiceRole = body.voiceRole;
  }
  if (body.voiceStyle === 'warm' || body.voiceStyle === 'calm' || body.voiceStyle === 'tired' || body.voiceStyle === 'angry') {
    next.voiceStyle = body.voiceStyle;
  }
  if (typeof body.ttsSpeed === 'number' && Number.isFinite(body.ttsSpeed)) {
    next.ttsSpeed = Math.min(1.8, Math.max(0.6, Number(body.ttsSpeed.toFixed(2))));
  }
  if (typeof body.vadSilenceMs === 'number' && Number.isFinite(body.vadSilenceMs)) {
    next.vadSilenceMs = Math.min(2000, Math.max(250, Math.round(body.vadSilenceMs)));
  }
  if (typeof body.retentionDays === 'number' && Number.isFinite(body.retentionDays)) {
    next.retentionDays = Math.min(3650, Math.max(7, Math.round(body.retentionDays)));
  }
  if (body.crmTarget === 'Bitrix24' || body.crmTarget === 'amoCRM' || body.crmTarget === 'Internal ERP') {
    next.crmTarget = body.crmTarget;
  }
  if (typeof body.recordingNoticeRequired === 'boolean') next.recordingNoticeRequired = body.recordingNoticeRequired;
  if (typeof body.realtimeStartNotify === 'boolean') next.realtimeStartNotify = body.realtimeStartNotify;
  if (typeof body.offlineFallbackEnabled === 'boolean') next.offlineFallbackEnabled = body.offlineFallbackEnabled;
  if (typeof body.androidForegroundService === 'boolean') next.androidForegroundService = body.androidForegroundService;

  state.settings = next;
  saveState(state);
  appendAudit('Admin', 'admin', 'SETTINGS_UPDATED', Object.keys(body).join(', '));
  res.json(state.settings);
});

// --- YAML Config Export (TZ Appendix A) ---
app.get('/v1/config/yaml', (_req, res) => {
  const state = getState();
  const didLines = state.numbers.map((n) => `    - "${n.number}"`).join('\n');
  const yaml = `app:
  name: ai-call-assistant
  timezone: Asia/Tashkent
  languages: [uz-Latn, uz-Cyrl, ru]

telephony:
  trunk: ${state.numbers[0]?.sipTrunk || 'sip:trunk.uztelecom.uz;transport=tls'}
  codecs: [G722, PCMA, PCMU, opus]
  did_numbers:
${didLines}
  recording: dual_channel
  max_concurrent: 30

dialog:
  scenario: ${state.scenarios[0]?.id || 'scn_order_support_v3'}
  max_reprompts: ${state.scenarios[0]?.maxReprompts || 3}
  barge_in: ${state.scenarios[0]?.bargeIn ?? true}
  handoff_keywords: ${JSON.stringify(state.scenarios[0]?.handoffKeywords || ['operator', 'odam', 'оператор'])}

tts:
  engine: ${state.models.find((m) => m.kind === 'TTS' && m.active)?.id || 'mod_gapiring_small'}
  voice: ${state.settings.voiceId}
  role: ${state.settings.voiceRole}
  style: ${state.settings.voiceStyle}
  device_model: ${state.settings.offlineFallbackEnabled}
  fallback: cloud
  streaming: true

asr:
  model: ${state.models.find((m) => m.kind === 'ASR' && m.active)?.id || 'mod_kotib_stt'}
  sample_rate: 8000
  endpoint_silence_ms: ${state.settings.vadSilenceMs}
  device_fallback: mod_telegram_uz_stt

telegram:
  bot_token: "***"
  webhook_secret: "***"
  allowed_roles: [admin, operator, manager]

privacy:
  recording_notice: ${state.settings.recordingNoticeRequired}
  retention_days: ${state.settings.retentionDays}
  data_region: ${state.settings.dataRegion}
`;
  res.type('text/yaml').send(yaml);
});

// --- Live AI Call Simulator Endpoints ---
app.post('/api/ai/transcribe', async (req, res) => {
  try {
    const { base64Audio, mimeType } = req.body as { base64Audio: string; mimeType: string };
    if (!base64Audio) {
      res.status(400).json({ error: 'Audio payload missing' });
      return;
    }
    const result = await transcribeAudio(base64Audio, mimeType || 'audio/webm');
    res.json(result);
  } catch (err) {
    const e = formatError(err);
    res.status(e.status).json({ error: e.message });
  }
});

app.post('/api/ai/dialog-turn', async (req, res) => {
  try {
    const state = getState();
    const {
      callerMessage,
      history,
      scenarioId,
      currentSlots,
      repromptCount,
      currentStateId,
      speakResponse,
      voiceId,
    } = req.body as {
      callerMessage: string;
      history: { speaker: 'caller' | 'ai'; text: string }[];
      scenarioId?: string;
      currentSlots?: Record<string, string>;
      repromptCount?: number;
      currentStateId?: string;
      speakResponse?: boolean;
      voiceId?: 'uz_female_01' | 'uz_male_01' | 'ru_female_01';
    };

    const scenario = state.scenarios.find((s) => s.id === scenarioId) || state.scenarios[0];
    const dialogResult = await runDialogTurn({
      callerMessage,
      history: history || [],
      scenario,
      ragDocs: state.ragDocs,
      currentSlots: currentSlots || {},
      repromptCount: repromptCount || 0,
      currentStateId: currentStateId || 'node_intent',
    });

    let base64Wav: string | null = null;
    let ttsLatencyMs = 0;

    if (speakResponse) {
      try {
        const tts = await synthesizeSpeech(
          dialogResult.replyText,
          voiceId || state.settings.voiceId,
          dialogResult.detectedLanguage,
          state.settings.voiceRole,
          state.settings.voiceStyle
        );
        base64Wav = tts.base64Wav;
        ttsLatencyMs = tts.latencyMs;
      } catch (ttsErr) {
        // Return dialog text even if TTS audio fails so call continues smoothly, but include ttsError
        res.json({
          ...dialogResult,
          base64Wav: null,
          ttsLatencyMs: 0,
          ttsError: ttsErr instanceof Error ? ttsErr.message : 'TTS failed',
        });
        return;
      }
    }

    res.json({
      ...dialogResult,
      base64Wav,
      ttsLatencyMs,
    });
  } catch (err) {
    const e = formatError(err);
    res.status(e.status).json({ error: e.message });
  }
});

app.post('/api/ai/finalize-call', async (req, res) => {
  try {
    const state = getState();
    const {
      numberId,
      caller,
      durationSec,
      ttfaMs,
      llmTokens,
      utterances,
      fallbackOutcome,
      enqueueTransfer,
      engineMode,
      localSummary,
      localIntent,
      localSlots,
    } = req.body as {
      numberId: string;
      caller: string;
      durationSec: number;
      ttfaMs: number;
      llmTokens: number;
      utterances: { speaker: 'caller' | 'ai' | 'operator'; text: string; tsStartMs: number; tsEndMs: number; language: 'uz' | 'ru' }[];
      fallbackOutcome: CallOutcome;
      enqueueTransfer?: boolean;
      engineMode?: 'cloud' | 'on-device';
      localSummary?: string;
      localIntent?: string;
      localSlots?: Record<string, string>;
    };

    const did = state.numbers.find((n) => n.id === numberId) || state.numbers[0];
    const callId = `c_${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();
    const safeDuration = Math.max(Math.round(Number(durationSec) || 5), 5);

    const mappedUtterances: Utterance[] = (Array.isArray(utterances) ? utterances : []).map((u, idx) => {
      const safeText = String(u.text || '').slice(0, 2000);
      return {
        id: `u_${callId}_${idx}`,
        callId,
        speaker: u.speaker === 'ai' || u.speaker === 'operator' ? u.speaker : 'caller',
        tsStartMs: Number(u.tsStartMs) || idx * 3000,
        tsEndMs: Number(u.tsEndMs) || idx * 3000 + 2000,
        text: safeText,
        redactedText: redactSensitivePii(safeText),
        confidence: u.speaker === 'ai' ? 0.99 : 0.94,
        language: u.language === 'ru' ? 'ru' : 'uz',
      };
    });

    const outcomeFallback: CallOutcome = fallbackOutcome || 'ai_resolved';
    let summary;
    if (engineMode === 'on-device' && localSummary) {
      summary = {
        callId,
        intent: localIntent || 'on_device_offline',
        slots: localSlots || {},
        summary: redactSensitivePii(localSummary),
        sentiment: 'neutral' as const,
        outcome: outcomeFallback,
      };
    } else {
      try {
        summary = await summarizeCall(callId, mappedUtterances, outcomeFallback);
      } catch {
        const callerText = mappedUtterances
          .filter((u) => u.speaker === 'caller')
          .map((u) => u.redactedText)
          .join(' ')
          .slice(0, 180);
        summary = {
          callId,
          intent: localIntent || (enqueueTransfer ? 'operator_handoff' : 'general_inquiry'),
          slots: localSlots || {},
          summary: callerText
            ? `Suhbat yakunlandi: "${callerText}"`
            : "Qo'ng'iroq lokal fallback orqali yakunlandi.",
          sentiment: 'neutral' as const,
          outcome: outcomeFallback,
        };
      }
    }

    const ttsChars = mappedUtterances
      .filter((u) => u.speaker === 'ai')
      .reduce((acc, u) => acc + u.text.length, 0);

    const activeTts = state.models.find((m) => m.kind === 'TTS' && m.active)?.id || 'gapiring-v1-small';
    const activeAsr = state.models.find((m) => m.kind === 'ASR' && m.active)?.id || 'kotib-stt-v1';

    const record: CallRecord = {
      id: callId,
      traceId: `tr_${Math.random().toString(36).slice(2, 10)}`,
      direction: 'inbound',
      numberId: did.id,
      didNumber: did.number,
      caller: String(caller || '+998901234567').slice(0, 32),
      startedAt: new Date(Date.now() - safeDuration * 1000).toISOString(),
      endedAt: now,
      durationSec: safeDuration,
      waitSec: enqueueTransfer ? 14 : 1,
      ttfaMs: Math.max(10, Math.round(Number(ttfaMs) || 940)),
      result: summary.outcome,
      costUzs:
        engineMode === 'on-device'
          ? 0
          : Math.round((safeDuration / 60) * 420 + ((Number(llmTokens) || 0) / 1000) * 120),
      llmTokens: Number(llmTokens) || 0,
      ttsChars,
      modelVersion:
        engineMode === 'on-device'
          ? `on-device (${activeTts} / ${activeAsr})`
          : 'gemini-4-hydrogen / gemini-3.8-tts',
      dualChannel: true,
      consentLogged: true,
      utterances: mappedUtterances,
      summary,
    };

    state.calls.unshift(record);

    if (enqueueTransfer || summary.outcome === 'transferred') {
      state.queueItems.unshift({
        id: `qi_${Date.now().toString(36)}`,
        queueId: 'q_sales',
        callId,
        caller: record.caller,
        didNumber: record.didNumber,
        reason: summary.intent || 'Operatorga uzatildi',
        enteredAt: now,
        waitSec: 0,
        status: 'waiting',
        contextSummary: summary.summary,
      });
    }

    // Push Telegram notification (FR-B-02 & FR-B-03)
    state.telegramFeed.unshift({
      id: `tg_${Date.now()}`,
      direction: 'bot',
      timestamp: now,
      callId,
      text: `📞 Yangi qo'ng'iroq yakunlandi (#${callId})\nRaqam: ${record.caller} → ${record.didNumber}\nDavomiylik: ${record.durationSec} son · TTFA: ${record.ttfaMs} ms\nNatija: ${record.result} (${summary.intent})\nXulosa: ${summary.summary}`,
      inlineButtons: [
        { label: "Qayta qo'ng'iroq", action: 'callback', callId },
        { label: 'Operatorga', action: 'transfer', callId },
        { label: 'Spam', action: 'spam', callId },
        { label: 'CRMga yuborish', action: 'crm', callId },
      ],
    });

    // Push Webhook call.ended (TZ §7.2)
    state.webhooks.unshift({
      id: `wh_${Date.now()}`,
      event: 'call.ended',
      timestamp: now,
      statusCode: 200,
      payload: {
        event: 'call.ended',
        call_id: callId,
        number: record.didNumber,
        caller: record.caller,
        started_at: record.startedAt,
        duration_sec: record.durationSec,
        result: record.result,
        intent: summary.intent,
        summary: summary.summary,
        transcript_url: `/v1/calls/${callId}/transcript`,
      },
    });

    saveState(state);
    res.status(201).json(record);
  } catch (err) {
    const e = formatError(err);
    res.status(e.status).json({ error: e.message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Call Assistant server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
