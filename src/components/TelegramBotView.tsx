import React, { useState } from 'react';
import { Send, ShieldCheck, Smartphone } from 'lucide-react';
import type { AppStateSnapshot } from '../types';
import { formatTashkentTime, type Translations } from '../i18n';

interface TelegramBotViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onSendBotCommand: (command: string) => Promise<void>;
  onBotInlineAction: (action: 'callback' | 'transfer' | 'spam' | 'crm', callId: string) => Promise<void>;
}

const QUICK_COMMANDS = ['/start', '/on', '/off', '/stats', '/queue', '/numbers', '/settings'];

export const TelegramBotView: React.FC<TelegramBotViewProps> = ({
  state,
  t,
  onSendBotCommand,
  onBotInlineAction,
}) => {
  const [cmdInput, setCmdInput] = useState('');
  const [miniAppTab, setMiniAppTab] = useState<'dash' | 'calls' | 'queue'>('dash');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    await onSendBotCommand(cmdInput.trim());
    setCmdInput('');
  };

  const aiResolvedCount = state.calls.filter((c) => c.result === 'ai_resolved').length;
  const aiPct = state.calls.length ? Math.round((aiResolvedCount / state.calls.length) * 100) : 0;
  const waitingCount = state.queueItems.filter((q) => q.status === 'waiting' || q.status === 'callback').length;

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Telegram Bot va Mini App Boshqaruvi
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            FR-B-01..07 (Bot buyruqlari & inline tugmalar) · FR-M-01..06 (Telegram WebApp initData HMAC-SHA256)
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-emerald-400">
          <ShieldCheck className="w-4 h-4" />
          <span>Webhook secret_token · Whitelist RBAC faol</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Telegram Bot Feed */}
        <div className="xl:col-span-7 bg-[#111827] border border-slate-800 rounded-xl flex flex-col min-h-[620px]">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-slate-100">@AICallAssistantBot</div>
              <div className="text-xs text-slate-400">Admin ID: 104928172 · Webhook rejimi</div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => onSendBotCommand(cmd)}
                  className="px-2.5 py-1.5 text-xs font-mono bg-[#0B1120] border border-slate-700 rounded hover:border-blue-500 text-slate-200 transition-colors"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px]">
            {state.telegramFeed.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.direction === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl p-4 text-sm whitespace-pre-wrap leading-relaxed ${
                    msg.direction === 'user'
                      ? 'bg-blue-600/20 border border-blue-500/30 text-slate-100 font-mono'
                      : 'bg-[#0B1120] border border-slate-800 text-slate-200'
                  }`}
                >
                  {msg.text}
                  <div className="mt-2 text-[11px] text-slate-500 font-mono tabular-nums">
                    {formatTashkentTime(msg.timestamp)}
                  </div>
                </div>

                {msg.inlineButtons && msg.inlineButtons.length > 0 && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 max-w-[88%]">
                    {msg.inlineButtons.map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() =>
                          btn.action !== 'open_mini_app' &&
                          btn.callId &&
                          onBotInlineAction(btn.action, btn.callId)
                        }
                        className="px-3 py-2 min-h-[38px] text-xs font-medium bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="p-4 border-t border-slate-800 flex items-center gap-3">
            <input
              type="text"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
              placeholder="Buyruq yozing: /stats, /queue, /call c_01J8XK01, /transcript c_01J8XK01"
              className="flex-1 min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3.5 text-sm font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              Yuborish
            </button>
          </form>
        </div>

        {/* Right: Telegram Mini App Mobile Emulator */}
        <div className="xl:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[390px] bg-[#0B1120] border-2 border-slate-700 rounded-[28px] overflow-hidden">
            {/* Telegram WebApp Chrome */}
            <div className="px-5 py-3.5 bg-[#111827] border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-blue-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-100">AI Call Mini App</div>
                  <div className="text-[11px] text-slate-400 font-mono">initData HMAC verified</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSendBotCommand(state.settings.aiGlobalActive ? '/off' : '/on')}
                className={`px-2.5 py-1 text-xs font-medium rounded ${
                  state.settings.aiGlobalActive
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {state.settings.aiGlobalActive ? 'AI Yoqilgan' : "O'chirilgan"}
              </button>
            </div>

            {/* Mini App Segmented Nav */}
            <div className="p-3 border-b border-slate-800 grid grid-cols-3 gap-1 bg-[#111827]/60">
              <button
                type="button"
                onClick={() => setMiniAppTab('dash')}
                className={`py-2 text-xs font-medium rounded-lg ${
                  miniAppTab === 'dash' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => setMiniAppTab('calls')}
                className={`py-2 text-xs font-medium rounded-lg ${
                  miniAppTab === 'calls' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                Qo‘ng‘iroqlar
              </button>
              <button
                type="button"
                onClick={() => setMiniAppTab('queue')}
                className={`py-2 text-xs font-medium rounded-lg ${
                  miniAppTab === 'queue' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                Navbat ({waitingCount})
              </button>
            </div>

            {/* Mini App Body */}
            <div className="p-4 space-y-4 min-h-[430px]">
              {miniAppTab === 'dash' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                      <div className="text-xs text-slate-400">Bugungi qo‘ng‘iroqlar</div>
                      <div className="mt-1 text-xl font-semibold font-mono text-slate-50 tabular-nums">
                        {state.calls.length}
                      </div>
                    </div>
                    <div className="bg-[#111827] border border-slate-800 rounded-xl p-3.5">
                      <div className="text-xs text-slate-400">AI hal qilgan</div>
                      <div className="mt-1 text-xl font-semibold font-mono text-emerald-400 tabular-nums">
                        {aiPct}%
                      </div>
                    </div>
                  </div>
                  <div className="bg-[#111827] border border-slate-800 rounded-xl p-4 space-y-2.5">
                    <div className="text-xs font-medium text-slate-300">DID Holati</div>
                    {state.numbers.map((n) => (
                      <div key={n.id} className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-200 tabular-nums">{n.number}</span>
                        <span className={n.aiActive ? 'text-emerald-400' : 'text-slate-500'}>
                          {n.aiActive ? 'AI Faol' : 'Pauza'}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {miniAppTab === 'calls' && (
                <div className="space-y-2.5">
                  {state.calls.slice(0, 5).map((c) => (
                    <div key={c.id} className="bg-[#111827] border border-slate-800 rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-100 tabular-nums">{c.caller}</span>
                        <span className="text-slate-400">{t.outcomes[c.result]}</span>
                      </div>
                      <div className="text-xs text-slate-400 line-clamp-2">{c.summary.summary}</div>
                    </div>
                  ))}
                </div>
              )}

              {miniAppTab === 'queue' && (
                <div className="space-y-2.5">
                  {state.queueItems.map((q) => (
                    <div key={q.id} className="bg-[#111827] border border-slate-800 rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-100 tabular-nums">{q.caller}</span>
                        <span className="font-mono text-amber-400 tabular-nums">{q.waitSec}s</span>
                      </div>
                      <div className="text-xs text-slate-400">{q.reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
