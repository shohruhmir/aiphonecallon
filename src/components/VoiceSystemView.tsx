import React, { useState } from 'react';
import { Download, ExternalLink, HardDrive, Play, Shield, Smartphone } from 'lucide-react';
import type { AppStateSnapshot, SystemSettings } from '../types';
import { formatTashkentTime, type Translations } from '../i18n';
import { normalizeOnDeviceUz, speakOnDeviceBrowser } from '../utils/onDeviceEngine';

interface VoiceSystemViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onToggleModel: (modelId: string, action: 'install' | 'uninstall' | 'activate') => Promise<void>;
  onUpdateSettings: (partial: Partial<SystemSettings>) => Promise<void>;
}

export const VoiceSystemView: React.FC<VoiceSystemViewProps> = ({
  state,
  onToggleModel,
  onUpdateSettings,
}) => {
  const [sampleText, setSampleText] = useState(
    "Hurmatli mijoz, 05.12.2026 sanasidagi Payme to'lovingiz 150 000 so'm QQS bilan CRM tizimiga kiritildi. Aloqa: +998 90 123 45 67."
  );
  const [normalizedOut, setNormalizedOut] = useState<string>('');
  const [latinOut, setLatinOut] = useState<string>('');
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsLatency, setTtsLatency] = useState<number | null>(null);
  const [modelFilter, setModelFilter] = useState<'ALL' | 'TTS' | 'ASR' | 'VAD'>('ALL');

  const handleSynthesize = async (synthesizeAudio: boolean) => {
    setTtsLoading(true);
    setTtsError(null);
    try {
      const res = await fetch('/v1/tts/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sampleText,
          voiceId: state.settings.voiceId,
          voiceRole: state.settings.voiceRole,
          voiceStyle: state.settings.voiceStyle,
          synthesizeAudio,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'TTS xatoligi');
      setNormalizedOut(data.normalizedText);
      setLatinOut(data.latinTranslit);
      setTtsLatency(data.latencyMs);
      if (data.base64Wav) {
        const audio = new Audio(`data:audio/wav;base64,${data.base64Wav}`);
        await audio.play();
      }
    } catch (err) {
      const localNorm = normalizeOnDeviceUz(sampleText);
      setNormalizedOut(localNorm);
      if (synthesizeAudio) {
        const spoke = speakOnDeviceBrowser(sampleText, 'uz', state.settings.voiceStyle || 'warm');
        if (!spoke) {
          setTtsError(err instanceof Error ? err.message : 'Sintez xatoligi');
        }
      } else {
        setTtsError(null);
      }
    } finally {
      setTtsLoading(false);
    }
  };

  const handleDownloadYaml = async () => {
    try {
      const res = await fetch('/v1/config/yaml');
      if (!res.ok) throw new Error('YAML yuklab olinmadi');
      const yamlText = await res.text();
      const blob = new Blob([yamlText], { type: 'text/yaml;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai-call-assistant-config.yaml';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'YAML eksport xatoligi');
    }
  };

  const filteredModels = state.models.filter((m) =>
    modelFilter === 'ALL' ? true : m.kind === modelFilter
  );

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Ovoz (TTS/ASR), Ochiq O‘zbek Modellari va Diagnostika
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Gapiring v1 (gapi.uz) · Kotib STT v1 · Telegram Speech (Pavel Durov / Cocoon) · Ma’lumotlar O‘zbekistonda qoladi
          </p>
        </div>

        <a
          href="/v1/config/yaml"
          download="ai-call-assistant-config.yaml"
          onClick={(e) => {
            e.preventDefault();
            handleDownloadYaml();
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#111827] border border-slate-700 hover:bg-slate-800 text-sm font-medium text-slate-100 rounded-lg transition-colors whitespace-nowrap"
        >
          <Download className="w-4 h-4 text-slate-400" />
          config.yaml yuklash (A-ilova)
        </a>
      </div>

      {/* Uzbek Normalizer & Gemini/Gapiring TTS Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                O‘zbekcha Matn Normalizatori va Ovoz Studiyasi
              </h2>
              <p className="text-xs text-slate-400">
                Raqamlar, sanalar, so‘m, telefon, Payme / CRM talaffuzi hamda rol va ohang sozlamalari
              </p>
            </div>
            {ttsLatency !== null && (
              <span className="text-xs font-mono text-emerald-400 tabular-nums">{ttsLatency} ms</span>
            )}
          </div>

          <textarea
            rows={3}
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-3.5 text-sm text-slate-100"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Ovoz (Erkak / Ayol)</label>
              <select
                value={state.settings.voiceId}
                onChange={(e) =>
                  onUpdateSettings({ voiceId: e.target.value as SystemSettings['voiceId'] })
                }
                className="w-full min-h-[42px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-xs text-slate-100"
              >
                <option value="uz_female_01">uz_female_01 (Ayol)</option>
                <option value="uz_male_01">uz_male_01 (Erkak)</option>
                <option value="ru_female_01">ru_female_01 (Rus)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Rol (Gapiring uslubi)</label>
              <select
                value={state.settings.voiceRole || 'operator'}
                onChange={(e) =>
                  onUpdateSettings({ voiceRole: e.target.value as SystemSettings['voiceRole'] })
                }
                className="w-full min-h-[42px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-xs text-slate-100"
              >
                <option value="operator">Operator (Koll-markaz)</option>
                <option value="assistant">Yordamchi (Assistant)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Ohang (Manera)</label>
              <select
                value={state.settings.voiceStyle || 'warm'}
                onChange={(e) =>
                  onUpdateSettings({ voiceStyle: e.target.value as SystemSettings['voiceStyle'] })
                }
                className="w-full min-h-[42px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-xs text-slate-100"
              >
                <option value="warm">Iliq (Warm)</option>
                <option value="calm">Xotirjam (Calm)</option>
                <option value="tired">Charchagan (Tired)</option>
                <option value="angry">Jiddiy / Jahldor (Angry)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={ttsLoading}
              onClick={() => handleSynthesize(false)}
              className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium rounded-lg transition-colors"
            >
              Matnni normalizatsiya qilish
            </button>

            <button
              type="button"
              disabled={ttsLoading}
              onClick={() => handleSynthesize(true)}
              className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {ttsLoading ? 'Sintez qilinmoqda...' : 'Ovozni tinglash (TTS)'}
            </button>
          </div>

          {ttsError && <div className="text-xs text-rose-400">{ttsError}</div>}

          {normalizedOut && (
            <div className="space-y-3 pt-2">
              <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3.5">
                <div className="text-xs font-medium text-slate-400 mb-1">Normalizatsiya natijasi (TTS input):</div>
                <p className="text-sm text-emerald-300 leading-relaxed">{normalizedOut}</p>
              </div>
              {latinOut && latinOut !== sampleText && (
                <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3.5">
                  <div className="text-xs font-medium text-slate-400 mb-1">Kirill → Lotin transliteratsiya:</div>
                  <p className="text-sm text-slate-200 leading-relaxed">{latinOut}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* System & Compliance Settings */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Tizim va Maxfiylik (UZ Lokalizatsiya)</h2>
            <Shield className="w-4 h-4 text-emerald-400" />
          </div>

          <div className="space-y-3.5 text-sm">
            <div>
              <label className="block text-xs text-slate-400 mb-1">VAD jimlik chegarasi (250–2000 ms)</label>
              <input
                type="number"
                min={250}
                max={2000}
                step={50}
                value={state.settings.vadSilenceMs}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onUpdateSettings({ vadSilenceMs: Math.min(2000, Math.max(250, val)) });
                  }
                }}
                className="w-full min-h-[40px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 font-mono text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Yozuvlarni saqlash muddati (kun)</label>
              <select
                value={state.settings.retentionDays}
                onChange={(e) => onUpdateSettings({ retentionDays: Number(e.target.value) })}
                className="w-full min-h-[40px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-slate-100"
              >
                <option value={30}>30 kun (Standart)</option>
                <option value={90}>90 kun</option>
                <option value={180}>180 kun</option>
                <option value={365}>365 kun (12 oy)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">CRM integratsiya maqsadi</label>
              <select
                value={state.settings.crmTarget}
                onChange={(e) =>
                  onUpdateSettings({ crmTarget: e.target.value as SystemSettings['crmTarget'] })
                }
                className="w-full min-h-[40px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-slate-100"
              >
                <option value="Bitrix24">Bitrix24 CRM</option>
                <option value="amoCRM">amoCRM</option>
                <option value="Internal ERP">1C / Ichki ERP</option>
              </select>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-2.5 text-xs">
              {(
                [
                  {
                    key: 'offlineFallbackEnabled' as const,
                    label: 'Oflayn on-device zaxira (Gapiring / Local)',
                    value: state.settings.offlineFallbackEnabled,
                  },
                  {
                    key: 'recordingNoticeRequired' as const,
                    label: 'Suhbat yozib olinishi haqida ogohlantirish (FR-C-06)',
                    value: state.settings.recordingNoticeRequired,
                  },
                  {
                    key: 'realtimeStartNotify' as const,
                    label: 'Telegram orqali real-time xabarnoma (FR-B-02)',
                    value: state.settings.realtimeStartNotify,
                  },
                  {
                    key: 'androidForegroundService' as const,
                    label: 'Telefonda fon xizmati (Foreground Service)',
                    value: state.settings.androidForegroundService,
                  },
                ]
              ).map((toggle) => (
                <label key={toggle.key} className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-slate-300">{toggle.label}</span>
                  <input
                    type="checkbox"
                    checked={toggle.value}
                    onChange={(e) => onUpdateSettings({ [toggle.key]: e.target.checked })}
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                </label>
              ))}
              <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between">
                <span className="text-slate-300">Ma’lumotlar markazi hududi</span>
                <span className="font-mono text-emerald-400">O‘zbekiston (Toshkent DC · AES-256)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Ochiq modellar afzalligi</span>
                <span className="text-slate-200">Mijoz audiosi chet elga chiqmaydi</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Open-Source Uzbek AI & On-Device Model Manager */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-blue-400 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Ochiq O‘zbek TTS / ASR Modellari va On-Device Menejer
              </h2>
              <p className="text-xs text-slate-400">
                Gapiring (117 MB on-device) · Kotib STT v1 · Telegram Speech (Pavel Durov / Cocoon) · Piper & Whisper
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg self-start">
            {(['ALL', 'TTS', 'ASR', 'VAD'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setModelFilter(kind)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  modelFilter === kind ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {kind === 'ALL' ? 'Barchasi' : kind}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {filteredModels.map((mod) => (
            <div key={mod.id} className="bg-[#0B1120] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-blue-400">
                    {mod.kind} · {mod.runtime === 'on-device' ? 'On-Device' : 'Server'}
                  </span>
                  <span className="text-slate-400 tabular-nums">{mod.sizeMb} MB</span>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-100">{mod.name}</div>
                  {mod.sourceUrl && (
                    <a
                      href={mod.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-400 hover:text-blue-400 shrink-0 p-0.5"
                      title="HuggingFace manbasi"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                {mod.author && (
                  <div className="text-xs text-slate-400">
                    {mod.author} · <span className="text-slate-500">{mod.license}</span>
                  </div>
                )}

                {mod.description && (
                  <p className="text-xs text-slate-300 leading-relaxed">{mod.description}</p>
                )}
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-800/70">
                <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                  <span className="font-mono">RTF: {mod.rtf} · v{mod.version}</span>
                  <span className={mod.active ? 'text-emerald-400 font-medium' : ''}>
                    {mod.active ? 'Faol model' : mod.installed ? 'Yuklangan' : "O'rnatilmagan"}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {!mod.installed ? (
                    <button
                      type="button"
                      onClick={() => onToggleModel(mod.id, 'install')}
                      className="w-full py-2 min-h-[38px] bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg"
                    >
                      Yuklab olish (Wi-Fi)
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={mod.active}
                        onClick={() => onToggleModel(mod.id, 'activate')}
                        className="flex-1 py-2 min-h-[38px] bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-medium rounded-lg"
                      >
                        {mod.active ? 'Tanlangan' : 'Faollashtirish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleModel(mod.id, 'uninstall')}
                        className="px-3 py-2 min-h-[38px] bg-slate-900 border border-slate-700 hover:border-rose-500 text-slate-300 text-xs rounded-lg"
                      >
                        O‘chirish
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Webhooks & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Webhook Hodisalari (FR-I-01)</h2>
            <HardDrive className="w-4 h-4 text-slate-400" />
          </div>
          <div className="space-y-3 max-h-[320px] overflow-y-auto">
            {state.webhooks.map((wh) => (
              <div key={wh.id} className="bg-[#0B1120] border border-slate-800 rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-blue-400">{wh.event}</span>
                  <span className="text-emerald-400 tabular-nums">
                    HTTP {wh.statusCode} · {formatTashkentTime(wh.timestamp)}
                  </span>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto">
                  {JSON.stringify(wh.payload, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">RBAC Audit Log (FR-P-02)</h2>
          <div className="divide-y divide-slate-800/70 max-h-[320px] overflow-y-auto">
            {state.auditLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-mono text-slate-200">{log.action}</div>
                  <div className="text-slate-400">
                    {log.actor} ({log.role}) · {log.entity}
                  </div>
                </div>
                <div className="text-right font-mono text-slate-500 tabular-nums shrink-0">
                  <div>{formatTashkentTime(log.ts)}</div>
                  <div>{log.ip}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
