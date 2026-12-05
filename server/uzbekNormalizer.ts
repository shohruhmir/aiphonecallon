// Uzbek text normalizer, PII redactor, and Latin <-> Cyrillic transliterator
// Implements TZ §5.1 (Matn normalizatsiyasi) & §4.10 FR-C-04 (PII Redaction)

const ONES = ['', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const TENS = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];

const MONTHS_UZ: Record<number, string> = {
  1: 'yanvar',
  2: 'fevral',
  3: 'mart',
  4: 'aprel',
  5: 'may',
  6: 'iyun',
  7: 'iyul',
  8: 'avgust',
  9: 'sentabr',
  10: 'oktabr',
  11: 'noyabr',
  12: 'dekabr',
};

const ABBREVIATIONS_UZ: Record<string, string> = {
  QQS: "qo'shilgan qiymat solig'i",
  STIR: "soliq to'lovchining identifikatsiya raqami",
  JSHSHIR: 'jismoniy shaxsning shaxsiy identifikatsiya raqami',
  MCHJ: "mas'uliyati cheklangan jamiyat",
  AJ: 'aksiyadorlik jamiyati',
  UZS: "so'm",
  TTS: 'matndan ovozga tizimi',
  ASR: 'nutqni aniqlash tizimi',
  SIP: 'telefon shlyuzi',
  CRM: 'Si-Ar-Em',
  Payme: 'Peymi',
};

export function numberToUzbekWords(num: number): string {
  if (!Number.isFinite(num)) return String(num);
  if (num === 0) return 'nol';
  if (num < 0) return `minus ${numberToUzbekWords(Math.abs(num))}`;

  const intPart = Math.floor(num);
  const parts: string[] = [];

  const billions = Math.floor(intPart / 1_000_000_000);
  const millions = Math.floor((intPart % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((intPart % 1_000_000) / 1_000);
  const remainder = intPart % 1_000;

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const t = Math.floor((n % 100) / 10);
    const o = n % 10;
    const res: string[] = [];
    if (h > 0) res.push(`${ONES[h]} yuz`);
    if (t > 0) res.push(TENS[t]);
    if (o > 0) res.push(ONES[o]);
    return res.join(' ');
  };

  if (billions > 0) parts.push(`${threeDigits(billions)} milliard`);
  if (millions > 0) parts.push(`${threeDigits(millions)} million`);
  if (thousands > 0) parts.push(`${threeDigits(thousands)} ming`);
  if (remainder > 0) parts.push(threeDigits(remainder));

  return parts.join(' ').trim();
}

export function normalizeUzbekTextForTts(input: string): string {
  let out = input;

  // 1. Dates like DD.MM.YYYY -> "beshinchi dekabr ikki ming yigirma oltinchi yil"
  out = out.replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, (_match, dStr, mStr, yStr) => {
    const day = parseInt(dStr, 10);
    const month = parseInt(mStr, 10);
    const year = parseInt(yStr, 10);
    const monthName = MONTHS_UZ[month] || mStr;
    const dayWords = numberToUzbekWords(day);
    const dayOrd = /[aeiuo']$/.test(dayWords) ? `${dayWords}nchi` : `${dayWords}inchi`;
    const yearWords = numberToUzbekWords(year);
    const yearOrd = /[aeiuo']$/.test(yearWords) ? `${yearWords}nchi` : `${yearWords}inchi`;
    return `${dayOrd} ${monthName} ${yearOrd} yil`;
  });

  // 2. Phone numbers like +998 90 123 45 67 or +998901234567 -> digit-group spoken
  out = out.replace(/\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/g, (phone) => {
    const digits = phone.replace(/\D/g, '');
    return digits
      .split('')
      .map((d) => numberToUzbekWords(parseInt(d, 10)))
      .join(', ');
  });

  // 3. Currency like "150 000 so'm" or "150000 UZS"
  out = out.replace(/(\d[\d\s]{0,14}\d|\d)\s*(so'm|сўм|uzs|UZS)\b/gi, (_m, amountStr) => {
    const cleanNum = parseInt(amountStr.replace(/\s+/g, ''), 10);
    if (Number.isNaN(cleanNum)) return _m;
    return `${numberToUzbekWords(cleanNum)} so'm`;
  });

  // 4. Abbreviations & brand loanwords
  out = out.replace(/\b(QQS|STIR|JSHSHIR|MCHJ|AJ|Payme|CRM)\b/g, (abbr) => ABBREVIATIONS_UZ[abbr] || abbr);

  // 5. Standalone numbers
  out = out.replace(/\b\d+\b/g, (numStr) => {
    if (numStr.length > 9) {
      return numStr
        .split('')
        .map((d) => numberToUzbekWords(parseInt(d, 10)))
        .join(' ');
    }
    return numberToUzbekWords(parseInt(numStr, 10));
  });

  return out;
}

// FR-C-04: Automatic PII redaction (bank cards, PINs, CVV, passwords, JSHSHIR)
export function redactSensitivePii(text: string): string {
  let redacted = text;

  // 16-digit card numbers (with or without spaces/dashes) e.g. 8600 1234 5678 9012
  redacted = redacted.replace(/\b(?:\d{4}[\s-]?){3}(\d{4})\b/g, '•••• •••• •••• $1');

  // PIN / password / CVV mentions
  redacted = redacted.replace(
    /\b(pin|parol|код|парол[ьи]?|kod|password|cvv|cvc)\s*[:=-]?\s*(\d{3,8}|[A-Za-z0-9!@#$%^&*]{4,16})/gi,
    '$1: [MAXFIY_REDAKSIYA]'
  );

  // JSHSHIR 14-digit personal ID
  redacted = redacted.replace(/\b\d{14}\b/g, (m) => `••••••••••${m.slice(-4)}`);

  return redacted;
}

const CYR_TO_LAT: Record<string, string> = {
  А: 'A', а: 'a', Б: 'B', б: 'b', В: 'V', в: 'v', Г: 'G', г: 'g',
  Д: 'D', д: 'd', Е: 'E', е: 'e', Ё: 'Yo', ё: 'yo', Ж: 'J', ж: 'j',
  З: 'Z', з: 'z', И: 'I', и: 'i', Й: 'Y', й: 'y', К: 'K', к: 'k',
  Л: 'L', л: 'l', М: 'M', м: 'm', Н: 'N', н: 'n', О: 'O', о: 'o',
  П: 'P', п: 'p', Р: 'R', р: 'r', С: 'S', с: 's', Т: 'T', т: 't',
  У: 'U', у: 'u', Ф: 'F', ф: 'f', Х: 'X', х: 'x', Ц: 'Ts', ц: 'ts',
  Ч: 'Ch', ч: 'ch', Ш: 'Sh', ш: 'sh', Ъ: "'", ъ: "'", Ь: '', ь: '',
  Э: 'E', э: 'e', Ю: 'Yu', ю: 'yu', Я: 'Ya', я: 'ya',
  Ў: "O'", ў: "o'", Қ: 'Q', қ: 'q', Ғ: "G'", ғ: "g'", Ҳ: 'H', ҳ: 'h',
};

export function cyrillicToLatinUz(text: string): string {
  return text
    .split('')
    .map((ch) => CYR_TO_LAT[ch] ?? ch)
    .join('');
}
