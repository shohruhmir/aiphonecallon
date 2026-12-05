/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  GitBranch,
  Headphones,
  Menu,
  PhoneCall,
  PhoneIncoming,
  Sliders,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  AgentStatus,
  AppStateSnapshot,
  CallRecord,
  ForwardingMode,
  LanguageCode,
  Scenario,
  SystemSettings,
} from './types';
import { TRANSLATIONS } from './i18n';
import { OverviewView } from './components/OverviewView';
import { LiveSimulatorView } from './components/LiveSimulatorView';
import { CallsView } from './components/CallsView';
import { ScenariosRagView } from './components/ScenariosRagView';
import { QueueOperatorsView } from './components/QueueOperatorsView';
import { TelegramBotView } from './components/TelegramBotView';
import { VoiceSystemView } from './components/VoiceSystemView';
import { MobilePhoneModeView } from './components/MobilePhoneModeView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  flushOfflineSyncQueue,
  loadStateOfflineCache,
  saveStateOfflineCache,
} from './utils/onDeviceEngine';

type TabKey = 'overview' | 'simulator' | 'calls' | 'scenarios' | 'queue' | 'telegram' | 'mobileApp' | 'system';

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('uz-Latn');
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const t = TRANSLATIONS[lang];

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as AppStateSnapshot;
      setState(data);
      saveStateOfflineCache(data);
      setError(null);
    } catch (err) {
      const cached = loadStateOfflineCache();
      if (cached) {
        setState(cached);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Server bilan aloqa uzildi');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();
    const handleOnline = () => {
      flushOfflineSyncQueue().then((res) => {
        if (res.synced > 0) fetchState();
      });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [fetchState]);

  const handleToggleDidAi = async (id: string, aiActive: boolean) => {
    await fetch(`/v1/numbers/${id}/forwarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aiActive }),
    });
    await fetchState();
  };

  const handleChangeForwardingMode = async (id: string, forwardingMode: ForwardingMode) => {
    await fetch(`/v1/numbers/${id}/forwarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forwardingMode }),
    });
    await fetchState();
  };

  const handleToggleHoliday = async (id: string, holidayMode: boolean) => {
    await fetch(`/v1/numbers/${id}/forwarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holidayMode }),
    });
    await fetchState();
  };

  const handleDeleteCall = async (id: string) => {
    await fetch(`/v1/calls/${id}`, { method: 'DELETE' });
    await fetchState();
  };

  const handleSyncCrm = async (id: string) => {
    await fetch(`/v1/calls/${id}/crm`, { method: 'POST' });
    await fetchState();
  };

  const handleRequestCallback = async (call: CallRecord) => {
    await fetch('/v1/queues/q_sales/enqueue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callId: call.id,
        caller: call.caller,
        didNumber: call.didNumber,
        reason: "Qayta qo'ng'iroq so'rovi",
        contextSummary: call.summary.summary,
      }),
    });
    await fetchState();
    setActiveTab('queue');
  };

  const handleUpdateScenario = async (scenario: Scenario) => {
    await fetch(`/api/scenarios/${scenario.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(scenario),
    });
    await fetchState();
  };

  const handleAddRagDoc = async (doc: {
    title: string;
    category: string;
    contentUz: string;
    contentRu: string;
    hotwords: string[];
  }) => {
    await fetch('/api/rag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(doc),
    });
    await fetchState();
  };

  const handleDeleteRagDoc = async (id: string) => {
    await fetch(`/api/rag/${id}`, { method: 'DELETE' });
    await fetchState();
  };

  const handleChangeAgentStatus = async (agentId: string, status: AgentStatus) => {
    await fetch(`/v1/agents/${agentId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    await fetchState();
  };

  const handleChangeQueueAlgo = async (queueId: string, algorithm: 'least_recent' | 'round_robin') => {
    await fetch(`/v1/queues/${queueId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ algorithm }),
    });
    await fetchState();
  };

  const handleClaimQueueItem = async (queueId: string, itemId: string, agentId?: string) => {
    const res = await fetch(`/v1/queues/${queueId}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, agentId }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Operator band");
    } else {
      setError(null);
    }
    await fetchState();
  };

  const handleCompleteQueueItem = async (queueId: string, itemId: string) => {
    const res = await fetch(`/v1/queues/${queueId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || 'Navbatni yakunlashda xatolik');
    } else {
      setError(null);
    }
    await fetchState();
  };

  const handleSendBotCommand = async (command: string) => {
    await fetch('/api/telegram/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command }),
    });
    await fetchState();
  };

  const handleBotInlineAction = async (
    inlineAction: 'callback' | 'transfer' | 'spam' | 'crm',
    callId: string
  ) => {
    await fetch('/api/telegram/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inlineAction, callId }),
    });
    await fetchState();
  };

  const handleToggleModel = async (modelId: string, action: 'install' | 'uninstall' | 'activate') => {
    await fetch(`/api/models/${modelId}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    await fetchState();
  };

  const handleUpdateSettings = async (partial: Partial<SystemSettings>) => {
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partial),
    });
    await fetchState();
  };

  const navItems: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'overview', label: t.nav.overview, icon: Activity },
    { key: 'simulator', label: t.nav.simulator, icon: PhoneCall },
    { key: 'mobileApp', label: t.nav.mobileApp, icon: Smartphone },
    { key: 'calls', label: t.nav.calls, icon: PhoneIncoming },
    { key: 'scenarios', label: t.nav.scenarios, icon: GitBranch },
    { key: 'queue', label: t.nav.queue, icon: Headphones },
    { key: 'telegram', label: t.nav.telegram, icon: Bot },
    { key: 'system', label: t.nav.system, icon: Sliders },
  ];

  const activeNavLabel = navItems.find((n) => n.key === activeTab)?.label || t.nav.overview;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0D1526] border-r border-slate-800/80">
        <div className="h-16 px-6 flex items-center border-b border-slate-800/80">
          <span className="font-display text-base font-bold tracking-tight text-slate-50 whitespace-nowrap">
            {t.brand}
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-lg text-sm font-medium transition-colors text-left ${
                  active
                    ? 'bg-blue-600/15 text-blue-300 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/40 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <PWAInstallButton compact />
          <div className="text-xs text-slate-400">Interfeys tili</div>
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg">
            {(
              [
                { code: 'uz-Latn', label: "O'z" },
                { code: 'uz-Cyrl', label: 'Ўз' },
                { code: 'ru', label: 'Рус' },
              ] as { code: LanguageCode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                className={`py-1.5 text-xs font-medium rounded transition-colors ${
                  lang === opt.code ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
            TZ-AICA-001 · UTC+5
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#0D1526] border-r border-slate-800 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-base font-bold text-slate-50">{t.brand}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-lg text-sm font-medium ${
                      active ? 'bg-blue-600/15 text-blue-300' : 'text-slate-300 hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <PWAInstallButton compact />
              <div className="grid grid-cols-3 gap-1">
                {(['uz-Latn', 'uz-Cyrl', 'ru'] as LanguageCode[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLang(code)}
                    className={`py-2 text-xs font-medium rounded ${
                      lang === code ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    {code === 'uz-Latn' ? "O'z" : code === 'uz-Cyrl' ? 'Ўз' : 'Рус'}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean 3-zone Top Bar */}
        <header className="h-16 px-4 sm:px-8 border-b border-slate-800/80 bg-[#0B1120]/95 backdrop-blur sticky top-0 z-30 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-300 hover:text-white"
              aria-label="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-300 truncate">{activeNavLabel}</span>
          </div>

          <div className="hidden md:flex items-center gap-6 text-xs text-slate-400 whitespace-nowrap">
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className="hover:text-slate-100 transition-colors"
            >
              {t.nav.simulator}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('calls')}
              className="hover:text-slate-100 transition-colors"
            >
              {t.nav.calls}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className="hover:text-slate-100 transition-colors"
            >
              {t.nav.queue}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('telegram')}
              className="hover:text-slate-100 transition-colors"
            >
              {t.nav.telegram}
            </button>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('simulator')}
              className="px-4 py-2 min-h-[40px] bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              {t.actions.startTestCall}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-8 max-w-[1440px] w-full mx-auto">
          {error && (
            <div className="mb-6 px-4 py-3 bg-rose-950/50 border border-rose-800/70 rounded-lg text-sm text-rose-200 flex items-center justify-between">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-xs underline text-rose-300 ml-4"
              >
                Yopish
              </button>
            </div>
          )}

          {loading || !state ? (
            <div className="space-y-6">
              <div className="h-8 w-64 bg-slate-800/70 rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="h-28 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
                <div className="h-28 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
                <div className="h-28 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
              </div>
              <div className="h-72 bg-[#111827] border border-slate-800 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  state={state}
                  t={t}
                  onToggleDidAi={handleToggleDidAi}
                  onChangeForwardingMode={handleChangeForwardingMode}
                  onToggleHoliday={handleToggleHoliday}
                  onNavigateSimulator={() => setActiveTab('simulator')}
                />
              )}
              {activeTab === 'simulator' && (
                <LiveSimulatorView state={state} t={t} onCallSaved={fetchState} />
              )}
              {activeTab === 'calls' && (
                <CallsView
                  state={state}
                  t={t}
                  onDeleteCall={handleDeleteCall}
                  onSyncCrm={handleSyncCrm}
                  onRequestCallback={handleRequestCallback}
                />
              )}
              {activeTab === 'scenarios' && (
                <ScenariosRagView
                  state={state}
                  t={t}
                  onUpdateScenario={handleUpdateScenario}
                  onAddRagDoc={handleAddRagDoc}
                  onDeleteRagDoc={handleDeleteRagDoc}
                />
              )}
              {activeTab === 'queue' && (
                <QueueOperatorsView
                  state={state}
                  t={t}
                  onChangeAgentStatus={handleChangeAgentStatus}
                  onChangeQueueAlgo={handleChangeQueueAlgo}
                  onClaimQueueItem={handleClaimQueueItem}
                  onCompleteQueueItem={handleCompleteQueueItem}
                />
              )}
              {activeTab === 'telegram' && (
                <TelegramBotView
                  state={state}
                  t={t}
                  onSendBotCommand={handleSendBotCommand}
                  onBotInlineAction={handleBotInlineAction}
                />
              )}
              {activeTab === 'mobileApp' && (
                <MobilePhoneModeView
                  state={state}
                  onToggleDidAi={handleToggleDidAi}
                  onRefreshState={fetchState}
                />
              )}
              {activeTab === 'system' && (
                <VoiceSystemView
                  state={state}
                  t={t}
                  onToggleModel={handleToggleModel}
                  onUpdateSettings={handleUpdateSettings}
                />
              )}
            </>
          )}
        </main>
      </div>
      <OfflineIndicator />
    </div>
  );
}
