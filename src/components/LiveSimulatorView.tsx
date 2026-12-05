import React, { useEffect, useRef, useState } from 'react';
import { Cpu, Mic, MicOff, PhoneCall, PhoneOff, Send, Volume2, VolumeX, AlertTriangle } from 'lucide-react';
import type { AppStateSnapshot, CallOutcome } from '../types';
import type { Translations } from '../i18n';
import {
  enqueueOfflineCall,
  runOnDeviceDialogTurn,
  speakOnDeviceBrowser,
  stopOnDeviceBrowserSpeech,
} from '../utils/onDeviceEngine';

interface LiveSimulatorViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onCallSaved: () => Promise<void>;
}

interface SimTurn {
  id: string;
  speaker: 'caller' | 'ai' | 'system';
  text: string;
  normalizedTtsText?: string;
  tsStartMs: number;
  tsEndMs: number;
  language: 'uz' | 'ru';
  intent?: string;
  ragSource?: string | null;
  ttfaMs?: number;
}

const TEST_PRESETS = [
  {
    id: 'p_order',
    title: '1. Buyurtma holati (#1045)',
    callerText: 'Assalomu alaykum, mening 1045-raqamli buyurtmam qayerda qoldi? Ismim Aziz.',
  },
  {
    id: 'p_price',
    title: '2. Tarif narxi (RAG)',
    callerText: 'Biznes tarifi qancha turadi va QQS kiritilganmi?',
  },
  {
    id: 'p_ru',
    title: '3. Rus tiliga avtomatik o‘tish',
    callerText: 'Здравствуйте, подскажите ваш адрес офиса в Ташкенте и график работы.',
  },
  {
    id: 'p_complaint',
    title: '4. Shikoyat / Operatorga uzatish',
    callerText: "Kartam 8600 1234 5678 9012 dan ikki marta pul yechildi! Shikoyat bor, odam bilan gaplashmoqchiman.",
  },
  {
    id: 'p_silence',
    title: '5. Abonent jim turadi (3x reprompt)',
    callerText: '...',
  },
  {
    id: 'p_out_of_scope',
    title: '6. RAG tashqarisidagi savol',
    callerText: 'Bugun Samarqandda ob-havo qanday bo‘ladi?',
  },
  {
    id: 'p_payme',
    title: '7. Payme, sana va summa normalizatsiyasi',
    callerText: "05.12.2026 da Payme orqali 450 000 so'm to'ladim, CRM da ko'rinyaptimi?",
  },
];

export const LiveSimulatorView: React.FC<LiveSimulatorViewProps> = ({ state, t, onCallSaved }) => {
  const [selectedDidId, setSelectedDidId] = useState(state.numbers[0]?.id || 'num_01');
  const [callerPhone, setCallerPhone] = useState('+998901234567');
  const [callActive, setCallActive] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [turns, setTurns] = useState<SimTurn[]>([]);
  const [inputText, setInputText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakTts, setSpeakTts] = useState(true);
  const [engineMode, setEngineMode] = useState<'cloud' | 'on-device'>('cloud');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isRecordingMic, setIsRecordingMic] = useState(false);

  const [fsmNodeId, setFsmNodeId] = useState('node_greeting');
  const [slots, setSlots] = useState<Record<string, string>>({});
  const [repromptCount, setRepromptCount] = useState(0);
  const [lastIntent, setLastIntent] = useState<string>('greeting');
  const [lastRagSource, setLastRagSource] = useState<string | null>(null);
  const [lastTtfa, setLastTtfa] = useState<number>(0);
  const [totalTokens, setTotalTokens] = useState<number>(0);
  const [handoffTriggered, setHandoffTriggered] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const callStartTsRef = useRef<number>(0);

  useEffect(() => {
    if (!callActive) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callActive]);

  const stopAudioPlayback = () => {
    stopOnDeviceBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlayingAudio(false);
  };

  const playBase64Wav = (base64Wav: string) => {
    stopAudioPlayback();
    const audio = new Audio(`data:audio/wav;base64,${base64Wav}`);
    audioRef.current = audio;
    setIsPlayingAudio(true);
    audio.onended = () => setIsPlayingAudio(false);
    audio.onerror = () => setIsPlayingAudio(false);
    audio.play().catch(() => setIsPlayingAudio(false));
  };

  const selectedDid = state.numbers.find((n) => n.id === selectedDidId) || state.numbers[0];
  const activeScenario = state.scenarios.find((s) => s.id === selectedDid?.scenarioId) || state.scenarios[0];

  const handleStartCall = async () => {
    setErrorMsg(null);
    setCallActive(true);
    setElapsedSec(0);
    setSlots({});
    setRepromptCount(0);
    setHandoffTriggered(false);
    setTotalTokens(0);
    setLastRagSource(null);
    setFsmNodeId('node_greeting');
    callStartTsRef.current = Date.now();

    const greetingNode = activeScenario.nodes.find((n) => n.type === 'greeting') || activeScenario.nodes[0];
    const greetingText =
      greetingNode?.promptUz ||
      "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Sifat uchun suhbat yozib olinadi. Sizga qanday yordam bera olaman?";

    const firstTurn: SimTurn = {
      id: `turn_${Date.now()}`,
      speaker: 'ai',
      text: greetingText,
      tsStartMs: 1100,
      tsEndMs: 5200,
      language: 'uz',
      intent: 'greeting_disclosure',
      ttfaMs: 320,
    };
    setTurns([firstTurn]);
    setFsmNodeId(greetingNode?.nextNodeId || 'node_intent');

    if (speakTts) {
      if (engineMode === 'on-device') {
        setIsPlayingAudio(true);
        speakOnDeviceBrowser(greetingText, 'uz', state.settings.voiceStyle || 'warm', () =>
          setIsPlayingAudio(false)
        );
      } else {
        try {
          const res = await fetch('/v1/tts/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: greetingText,
              voiceId: state.settings.voiceId,
              voiceRole: state.settings.voiceRole,
              voiceStyle: state.settings.voiceStyle,
              lang: 'uz',
              synthesizeAudio: true,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.base64Wav) playBase64Wav(data.base64Wav);
          }
        } catch {
          if (state.settings.offlineFallbackEnabled) {
            speakOnDeviceBrowser(greetingText, 'uz', state.settings.voiceStyle || 'warm');
          }
        }
      }
    }
  };

  const sendCallerTurn = async (textToSend: string) => {
    if (!callActive || !textToSend.trim() || busy) return;
    stopAudioPlayback(); // Barge-in if AI was still speaking
    setErrorMsg(null);
    setBusy(true);

    const nowMs = Date.now() - callStartTsRef.current;
    const isRussian = /[а-яА-ЯёЁ]/.test(textToSend) && !/[ўқғҳЎҚҒҲ]/.test(textToSend);

    const callerTurn: SimTurn = {
      id: `turn_c_${Date.now()}`,
      speaker: 'caller',
      text: textToSend,
      tsStartMs: nowMs,
      tsEndMs: nowMs + 2400,
      language: isRussian ? 'ru' : 'uz',
    };

    const nextHistory = [...turns, callerTurn];
    setTurns(nextHistory);
    setInputText('');

    const applyTurnResult = (data: {
      replyText: string;
      normalizedTtsText?: string;
      detectedLanguage?: 'uz' | 'ru';
      intent?: string;
      ragSourceUsed?: string | null;
      latencyMs?: number;
      ttsLatencyMs?: number;
      tokensUsed?: number;
      extractedSlots?: Record<string, string>;
      nextNodeId?: string;
      repromptIncrement?: boolean;
      shouldHandoff?: boolean;
      handoffReason?: string | null;
      ttsError?: string;
      base64Wav?: string | null;
    }, isLocal: boolean) => {
      const aiTurn: SimTurn = {
        id: `turn_a_${Date.now()}`,
        speaker: 'ai',
        text: data.replyText,
        normalizedTtsText: data.normalizedTtsText,
        tsStartMs: nowMs + (data.latencyMs || 600),
        tsEndMs: nowMs + (data.latencyMs || 600) + 3200,
        language: data.detectedLanguage || 'uz',
        intent: data.intent,
        ragSource: data.ragSourceUsed,
        ttfaMs: (data.latencyMs || 500) + (data.ttsLatencyMs || (isLocal ? 12 : 220)),
      };

      setTurns((prev) => [...prev, aiTurn]);
      setSlots(data.extractedSlots || {});
      setLastIntent(data.intent || 'general');
      setLastRagSource(data.ragSourceUsed || null);
      setLastTtfa(aiTurn.ttfaMs || 890);
      setTotalTokens((prev) => prev + (data.tokensUsed || 0));
      setFsmNodeId(data.nextNodeId || fsmNodeId);

      if (data.repromptIncrement) {
        setRepromptCount((prev) => prev + 1);
      }

      if (data.shouldHandoff) {
        setHandoffTriggered(true);
        setFsmNodeId('node_transfer');
        setTurns((prev) => [
          ...prev,
          {
            id: `turn_sys_${Date.now()}`,
            speaker: 'system',
            text: `SIP REFER → Operator navbatiga yo'naltirildi (${data.handoffReason || 'Eskalatsiya'})`,
            tsStartMs: nowMs + 4000,
            tsEndMs: nowMs + 4000,
            language: 'uz',
          },
        ]);
      }

      if (data.ttsError) {
        setErrorMsg(`Matn javobi olindi, lekin TTS audio xatosi: ${data.ttsError}`);
      } else if (data.base64Wav && speakTts) {
        playBase64Wav(data.base64Wav);
      } else if (isLocal && speakTts) {
        setIsPlayingAudio(true);
        speakOnDeviceBrowser(
          data.replyText,
          data.detectedLanguage || 'uz',
          state.settings.voiceStyle || 'warm',
          () => setIsPlayingAudio(false)
        );
      }
    };

    if (engineMode === 'on-device') {
      const localRes = runOnDeviceDialogTurn({
        callerMessage: textToSend,
        scenario: activeScenario,
        ragDocs: state.ragDocs,
        currentSlots: slots,
        repromptCount,
      });
      applyTurnResult({ ...localRes, tokensUsed: 0 }, true);
      setBusy(false);
      return;
    }

    try {
      const res = await fetch('/api/ai/dialog-turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callerMessage: textToSend,
          history: nextHistory
            .filter((t) => t.speaker !== 'system')
            .map((t) => ({ speaker: t.speaker as 'caller' | 'ai', text: t.text })),
          scenarioId: activeScenario.id,
          currentSlots: slots,
          repromptCount,
          currentStateId: fsmNodeId,
          speakResponse: speakTts,
          voiceId: state.settings.voiceId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Dialog yadro xatoligi');
      }

      applyTurnResult(data, false);
    } catch (err) {
      if (state.settings.offlineFallbackEnabled) {
        const localRes = runOnDeviceDialogTurn({
          callerMessage: textToSend,
          scenario: activeScenario,
          ragDocs: state.ragDocs,
          currentSlots: slots,
          repromptCount,
        });
        applyTurnResult({ ...localRes, tokensUsed: 0 }, true);
        setErrorMsg('Bulutli serverga ulanib bo‘lmadi — avtomatik On-Device zaxira rejimiga o‘tildi.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Xatolik yuz berdi');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMic = async () => {
    if (!callActive) return;
    if (isRecordingMic && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingMic(false);
      return;
    }

    try {
      stopAudioPlayback(); // Barge-in when caller starts speaking into mic
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const resultStr = String(reader.result || '');
          const base64Audio = resultStr.split(',')[1];
          if (!base64Audio) return;
          setBusy(true);
          try {
            const res = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ base64Audio, mimeType: blob.type || 'audio/webm' }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'ASR xatosi');
            setBusy(false);
            if (data.text) {
              await sendCallerTurn(data.text);
            }
          } catch (err) {
            setBusy(false);
            setErrorMsg(err instanceof Error ? err.message : 'Mikrofon transkripsiyasida xatolik');
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingMic(true);
    } catch {
      setErrorMsg("Mikrofonga ruxsat berilmadi. Matn kiritish maydonidan foydalanishingiz mumkin.");
    }
  };

  const handleEndCall = async () => {
    if (!callActive) return;
    stopAudioPlayback();
    setBusy(true);
    setErrorMsg(null);

    const fallbackOutcome: CallOutcome = handoffTriggered ? 'transferred' : 'ai_resolved';
    const payload = {
      numberId: selectedDidId,
      caller: callerPhone,
      durationSec: Math.max(elapsedSec, 8),
      ttfaMs: lastTtfa || (engineMode === 'on-device' ? 24 : 910),
      llmTokens: engineMode === 'on-device' ? 0 : totalTokens || 950,
      utterances: turns
        .filter((u) => u.speaker !== 'system')
        .map((u) => ({
          speaker: u.speaker as 'caller' | 'ai',
          text: u.text,
          tsStartMs: u.tsStartMs,
          tsEndMs: u.tsEndMs,
          language: u.language,
        })),
      fallbackOutcome,
      enqueueTransfer: handoffTriggered,
      engineMode,
      localIntent: lastIntent,
      localSlots: slots,
      localSummary: `Simulyator (${engineMode}) · Intent: ${lastIntent}`,
    };

    try {
      const res = await fetch('/api/ai/finalize-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Suhbatni saqlashda xatolik');

      setCallActive(false);
      await onCallSaved();
      setTurns((prev) => [
        ...prev,
        {
          id: `turn_saved_${Date.now()}`,
          speaker: 'system',
          text: `Suhbat saqlandi (#${data.id}) · Telegram botga xabar va call.ended webhook yuborildi.`,
          tsStartMs: elapsedSec * 1000,
          tsEndMs: elapsedSec * 1000,
          language: 'uz',
        },
      ]);
    } catch {
      enqueueOfflineCall(payload);
      setCallActive(false);
      setTurns((prev) => [
        ...prev,
        {
          id: `turn_queued_${Date.now()}`,
          speaker: 'system',
          text: 'Tarmoq uzilgani sababli qo‘ng‘iroq lokal oflayn navbatga saqlandi.',
          tsStartMs: elapsedSec * 1000,
          tsEndMs: elapsedSec * 1000,
          language: 'uz',
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">{t.simulator.title}</h1>
          <p className="mt-1 text-sm text-slate-400">{t.simulator.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={callActive}
            onClick={() => setEngineMode((m) => (m === 'cloud' ? 'on-device' : 'cloud'))}
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
              engineMode === 'on-device'
                ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-200'
                : 'bg-[#111827] border-slate-700 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Cpu className="w-4 h-4" />
            {engineMode === 'on-device' ? 'Rejim: On-Device (Lokal)' : 'Rejim: Cloud Gemini'}
          </button>
          <button
            type="button"
            onClick={() => setSpeakTts((v) => !v)}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] text-xs font-medium text-slate-200 bg-[#111827] border border-slate-700 rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            {speakTts ? <Volume2 className="w-4 h-4 text-blue-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            {speakTts ? (engineMode === 'on-device' ? 'Lokal TTS: Yoqilgan' : 'Gemini TTS: Yoqilgan') : 'TTS: Faqat matn'}
          </button>
          {!callActive ? (
            <button
              type="button"
              onClick={handleStartCall}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-4 h-4" />
              {t.simulator.startCall}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEndCall}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-500 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <PhoneOff className="w-4 h-4" />
              {t.simulator.endCall}
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-950/50 border border-rose-800/70 text-rose-200 px-4 py-3 rounded-lg text-sm flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Call Setup, Presets & Real-Time Telemetry */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">{t.simulator.selectDid}</label>
              <select
                value={selectedDidId}
                disabled={callActive}
                onChange={(e) => setSelectedDidId(e.target.value)}
                className="w-full min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 disabled:opacity-60"
              >
                {state.numbers.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.number} — {n.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">{t.simulator.callerNumber}</label>
              <input
                type="text"
                value={callerPhone}
                disabled={callActive}
                onChange={(e) => setCallerPhone(e.target.value)}
                className="w-full min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500 disabled:opacity-60"
              />
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{t.simulator.fsmStateLabel}</span>
                <span className="font-mono text-blue-400">{fsmNodeId}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Intent / Qayta so‘rash</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {lastIntent} · {repromptCount}/{activeScenario.maxReprompts}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{t.simulator.ragMatchLabel}</span>
                <span className="font-mono text-slate-200 truncate max-w-[180px]">{lastRagSource || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">So‘nggi TTFA</span>
                <span className="font-mono text-emerald-400 tabular-nums">{lastTtfa ? `${lastTtfa} ms` : '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Faol TTS / ASR</span>
                <span className="font-mono text-slate-300 truncate max-w-[180px]">
                  {(state.models.find((m) => m.kind === 'TTS' && m.active)?.name || 'Gapiring').split(' (')[0]} /{' '}
                  {(state.models.find((m) => m.kind === 'ASR' && m.active)?.name || 'Kotib STT').split(' (')[0]}
                </span>
              </div>
              <div>
                <div className="text-slate-400 mb-1">{t.simulator.slotsLabel}</div>
                <pre className="bg-[#0B1120] border border-slate-800 rounded-lg p-2.5 text-xs font-mono text-slate-300 overflow-x-auto">
                  {JSON.stringify(slots, null, 2)}
                </pre>
              </div>
            </div>
          </div>

          <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-100 mb-3">{t.simulator.presetsTitle}</h2>
            <div className="space-y-2">
              {TEST_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!callActive || busy}
                  onClick={() => sendCallerTurn(preset.callerText)}
                  className="w-full text-left px-3 py-2.5 min-h-[44px] bg-[#0B1120] border border-slate-800 rounded-lg hover:border-blue-500/60 hover:bg-slate-900/90 disabled:opacity-45 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-200">{preset.title}</div>
                  <div className="mt-0.5 text-xs text-slate-400 line-clamp-1">{preset.callerText}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Active Call Stream & Controls */}
        <div className="lg:col-span-8 bg-[#111827] border border-slate-800 rounded-xl flex flex-col min-h-[600px]">
          {/* Call bar */}
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-sm">
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {callActive ? `${Math.floor(elapsedSec / 60)}:${(elapsedSec % 60).toString().padStart(2, '0')}` : '0:00'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">{selectedDid?.label}</span>
              <span className="text-slate-600">·</span>
              <span className="text-xs font-mono text-slate-400">
                {callActive ? (handoffTriggered ? 'Operatorga uzatildi' : 'AI Suhbat (G.722)') : 'Kutish holati'}
              </span>
            </div>
            {isPlayingAudio && (
              <button
                type="button"
                onClick={stopAudioPlayback}
                className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-amber-200 bg-amber-500/15 border border-amber-500/40 rounded-lg hover:bg-amber-500/25 whitespace-nowrap"
              >
                {t.simulator.bargeIn}
              </button>
            )}
          </div>

          {/* Transcript stream */}
          <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[460px]">
            {turns.length === 0 ? (
              <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center px-6">
                <PhoneCall className="w-8 h-8 text-slate-600 mb-3" />
                <p className="text-sm text-slate-300 font-medium">
                  Qo‘ng‘iroqni boshlash uchun «{t.simulator.startCall}» tugmasini bosing
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-md">
                  Suhbat boshida AI o‘zini sun’iy intellekt sifatida tanishtiradi (FR-D-12) va yozib olish haqida ogohlantiradi (FR-C-06).
                </p>
              </div>
            ) : (
              turns.map((turn) => {
                if (turn.speaker === 'system') {
                  return (
                    <div
                      key={turn.id}
                      className="text-center py-2 px-4 text-xs font-mono text-slate-300 bg-slate-900/80 border border-slate-800 rounded-lg"
                    >
                      {turn.text}
                    </div>
                  );
                }
                const isAi = turn.speaker === 'ai';
                return (
                  <div key={turn.id} className={`flex flex-col ${isAi ? 'items-start' : 'items-end'}`}>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-medium text-slate-400">
                        {isAi ? 'AI Yordamchi' : 'Abonent'}
                      </span>
                      <span>·</span>
                      <span className="font-mono uppercase">{turn.language}</span>
                      {turn.intent && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-blue-400">{turn.intent}</span>
                        </>
                      )}
                      {turn.ttfaMs && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-emerald-400 tabular-nums">{turn.ttfaMs} ms</span>
                        </>
                      )}
                    </div>
                    <div
                      className={`max-w-[82%] px-4 py-3 rounded-xl text-sm leading-relaxed ${
                        isAi
                          ? 'bg-[#0B1120] border border-slate-800 text-slate-100'
                          : 'bg-blue-600/20 border border-blue-500/30 text-slate-50'
                      }`}
                    >
                      <div>{turn.text}</div>
                      {turn.normalizedTtsText && turn.normalizedTtsText !== turn.text && (
                        <div className="mt-2 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
                          <span className="font-mono text-slate-500">TTS normalizatsiya: </span>
                          {turn.normalizedTtsText}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            {busy && (
              <div className="text-xs font-mono text-slate-400">
                ASR / Dialog yadro (Gemini) javob tayyorlamoqda...
              </div>
            )}
          </div>

          {/* Input composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendCallerTurn(inputText);
            }}
            className="p-4 border-t border-slate-800 flex items-center gap-3"
          >
            <button
              type="button"
              disabled={!callActive || busy}
              onClick={handleToggleMic}
              title={t.simulator.micHold}
              className={`min-h-[44px] min-w-[44px] px-3 rounded-lg border flex items-center justify-center transition-colors ${
                isRecordingMic
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-[#0B1120] border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-45'
              }`}
            >
              {isRecordingMic ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={inputText}
              disabled={!callActive || busy}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={t.simulator.sendPlaceholder}
              className="flex-1 min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={!callActive || busy || !inputText.trim()}
              className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              Yuborish
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
