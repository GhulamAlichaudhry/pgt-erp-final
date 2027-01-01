import { addDays, cleanDate, monthRange, shiftMonth } from './dates.js';

/**
 * Reads a typed or spoken question in English, Urdu or Roman Urdu and works
 * out the report and the period, without calling an AI model.
 * Returns topic null when the question needs the model.
 */
export const PRESETS = ['today', 'yesterday', '7d', '15d', '30d', 'month', 'lastmonth', 'year', 'lastyear', '365d', 'all'];

export function presetRange(preset, today) {
  const month = today.slice(0, 7);
  const days = String(preset).match(/^(\d{1,4})d$/);
  if (days) {
    const n = Math.min(3650, Math.max(1, Number(days[1])));
    return { preset: `${n}d`, from: addDays(today, -(n - 1)), to: today };
  }
  switch (preset) {
    case 'yesterday': { const d = addDays(today, -1); return { preset, from: d, to: d }; }
    case 'month': return { preset, from: `${month}-01`, to: today };
    case 'lastmonth': return { preset, ...monthRange(shiftMonth(month, -1)) };
    case 'year': return { preset, from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'lastyear': { const y = Number(today.slice(0, 4)) - 1; return { preset, from: `${y}-01-01`, to: `${y}-12-31` }; }
    case 'all': return { preset, from: '2000-01-01', to: today };
    default: return { preset: 'today', from: today, to: today };
  }
}

const NUMBER_WORDS = {
  ایک: 1, دو: 2, تین: 3, چار: 4, پانچ: 5, چھ: 6, چھے: 6, سات: 7, آٹھ: 8, نو: 9, دس: 10, بارہ: 12, پندرہ: 15, بیس: 20, پچیس: 25, تیس: 30, پینتالیس: 45, ساٹھ: 60, نوے: 90,
  ek: 1, aik: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, saat: 7, sat: 7, aath: 8, nau: 9, das: 10, pandra: 15, pandrah: 15, bees: 20, tees: 30, saath: 60,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, sixty: 60, ninety: 90,
};

const MONTHS = [
  ['january', 'jan', 'جنوری'], ['february', 'feb', 'فروری'], ['march', 'mar', 'مارچ'], ['april', 'apr', 'اپریل'],
  ['may', 'مئی'], ['june', 'jun', 'جون'], ['july', 'jul', 'جولائی'], ['august', 'aug', 'اگست'],
  ['september', 'sep', 'sept', 'ستمبر'], ['october', 'oct', 'اکتوبر'], ['november', 'nov', 'نومبر'], ['december', 'dec', 'دسمبر'],
];

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u0652\u200c\u200d]/g, '')
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const isUrduScript = text => /[\u0600-\u06FF]/.test(String(text || ''));
const ROMAN_URDU = /\b(aaj|kal|kitna|kitne|kitni|kharcha|kharcha|kharch|hua|hui|huye|hai|hain|ka|ki|ke|mahine|mahina|din|saal|hafte|hafta|paise|raqam|munafa|wasool|batao|dikhao|pichle|is|gaya|gaye|kiya)\b/;
export const isRomanUrdu = text => !isUrduScript(text) && (normalize(text).match(new RegExp(ROMAN_URDU, 'g')) || []).length >= 2;

// Letters of both scripts count as word characters, which \b does not do for Urdu.
const has = (t, words) => new RegExp(`(^| )(${words})(?= |$)`).test(t);

export function parsePeriod(question, today) {
  const t = normalize(question);
  const iso = [...String(question).matchAll(/\d{4}-\d{2}-\d{2}/g)].map(m => cleanDate(m[0])).filter(Boolean).sort();
  if (iso.length) return { preset: 'custom', from: iso[0], to: iso[iso.length - 1] };

  // "last 7 days", "سات دن", "pandra din", "ایک مہینے", "one year"
  const num = `\\d{1,4}|${Object.keys(NUMBER_WORDS).join('|')}`;
  const counted = t.match(new RegExp(`(?:^| )(${num}) (day|days|din|dino|dinon|dn|دن|دنوں|دنو|روز|week|weeks|hafte|hafta|haftay|ہفتہ|ہفتے|ہفتوں|month|months|mahina|mahine|mahinay|mahino|مہینہ|مہینے|مہینوں|ماہ|year|years|saal|sal|سال|سالوں)(?= |$)`));
  if (counted) {
    const n = Number(counted[1]) || NUMBER_WORDS[counted[1]];
    const unit = counted[2];
    const size = /week|haft|ہفت/.test(unit) ? 7 : /month|mahin|مہین|ماہ/.test(unit) ? 30 : /year|sa+l|سال/.test(unit) ? 365 : 1;
    return presetRange(`${n * size}d`, today);
  }
  if (has(t, 'yesterday|گزشتہ روز') || has(t, 'kal|کل') && !has(t, 'کل ملا کر|کل ملا')) {
    // کل also means "total": "کل خرچہ" is total expense, "کل کا خرچہ" is yesterday's.
    if (!has(t, 'کل|kal') || has(t, 'کل (کا|کی|کے|کتن[اےی]|کیا|ہم)|kal (ka|ki|ke|kitn[aei]|kya|hum)|yesterday')) return presetRange('yesterday', today);
  }
  const past = 'last|previous|pichle|pichla|pichli|guzishta|پچھلے|پچھلا|پچھلی|گزشتہ|گذشتہ';
  if (has(t, `(${past}) (month|mahine|mahina|mahinay|مہینے|مہینہ|ماہ)`)) return presetRange('lastmonth', today);
  if (has(t, `(${past}) (year|saal|sal|سال)`)) return presetRange('lastyear', today);
  if (has(t, 'week|weekly|hafte|hafta|haftay|ہفتے|ہفتہ')) return presetRange('7d', today);

  const monthAt = MONTHS.findIndex((names, i) => (i === 4 && has(t, 'may') ? /\bmay \d{4}\b|\b(in|of|for) may\b|^may$/.test(t) || has(t, 'مئی') : has(t, names.join('|'))));
  if (monthAt >= 0) {
    const year = Number((t.match(/(?:^| )(20\d{2})(?= |$)/) || [])[1]) || 0;
    const mm = String(monthAt + 1).padStart(2, '0');
    // Without a year, use the most recent such month.
    const y = year || (`${today.slice(0, 4)}-${mm}` > today.slice(0, 7) ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4)));
    return { preset: 'custom', ...monthRange(`${y}-${mm}`) };
  }
  const year = t.match(/(?:^| )(20\d{2})(?= |$)/);
  if (year) return { preset: 'custom', from: `${year[1]}-01-01`, to: `${year[1]}-12-31` };
  if (has(t, 'month|monthly|mahine|mahina|mahinay|مہینے|مہینہ|ماہ|ماہانہ')) return presetRange('month', today);
  if (has(t, 'year|yearly|saal|سال|سالانہ')) return presetRange('year', today);
  if (has(t, 'today|aaj|aj|todays|آج')) return presetRange('today', today);
  if (has(t, 'all time|ever|overall|shuru se|شروع سے|اب تک|ab tak')) return presetRange('all', today);
  return null;
}

const HEADS = [
  [['Drawing - Faiz Ahmed Faiz', 'Drawing - Muhammad Awais Ch'], 'director|directors|drawing|drawings|ڈائریکٹر|ڈائریکٹرز|ڈائریکٹروں'],
  [['Salaries'], 'salary|salaries|tankhwah|tankhuwa|tankha|payroll|تنخواہ|تنخواہیں|تنخواہوں|پے رول'],
  [['Office Rent'], 'rent|kiraya office|کرایہ|رینٹ'],
  [['Fuel'], 'fuel|petrol|diesel|فیول|پٹرول|پیٹرول|ڈیزل'],
  [['Cleaning'], 'cleaning|safai|صفائی|کلیننگ'],
  [['Utilities', 'Home / Utility Bills'], 'utility|utilities|bills|bill|electricity|bijli|یوٹیلیٹی|یوٹیلٹی|بل|بلز|بجلی'],
  [['Home / Utility Bills'], 'home|ghar|household|گھر|ہوم'],
  [['Charity / Zakat'], 'charity|zakat|zakaat|زکوٰۃ|زکوۃ|زکات|خیرات|چیریٹی'],
  [['Mehar Yasin Medical Camp'], 'medical|camp|میڈیکل|کیمپ'],
  [['Guest & Mess'], 'mess|guest|khana|میس|کھانا|مہمان|مہمانوں'],
  [['Staff Advances'], 'advance|advances|ایڈوانس'],
];

const TOPICS = [
  ['receivables', 'receivable|receivables|owe us|owes us|owes|outstanding|udhaar|udhar|lena|lene|بقایا|لینے|لینا|وصول کرنے|وصول کرنا|ادھار|ریسیویبل|baqaya'],
  ['payables', 'payable|payables|we owe|dena|dene|دینے|دینا|پے ایبل|واجب الادا'],
  ['profit', 'profit|margin|p l|munafa|munafay|kamai|loss|nuqsan|منافع|منافعہ|پروفٹ|کمائی|نفع|نقصان|مارجن'],
  ['received', 'received|receive|receipt|receipts|collected|collection|wasool|wusool|vasool|aaye|mile|ملے|ملی|آئے|وصول|وصولی|وصولیاں|ریسیو|موصول'],
  ['paid', 'paid|pay|payment|payments|ada|adaigi|diye|diya|ادا|ادائیگی|ادائیگیاں|پے|پیمنٹ|پیمنٹس|دیے|دئیے|دیا'],
  ['expenses', 'expense|expenses|spent|spend|spending|cost|costs|kharcha|kharche|kharch|kharchay|خرچہ|خرچ|خرچے|خرچا|اخراجات|ایکسپینس|ایکسپنس|ایکسپینسز'],
  ['trips', 'trip|trips|load|loads|revenue|sales|safar|chakkar|vehicle|vehicles|truck|trucks|gari|gaari|gariyan|gariyon|گاڑی|گاڑیاں|گاڑیوں|ٹرک|ٹرکس|ٹرپ|ٹرپس|ٹرپز|پھیرا|پھیرے|چکر|ریونیو|آمدنی|سیل'],
  ['assets', 'asset|assets|asasa|asasay|asasey|property|furniture|laptop|laptops|computer|computers|printer|generator|maintenance|insurance|اثاثہ|اثاثے|اثاثوں|ایسٹ|ایسٹس|اسیٹ|اسیٹس|فرنیچر|لیپ ٹاپ|کمپیوٹر|پرنٹر|جنریٹر|پراپرٹی|مرمت|انشورنس'],
  ['staff', 'staff|employee|employees|mulazim|mulazimeen|عملہ|عملے|ملازم|ملازمین|اسٹاف|سٹاف'],
  ['cash', 'cash|balance|bank balance|naqdi|کیش|نقدی|نقد'],
  ['overview', 'everything|summary|overview|report|update|sab|sab kuch|khulasa|haal|سب|سب کچھ|سارا|ساری|خلاصہ|رپورٹ|صورتحال|صورت حال'],
];

// Wording that needs reasoning rather than one report.
const COMPLEX = 'why|compare|compared|versus|vs|than|which|who|top|best|worst|most|average|if|should|kyun|kyu|kyon|kaunsa|kaun|kon|konsa|zyada|sab se|muqabla|behtar|کیوں|موازنہ|مقابلے|مقابلہ|کونسا|کونسی|کون|کس|زیادہ|کم|سب سے|بہتر|اوسط|اگر';

export function parseIntent(question, { today, fallback } = {}) {
  const t = normalize(question);
  const lang = isUrduScript(question) ? 'ur' : null;
  const range = parsePeriod(question, today) || (fallback || presetRange('today', today));
  const head = HEADS.find(([, words]) => has(t, words));
  const topics = TOPICS.filter(([, words]) => has(t, words)).map(([topic]) => topic);
  let topic = topics[0] || null;
  if (head && (!topic || ['expenses', 'paid', 'overview', 'staff'].includes(topic))) topic = 'expenses';
  if (topic === 'profit' && topics.includes('overview')) topic = 'profit';
  const office = topic === 'expenses' && !head && has(t, 'office|daily|daftar|آفس|دفتر|دفتری|ڈیلی|روزمرہ');
  // Several reports named in one question is a request for the full picture.
  const main = topics.filter(x => ['trips', 'expenses', 'received', 'paid', 'profit'].includes(x));
  if (!head && main.length >= 3) topic = 'overview';
  return {
    topic,
    from: range.from,
    to: range.to,
    preset: range.preset,
    heads: topic === 'expenses' && head ? head[0] : null,
    office,
    complex: has(t, COMPLEX) || t.length > 140,
    lang,
  };
}
