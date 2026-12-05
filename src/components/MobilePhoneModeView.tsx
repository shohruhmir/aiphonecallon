import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  HardDriveDownload,
  Mic,
  PhoneForwarded,
  RefreshCw,
  Send,
  Smartphone,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type { AppStateSnapshot } from '../types';
import {
  cacheOnDeviceModelBundle,
  enqueueOfflineCall,
  flushOfflineSyncQueue,
  getCachedModelIds,
  getDeviceStorageEstimate,
  getOfflineSyncQueue,
  runOnDeviceDialogTurn,
  speakOnDeviceBrowser,
  stopOnDeviceBrowserSpeech,
  type OfflinePendingCall,
} from '../utils/onDeviceEngine';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';

interface MobilePhoneModeViewProps {
  state: AppStateSnapshot;
  onToggleDidAi: (id: string, aiActive: boolean) => Promise<void>;
  onRefreshState: () => Promise<void>;
}

interface LocalTurn {
  id: string;
  speaker: 'caller' | 'ai';
  text: string;
  normalized?: string;
  latencyMs?: number;
}

export const MobilePhoneModeView: React.FC<MobilePhoneModeViewProps> = ({
  state,
  onToggleDidAi,
  onRefreshState,
}) => {
  const browserOnline = useOnlineStatus();
  const [simulateOffline, setSimulateOffline] = useState(false);
  const isOffline = !browserOnline || simulateOffline;

  const [cachedIds, setCachedIds] = useState<string[]>([]);
  const [syncQueue, setSyncQueue] = useState<OfflinePendingCall[]>(() => getOfflineSyncQueue());
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [storageEst, setStorageEst] = useState<{ usedMb: number; quotaMb: number } | null>(null);

  const [selectedDidId, setSelectedDidId] = useState<string>(state.numbers[0]?.id || 'num_01');
  const [callerPhone, setCallerPhone] = useState<string>('+998901234567');
  const primaryDid = state.numbers.find((n) => n.id === selectedDidId) || state.numbers[0];
  const activeScenario =
    state.scenarios.find((s) => s.id === primaryDid?.scenarioId) || state.scenarios[0];

  const [localCallRunning, setLocalCallRunning] = useState(false);
  const [localTurns, setLocalTurns] = useState<LocalTurn[]>([]);
  const [localInput, setLocalInput] = useState('');
  const [localSlots, setLocalSlots] = useState<Record<string, string>>({});
  const [lastLocalIntent, setLastLocalIntent] = useState<string>('general');
  const [reprompts, setReprompts] = useState(0);
  const [listeningMic, setListeningMic] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    getCachedModelIds().then(setCachedIds);
    getDeviceStorageEstimate().then(setStorageEst);
  }, []);

  const onDeviceModels = state.models.filter((m) => m.runtime === 'on-device');
  const cachedCount = onDeviceModels.filter((m) => cachedIds.includes(m.id)).length;
  const totalOnDeviceMb = onDeviceModels.reduce((acc, m) => acc + m.sizeMb, 0);

  const handleCacheAllOnDevice = async () => {
    for (const mod of onDeviceModels) {
      await cacheOnDeviceModelBundle(mod);
    }
    const ids = await getCachedModelIds();
    setCachedIds(ids);
    const est = await getDeviceStorageEstimate();
    setStorageEst(est);
  };

  const handleStartOfflineCall = () => {
    stopOnDeviceBrowserSpeech();
    setLocalCallRunning(true);
    setLocalSlots({});
    setLastLocalIntent('greeting_disclosure');
    setReprompts(0);

    const greetingNode =
      activeScenario?.nodes.find((n) => n.type === 'greeting') || activeScenario?.nodes[0];
    const greeting =
      greetingNode?.promptUz ||
      "Assalomu alaykum! Men qurilmada ishlovchi oflayn AI yordamchiman. Internet bo'lmasa ham buyurtma va tariflar bo'yicha yordam beraman.";
    setLocalTurns([
      {
        id: `od_${Date.now()}`,
        speaker: 'ai',
        text: greeting,
        latencyMs: 4,
      },
    ]);
    setIsSpeaking(true);
    speakOnDeviceBrowser(greeting, 'uz', state.settings.voiceStyle || 'warm', () =>
      setIsSpeaking(false)
    );
  };

  const handleSendLocalTurn = (text: string) => {
    if (!localCallRunning || !text.trim()) return;
    stopOnDeviceBrowserSpeech();

    const callerTurn: LocalTurn = {
      id: `od_c_${Date.now()}`,
      speaker: 'caller',
      text: text.trim(),
    };

    const res = runOnDeviceDialogTurn({
      callerMessage: text.trim(),
      scenario: activeScenario,
      ragDocs: state.ragDocs,
      currentSlots: localSlots,
      repromptCount: reprompts,
    });

    const aiTurn: LocalTurn = {
      id: `od_a_${Date.now() + 1}`,
      speaker: 'ai',
      text: res.replyText,
      normalized: res.normalizedTtsText,
      latencyMs: res.latencyMs,
    };

    setLocalTurns((prev) => [...prev, callerTurn, aiTurn]);
    setLocalSlots(res.extractedSlots);
    setLastLocalIntent(res.intent);
    if (res.repromptIncrement) setReprompts((p) => p + 1);
    setLocalInput('');

    setIsSpeaking(true);
    speakOnDeviceBrowser(res.replyText, res.detectedLanguage, state.settings.voiceStyle || 'warm', () =>
      setIsSpeaking(false)
    );
  };

  const handleEndOfflineCall = async () => {
    stopOnDeviceBrowserSpeech();
    setIsSpeaking(false);
    setLocalCallRunning(false);

    const payload = {
      numberId: primaryDid?.id || 'num_01',
      caller: callerPhone || '+998901234567',
      durationSec: Math.max(localTurns.length * 6, 12),
      ttfaMs: 18,
      llmTokens: 0,
      utterances: localTurns.map((t, i) => ({
        speaker: t.speaker,
        text: t.text,
        tsStartMs: i * 4000,
        tsEndMs: i * 4000 + 3000,
        language: (/[а-яА-ЯёЁ]/.test(t.text) && !/[ўқғҳЎҚҒҲ]/.test(t.text) ? 'ru' : 'uz') as 'uz' | 'ru',
      })),
      fallbackOutcome: (lastLocalIntent === 'operator_handoff' || lastLocalIntent === 'silence_handoff'
        ? 'transferred'
        : 'ai_resolved') as 'transferred' | 'ai_resolved',
      enqueueTransfer: lastLocalIntent === 'operator_handoff' || lastLocalIntent === 'silence_handoff',
      engineMode: 'on-device' as const,
      localIntent: lastLocalIntent,
      localSlots,
      localSummary: `Telefonda oflayn AI (${lastLocalIntent}): ${Object.entries(localSlots)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ') || 'yakunlandi'}.`,
    };

    if (isOffline) {
      const updated = enqueueOfflineCall(payload);
      setSyncQueue(updated);
      setSyncStatus('Oflayn navbatga saqlandi — tarmoq tiklanganda serverga yuboriladi.');
    } else {
      try {
        const res = await fetch('/api/ai/finalize-call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          await onRefreshState();
          setSyncStatus("On-device qo'ng'iroq serverga muvaffaqiyatli saqlandi.");
        } else {
          const updated = enqueueOfflineCall(payload);
          setSyncQueue(updated);
        }
      } catch {
        const updated = enqueueOfflineCall(payload);
        setSyncQueue(updated);
      }
    }
  };

  const handleSyncNow = async () => {
    const res = await flushOfflineSyncQueue();
    setSyncQueue(getOfflineSyncQueue());
    if (res.synced > 0) {
      await onRefreshState();
      setSyncStatus(`${res.synced} ta oflayn qo'ng'iroq serverga yuborildi.`);
    } else if (res.remaining > 0) {
      setSyncStatus('Serverga ulanib bo‘lmadi — keyinroq qayta urinib ko‘ring.');
    } else {
      setSyncStatus("Sinxronizatsiya navbati bo'sh.");
    }
  };

  const handleVoiceMicOnDevice = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setSyncStatus(
        "Ushbu brauzerda Web Speech API mavjud emas. Pastdagi matn maydonidan foydalaning."
      );
      return;
    }

    stopOnDeviceBrowserSpeech();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRec as any)();
    rec.lang = 'uz-UZ';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListeningMic(true);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListeningMic(false);
      if (transcript) handleSendLocalTurn(transcript);
    };
    rec.onerror = () => setListeningMic(false);
    rec.onend = () => setListeningMic(false);
    rec.start();
  };

  const cfuUssd = primaryDid
    ? `*21*${primaryDid.number.replace('+', '')}#`
    : '*21*998712000000#';

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Operator Telefoni — On-Device (Oflayn) Ilova
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            FR-A-01..10 · Qurilmada (telefonda) internetsiz ishlaydigan TTS/ASR + PWA o‘rnatish + USSD CFU boshqaruvi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setSimulateOffline((v) => !v)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] rounded-lg text-xs font-medium border transition-colors ${
              isOffline
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                : 'bg-[#111827] border-slate-700 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <WifiOff className="w-4 h-4" />
            {isOffline ? 'Rejim: Oflayn (On-Device)' : 'Oflayn rejimni sinash'}
          </button>
          <PWAInstallButton compact />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Phone Preview / Operator 2-Tap Controls & Model Cache */}
        <div className="xl:col-span-5 space-y-5">
          {/* 2-Tap AI Mode + USSD CFU Card */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-blue-400" />
                <div>
                  <h2 className="text-base font-semibold text-slate-100">2 bosishda AI Boshqaruvi</h2>
                  <p className="text-xs text-slate-400">TZ §9.2 · Operator yo‘naltirishini (CFU) yoqish</p>
                </div>
              </div>
              <span
                className={`text-xs font-mono font-semibold ${
                  primaryDid?.aiActive ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {primaryDid?.aiActive ? 'AI YOQILGAN' : 'PAUZA'}
              </span>
            </div>

            {primaryDid && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <select
                    value={selectedDidId}
                    onChange={(e) => setSelectedDidId(e.target.value)}
                    className="min-h-[40px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-slate-200"
                  >
                    {state.numbers.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.number} — {n.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={callerPhone}
                    onChange={(e) => setCallerPhone(e.target.value)}
                    placeholder="+998901234567"
                    className="min-h-[40px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 font-mono text-slate-200"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isOffline) {
                      setSyncStatus("Oflayn rejimda B1 CFU o'zgartirish uchun pastdagi USSD tugmasini bosing.");
                      return;
                    }
                    onToggleDidAi(primaryDid.id, !primaryDid.aiActive);
                  }}
                  className={`w-full min-h-[56px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors ${
                    primaryDid.aiActive
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
                  }`}
                >
                  <PhoneForwarded className="w-5 h-5" />
                  {primaryDid.aiActive
                    ? `AI Rejimni O‘chirish (${primaryDid.number})`
                    : `AI Rejimni Yoqish (${primaryDid.number})`}
                </button>
              </div>
            )}

            <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>Operator USSD yo‘naltirish kodi (B1 CFU):</span>
                <span className="font-mono text-blue-400">{cfuUssd}</span>
              </div>
              <div className="flex items-center justify-between text-slate-400">
                <span>Yo‘naltirishni bekor qilish:</span>
                <span className="font-mono">##21#</span>
              </div>
              <div className="pt-2 flex flex-wrap gap-2">
                <a
                  href={`tel:${encodeURIComponent(cfuUssd)}`}
                  className="px-3 py-2 min-h-[38px] inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg font-medium"
                >
                  Telefondan CFU yoqish
                </a>
                <a
                  href="tel:%23%2321%23"
                  className="px-3 py-2 min-h-[38px] inline-flex items-center gap-1.5 bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-300 rounded-lg"
                >
                  O‘chirish (##21#)
                </a>
              </div>
            </div>

            <PWAInstallButton />
          </div>

          {/* Local Model Bundle Cache (Gapiring 117 MB + Telegram Speech + Silero VAD) */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Telefonda saqlangan On-Device Modellar
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {cachedCount}/{onDeviceModels.length} · {totalOnDeviceMb.toFixed(0)} MB
                {storageEst ? ` (Xotira: ${storageEst.usedMb} MB)` : ''}
              </span>
            </div>

            <div className="space-y-2">
              {onDeviceModels.map((mod) => {
                const cached = cachedIds.includes(mod.id);
                return (
                  <div
                    key={mod.id}
                    className="flex items-center justify-between bg-[#0B1120] border border-slate-800 rounded-lg px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-200">{mod.name}</div>
                      <div className="text-slate-500 font-mono tabular-nums">
                        {mod.kind} · {mod.sizeMb} MB · RTF {mod.rtf}
                      </div>
                    </div>
                    <span className={cached ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                      {cached ? 'Keshda tayyor' : 'Keshlanmagan'}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCacheAllOnDevice}
              className="w-full min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
            >
              <HardDriveDownload className="w-4 h-4" />
              On-Device modellarni telefonga keshlash (Offline)
            </button>
          </div>

          {/* Offline-First Sync Queue (FR-A-09) */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-100">
                Oflayn sinxronizatsiya navbati (FR-A-09)
              </div>
              <span className="text-xs font-mono text-amber-400 tabular-nums">
                {syncQueue.length} ta kutilmoqda
              </span>
            </div>
            {syncStatus && (
              <div className="text-xs text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{syncStatus}</span>
              </div>
            )}
            <button
              type="button"
              disabled={isOffline}
              onClick={handleSyncNow}
              className="w-full min-h-[40px] px-3 py-2 bg-[#0B1120] border border-slate-700 hover:border-blue-500 disabled:opacity-45 text-slate-200 text-xs font-medium rounded-lg inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Server bilan sinxronizatsiya qilish
            </button>
          </div>
        </div>

        {/* Right: 100% On-Device Local Call Execution Runner (Zero Server Round-Trips) */}
        <div className="xl:col-span-7 bg-[#111827] border border-slate-800 rounded-xl flex flex-col min-h-[600px]">
          <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                100% Telefonda Ishlovchi Oflayn AI Yordamchi
              </h2>
              <p className="text-xs text-slate-400">
                Serverga ulanmasdan qurilma protsessorida FSM + RAG + TTS/ASR ijrosi (~5 ms)
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isSpeaking && (
                <button
                  type="button"
                  onClick={() => {
                    stopOnDeviceBrowserSpeech();
                    setIsSpeaking(false);
                  }}
                  className="min-h-[44px] px-3 py-2 bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-medium rounded-lg"
                >
                  Barge-in (To‘xtatish)
                </button>
              )}
              {!localCallRunning ? (
                <button
                  type="button"
                  onClick={handleStartOfflineCall}
                  className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded-lg inline-flex items-center gap-2"
                >
                  <Volume2 className="w-4 h-4" />
                  Oflayn qo‘ng‘iroqni boshlash
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleEndOfflineCall}
                  className="min-h-[44px] px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium rounded-lg"
                >
                  Yakunlash ({isOffline ? 'Oflayn saqlash' : 'Saqlash'})
                </button>
              )}
            </div>
          </div>

          {/* Live Extracted Slots & Intent Bar */}
          {localCallRunning && (
            <div className="px-6 py-2.5 bg-[#0B1120] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-blue-400">Intent: {lastLocalIntent}</span>
              <span className="text-slate-400 truncate max-w-[420px]">
                Slotlar: {Object.keys(localSlots).length ? JSON.stringify(localSlots) : '{}'}
              </span>
            </div>
          )}

          {/* Quick Local Test Prompts */}
          <div className="px-6 py-3 border-b border-slate-800/80 flex flex-wrap gap-2">
            {[
              '1045 buyurtma qayerda?',
              'Biznes tarifi narxi qancha?',
              "Payme orqali 150 000 so'm to'ladim",
              'Сколько стоит тариф Бизнес?',
              'Operatorga ulang',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={!localCallRunning}
                onClick={() => handleSendLocalTurn(sample)}
                className="px-3 py-1.5 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-300 hover:border-blue-500 disabled:opacity-40"
              >
                {sample}
              </button>
            ))}
          </div>

          {/* Local Conversation Stream */}
          <div className="flex-1 p-6 space-y-4 overflow-y-auto max-h-[400px]">
            {localTurns.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-slate-400 text-sm">
                <Cpu className="w-8 h-8 text-slate-600 mb-3" />
                <p>
                  «Oflayn qo‘ng‘iroqni boshlash» tugmasini bosing — model to‘g‘ridan-to‘g‘ri telefonda ishlaydi.
                </p>
              </div>
            ) : (
              localTurns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col ${turn.speaker === 'ai' ? 'items-start' : 'items-end'}`}
                >
                  <div className="text-xs text-slate-500 mb-1 font-mono tabular-nums">
                    {turn.speaker === 'ai' ? 'On-Device AI' : 'Abonent'}
                    {turn.latencyMs !== undefined ? ` · ${turn.latencyMs} ms (lokal)` : ''}
                  </div>
                  <div
                    className={`max-w-[85%] px-4 py-3 rounded-xl text-sm ${
                      turn.speaker === 'ai'
                        ? 'bg-[#0B1120] border border-slate-800 text-slate-100'
                        : 'bg-blue-600/20 border border-blue-500/30 text-slate-50'
                    }`}
                  >
                    <div>{turn.text}</div>
                    {turn.normalized && turn.normalized !== turn.text && (
                      <div className="mt-2 pt-2 border-t border-slate-800 text-xs text-emerald-300">
                        Normalizatsiya: {turn.normalized}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendLocalTurn(localInput);
            }}
            className="p-4 border-t border-slate-800 flex items-center gap-2.5"
          >
            <button
              type="button"
              disabled={!localCallRunning}
              onClick={handleVoiceMicOnDevice}
              className={`min-h-[44px] min-w-[44px] rounded-lg border flex items-center justify-center ${
                listeningMic
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-[#0B1120] border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40'
              }`}
              title="Qurilma mikrofoni (On-Device SpeechRecognition)"
            >
              <Mic className="w-4 h-4" />
            </button>
            <input
              type="text"
              disabled={!localCallRunning}
              value={localInput}
              onChange={(e) => setLocalInput(e.target.value)}
              placeholder="Oflayn rejimda savol yozing..."
              className="flex-1 min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3.5 text-sm text-slate-100 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={!localCallRunning || !localInput.trim()}
              className="min-h-[44px] px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2"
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
