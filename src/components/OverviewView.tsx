import React from 'react';
import { Download, PhoneForwarded, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { AppStateSnapshot, CallOutcome, ForwardingMode } from '../types';
import { formatDuration, formatTashkentTime, type Translations } from '../i18n';

interface OverviewViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onToggleDidAi: (id: string, aiActive: boolean) => Promise<void>;
  onChangeForwardingMode: (id: string, mode: ForwardingMode) => Promise<void>;
  onToggleHoliday: (id: string, holidayMode: boolean) => Promise<void>;
  onNavigateSimulator: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  state,
  t,
  onToggleDidAi,
  onChangeForwardingMode,
  onToggleHoliday,
  onNavigateSimulator,
}) => {
  const totalCalls = state.calls.length;
  const aiResolved = state.calls.filter((c) => c.result === 'ai_resolved').length;
  const aiRate = totalCalls ? Math.round((aiResolved / totalCalls) * 100) : 0;
  const avgTtfa = totalCalls
    ? Math.round(state.calls.reduce((sum, c) => sum + c.ttfaMs, 0) / totalCalls)
    : 0;
  const avgDur = totalCalls
    ? Math.round(state.calls.reduce((sum, c) => sum + c.durationSec, 0) / totalCalls)
    : 0;
  const totalCost = state.calls.reduce((sum, c) => sum + c.costUzs, 0);
  const totalTokens = state.calls.reduce((sum, c) => sum + c.llmTokens, 0);
  const totalTtsChars = state.calls.reduce((sum, c) => sum + c.ttsChars, 0);
  const totalMinutes = (state.calls.reduce((sum, c) => sum + c.durationSec, 0) / 60).toFixed(1);

  const outcomeCounts: Record<CallOutcome, number> = {
    ai_resolved: 0,
    transferred: 0,
    callback_requested: 0,
    voicemail: 0,
    spam_blocked: 0,
    dropped: 0,
  };
  for (const call of state.calls) {
    outcomeCounts[call.result] = (outcomeCounts[call.result] || 0) + 1;
  }

  const handleExportCsv = () => {
    const header = ['CallID', 'TraceID', 'DID', 'Caller', 'StartedAt', 'DurationSec', 'TTFA_ms', 'Result', 'Intent', 'CostUZS'];
    const rows = state.calls.map((c) => [
      c.id,
      c.traceId,
      c.didNumber,
      c.caller,
      c.startedAt,
      c.durationSec,
      c.ttfaMs,
      c.result,
      c.summary.intent,
      c.costUzs,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-call-assistant-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const latencyStages = [
    { label: 'ASR Endpointing (faster-whisper + Silero VAD)', p50: 350, p95: 600, max: 900 },
    { label: 'Intent + LLM First Token (FSM + RAG)', p50: 400, p95: 900, max: 900 },
    { label: 'TTS First Audio Chunk (Piper / Gemini TTS)', p50: 200, p95: 350, max: 900 },
    { label: 'Network / Jitter Buffer (SBC / SRTP)', p50: 60, p95: 120, max: 900 },
  ];

  return (
    <div className="space-y-8">
      {/* Header row with action controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">{t.overview.title}</h1>
          <p className="mt-1 text-sm text-slate-400">{t.overview.subtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-200 bg-[#131C31] border border-slate-700/70 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-slate-400" />
            {t.actions.exportCsv}
          </button>
          <button
            type="button"
            onClick={onNavigateSimulator}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
          >
            {t.actions.startTestCall}
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.overview.totalCalls}</div>
          <div className="mt-2 text-2xl font-semibold text-slate-50 font-mono tabular-nums">{totalCalls}</div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">Asia/Tashkent · UTC+5</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.overview.aiResolvedRate}</div>
          <div className="mt-2 text-2xl font-semibold text-emerald-400 font-mono tabular-nums">{aiRate}%</div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">{aiResolved} / {totalCalls} · Maqsad ≥ 60%</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.overview.avgTtfa}</div>
          <div className="mt-2 text-2xl font-semibold text-slate-50 font-mono tabular-nums">{avgTtfa} ms</div>
          <div className="mt-2 text-xs text-emerald-400 tabular-nums">Chegara ≤ 2000 ms</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.overview.avgDuration}</div>
          <div className="mt-2 text-2xl font-semibold text-slate-50 font-mono tabular-nums">{formatDuration(avgDur)}</div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">{totalMinutes} daqiqa jami</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.overview.slaAvailability}</div>
          <div className="mt-2 text-2xl font-semibold text-slate-50 font-mono tabular-nums">99.6%</div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">RTO ≤ 15m · RPO ≤ 5m</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">{t.overview.totalCost}</div>
          <div className="mt-2 text-2xl font-semibold text-slate-50 font-mono tabular-nums">
            {totalCost.toLocaleString()} <span className="text-sm font-normal text-slate-400">so‘m</span>
          </div>
          <div className="mt-2 text-xs text-slate-400 tabular-nums">{totalTokens.toLocaleString()} token</div>
        </div>
      </div>

      {/* Two-Column Analytics Section: Latency Budget + Cost & Outcome Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">{t.overview.latencyBudgetTitle}</h2>
                <p className="mt-1 text-xs text-slate-400">{t.overview.latencyBudgetSub}</p>
              </div>
              <span className="text-xs font-mono tabular-nums text-emerald-400">TTFA p50: 1,010 ms</span>
            </div>

            <div className="mt-6 space-y-4">
              {latencyStages.map((stage) => {
                const p50Width = Math.round((stage.p50 / stage.max) * 100);
                const p95Width = Math.round((stage.p95 / stage.max) * 100);
                return (
                  <div key={stage.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{stage.label}</span>
                      <span className="font-mono tabular-nums text-slate-400">
                        p50: <strong className="text-slate-100">{stage.p50} ms</strong> · p95: {stage.p95} ms
                      </span>
                    </div>
                    <div className="relative h-2.5 bg-slate-800/90 rounded overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 bg-slate-600/60 rounded"
                        style={{ width: `${p95Width}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 bg-blue-500 rounded"
                        style={{ width: `${p50Width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-slate-400">ASR WER (uz)</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-100 tabular-nums">9.4% (≤12%)</div>
            </div>
            <div>
              <div className="text-slate-400">TTS MOS</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-100 tabular-nums">4.1 / 5 (≥3.8)</div>
            </div>
            <div>
              <div className="text-slate-400">Barge-in</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-100 tabular-nums">180 ms (≤250)</div>
            </div>
            <div>
              <div className="text-slate-400">Intent aniqligi</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-100 tabular-nums">93.2% (≥90%)</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{t.overview.costBreakdownTitle}</h2>
            <p className="mt-1 text-xs text-slate-400">FR-P-03 / FR-P-05 · Natijalar va token/TTS sarfi</p>

            <div className="mt-5 space-y-3">
              {(['ai_resolved', 'transferred', 'callback_requested', 'spam_blocked'] as CallOutcome[]).map((outcome) => {
                const count = outcomeCounts[outcome] || 0;
                const pct = totalCalls ? Math.round((count / totalCalls) * 100) : 0;
                const barColor =
                  outcome === 'ai_resolved'
                    ? 'bg-emerald-500'
                    : outcome === 'transferred'
                    ? 'bg-blue-500'
                    : outcome === 'callback_requested'
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
                return (
                  <div key={outcome} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">{t.outcomes[outcome]}</span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {count} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-800/90 rounded overflow-hidden">
                      <div className={`h-full ${barColor} rounded`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/80 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Jami suhbat vaqti</span>
              <span className="font-mono text-slate-100 tabular-nums">{totalMinutes} daq</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">LLM tokenlar sarfi</span>
              <span className="font-mono text-slate-100 tabular-nums">{totalTokens.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">TTS sintez hajmi</span>
              <span className="font-mono text-slate-100 tabular-nums">{totalTtsChars.toLocaleString()} belgi</span>
            </div>
          </div>
        </div>
      </div>

      {/* DID Numbers & Hybrid Forwarding Table */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">{t.overview.didNumbersTitle}</h2>
            <p className="text-xs text-slate-400">FR-T-01 · FR-T-02 · FR-T-03 · G.722 / PCMA / PCMU / Opus</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>TLS 1.2+ & SRTP · Data region: {state.settings.dataRegion}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                <th className="py-3 px-6">DID Raqam</th>
                <th className="py-3 px-4">Yo‘nalish nomi</th>
                <th className="py-3 px-4">Shlyuz rejimi</th>
                <th className="py-3 px-4">Ish vaqti / Bayram</th>
                <th className="py-3 px-4">Kodeklar</th>
                <th className="py-3 px-6 text-right">AI Rejim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {state.numbers.map((num) => (
                <tr key={num.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3.5 px-6 font-mono text-slate-100 tabular-nums whitespace-nowrap">
                    {num.number}
                  </td>
                  <td className="py-3.5 px-4 text-slate-200">
                    <div>{num.label}</div>
                    <div className="text-xs text-slate-500 font-mono">{num.sipTrunk}</div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onChangeForwardingMode(num.id, 'B1_CFU')}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                          num.forwardingMode === 'B1_CFU'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        B1 CFU
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeForwardingMode(num.id, 'B2_GSM')}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                          num.forwardingMode === 'B2_GSM'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        B2 GSM
                      </button>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-300">
                    <div className="tabular-nums">{num.workingHours}</div>
                    <button
                      type="button"
                      onClick={() => onToggleHoliday(num.id, !num.holidayMode)}
                      className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span>{num.holidayMode ? 'Bayram rejimi: Yoqilgan' : 'Oddiy ish kuni'}</span>
                    </button>
                  </td>
                  <td className="py-3.5 px-4 text-xs font-mono text-slate-400">
                    {num.codecs.join(' · ')}
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleDidAi(num.id, !num.aiActive)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        num.aiActive
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                          : 'bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      <PhoneForwarded className="w-3.5 h-3.5" />
                      {num.aiActive ? t.overview.aiActiveLabel : t.overview.aiPausedLabel}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent calls preview */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">{t.overview.recentCallsTitle}</h2>
          <span className="text-xs text-slate-400 tabular-nums">{state.calls.length} yozuv</span>
        </div>
        <div className="divide-y divide-slate-800/70">
          {state.calls.slice(0, 4).map((call) => (
            <div key={call.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-slate-100 font-medium">
                  <span className="font-mono tabular-nums">{call.caller}</span>
                  <span className="text-slate-500">→</span>
                  <span className="font-mono text-xs text-slate-400 tabular-nums">{call.didNumber}</span>
                </div>
                <p className="text-xs text-slate-400 line-clamp-1">{call.summary.summary}</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-400 tabular-nums shrink-0">
                <span>{formatTashkentTime(call.startedAt)}</span>
                <span>·</span>
                <span className="font-mono">{formatDuration(call.durationSec)}</span>
                <span>·</span>
                <span
                  className={
                    call.result === 'ai_resolved'
                      ? 'text-emerald-400 font-medium'
                      : call.result === 'transferred'
                      ? 'text-blue-400 font-medium'
                      : call.result === 'spam_blocked'
                      ? 'text-rose-400 font-medium'
                      : 'text-amber-400 font-medium'
                  }
                >
                  {t.outcomes[call.result]}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
