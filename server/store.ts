import fs from 'fs';
import path from 'path';
import type {
  AppStateSnapshot,
  AuditLogEntry,
  CallRecord,
  DidNumber,
  QueueItem,
  TelegramMessage,
  WebhookEventLog,
} from '../src/types';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'app-state.json');

function createInitialState(): AppStateSnapshot {
  const numbers: DidNumber[] = [
    {
      id: 'num_01',
      number: '+998712000000',
      label: 'Asosiy Savdo va Buyurtma',
      scenarioId: 'scn_order_support_v3',
      workingHours: '09:00 - 21:00 (UTC+5)',
      holidayMode: false,
      forwardingMode: 'B1_CFU',
      aiActive: true,
      status: 'active',
      sipTrunk: 'sip:trunk.uztelecom.uz;transport=tls',
      codecs: ['G722', 'PCMA', 'PCMU', 'opus'],
    },
    {
      id: 'num_02',
      number: '+998712000001',
      label: 'Texnik Qo‘llab-quvvatlash',
      scenarioId: 'scn_order_support_v3',
      workingHours: '24/7 Navbatchi AI',
      holidayMode: false,
      forwardingMode: 'B1_CFU',
      aiActive: true,
      status: 'active',
      sipTrunk: 'sip:trunk.uztelecom.uz;transport=tls',
      codecs: ['G722', 'PCMA', 'opus'],
    },
    {
      id: 'num_03',
      number: '+998712054410',
      label: 'VIP Korporativ Mijozlar',
      scenarioId: 'scn_vip_b2b',
      workingHours: '09:00 - 18:00 (Dush-Jum)',
      holidayMode: false,
      forwardingMode: 'B2_GSM',
      aiActive: true,
      status: 'active',
      sipTrunk: 'sip:goip4.office.local:5060',
      codecs: ['PCMA', 'PCMU'],
    },
    {
      id: 'num_04',
      number: '+998781502233',
      label: 'Toshkent Yetkazib Berish',
      scenarioId: 'scn_order_support_v3',
      workingHours: '08:00 - 22:00 (UTC+5)',
      holidayMode: false,
      forwardingMode: 'B1_CFU',
      aiActive: false,
      status: 'paused',
      sipTrunk: 'sip:trunk.beeline.uz;transport=tls',
      codecs: ['G722', 'PCMA'],
    },
  ];

  const scenarios = [
    {
      id: 'scn_order_support_v3',
      name: 'Buyurtma va Mijozlar Xizmati (v3)',
      language: 'auto' as const,
      version: '3.2.0',
      active: true,
      maxReprompts: 3,
      bargeIn: true,
      handoffKeywords: ['operator', 'odam', 'оператор', 'живой человек', 'shikoyat', 'жалоба'],
      intents: [
        {
          id: 'int_order_status',
          name: 'order_status',
          keywords: ['buyurtma', 'holati', 'qayerda', 'yetkazish', 'заказ', 'статус'],
          description: 'Buyurtma raqami bo‘yicha yetkazib berish holatini tekshirish',
        },
        {
          id: 'int_pricing',
          name: 'pricing_inquiry',
          keywords: ['narx', 'tarif', 'qancha', 'chegirma', 'цена', 'тариф', 'сколько'],
          description: 'Xizmatlar, paketlar va yetkazib berish narxlari haqida ma’lumot',
        },
        {
          id: 'int_hours',
          name: 'working_hours',
          keywords: ['ish vaqti', 'qachon', 'manzil', 'ofis', 'график', 'адрес'],
          description: 'Ofis manzili va ish vaqti jadvali',
        },
        {
          id: 'int_warranty',
          name: 'warranty_return',
          keywords: ['kafolat', 'qaytarish', 'almashtirish', 'гарантия', 'возврат'],
          description: 'Kafolat muddati va mahsulotni qaytarish shartlari',
        },
        {
          id: 'int_complaint',
          name: 'complaint_escalation',
          keywords: ['shikoyat', 'muammo', 'ishlamayapti', 'yomon', 'жалоба', 'проблема'],
          description: 'Shikoyatlar va tezkor operatorga ulash',
        },
        {
          id: 'int_callback',
          name: 'callback_request',
          keywords: ['qayta qo‘ng‘iroq', 'keyinroq', 'перезвоните'],
          description: 'Operator bo‘shaganda qayta qo‘ng‘iroq belgilash',
        },
      ],
      nodes: [
        {
          id: 'node_greeting',
          type: 'greeting' as const,
          title: 'Salomlashish va yozib olish ogohlantirishi',
          promptUz:
            "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Sifatni nazorat qilish maqsadida suhbat yozib olinadi. Sizga qanday yordam bera olaman?",
          promptRu:
            'Здравствуйте! Я голосовой AI-ассистент. Разговор записывается для контроля качества. Чем могу вам помочь?',
          nextNodeId: 'node_intent',
        },
        {
          id: 'node_intent',
          type: 'question' as const,
          title: 'Asosiy savol va intent aniqlash',
          promptUz: "Buyurtma holati, narxlar yoki boshqa savolingiz bo'yicha ayting.",
          promptRu: 'Назовите номер заказа или интересующий вас вопрос.',
          slotTarget: 'buyurtma_raqami',
          nextNodeId: 'node_condition',
        },
        {
          id: 'node_condition',
          type: 'condition' as const,
          title: 'RAG bilim bazasi va eskalatsiya sharti',
          promptUz: "Bilim bazasidan tekshirilmoqda. Zarur bo'lsa operatorga ulanadi.",
          promptRu: 'Проверка по базе знаний. При необходимости переводим на оператора.',
          branches: [
            { condition: 'Bilim bazasida javob topildi', targetNodeId: 'node_end' },
            { condition: 'Shikoyat / 3x jimlik / "operator"', targetNodeId: 'node_transfer' },
          ],
        },
        {
          id: 'node_transfer',
          type: 'transfer' as const,
          title: 'Tirik operatorga uzatish (SIP REFER)',
          promptUz: "Sizni mutaxassisga ulayapman, iltimos liniyada qoling.",
          promptRu: 'Перевожу вас на живого оператора, пожалуйста, оставайтесь на линии.',
        },
        {
          id: 'node_end',
          type: 'end' as const,
          title: 'Suhbatni yakunlash va Telegram hisobot',
          promptUz: "Murojaatingiz uchun rahmat! Yana savollaringiz bo'lsa qo'ng'iroq qiling.",
          promptRu: 'Спасибо за обращение! Будем рады помочь вам снова.',
        },
      ],
    },
    {
      id: 'scn_vip_b2b',
      name: 'Korporativ B2B Hamkorlar',
      language: 'uz' as const,
      version: '1.4.0',
      active: true,
      maxReprompts: 2,
      bargeIn: true,
      handoffKeywords: ['operator', 'menejer', 'shartnoma', 'оператор'],
      intents: [
        {
          id: 'int_b2b_contract',
          name: 'b2b_contract',
          keywords: ['shartnoma', 'hisob-faktura', 'qqs', 'stir'],
          description: 'Yuridik shaxslar uchun shartnoma va QQS hujjatlari',
        },
      ],
      nodes: [
        {
          id: 'vip_greeting',
          type: 'greeting' as const,
          title: 'B2B VIP salomlashish',
          promptUz:
            "Assalomu alaykum! Korporativ mijozlar markaziga xush kelibsiz. Men AI yordamchiman, suhbat yozib olinadi. Kompaniyangiz STIR raqami yoki savolingizni ayting.",
          promptRu:
            'Здравствуйте! Центр корпоративных клиентов. Разговор записывается. Назовите ИНН компании или ваш вопрос.',
          nextNodeId: 'vip_transfer',
        },
        {
          id: 'vip_transfer',
          type: 'transfer' as const,
          title: 'Shaxsiy menejerga uzatish',
          promptUz: 'Shaxsiy B2B menejeringizga ulayapman.',
          promptRu: 'Соединяю с вашим персональным менеджером.',
        },
      ],
    },
  ];

  const ragDocs = [
    {
      id: 'rag_01',
      title: 'Yetkazib berish va Buyurtma holati (#1045, #1048, #1052)',
      category: 'Buyurtmalar',
      contentUz:
        "Toshkent shahri bo'ylab yetkazib berish 24 soat ichida bepul (300 000 so'mdan yuqori buyurtmalarda), standart narx 25 000 so'm. Viloyatlarga 2–3 ish kuni, 45 000 so'm. Faol buyurtmalar: #1045 (Aziz Karimov) — kuryerga topshirildi, bugun 17:00 gacha yetkaziladi; #1048 (Dilnoza Aliyeva) — omborda qadoqlanmoqda; #1052 (Sardor Umarov) — muvaffaqiyatli yetkazilgan.",
      contentRu:
        'Доставка по Ташкенту в течение 24 часов бесплатно при заказе от 300 000 сум, стандартная стоимость 25 000 сум. В регионы 2–3 рабочих дня, 45 000 сум. Активные заказы: #1045 — передан курьеру, доставка сегодня до 17:00; #1048 — на упаковке; #1052 — доставлен.',
      hotwords: ['1045', '1048', '1052', 'yetkazish', 'kuryer', 'Toshkent'],
      updatedAt: '2026-12-05T08:30:00+05:00',
    },
    {
      id: 'rag_02',
      title: 'Tariflar va Xizmat paketlari (2026)',
      category: 'Narxlar',
      contentUz:
        "Asosiy tariflar: Boshlang'ich paket — oyiga 450 000 so'm (500 daqiqa AI suhbat, 1 ta DID raqam). Biznes paket — oyiga 1 200 000 so'm (2 000 daqiqa, 4 ta DID raqam, Bitrix24/amoCRM integratsiyasi, Telegram Mini App). Korporativ paket — 3 500 000 so'm (cheksiz navbat, maxsus o'zbek TTS ovozi, SLA 99.5%). Barcha narxlar QQS bilan ko'rsatilgan.",
      contentRu:
        'Тарифы: Стартовый — 450 000 сум/мес (500 минут, 1 номер DID). Бизнес — 1 200 000 сум/мес (2 000 минут, 4 номера, Bitrix24/amoCRM, Telegram Mini App). Корпоративный — 3 500 000 сум/мес (безлимитные очереди, кастомный голос, SLA 99.5%). Цены с НДС.',
      hotwords: ['tarif', "so'm", 'QQS', 'Biznes', 'Bitrix24', 'amoCRM'],
      updatedAt: '2026-12-04T16:15:00+05:00',
    },
    {
      id: 'rag_03',
      title: 'Ofis manzili, ish vaqti va kafolat',
      category: 'Kompaniya',
      contentUz:
        "Markaziy ofis: Toshkent shahri, Amir Temur shoh ko'chasi 107B, 4-qavat. Ish vaqti: dushanbadan shanbagacha 09:00 dan 21:00 gacha (UTC+5). Yakshanba kuni faqat AI navbatchi tizimi ishlaydi. Barcha xizmat va qurilmalarga 12 oylik rasmiy kafolat va 14 kun ichida qaytarish huquqi mavjud.",
      contentRu:
        'Главный офис: г. Ташкент, пр. Амира Темура 107Б, 4 этаж. График: Пн–Сб с 09:00 до 21:00 (UTC+5). В воскресенье работает дежурный AI-ассистент. Официальная гарантия 12 месяцев и возврат в течение 14 дней.',
      hotwords: ['Amir Temur', 'ish vaqti', 'kafolat', 'qaytarish'],
      updatedAt: '2026-12-03T11:00:00+05:00',
    },
  ];

  const calls: CallRecord[] = [
    {
      id: 'c_01J8XK01',
      traceId: 'tr_9f4a21c0',
      direction: 'inbound',
      numberId: 'num_01',
      didNumber: '+998712000000',
      caller: '+998901234567',
      startedAt: '2026-12-05T10:12:03+05:00',
      endedAt: '2026-12-05T10:13:27+05:00',
      durationSec: 84,
      waitSec: 1,
      ttfaMs: 920,
      result: 'ai_resolved',
      costUzs: 640,
      llmTokens: 1840,
      ttsChars: 312,
      modelVersion: 'piper-uz-v2.1 / whisper-uz-ft',
      dualChannel: true,
      consentLogged: true,
      crmSynced: 'Bitrix24 #LD-8821',
      utterances: [
        {
          id: 'u_1',
          callId: 'c_01J8XK01',
          speaker: 'ai',
          tsStartMs: 1200,
          tsEndMs: 6500,
          text: "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Sifatni nazorat qilish maqsadida suhbat yozib olinadi. Sizga qanday yordam bera olaman?",
          redactedText:
            "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Sifatni nazorat qilish maqsadida suhbat yozib olinadi. Sizga qanday yordam bera olaman?",
          confidence: 0.99,
          language: 'uz',
        },
        {
          id: 'u_2',
          callId: 'c_01J8XK01',
          speaker: 'caller',
          tsStartMs: 7100,
          tsEndMs: 12400,
          text: 'Salom, mening 1045-raqamli buyurtmam qayerda qoldi? Ismim Aziz.',
          redactedText: 'Salom, mening 1045-raqamli buyurtmam qayerda qoldi? Ismim Aziz.',
          confidence: 0.94,
          language: 'uz',
        },
        {
          id: 'u_3',
          callId: 'c_01J8XK01',
          speaker: 'ai',
          tsStartMs: 13320,
          tsEndMs: 21500,
          text: "Aziz aka, #1045-raqamli buyurtmangiz hozir kuryerga topshirilgan va bugun soat 17:00 gacha Toshkent shahri bo'ylab yetkaziladi. Yana savolingiz bormi?",
          redactedText:
            "Aziz aka, #1045-raqamli buyurtmangiz hozir kuryerga topshirilgan va bugun soat 17:00 gacha Toshkent shahri bo'ylab yetkaziladi. Yana savolingiz bormi?",
          confidence: 0.99,
          language: 'uz',
        },
        {
          id: 'u_4',
          callId: 'c_01J8XK01',
          speaker: 'caller',
          tsStartMs: 22100,
          tsEndMs: 25100,
          text: "Yo'q, rahmat, shu yetarli.",
          redactedText: "Yo'q, rahmat, shu yetarli.",
          confidence: 0.96,
          language: 'uz',
        },
      ],
      summary: {
        callId: 'c_01J8XK01',
        intent: 'order_status',
        slots: { ism: 'Aziz', buyurtma_raqami: '1045' },
        summary: 'Abonent #1045 buyurtma holatini so‘radi; kuryer yetkazish vaqti (17:00) ma’lum qilindi.',
        sentiment: 'positive',
        outcome: 'ai_resolved',
      },
    },
    {
      id: 'c_01J8XK02',
      traceId: 'tr_9f4a21c1',
      direction: 'inbound',
      numberId: 'num_01',
      didNumber: '+998712000000',
      caller: '+998935551122',
      startedAt: '2026-12-05T09:48:10+05:00',
      endedAt: '2026-12-05T09:50:42+05:00',
      durationSec: 152,
      waitSec: 18,
      ttfaMs: 1050,
      result: 'transferred',
      costUzs: 1120,
      llmTokens: 2410,
      ttsChars: 420,
      modelVersion: 'piper-uz-v2.1 / whisper-uz-ft',
      dualChannel: true,
      consentLogged: true,
      crmSynced: 'Bitrix24 #LD-8819',
      utterances: [
        {
          id: 'u_21',
          callId: 'c_01J8XK02',
          speaker: 'ai',
          tsStartMs: 1100,
          tsEndMs: 6200,
          text: "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Suhbat sifat uchun yozib olinadi. Qanday yordam bera olaman?",
          redactedText:
            "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Suhbat sifat uchun yozib olinadi. Qanday yordam bera olaman?",
          confidence: 0.99,
          language: 'uz',
        },
        {
          id: 'u_22',
          callId: 'c_01J8XK02',
          speaker: 'caller',
          tsStartMs: 6900,
          tsEndMs: 14200,
          text: "Kechirasiz, to'lovda muammo bo'ldi, 8600 1234 5678 9012 kartamdan ikki marta yechib ketdi, shikoyat qilmoqchiman, operatorga ulang.",
          redactedText:
            "Kechirasiz, to'lovda muammo bo'ldi, •••• •••• •••• 9012 kartamdan ikki marta yechib ketdi, shikoyat qilmoqchiman, operatorga ulang.",
          confidence: 0.91,
          language: 'uz',
        },
        {
          id: 'u_23',
          callId: 'c_01J8XK02',
          speaker: 'ai',
          tsStartMs: 15250,
          tsEndMs: 19800,
          text: "Tushunarli, shikoyatingizni darhol qayd etdim. Sizni mutaxassisga ulayapman, iltimos liniyada qoling.",
          redactedText:
            "Tushunarli, shikoyatingizni darhol qayd etdim. Sizni mutaxassisga ulayapman, iltimos liniyada qoling.",
          confidence: 0.99,
          language: 'uz',
        },
        {
          id: 'u_24',
          callId: 'c_01J8XK02',
          speaker: 'operator',
          tsStartMs: 37800,
          tsEndMs: 45200,
          text: "Assalomu alaykum, operator Jamshid eshitadi. AI transkriptidan to'lov masalasini ko'rib turibman, hozir tekshiramiz.",
          redactedText:
            "Assalomu alaykum, operator Jamshid eshitadi. AI transkriptidan to'lov masalasini ko'rib turibman, hozir tekshiramiz.",
          confidence: 0.97,
          language: 'uz',
        },
      ],
      summary: {
        callId: 'c_01J8XK02',
        intent: 'complaint_escalation',
        slots: { karta_oxiri: '9012', sabab: "Ikki marta to'lov yechilishi" },
        summary: "Abonent to'lov yechilishi bo'yicha shikoyat bildirdi va tirik operatorga (Jamshid) uzatildi. Karta raqami avtomatik redaksiya qilindi.",
        sentiment: 'negative',
        outcome: 'transferred',
      },
    },
    {
      id: 'c_01J8XK03',
      traceId: 'tr_9f4a21c2',
      direction: 'inbound',
      numberId: 'num_02',
      didNumber: '+998712000001',
      caller: '+998977778899',
      startedAt: '2026-12-05T09:15:40+05:00',
      endedAt: '2026-12-05T09:16:51+05:00',
      durationSec: 71,
      waitSec: 1,
      ttfaMs: 880,
      result: 'ai_resolved',
      costUzs: 520,
      llmTokens: 1620,
      ttsChars: 285,
      modelVersion: 'piper-uz-v2.1 / whisper-uz-ft',
      dualChannel: true,
      consentLogged: true,
      utterances: [
        {
          id: 'u_31',
          callId: 'c_01J8XK03',
          speaker: 'ai',
          tsStartMs: 1100,
          tsEndMs: 5900,
          text: "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Suhbat sifat uchun yozib olinadi.",
          redactedText:
            "Assalomu alaykum! Men sun'iy intellekt yordamchisiman. Suhbat sifat uchun yozib olinadi.",
          confidence: 0.99,
          language: 'uz',
        },
        {
          id: 'u_32',
          callId: 'c_01J8XK03',
          speaker: 'caller',
          tsStartMs: 6300,
          tsEndMs: 10900,
          text: 'Здравствуйте, подскажите стоимость тарифа Бизнес и работает ли интеграция с Битрикс24?',
          redactedText:
            'Здравствуйте, подскажите стоимость тарифа Бизнес и работает ли интеграция с Битрикс24?',
          confidence: 0.95,
          language: 'ru',
        },
        {
          id: 'u_33',
          callId: 'c_01J8XK03',
          speaker: 'ai',
          tsStartMs: 11780,
          tsEndMs: 21400,
          text: 'Здравствуйте! Тариф «Бизнес» стоит 1 200 000 сум в месяц с учетом НДС. В него входит 2 000 минут, 4 номера DID и полная интеграция с Bitrix24 и amoCRM.',
          redactedText:
            'Здравствуйте! Тариф «Бизнес» стоит 1 200 000 сум в месяц с учетом НДС. В него входит 2 000 минут, 4 номера DID и полная интеграция с Bitrix24 и amoCRM.',
          confidence: 0.99,
          language: 'ru',
        },
      ],
      summary: {
        callId: 'c_01J8XK03',
        intent: 'pricing_inquiry',
        slots: { tarif: 'Biznes', til: 'ru' },
        summary: 'Abonent rus tiliga avtomatik o‘tildi; «Biznes» tarifi narxi va Bitrix24 integratsiyasi tushuntirildi.',
        sentiment: 'positive',
        outcome: 'ai_resolved',
      },
    },
    {
      id: 'c_01J8XK04',
      traceId: 'tr_9f4a21c3',
      direction: 'inbound',
      numberId: 'num_01',
      didNumber: '+998712000000',
      caller: '+998909990011',
      startedAt: '2026-12-05T08:42:12+05:00',
      endedAt: '2026-12-05T08:42:21+05:00',
      durationSec: 9,
      waitSec: 0,
      ttfaMs: 410,
      result: 'spam_blocked',
      costUzs: 40,
      llmTokens: 120,
      ttsChars: 0,
      modelVersion: 'silero-vad-v5 / stir-shaken',
      dualChannel: true,
      consentLogged: false,
      utterances: [
        {
          id: 'u_41',
          callId: 'c_01J8XK04',
          speaker: 'caller',
          tsStartMs: 900,
          tsEndMs: 4200,
          text: '[Avto-terish roboti aniqlandi — STIR/SHAKEN C-attestation + qora ro‘yxat]',
          redactedText: '[Avto-terish roboti aniqlandi — STIR/SHAKEN C-attestation + qora ro‘yxat]',
          confidence: 0.98,
          language: 'uz',
        },
      ],
      summary: {
        callId: 'c_01J8XK04',
        intent: 'spam_autodialer',
        slots: {},
        summary: 'Avtomatik spam qo‘ng‘iroq SIP SBC darajasida bloklandi.',
        sentiment: 'neutral',
        outcome: 'spam_blocked',
      },
    },
    {
      id: 'c_01J8XK05',
      traceId: 'tr_9f4a21c4',
      direction: 'inbound',
      numberId: 'num_03',
      didNumber: '+998712054410',
      caller: '+998914443322',
      startedAt: '2026-12-05T08:10:00+05:00',
      endedAt: '2026-12-05T08:11:18+05:00',
      durationSec: 78,
      waitSec: 25,
      ttfaMs: 1120,
      result: 'callback_requested',
      costUzs: 490,
      llmTokens: 1450,
      ttsChars: 260,
      modelVersion: 'piper-uz-v2.1 / whisper-uz-ft',
      dualChannel: true,
      consentLogged: true,
      utterances: [
        {
          id: 'u_51',
          callId: 'c_01J8XK05',
          speaker: 'caller',
          tsStartMs: 6500,
          tsEndMs: 11200,
          text: 'Menga B2B shartnoma bo‘yicha shaxsiy menejer kerak edi, hozir band bo‘lsa qayta qo‘ng‘iroq qilsin.',
          redactedText:
            'Menga B2B shartnoma bo‘yicha shaxsiy menejer kerak edi, hozir band bo‘lsa qayta qo‘ng‘iroq qilsin.',
          confidence: 0.93,
          language: 'uz',
        },
        {
          id: 'u_52',
          callId: 'c_01J8XK05',
          speaker: 'ai',
          tsStartMs: 12320,
          tsEndMs: 18500,
          text: "Albatta, qayta qo'ng'iroq so'rovingiz ro'yxatga olindi. B2B menejerimiz 15 daqiqa ichida sizga bog'lanadi.",
          redactedText:
            "Albatta, qayta qo'ng'iroq so'rovingiz ro'yxatga olindi. B2B menejerimiz 15 daqiqa ichida sizga bog'lanadi.",
          confidence: 0.99,
          language: 'uz',
        },
      ],
      summary: {
        callId: 'c_01J8XK05',
        intent: 'callback_request',
        slots: { telefon: '+998914443322', mavzu: 'B2B shartnoma' },
        summary: 'Operatorlar bandligi sababli qayta qo‘ng‘iroq navbatiga qo‘yildi.',
        sentiment: 'neutral',
        outcome: 'callback_requested',
      },
    },
  ];

  const queues = [
    {
      id: 'q_sales',
      name: 'Savdo va Buyurtmalar',
      priority: 1,
      maxWaitSec: 60,
      workingHours: '09:00 - 21:00',
      algorithm: 'least_recent' as const,
    },
    {
      id: 'q_support',
      name: 'Texnik Yordam va Shikoyatlar',
      priority: 2,
      maxWaitSec: 45,
      workingHours: '24/7',
      algorithm: 'round_robin' as const,
    },
  ];

  const queueItems: QueueItem[] = [
    {
      id: 'qi_01',
      queueId: 'q_support',
      callId: 'c_01J8XK05',
      caller: '+998914443322',
      didNumber: '+998712054410',
      reason: 'B2B shartnoma bo‘yicha qayta qo‘ng‘iroq',
      enteredAt: '2026-12-05T10:04:00+05:00',
      waitSec: 42,
      status: 'callback',
      contextSummary: 'Mijoz korporativ shartnoma va QQS hujjatlarini so‘radi.',
    },
    {
      id: 'qi_02',
      queueId: 'q_sales',
      callId: 'c_live_q02',
      caller: '+998998887766',
      didNumber: '+998712000000',
      reason: 'Kuryer manzilini o‘zgartirish (operator so‘raldi)',
      enteredAt: '2026-12-05T10:15:10+05:00',
      waitSec: 19,
      status: 'waiting',
      contextSummary: 'Buyurtma #1048 manzilini Chilonzor 9-kvartalga o‘zgartirish kerak.',
    },
  ];

  const agents = [
    {
      id: 'ag_01',
      name: 'Jamshid Rahimov',
      role: 'operator' as const,
      telegramId: '518294012',
      sipUri: 'sip:jamshid@pbx.aica.uz',
      status: 'online' as const,
      queues: ['q_sales', 'q_support'],
      lastCallEndedAt: '2026-12-05T09:50:42+05:00',
      callsHandledToday: 18,
      avgHandleSec: 134,
    },
    {
      id: 'ag_02',
      name: 'Madina Karimova',
      role: 'operator' as const,
      telegramId: '629104431',
      sipUri: 'sip:madina@pbx.aica.uz',
      status: 'busy' as const,
      queues: ['q_sales'],
      lastCallEndedAt: '2026-12-05T10:09:11+05:00',
      callsHandledToday: 22,
      avgHandleSec: 112,
    },
    {
      id: 'ag_03',
      name: 'Bobur Toshmatov',
      role: 'admin' as const,
      telegramId: '104928172',
      sipUri: 'sip:bobur@pbx.aica.uz',
      status: 'online' as const,
      queues: ['q_support'],
      lastCallEndedAt: '2026-12-05T09:12:00+05:00',
      callsHandledToday: 9,
      avgHandleSec: 165,
    },
    {
      id: 'ag_04',
      name: 'Nilufar Saidova',
      role: 'manager' as const,
      telegramId: '774129018',
      sipUri: 'sip:nilufar@pbx.aica.uz',
      status: 'break' as const,
      queues: ['q_sales', 'q_support'],
      lastCallEndedAt: '2026-12-05T08:55:20+05:00',
      callsHandledToday: 11,
      avgHandleSec: 141,
    },
  ];

  const telegramFeed: TelegramMessage[] = [
    {
      id: 'tg_01',
      direction: 'bot',
      timestamp: '2026-12-05T10:13:29+05:00',
      callId: 'c_01J8XK01',
      text: `📞 Qo'ng'iroq yakunlandi (#c_01J8XK01)\nRaqam: +998901234567 → +998712000000\nDavomiylik: 1 daq 24 son · TTFA: 920 ms\nNatija: AI hal qildi (order_status)\nXulosa: Abonent #1045 buyurtma holatini so'radi; kuryer yetkazish vaqti (17:00) ma'lum qilindi.`,
      inlineButtons: [
        { label: "Qayta qo'ng'iroq", action: 'callback', callId: 'c_01J8XK01' },
        { label: 'Operatorga', action: 'transfer', callId: 'c_01J8XK01' },
        { label: 'Spam', action: 'spam', callId: 'c_01J8XK01' },
        { label: 'CRMga yuborish', action: 'crm', callId: 'c_01J8XK01' },
      ],
    },
    {
      id: 'tg_02',
      direction: 'bot',
      timestamp: '2026-12-05T09:50:44+05:00',
      callId: 'c_01J8XK02',
      text: `⚠️ Eskalatsiya (#c_01J8XK02)\nRaqam: +998935551122\nSabab: Ikki marta to'lov yechilishi (shikoyat)\nHolat: Operator Jamshidga uzatildi (@jamshid_op)`,
      inlineButtons: [
        { label: "Qayta qo'ng'iroq", action: 'callback', callId: 'c_01J8XK02' },
        { label: 'CRMga yuborish', action: 'crm', callId: 'c_01J8XK02' },
      ],
    },
  ];

  const webhooks: WebhookEventLog[] = [
    {
      id: 'wh_01',
      event: 'call.ended',
      timestamp: '2026-12-05T10:13:28+05:00',
      statusCode: 200,
      payload: {
        event: 'call.ended',
        call_id: 'c_01J8XK01',
        number: '+998712000000',
        caller: '+998901234567',
        started_at: '2026-12-05T10:12:03+05:00',
        duration_sec: 84,
        result: 'ai_resolved',
        intent: 'order_status',
        summary: "Abonent #1045 buyurtma holatini so'radi, javob berildi.",
        transcript_url: '/v1/calls/c_01J8XK01/transcript',
      },
    },
    {
      id: 'wh_02',
      event: 'transcript.ready',
      timestamp: '2026-12-05T09:50:43+05:00',
      statusCode: 200,
      payload: {
        event: 'transcript.ready',
        call_id: 'c_01J8XK02',
        pii_redacted: true,
        sentiment: 'negative',
      },
    },
  ];

  const models = [
    {
      id: 'mod_gapiring_small',
      name: 'Gapiring v1 Small (gapi.uz)',
      kind: 'TTS' as const,
      runtime: 'on-device' as const,
      sizeMb: 117,
      rtf: 0.35,
      version: '1.0.0',
      checksum: 'sha256:gapi117m...8e41',
      installed: true,
      active: true,
      author: 'Sardor Islomov (gapi.uz)',
      license: 'Open Commercial (Attribution)',
      sourceUrl: 'https://huggingface.co/islomov/gapi-uz-gapiring-v1',
      description:
        "Telefonda va brauzerda internetsiz ~0.5 s da o'zbekcha gapiradi. Erkak/ayol ovozi, rol (operator/assistant) va ohang (iliq, xotirjam, charchagan, jahldor) hamda Payme/CRM talaffuzini qo'llab-quvvatlaydi.",
    },
    {
      id: 'mod_gapiring_large',
      name: 'Gapiring v1 Large (Server HD)',
      kind: 'TTS' as const,
      runtime: 'server' as const,
      sizeMb: 480,
      rtf: 0.28,
      version: '1.0.0',
      checksum: 'sha256:gapi480m...3a92',
      installed: true,
      active: false,
      author: 'Sardor Islomov (gapi.uz)',
      license: 'Open Commercial (Attribution)',
      sourceUrl: 'https://huggingface.co/islomov/gapi-uz-gapiring-v1',
      description:
        "Server va SIP media shlyuz uchun tiniq ovozli katta versiya. Raqamlar, sanalar, so'm va telefon raqamlarini tabiiy so'zlar bilan o'qiydi.",
    },
    {
      id: 'mod_piper_uz',
      name: 'Piper VITS Uzbek Female (int8)',
      kind: 'TTS' as const,
      runtime: 'on-device' as const,
      sizeMb: 42,
      rtf: 0.34,
      version: '2.1.0',
      checksum: 'sha256:9f84c2a1...e71b',
      installed: true,
      active: false,
      author: 'Community / Rhasspy Piper',
      license: 'MIT Open Source',
      description: "Yengil zaxira on-device TTS modeli (42 MB, past resursli Android qurilmalar uchun).",
    },
    {
      id: 'mod_kotib_stt',
      name: 'Kotib Uzbek STT v1',
      kind: 'ASR' as const,
      runtime: 'server' as const,
      sizeMb: 310,
      rtf: 0.29,
      version: '1.0.0',
      checksum: 'sha256:ktb310uz...7c10',
      installed: true,
      active: true,
      author: 'Kotib AI',
      license: 'Open Weights (HuggingFace)',
      sourceUrl: 'https://huggingface.co/Kotib/uzbek_stt_v1',
      description:
        "O'zbekcha nutqni, xususan summani, sanalarni va telefon raqamlarini deyarli so'zma-so'z aniq taniydigan ochiq ASR modeli.",
    },
    {
      id: 'mod_telegram_uz_stt',
      name: 'Telegram Speech Uzbek (Pavel Durov / Cocoon)',
      kind: 'ASR' as const,
      runtime: 'on-device' as const,
      sizeMb: 145,
      rtf: 0.32,
      version: '2026.12',
      checksum: 'sha256:tg26uzb1...c00n',
      installed: true,
      active: false,
      author: 'Telegram / Pavel Durov (Cocoon Open Source)',
      license: 'Open Source (Local Privacy)',
      description:
        "Pavel Durov tomonidan Blockchain Life 2026 da taqdim etilgan qurilmada ishlovchi ochiq nutqni aniqlash modeli: o'zbek va fors tillarini to'liq qo'llab-quvvatlaydi, audio tashqariga chiqmaydi.",
    },
    {
      id: 'mod_whisper_cpp',
      name: 'whisper.cpp small quantized (uz/ru)',
      kind: 'ASR' as const,
      runtime: 'on-device' as const,
      sizeMb: 198,
      rtf: 0.48,
      version: '1.6.2',
      checksum: 'sha256:4c12d89f...a301',
      installed: true,
      active: false,
      author: 'ggerganov / OpenAI Whisper',
      license: 'MIT Open Source',
      description: "Ikki tilli (o'zbek/rus) oflayn zaxira ASR modeli.",
    },
    {
      id: 'mod_vosk_lite',
      name: 'Vosk Tiny Uzbek Fallback',
      kind: 'ASR' as const,
      runtime: 'on-device' as const,
      sizeMb: 38,
      rtf: 0.21,
      version: '0.22.1',
      checksum: 'sha256:1b77e32c...902a',
      installed: false,
      active: false,
      author: 'Alpha Cephei',
      license: 'Apache 2.0',
      description: "Past RAM'li qurilmalar uchun kichik oflayn model.",
    },
    {
      id: 'mod_silero_vad',
      name: 'Silero VAD v5 (8 kHz Telephony)',
      kind: 'VAD' as const,
      runtime: 'on-device' as const,
      sizeMb: 2.4,
      rtf: 0.04,
      version: '5.0.1',
      checksum: 'sha256:7d91b03e...c442',
      installed: true,
      active: true,
      author: 'Silero Team',
      license: 'MIT Open Source',
      description: "8 kHz telefon oqimida ovoz va jimlik chegarasini (600 ms) aniqlash.",
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_01',
      actor: 'Bobur Toshmatov',
      role: 'admin',
      action: 'SCENARIO_PUBLISHED',
      entity: 'scn_order_support_v3 (v3.2.0)',
      ts: '2026-12-05T08:05:12+05:00',
      ip: '195.158.14.22',
    },
    {
      id: 'aud_02',
      actor: 'Jamshid Rahimov',
      role: 'operator',
      action: 'AGENT_STATUS_ONLINE',
      entity: 'ag_01',
      ts: '2026-12-05T09:00:04+05:00',
      ip: '195.158.14.89',
    },
  ];

  return {
    numbers,
    scenarios,
    ragDocs,
    calls,
    queues,
    queueItems,
    agents,
    telegramFeed,
    webhooks,
    models,
    auditLogs,
    settings: {
      aiGlobalActive: true,
      voiceId: 'uz_female_01',
      voiceRole: 'operator',
      voiceStyle: 'warm',
      ttsSpeed: 1.0,
      vadSilenceMs: 600,
      retentionDays: 30,
      dataRegion: 'UZ',
      recordingNoticeRequired: true,
      realtimeStartNotify: true,
      crmTarget: 'Bitrix24',
      offlineFallbackEnabled: true,
      androidForegroundService: true,
    },
  };
}

let cachedState: AppStateSnapshot | null = null;

export function getState(): AppStateSnapshot {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as AppStateSnapshot;
      const seed = createInitialState();

      // Merge any newly added open-source models into existing persisted state
      let mutated = false;
      for (const seedMod of seed.models) {
        const existing = parsed.models.find((m) => m.id === seedMod.id);
        if (!existing) {
          parsed.models.push(seedMod);
          mutated = true;
        } else if (!existing.author && seedMod.author) {
          Object.assign(existing, {
            author: seedMod.author,
            license: seedMod.license,
            sourceUrl: seedMod.sourceUrl,
            description: seedMod.description,
          });
          mutated = true;
        }
      }
      if (!parsed.settings.voiceRole) {
        parsed.settings.voiceRole = 'operator';
        mutated = true;
      }
      if (!parsed.settings.voiceStyle) {
        parsed.settings.voiceStyle = 'warm';
        mutated = true;
      }

      cachedState = parsed;
      if (mutated) {
        saveState(cachedState);
      }
      return cachedState;
    }
  } catch (err) {
    console.error('Failed to read state file, recreating seed state:', err);
  }
  cachedState = createInitialState();
  saveState(cachedState);
  return cachedState;
}

export function saveState(next: AppStateSnapshot): AppStateSnapshot {
  cachedState = next;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmpFile, STATE_FILE);
  } catch (err) {
    console.error('Failed to persist state file:', err);
  }
  return cachedState;
}

export function appendAudit(actor: string, role: string, action: string, entity: string, ip = '127.0.0.1'): void {
  const state = getState();
  state.auditLogs.unshift({
    id: `aud_${Date.now()}`,
    actor,
    role,
    action,
    entity,
    ts: new Date().toISOString(),
    ip,
  });
  state.auditLogs = state.auditLogs.slice(0, 100);
  saveState(state);
}
