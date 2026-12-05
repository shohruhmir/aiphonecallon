export type LanguageCode = 'uz-Latn' | 'uz-Cyrl' | 'ru';

export type CallOutcome =
  | 'ai_resolved'
  | 'transferred'
  | 'callback_requested'
  | 'voicemail'
  | 'spam_blocked'
  | 'dropped';

export type Sentiment = 'positive' | 'neutral' | 'negative';

export type AgentStatus = 'online' | 'busy' | 'break' | 'offline';

export type ForwardingMode = 'B1_CFU' | 'B2_GSM';

export interface DidNumber {
  id: string;
  number: string;
  label: string;
  scenarioId: string;
  workingHours: string;
  holidayMode: boolean;
  forwardingMode: ForwardingMode;
  aiActive: boolean;
  status: 'active' | 'paused';
  sipTrunk: string;
  codecs: string[];
}

export interface FsmBranch {
  condition: string;
  targetNodeId: string;
}

export interface FsmNode {
  id: string;
  type: 'greeting' | 'question' | 'condition' | 'transfer' | 'end';
  title: string;
  promptUz: string;
  promptRu: string;
  slotTarget?: string;
  nextNodeId?: string;
  branches?: FsmBranch[];
}

export interface ScenarioIntent {
  id: string;
  name: string;
  keywords: string[];
  description: string;
}

export interface Scenario {
  id: string;
  name: string;
  language: 'uz' | 'ru' | 'auto';
  version: string;
  active: boolean;
  maxReprompts: number;
  bargeIn: boolean;
  handoffKeywords: string[];
  nodes: FsmNode[];
  intents: ScenarioIntent[];
}

export interface RagDocument {
  id: string;
  title: string;
  category: string;
  contentUz: string;
  contentRu: string;
  hotwords: string[];
  updatedAt: string;
}

export interface Utterance {
  id: string;
  callId: string;
  speaker: 'caller' | 'ai' | 'operator';
  tsStartMs: number;
  tsEndMs: number;
  text: string;
  redactedText: string;
  confidence: number;
  language: 'uz' | 'ru';
}

export interface CallSummary {
  callId: string;
  intent: string;
  slots: Record<string, string>;
  summary: string;
  sentiment: Sentiment;
  outcome: CallOutcome;
}

export interface CallRecord {
  id: string;
  traceId: string;
  direction: 'inbound' | 'outbound_callback';
  numberId: string;
  didNumber: string;
  caller: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  waitSec: number;
  ttfaMs: number;
  result: CallOutcome;
  costUzs: number;
  llmTokens: number;
  ttsChars: number;
  modelVersion: string;
  dualChannel: boolean;
  consentLogged: boolean;
  utterances: Utterance[];
  summary: CallSummary;
  crmSynced?: string;
}

export interface QueueConfig {
  id: string;
  name: string;
  priority: number;
  maxWaitSec: number;
  workingHours: string;
  algorithm: 'least_recent' | 'round_robin';
}

export interface QueueItem {
  id: string;
  queueId: string;
  callId: string;
  caller: string;
  didNumber: string;
  reason: string;
  enteredAt: string;
  waitSec: number;
  status: 'waiting' | 'assigned' | 'completed' | 'callback';
  assignedAgentId?: string;
  contextSummary: string;
}

export interface Agent {
  id: string;
  name: string;
  role: 'admin' | 'operator' | 'manager';
  telegramId: string;
  sipUri: string;
  status: AgentStatus;
  queues: string[];
  lastCallEndedAt: string;
  callsHandledToday: number;
  avgHandleSec: number;
}

export interface TelegramInlineButton {
  label: string;
  action: 'callback' | 'transfer' | 'spam' | 'crm' | 'open_mini_app';
  callId?: string;
}

export interface TelegramMessage {
  id: string;
  direction: 'bot' | 'user';
  text: string;
  timestamp: string;
  callId?: string;
  inlineButtons?: TelegramInlineButton[];
}

export interface WebhookEventLog {
  id: string;
  event: 'call.started' | 'call.answered' | 'call.ended' | 'transcript.ready' | 'queue.exited';
  timestamp: string;
  payload: Record<string, unknown>;
  statusCode: number;
}

export interface DeviceModelInfo {
  id: string;
  name: string;
  kind: 'TTS' | 'ASR' | 'VAD';
  runtime: 'on-device' | 'server';
  sizeMb: number;
  rtf: number;
  version: string;
  checksum: string;
  installed: boolean;
  active: boolean;
  author?: string;
  license?: string;
  sourceUrl?: string;
  description?: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  ts: string;
  ip: string;
}

export interface SystemSettings {
  aiGlobalActive: boolean;
  voiceId: 'uz_female_01' | 'uz_male_01' | 'ru_female_01';
  voiceRole: 'operator' | 'assistant';
  voiceStyle: 'warm' | 'calm' | 'tired' | 'angry';
  ttsSpeed: number;
  vadSilenceMs: number;
  retentionDays: number;
  dataRegion: 'UZ';
  recordingNoticeRequired: boolean;
  realtimeStartNotify: boolean;
  crmTarget: 'Bitrix24' | 'amoCRM' | 'Internal ERP';
  offlineFallbackEnabled: boolean;
  androidForegroundService: boolean;
}

export interface AppStateSnapshot {
  numbers: DidNumber[];
  scenarios: Scenario[];
  ragDocs: RagDocument[];
  calls: CallRecord[];
  queues: QueueConfig[];
  queueItems: QueueItem[];
  agents: Agent[];
  telegramFeed: TelegramMessage[];
  webhooks: WebhookEventLog[];
  models: DeviceModelInfo[];
  auditLogs: AuditLogEntry[];
  settings: SystemSettings;
}
