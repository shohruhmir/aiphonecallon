import React, { useMemo, useState } from 'react';
import { Download, PhoneOutgoing, Search, ShieldAlert, Trash2, UploadCloud, Volume2 } from 'lucide-react';
import type { AppStateSnapshot, CallOutcome, CallRecord } from '../types';
import { formatDuration, formatTashkentTime, type Translations } from '../i18n';
import { speakOnDeviceBrowser } from '../utils/onDeviceEngine';

interface CallsViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onDeleteCall: (id: string) => Promise<void>;
  onSyncCrm: (id: string) => Promise<void>;
  onRequestCallback: (call: CallRecord) => Promise<void>;
}

export const CallsView: React.FC<CallsViewProps> = ({
  state,
  t,
  onDeleteCall,
  onSyncCrm,
  onRequestCallback,
}) => {
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState<string>('all');
  const [numberFilter, setNumberFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string>(state.calls[0]?.id || '');
  const [playingUtteranceId, setPlayingUtteranceId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredCalls = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.calls.filter((c) => {
      if (resultFilter !== 'all' && c.result !== resultFilter) return false;
      if (numberFilter !== 'all' && c.numberId !== numberFilter) return false;
      if (!q) return true;
      return (
        c.caller.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.summary.intent.toLowerCase().includes(q) ||
        c.summary.summary.toLowerCase().includes(q) ||
        c.utterances.some((u) => u.redactedText.toLowerCase().includes(q))
      );
    });
  }, [state.calls, search, resultFilter, numberFilter]);

  const selectedCall = filteredCalls.find((c) => c.id === selectedId) || filteredCalls[0] || null;

  const playUtteranceAudio = async (uttId: string, text: string, lang: 'uz' | 'ru') => {
    setPlayingUtteranceId(uttId);
    try {
      const res = await fetch('/v1/tts/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voiceId: state.settings.voiceId,
          voiceRole: state.settings.voiceRole,
          voiceStyle: state.settings.voiceStyle,
          lang,
          synthesizeAudio: true,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.base64Wav) {
          const audio = new Audio(`data:audio/wav;base64,${data.base64Wav}`);
          audio.onended = () => setPlayingUtteranceId(null);
          audio.onerror = () => setPlayingUtteranceId(null);
          await audio.play();
          return;
        }
      }
    } catch {
      // Fallback to local on-device speech synthesis when offline
      if (speakOnDeviceBrowser(text, lang, state.settings.voiceStyle || 'warm', () => setPlayingUtteranceId(null))) {
        return;
      }
    }
    setPlayingUtteranceId(null);
  };

  const handleExportFilteredCsv = () => {
    const header = ['ID', 'Caller', 'DID', 'StartedAt', 'DurationSec', 'TTFA_ms', 'Result', 'Intent', 'Summary'];
    const rows = filteredCalls.map((c) => [
      c.id,
      c.caller,
      c.didNumber,
      c.startedAt,
      c.durationSec,
      c.ttfaMs,
      c.result,
      c.summary.intent,
      c.summary.summary,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `calls-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">{t.calls.title}</h1>
          <p className="mt-1 text-xs text-slate-400">
            FR-C-01 (AES-256) · FR-C-03 (To‘liq matnli qidiruv) · FR-C-04 (PII Redaksiya) · FR-C-05 (O‘chirish huquqi)
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.calls.searchPlaceholder}
              className="min-h-[44px] w-64 sm:w-72 bg-[#111827] border border-slate-700 rounded-lg pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
          <select
            value={numberFilter}
            onChange={(e) => setNumberFilter(e.target.value)}
            className="min-h-[44px] bg-[#111827] border border-slate-700 rounded-lg px-3 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">{t.calls.allNumbers}</option>
            {state.numbers.map((n) => (
              <option key={n.id} value={n.id}>
                {n.number}
              </option>
            ))}
          </select>
          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value)}
            className="min-h-[44px] bg-[#111827] border border-slate-700 rounded-lg px-3 text-sm text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">{t.calls.allResults}</option>
            {(Object.keys(t.outcomes) as CallOutcome[]).map((key) => (
              <option key={key} value={key}>
                {t.outcomes[key]}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportFilteredCsv}
            className="min-h-[44px] px-3.5 bg-[#111827] border border-slate-700 hover:bg-slate-800 rounded-lg text-xs font-medium text-slate-200 inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-400" />
            {t.actions.exportCsv}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Calls Table */}
        <div className="xl:col-span-7 bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          {filteredCalls.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">{t.calls.noCalls}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs font-medium text-slate-400">
                    <th className="py-3 px-4">{t.calls.callerCol}</th>
                    <th className="py-3 px-4">{t.calls.intentCol}</th>
                    <th className="py-3 px-4 text-right">{t.calls.durationCol}</th>
                    <th className="py-3 px-4 text-right">{t.calls.ttfaCol}</th>
                    <th className="py-3 px-4">{t.calls.resultCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredCalls.map((call) => {
                    const active = selectedCall?.id === call.id;
                    return (
                      <tr
                        key={call.id}
                        onClick={() => setSelectedId(call.id)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-blue-600/15' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-100 tabular-nums">{call.caller}</div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {formatTashkentTime(call.startedAt)} · {call.didNumber}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-200 font-mono text-xs">{call.summary.intent}</div>
                          <div className="text-xs text-slate-400 line-clamp-1 max-w-[220px]">
                            {call.summary.summary}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                          {formatDuration(call.durationSec)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                          {call.ttfaMs} ms
                        </td>
                        <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              call.result === 'ai_resolved'
                                ? 'text-emerald-400'
                                : call.result === 'transferred'
                                ? 'text-blue-400'
                                : call.result === 'spam_blocked'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                            }
                          >
                            {t.outcomes[call.result]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Call Detail Drawer */}
        <div className="xl:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-5">
          {!selectedCall ? (
            <div className="text-sm text-slate-400 py-8 text-center">{t.calls.noCalls}</div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
                <div>
                  <div className="font-mono text-lg font-semibold text-slate-50 tabular-nums">
                    {selectedCall.caller}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                    {selectedCall.id} · trace: {selectedCall.traceId} · {selectedCall.modelVersion}
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {selectedCall.costUzs} so‘m
                </span>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onRequestCallback(selectedCall)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
                >
                  <PhoneOutgoing className="w-3.5 h-3.5" />
                  {t.actions.requestCallback}
                </button>
                <button
                  type="button"
                  onClick={() => onSyncCrm(selectedCall.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-blue-200 bg-blue-600/20 border border-blue-500/30 hover:bg-blue-600/30 rounded-lg transition-colors"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {selectedCall.crmSynced ? selectedCall.crmSynced : t.actions.sendToCrm}
                </button>
                {confirmDeleteId === selectedCall.id ? (
                  <div className="inline-flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCall(selectedCall.id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-3 py-2 min-h-[40px] text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors"
                    >
                      Tasdiqlash
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-2 min-h-[40px] text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg"
                    >
                      {t.actions.cancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedCall.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 rounded-lg transition-colors ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.actions.deleteErase}
                  </button>
                )}
              </div>

              {/* AI Summary */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-300">{t.calls.summaryTitle}</span>
                  <span>
                    Sentiment:{' '}
                    <strong
                      className={
                        selectedCall.summary.sentiment === 'positive'
                          ? 'text-emerald-400'
                          : selectedCall.summary.sentiment === 'negative'
                          ? 'text-rose-400'
                          : 'text-slate-200'
                      }
                    >
                      {selectedCall.summary.sentiment}
                    </strong>
                  </span>
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">{selectedCall.summary.summary}</p>
                {Object.keys(selectedCall.summary.slots).length > 0 && (
                  <pre className="bg-[#0B1120] border border-slate-800 rounded-lg p-3 text-xs font-mono text-slate-300 overflow-x-auto">
                    {JSON.stringify(selectedCall.summary.slots, null, 2)}
                  </pre>
                )}
              </div>

              {/* PII notice */}
              <div className="flex items-center gap-2 text-xs text-amber-300/90 py-2 border-y border-slate-800/80">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t.calls.piiNotice}</span>
              </div>

              {/* Stereo Dual-Channel Transcript */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-slate-300">{t.calls.transcriptTitle}</div>
                <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                  {selectedCall.utterances.map((utt) => (
                    <div key={utt.id} className="bg-[#0B1120] border border-slate-800/90 rounded-lg p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-medium text-slate-300">
                          {utt.speaker === 'ai'
                            ? 'Kanal L · AI'
                            : utt.speaker === 'operator'
                            ? 'Kanal L · Operator'
                            : 'Kanal R · Abonent'}
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <span>{(utt.tsStartMs / 1000).toFixed(1)}s</span>
                          <span>·</span>
                          <span>{Math.round(utt.confidence * 100)}%</span>
                          <button
                            type="button"
                            onClick={() => playUtteranceAudio(utt.id, utt.redactedText, utt.language)}
                            className="p-1 text-slate-400 hover:text-blue-400"
                            title="TTS orqali tinglash"
                          >
                            <Volume2
                              className={`w-3.5 h-3.5 ${
                                playingUtteranceId === utt.id ? 'text-blue-400' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed">{utt.redactedText}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
