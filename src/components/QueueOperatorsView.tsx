import React from 'react';
import { Headphones, PhoneIncoming, UserCheck } from 'lucide-react';
import type { AgentStatus, AppStateSnapshot } from '../types';
import { formatDuration, formatTashkentTime, type Translations } from '../i18n';

interface QueueOperatorsViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onChangeAgentStatus: (agentId: string, status: AgentStatus) => Promise<void>;
  onChangeQueueAlgo: (queueId: string, algo: 'least_recent' | 'round_robin') => Promise<void>;
  onClaimQueueItem: (queueId: string, itemId: string, agentId?: string) => Promise<void>;
  onCompleteQueueItem: (queueId: string, itemId: string) => Promise<void>;
}

export const QueueOperatorsView: React.FC<QueueOperatorsViewProps> = ({
  state,
  onChangeAgentStatus,
  onChangeQueueAlgo,
  onClaimQueueItem,
  onCompleteQueueItem,
}) => {
  const statusStyles: Record<AgentStatus, string> = {
    online: 'text-emerald-400',
    busy: 'text-amber-400',
    break: 'text-slate-400',
    offline: 'text-rose-400',
  };

  const statusLabels: Record<AgentStatus, string> = {
    online: 'Online',
    busy: 'Band',
    break: 'Tanaffus',
    offline: 'Offline',
  };

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Navbat va Operator Softfoni Konsoli
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            FR-Q-01..07 · Least-Recent / Round-Robin taqsimlash · Abonent konteksti bilan qabul qilish
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {state.queues.map((q) => (
            <div
              key={q.id}
              className="flex items-center gap-2 bg-[#111827] border border-slate-800 rounded-lg px-3 py-2 text-xs"
            >
              <span className="text-slate-300 font-medium">{q.name}:</span>
              <button
                type="button"
                onClick={() =>
                  onChangeQueueAlgo(q.id, q.algorithm === 'least_recent' ? 'round_robin' : 'least_recent')
                }
                className="font-mono text-blue-400 hover:underline"
              >
                {q.algorithm}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Waiting Queue Items with AI Context */}
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Faol Navbat (Kontekst bilan)</h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {state.queueItems.filter((q) => q.status === 'waiting' || q.status === 'callback').length} ta kutmoqda
            </span>
          </div>

          <div className="space-y-3">
            {state.queueItems.map((item) => {
              const assignedAgent = state.agents.find((a) => a.id === item.assignedAgentId);
              return (
                <div key={item.id} className="bg-[#0B1120] border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-100 tabular-nums">{item.caller}</span>
                        <span className="text-slate-500">→</span>
                        <span className="font-mono text-xs text-slate-400 tabular-nums">{item.didNumber}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        Sabab: <span className="text-slate-200">{item.reason}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                      <span className="text-slate-400">Kutish: {item.waitSec}s</span>
                      <span
                        className={
                          item.status === 'waiting'
                            ? 'text-amber-400 font-semibold'
                            : item.status === 'callback'
                            ? 'text-blue-400 font-semibold'
                            : 'text-emerald-400 font-semibold'
                        }
                      >
                        {item.status.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {/* FR-Q-07 Context Preview */}
                  <div className="text-xs text-slate-300 bg-[#111827] border border-slate-800/80 rounded-lg p-3">
                    <span className="text-slate-500 font-medium">AI Kontekst: </span>
                    {item.contextSummary}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      Kirgan vaqti: {formatTashkentTime(item.enteredAt)}
                    </span>
                    {item.status === 'assigned' && assignedAgent ? (
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                          <UserCheck className="w-3.5 h-3.5" />
                          Qabul qildi: {assignedAgent.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => onCompleteQueueItem(item.queueId, item.id)}
                          className="px-3 py-1.5 min-h-[34px] bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg"
                        >
                          Yakunlash (Bo‘shash)
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onClaimQueueItem(item.queueId, item.id)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors"
                      >
                        <PhoneIncoming className="w-3.5 h-3.5" />
                        Softfon orqali qabul qilish
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Operators Panel */}
        <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">Operatorlar va SIP Softfon</h2>
            <Headphones className="w-4 h-4 text-slate-400" />
          </div>

          <div className="space-y-3">
            {state.agents.map((agent) => (
              <div key={agent.id} className="bg-[#0B1120] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">{agent.name}</div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5">
                      {agent.sipUri} · TG: {agent.telegramId}
                    </div>
                  </div>
                  <span className={`text-xs font-semibold ${statusStyles[agent.status]}`}>
                    {statusLabels[agent.status]}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                  <span>Bugun: {agent.callsHandledToday} qo‘ng‘iroq</span>
                  <span>O‘rtacha: {formatDuration(agent.avgHandleSec)}</span>
                </div>

                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {(['online', 'busy', 'break', 'offline'] as AgentStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onChangeAgentStatus(agent.id, st)}
                      className={`py-2 min-h-[36px] text-xs font-medium rounded-lg border transition-colors ${
                        agent.status === st
                          ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                          : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {statusLabels[st]}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
