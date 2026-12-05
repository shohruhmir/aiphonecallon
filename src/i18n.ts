import type { CallOutcome, LanguageCode } from './types';

export interface Translations {
  brand: string;
  nav: {
    overview: string;
    simulator: string;
    calls: string;
    scenarios: string;
    queue: string;
    telegram: string;
    mobileApp: string;
    system: string;
  };
  actions: {
    startTestCall: string;
    exportCsv: string;
    refresh: string;
    save: string;
    cancel: string;
    deleteErase: string;
    sendToCrm: string;
    requestCallback: string;
    synthesizeVoice: string;
  };
  overview: {
    title: string;
    subtitle: string;
    totalCalls: string;
    aiResolvedRate: string;
    avgTtfa: string;
    avgDuration: string;
    slaAvailability: string;
    totalCost: string;
    latencyBudgetTitle: string;
    latencyBudgetSub: string;
    didNumbersTitle: string;
    costBreakdownTitle: string;
    recentCallsTitle: string;
    aiActiveLabel: string;
    aiPausedLabel: string;
  };
  simulator: {
    title: string;
    subtitle: string;
    selectDid: string;
    callerNumber: string;
    presetsTitle: string;
    startCall: string;
    endCall: string;
    bargeIn: string;
    micHold: string;
    sendPlaceholder: string;
    fsmStateLabel: string;
    slotsLabel: string;
    ragMatchLabel: string;
    voiceOutputLabel: string;
  };
  calls: {
    title: string;
    searchPlaceholder: string;
    allResults: string;
    allNumbers: string;
    callerCol: string;
    didCol: string;
    intentCol: string;
    durationCol: string;
    resultCol: string;
    ttfaCol: string;
    transcriptTitle: string;
    summaryTitle: string;
    piiNotice: string;
    noCalls: string;
  };
  outcomes: Record<CallOutcome, string>;
}

const UZ_LATN: Translations = {
  brand: 'AI Call Assistant',
  nav: {
    overview: 'Umumiy tahlil',
    simulator: "Jonli qo'ng'iroq",
    calls: "Qo'ng'iroqlar",
    scenarios: 'Stsenariy va RAG',
    queue: 'Navbat va operatorlar',
    telegram: 'Telegram bot',
    mobileApp: 'Telefonda (On-Device)',
    system: 'Ovoz va diagnostika',
  },
  actions: {
    startTestCall: "Test qo'ng'iroq",
    exportCsv: 'CSV eksport',
    refresh: 'Yangilash',
    save: 'Saqlash',
    cancel: 'Bekor qilish',
    deleteErase: "O'chirish (GDPR/UZ)",
    sendToCrm: 'CRMga yuborish',
    requestCallback: "Qayta qo'ng'iroq",
    synthesizeVoice: 'Ovozni tinglash',
  },
  overview: {
    title: 'Operatsion boshqaruv markazi',
    subtitle: 'Gibrid SIP/PSTN telefoniya, AI dialog yadro va Telegram nazorati',
    totalCalls: "Jami qo'ng'iroqlar",
    aiResolvedRate: 'AI hal qilgan ulushi',
    avgTtfa: "O'rtacha TTFA (p50)",
    avgDuration: "O'rtacha davomiylik",
    slaAvailability: 'Oylik SLA mavjudligi',
    totalCost: 'Umumiy xarajat',
    latencyBudgetTitle: 'Kechikish byudjeti va sifat mezonlari',
    latencyBudgetSub: 'Maqsad p50 ≤ 1,1 s · Chegara p95 ≤ 2,0 s',
    didNumbersTitle: 'DID raqamlar va yo‘naltirish (B1 CFU / B2 GSM)',
    costBreakdownTitle: 'Resurs va xarajat hisoboti',
    recentCallsTitle: "So'nggi qo'ng'iroqlar",
    aiActiveLabel: 'AI Faol',
    aiPausedLabel: "Pauzada",
  },
  simulator: {
    title: "Jonli SIP / AI qo'ng'iroq simulyatori",
    subtitle: "Gemini AI dialog yadro, streaming TTS, barge-in va avtomatik Telegram hisobotni sinab ko'ring",
    selectDid: 'Kiruvchi DID raqam',
    callerNumber: 'Abonent raqami',
    presetsTitle: 'TZ §10.3 Sinov stsenariylari',
    startCall: "Qo'ng'iroqni boshlash",
    endCall: 'Yakunlash va saqlash',
    bargeIn: 'Barge-in (Gapni bo‘lish)',
    micHold: 'Mikrofon orqali gapirish',
    sendPlaceholder: "Abonent nomidan yozing (o'zbek yoki rus tilida)...",
    fsmStateLabel: 'FSM holati',
    slotsLabel: "Yig'ilgan slotlar",
    ragMatchLabel: 'RAG manbasi',
    voiceOutputLabel: 'AI ovozli javobi',
  },
  calls: {
    title: "Qo'ng'iroqlar tarixi va transkriptlar",
    searchPlaceholder: 'Raqam, transkript yoki xulosa bo‘yicha qidirish...',
    allResults: 'Barcha natijalar',
    allNumbers: 'Barcha DID raqamlar',
    callerCol: 'Abonent',
    didCol: 'DID raqam',
    intentCol: 'Intent / Mavzu',
    durationCol: 'Davomiylik',
    resultCol: 'Natija',
    ttfaCol: 'TTFA',
    transcriptTitle: 'Ikki kanalli transkript (Stereo)',
    summaryTitle: 'AI strukturalashtirilgan xulosa',
    piiNotice: 'Karta raqamlari va PIN kodlar avtomatik redaksiya qilingan',
    noCalls: "Qidiruv bo'yicha qo'ng'iroqlar topilmadi.",
  },
  outcomes: {
    ai_resolved: 'AI hal qildi',
    transferred: 'Operatorga uzatildi',
    callback_requested: "Qayta qo'ng'iroq",
    voicemail: 'Ovozli xabar',
    spam_blocked: 'Spam bloklandi',
    dropped: 'Uzildi',
  },
};

const UZ_CYRL: Translations = {
  brand: 'AI Call Assistant',
  nav: {
    overview: 'Умумий таҳлил',
    simulator: 'Жонли қўнғироқ',
    calls: 'Қўнғироқлар',
    scenarios: 'Сценарий ва RAG',
    queue: 'Навбат ва операторлар',
    telegram: 'Telegram бот',
    mobileApp: 'Телефонда (On-Device)',
    system: 'Овоз ва диагностика',
  },
  actions: {
    startTestCall: 'Тест қўнғироқ',
    exportCsv: 'CSV экспорт',
    refresh: 'Янгилаш',
    save: 'Сақлаш',
    cancel: 'Бекор қилиш',
    deleteErase: 'Ўчириш (Ҳуқуқ)',
    sendToCrm: 'CRMга юбориш',
    requestCallback: 'Қайта қўнғироқ',
    synthesizeVoice: 'Овозни тинглаш',
  },
  overview: {
    title: 'Операцион бошқарув маркази',
    subtitle: 'Гибрид SIP/PSTN телефония, AI диалог ядро ва Telegram назорати',
    totalCalls: 'Жами қўнғироқлар',
    aiResolvedRate: 'AI ҳал қилган улуши',
    avgTtfa: 'Ўртача TTFA (p50)',
    avgDuration: 'Ўртача давомийлик',
    slaAvailability: 'Ойлик SLA мавжудлиги',
    totalCost: 'Умумий харажат',
    latencyBudgetTitle: 'Кечикиш бюджети ва сифат мезонлари',
    latencyBudgetSub: 'Мақсад p50 ≤ 1,1 с · Чегара p95 ≤ 2,0 с',
    didNumbersTitle: 'DID рақамлар ва йўналтириш (B1 CFU / B2 GSM)',
    costBreakdownTitle: 'Ресурс ва харажат ҳисоботи',
    recentCallsTitle: 'Сўнгги қўнғироқлар',
    aiActiveLabel: 'AI Фаол',
    aiPausedLabel: 'Паузада',
  },
  simulator: {
    title: 'Жонли SIP / AI қўнғироқ симулятори',
    subtitle: 'Gemini AI диалог ядро, streaming TTS, barge-in ва автоматик Telegram ҳисоботни синаб кўринг',
    selectDid: 'Кирувчи DID рақам',
    callerNumber: 'Абонент рақами',
    presetsTitle: 'ТЗ §10.3 Синов сценарийлари',
    startCall: 'Қўнғироқни бошлаш',
    endCall: 'Якунлаш ва сақлаш',
    bargeIn: 'Barge-in (Гапни бўлиш)',
    micHold: 'Микрофон орқали гапириш',
    sendPlaceholder: 'Абонент номидан ёзинг (ўзбек ёки рус тилида)...',
    fsmStateLabel: 'FSM ҳолати',
    slotsLabel: 'Йиғилган слотлар',
    ragMatchLabel: 'RAG манбаси',
    voiceOutputLabel: 'AI овозли жавоби',
  },
  calls: {
    title: 'Қўнғироқлар тарихи ва транскриптлар',
    searchPlaceholder: 'Рақам, транскрипт ёки хулоса бўйича қидириш...',
    allResults: 'Барча натижалар',
    allNumbers: 'Барча DID рақамлар',
    callerCol: 'Абонент',
    didCol: 'DID рақам',
    intentCol: 'Интент / Мавзу',
    durationCol: 'Давомийлик',
    resultCol: 'Натижа',
    ttfaCol: 'TTFA',
    transcriptTitle: 'Икки каналли транскрипт (Стерео)',
    summaryTitle: 'AI структуралаштирилган хулоса',
    piiNotice: 'Карта рақамлари ва PIN кодлар автоматик редакция қилинган',
    noCalls: 'Қидирув бўйича қўнғироқлар топилмади.',
  },
  outcomes: {
    ai_resolved: 'AI ҳал қилди',
    transferred: 'Операторга узатилди',
    callback_requested: 'Қайта қўнғироқ',
    voicemail: 'Овозли хабар',
    spam_blocked: 'Спам блокланди',
    dropped: 'Узилди',
  },
};

const RU: Translations = {
  brand: 'AI Call Assistant',
  nav: {
    overview: 'Обзор и аналитика',
    simulator: 'Живой звонок',
    calls: 'Звонки и записи',
    scenarios: 'Сценарии и RAG',
    queue: 'Очередь и операторы',
    telegram: 'Telegram бот',
    mobileApp: 'На телефоне (On-Device)',
    system: 'Голос и система',
  },
  actions: {
    startTestCall: 'Тест звонка',
    exportCsv: 'Экспорт CSV',
    refresh: 'Обновить',
    save: 'Сохранить',
    cancel: 'Отмена',
    deleteErase: 'Удалить данные',
    sendToCrm: 'Отправить в CRM',
    requestCallback: 'Перезвонить',
    synthesizeVoice: 'Прослушать TTS',
  },
  overview: {
    title: 'Операционный центр управления',
    subtitle: 'Гибридная SIP/PSTN телефония, диалоговое ядро AI и управление через Telegram',
    totalCalls: 'Всего звонков',
    aiResolvedRate: 'Решено AI',
    avgTtfa: 'Средний TTFA (p50)',
    avgDuration: 'Средняя длительность',
    slaAvailability: 'Доступность SLA',
    totalCost: 'Общие расходы',
    latencyBudgetTitle: 'Бюджет задержек и критерии качества',
    latencyBudgetSub: 'Цель p50 ≤ 1,1 с · Порог p95 ≤ 2,0 с',
    didNumbersTitle: 'DID-номера и переадресация (B1 CFU / B2 GSM)',
    costBreakdownTitle: 'Отчёт по ресурсам и расходам',
    recentCallsTitle: 'Последние звонки',
    aiActiveLabel: 'AI Активен',
    aiPausedLabel: 'Пауза',
  },
  simulator: {
    title: 'Симулятор живого SIP / AI звонка',
    subtitle: 'Тестирование диалогового ядра Gemini, потокового TTS, barge-in и авто-отчёта в Telegram',
    selectDid: 'Входящий номер DID',
    callerNumber: 'Номер абонента',
    presetsTitle: 'Тестовые сценарии ТЗ §10.3',
    startCall: 'Начать звонок',
    endCall: 'Завершить и сохранить',
    bargeIn: 'Barge-in (Перебить)',
    micHold: 'Говорить в микрофон',
    sendPlaceholder: 'Введите реплику абонента (на узбекском или русском)...',
    fsmStateLabel: 'Состояние FSM',
    slotsLabel: 'Собранные слоты',
    ragMatchLabel: 'Источник RAG',
    voiceOutputLabel: 'Голосовой ответ AI',
  },
  calls: {
    title: 'История звонков и транскрипты',
    searchPlaceholder: 'Поиск по номеру, транскрипту или резюме...',
    allResults: 'Все результаты',
    allNumbers: 'Все номера DID',
    callerCol: 'Абонент',
    didCol: 'Номер DID',
    intentCol: 'Интент / Тема',
    durationCol: 'Длительность',
    resultCol: 'Результат',
    ttfaCol: 'TTFA',
    transcriptTitle: 'Двухканальный транскрипт (Стерео)',
    summaryTitle: 'Структурированное резюме AI',
    piiNotice: 'Номера карт и PIN-коды автоматически скрыты',
    noCalls: 'Звонки по вашему запросу не найдены.',
  },
  outcomes: {
    ai_resolved: 'Решено AI',
    transferred: 'Переведено оператору',
    callback_requested: 'Запрошен обратный звонок',
    voicemail: 'Голосовое сообщение',
    spam_blocked: 'Спам заблокирован',
    dropped: 'Обрыв связи',
  },
};

export const TRANSLATIONS: Record<LanguageCode, Translations> = {
  'uz-Latn': UZ_LATN,
  'uz-Cyrl': UZ_CYRL,
  ru: RU,
};

export function formatTashkentTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('uz-UZ', {
      timeZone: 'Asia/Tashkent',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
