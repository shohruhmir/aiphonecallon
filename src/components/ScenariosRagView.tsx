import React, { useState } from 'react';
import { ArrowDown, Check, Plus, Trash2 } from 'lucide-react';
import type { AppStateSnapshot, FsmNode, Scenario } from '../types';
import type { Translations } from '../i18n';

interface ScenariosRagViewProps {
  state: AppStateSnapshot;
  t: Translations;
  onUpdateScenario: (scenario: Scenario) => Promise<void>;
  onAddRagDoc: (doc: {
    title: string;
    category: string;
    contentUz: string;
    contentRu: string;
    hotwords: string[];
  }) => Promise<void>;
  onDeleteRagDoc: (id: string) => Promise<void>;
}

export const ScenariosRagView: React.FC<ScenariosRagViewProps> = ({
  state,
  t,
  onUpdateScenario,
  onAddRagDoc,
  onDeleteRagDoc,
}) => {
  const [selectedScenarioId, setSelectedScenarioId] = useState(state.scenarios[0]?.id || '');
  const scenario = state.scenarios.find((s) => s.id === selectedScenarioId) || state.scenarios[0];

  const [selectedNodeId, setSelectedNodeId] = useState(scenario?.nodes[0]?.id || '');
  const [draftNode, setDraftNode] = useState<FsmNode | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // RAG form state
  const [ragTitle, setRagTitle] = useState('');
  const [ragCategory, setRagCategory] = useState('Narxlar');
  const [ragContentUz, setRagContentUz] = useState('');
  const [ragContentRu, setRagContentRu] = useState('');
  const [ragHotwords, setRagHotwords] = useState('');

  const activeNode =
    draftNode && draftNode.id === selectedNodeId
      ? draftNode
      : scenario?.nodes.find((n) => n.id === selectedNodeId) || scenario?.nodes[0];

  const handleSelectNode = (node: FsmNode) => {
    setSelectedNodeId(node.id);
    setDraftNode({ ...node });
  };

  const handleSaveNode = async () => {
    if (!scenario || !activeNode) return;
    const updatedNodes = scenario.nodes.map((n) => (n.id === activeNode.id ? activeNode : n));
    await onUpdateScenario({ ...scenario, nodes: updatedNodes });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleToggleBargeIn = async () => {
    if (!scenario) return;
    await onUpdateScenario({ ...scenario, bargeIn: !scenario.bargeIn });
  };

  const handleCreateRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragTitle.trim() || !ragContentUz.trim()) return;
    await onAddRagDoc({
      title: ragTitle.trim(),
      category: ragCategory,
      contentUz: ragContentUz.trim(),
      contentRu: ragContentRu.trim() || ragContentUz.trim(),
      hotwords: ragHotwords
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean),
    });
    setRagTitle('');
    setRagContentUz('');
    setRagContentRu('');
    setRagHotwords('');
  };

  const nodeTypeLabels: Record<FsmNode['type'], string> = {
    greeting: 'Salomlashish',
    question: 'Savol / Slot',
    condition: "Shartli o'tish",
    transfer: 'Operatorga uzatish',
    end: 'Yakunlash',
  };

  return (
    <div className="space-y-8">
      <div className="pb-5 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            Vizual Stsenariy (FSM) va RAG Bilim Bazasi
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            FR-D-01 (FSM bloklar) · FR-D-02 (10+ Intent) · FR-D-04 (RAG grounding) · FR-R-05 (Hotwords)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={scenario?.id}
            onChange={(e) => {
              const next = state.scenarios.find((s) => s.id === e.target.value);
              setSelectedScenarioId(e.target.value);
              if (next?.nodes[0]) {
                setSelectedNodeId(next.nodes[0].id);
                setDraftNode({ ...next.nodes[0] });
              }
            }}
            className="min-h-[44px] bg-[#111827] border border-slate-700 rounded-lg px-3 text-sm text-slate-100"
          >
            {state.scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} (v{s.version})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleToggleBargeIn}
            className={`min-h-[44px] px-3.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              scenario?.bargeIn
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            Barge-in: {scenario?.bargeIn ? 'Yoqilgan' : "O'chirilgan"}
          </button>
        </div>
      </div>

      {/* FSM Visual Graph + Node Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-[#111827] border border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold text-slate-100">FSM Suhbat Oqimi</h2>
            <span className="text-xs font-mono text-slate-400">
              Max reprompts: {scenario?.maxReprompts} · {scenario?.nodes.length} blok
            </span>
          </div>

          <div className="space-y-3">
            {scenario?.nodes.map((node, index) => {
              const selected = activeNode?.id === node.id;
              return (
                <React.Fragment key={node.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectNode(node)}
                    className={`w-full text-left p-4 rounded-xl border transition-colors ${
                      selected
                        ? 'bg-blue-600/15 border-blue-500 text-slate-50'
                        : 'bg-[#0B1120] border-slate-800 text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="font-mono text-blue-400">
                        {index + 1}. {nodeTypeLabels[node.type]}
                      </span>
                      <span className="font-mono">{node.id}</span>
                    </div>
                    <div className="mt-1 font-medium text-sm text-slate-100">{node.title}</div>
                    <div className="mt-1 text-xs text-slate-400 line-clamp-2">{node.promptUz}</div>
                    {node.branches && (
                      <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-1">
                        {node.branches.map((b) => (
                          <div key={b.condition} className="text-xs font-mono text-slate-400">
                            ↳ {b.condition} → {b.targetNodeId}
                          </div>
                        ))}
                      </div>
                    )}
                  </button>
                  {index < scenario.nodes.length - 1 && (
                    <div className="flex justify-center">
                      <ArrowDown className="w-4 h-4 text-slate-600" />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Selected Node Editor + Intents */}
        <div className="lg:col-span-6 space-y-6">
          {activeNode && (
            <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100">
                  Blok muharriri · <span className="font-mono text-blue-400 text-sm">{activeNode.id}</span>
                </h2>
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                    <Check className="w-3.5 h-3.5" /> Saqlandi
                  </span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Blok nomi</label>
                <input
                  type="text"
                  value={activeNode.title}
                  onChange={(e) => setDraftNode({ ...activeNode, title: e.target.value })}
                  className="w-full min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-sm text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  O‘zbekcha TTS matni (Lotin)
                </label>
                <textarea
                  rows={3}
                  value={activeNode.promptUz}
                  onChange={(e) => setDraftNode({ ...activeNode, promptUz: e.target.value })}
                  className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-3 text-sm text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Ruscha TTS matni</label>
                <textarea
                  rows={3}
                  value={activeNode.promptRu}
                  onChange={(e) => setDraftNode({ ...activeNode, promptRu: e.target.value })}
                  className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-3 text-sm text-slate-100"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveNode}
                  className="min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg transition-colors"
                >
                  {t.actions.save}
                </button>
              </div>
            </div>
          )}

          {/* Intents list */}
          <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-100">Biznes-intentlar va Kalit so‘zlar</h2>
            <div className="divide-y divide-slate-800/80">
              {scenario?.intents.map((intent) => (
                <div key={intent.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-blue-400">{intent.name}</span>
                    <span className="text-xs text-slate-500">{intent.keywords.join(', ')}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">{intent.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* RAG Knowledge Base */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Bilim Bazasi (RAG hujjatlari)</h2>
              <p className="text-xs text-slate-400">
                AI faqat shu ma’lumotlar doirasida javob beradi (gallyutsinatsiyasiz)
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">{state.ragDocs.length} hujjat</span>
          </div>

          <div className="space-y-3">
            {state.ragDocs.map((doc) => (
              <div key={doc.id} className="bg-[#0B1120] border border-slate-800 rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">{doc.title}</div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {doc.category} · Hotwords: {doc.hotwords.join(', ') || '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteRagDoc(doc.id)}
                    className="p-2 text-slate-500 hover:text-rose-400 transition-colors"
                    title="O'chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{doc.contentUz}</p>
                <p className="text-xs text-slate-400 leading-relaxed border-t border-slate-800/80 pt-2">
                  {doc.contentRu}
                </p>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={handleCreateRag} className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-100">Yangi RAG ma’lumot qo‘shish</h2>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Sarlavha</label>
            <input
              type="text"
              required
              value={ragTitle}
              onChange={(e) => setRagTitle(e.target.value)}
              placeholder="Masalan: Chegirmalar va aksiya shartlari"
              className="w-full min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-sm text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Kategoriya</label>
              <input
                type="text"
                value={ragCategory}
                onChange={(e) => setRagCategory(e.target.value)}
                className="w-full min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Hotwords (vergul bilan)</label>
              <input
                type="text"
                value={ragHotwords}
                onChange={(e) => setRagHotwords(e.target.value)}
                placeholder="aksiya, chegirma, 20%"
                className="w-full min-h-[44px] bg-[#0B1120] border border-slate-700 rounded-lg px-3 text-sm text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Matn (O‘zbekcha)</label>
            <textarea
              rows={3}
              required
              value={ragContentUz}
              onChange={(e) => setRagContentUz(e.target.value)}
              placeholder="AI javob berishi uchun aniq faktlar..."
              className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-3 text-sm text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Matn (Ruscha, ixtiyoriy)</label>
            <textarea
              rows={2}
              value={ragContentRu}
              onChange={(e) => setRagContentRu(e.target.value)}
              placeholder="Точные факты на русском языке..."
              className="w-full bg-[#0B1120] border border-slate-700 rounded-lg p-3 text-sm text-slate-100"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Bilim bazasiga qo‘shish
          </button>
        </form>
      </div>
    </div>
  );
};
