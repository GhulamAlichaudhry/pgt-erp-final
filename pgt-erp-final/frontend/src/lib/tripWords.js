// The words of the easy trip form and of the questions asked on delivery, in English and in Urdu.

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ur: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
};
/** 2026-12-24 as "24 Dec 2026" */
export const dayName = (date, lang) => { const [y, m, d] = String(date).split('-'); return `${Number(d)} ${MONTHS[lang][Number(m) - 1] || ''} ${y}`; };

export const TRIP_WORDS = {
  en: {
    title: 'New trip', other: 'اردو', full: 'Full form', close: 'Close',
    q1: 'Which client?', q2: 'Which job?', q3: 'Write vehicle number and weight',
    client: 'Client', last: 'Same as the last trip', type: 'Or type the name of the client', change: 'Change', newJob: 'New job', done: 'Done', back: 'Back',
    addClient: n => `New client: ${n}`, unknownClient: 'This client is not in the list. Ask your manager to add it first.', more6: 'More clients', moreJobs: 'More jobs',
    changeRates: 'Change rates or GST', from: d => `Amounts from the last trip, ${d}`, look: 'These are the amounts of the last trip. Look at them, then press Done.',
    pays: 'Client pays', gets: 'Vendor gets', perTon: 'per ton', lumpSum: 'lump sum', each: 'For each vehicle', none: 'Not written', munshiyana: 'Munshiyana',
    gst: 'GST', noGst: 'No GST', wht: 'Withholding tax', ded: 'Deduct 20% from GST', gstBefore: p => `The last trip of this job had GST ${p}%.`, useGst: p => `Use GST ${p}%`,
    vehicle: 'Vehicle number', weight: 'Weight, ton', builty: 'Builty', bl: 'BL', more: 'More', next: 'Next vehicle', hint: 'Driver, builty, halting or weigh station? Press More.',
    paste: 'Paste a list', pasteFrom: 'From WhatsApp or Excel', pasteHere: 'Paste the list here. One vehicle on each line.', pasteAdd: n => (n === 1 ? 'Add 1 vehicle' : `Add ${n} vehicles`), pasteNone: 'No vehicle number found yet',
    driver: 'Driver name', phone: 'Driver phone', driverBefore: 'Same driver as before:', haltC: 'Halting, client pays', haltV: 'Halting, vendor gets', weighC: 'Weigh station, client pays', weighV: 'Weigh station, vendor gets', shift: 'Local / shift',
    onlyC: 'Client pays, this vehicle only', onlyV: 'Vendor gets, this vehicle only', remove: 'Remove this line',
    route: 'From and to', goods: 'Goods', vtype: 'Vehicle type', vendor: 'Vendor', province: 'Province', choose: 'Choose', writeNew: 'Write a new one', newVendor: 'New vendor', needRoute: 'Write from where to where', needVendor: 'Choose the vendor', needGoods: 'Choose the goods',
    how: 'Only three things to do', how1: '1. Press the client.', how2: '2. Press the job. The rest fills by itself.', how3: '3. Write the vehicle number and weight.', how4: 'Then press Save.',
    vehicles: n => (n === 1 ? '1 vehicle' : `${n} vehicles`), totalWeight: 'Total weight', tons: n => `${n} ton`, freight: 'Freight', profit: 'PGT profit', loss: 'PGT loss', rs: v => `Rs ${v}`,
    date: 'Date', today: 'Today', yesterday: 'Yesterday', otherDay: 'Other', dateAhead: 'This date has not come yet', dateOld: 'This date is more than 2 months old',
    status: 'Status', Booked: 'Booked', 'In Transit': 'In transit', Delivered: 'Delivered',
    save: 'Save', saveN: n => (n === 1 ? 'Save 1 trip' : `Save ${n} trips`), saving: (i, n) => (n === 1 ? 'Saving…' : `Saving ${i} of ${n}…`), needAmounts: 'Write the amounts first', needAnswer: 'Answer the red message first', needWeight: 'Write the weight',
    saved: list => `Saved: ${list}. Now write the next vehicle for this job.`, waiting: n => (n === 1 ? '1 line is not ready yet' : `${n} lines are not ready yet`),
    noInternet: 'The internet is not working. Nothing is lost. Press Save again when it is back.', kept: 'Your lines from last time are still here. Check them, then press Save.', fresh: 'Start again', freshSure: 'Remove these lines? They are not saved yet.', keptToast: n => (n === 1 ? '1 line is not saved yet. It waits for you in New Trip.' : `${n} lines are not saved yet. They wait for you in New Trip.`), fullFirst: n => `The first vehicle is in the full form. ${n === 1 ? 'The other line waits' : `The other ${n} lines wait`} for you in New Trip.`, tryAgain: 'Try again',
    right: 'It is correct', unknownWeight: 'Weight not known yet', needAmount: 'Write the amount', unknownAmount: 'Not known yet', use: v => `Use ${v}`,
    heavy: (w, fit) => `${w} ton is too heavy.${fit ? ` Is it ${fit}?` : ''}`, light: (w, fit) => `${w} ton is very little.${fit ? ` Is it ${fit}?` : ''}`,
    notPlate: v => `${v} is not a full vehicle number`, twice: v => `${v} is written two times`, savedAlready: (v, d) => `${v} is already saved for this client on ${d}`,
    builtyUsed: (b, d, v) => `Builty ${b} is already used on ${d}, ${v}`, builtyTwice: b => `Builty ${b} is written two times`,
    low: v => `Too low. This job is usually ${v}`, high: v => `Too high. This job is usually ${v}`, slim: 'The profit on this job is under 8%', lossNote: 'The vendor gets more than the client pays. PGT loses money.',
    delivered: v => `${v} is delivered`, waited: 'Did the vehicle wait more than 24 hours?', weighed: 'Any weigh station charge?', no: 'No', yes: 'Yes', paysRs: 'Client pays, Rs', getsRs: 'Vendor gets, Rs', saveDelivered: 'Save as delivered', busy: 'Saving…', writeAmount: 'Write the amount, or press No',
  },
  ur: {
    title: 'نئی ٹرپ', other: 'English', full: 'مکمل فارم', close: 'بند کریں',
    q1: 'کون سا کلائنٹ؟', q2: 'کون سا کام؟', q3: 'گاڑی نمبر اور وزن لکھیں',
    client: 'کلائنٹ', last: 'پچھلی ٹرپ جیسی', type: 'یا کلائنٹ کا نام لکھیں', change: 'بدلیں', newJob: 'نیا کام', done: 'ٹھیک ہے', back: 'واپس',
    addClient: n => `نیا کلائنٹ: ${n}`, unknownClient: 'یہ کلائنٹ لسٹ میں نہیں ہے۔ پہلے اپنے منیجر سے شامل کروائیں۔', more6: 'مزید کلائنٹ', moreJobs: 'مزید کام',
    changeRates: 'ریٹ یا جی ایس ٹی بدلیں', from: d => `یہ رقم پچھلی ٹرپ سے ہے، ${d}`, look: 'یہ پچھلی ٹرپ کی رقم ہے۔ دیکھ لیں، پھر ٹھیک ہے دبائیں۔',
    pays: 'کلائنٹ دے گا', gets: 'وینڈر کو ملے گا', perTon: 'فی ٹن', lumpSum: 'کل رقم', each: 'ہر گاڑی کی', none: 'نہیں لکھا', munshiyana: 'منشیانہ',
    gst: 'جی ایس ٹی', noGst: 'نہیں', wht: 'ود ہولڈنگ ٹیکس', ded: 'جی ایس ٹی سے 20% کاٹیں', gstBefore: p => `اس کام کی پچھلی ٹرپ پر ${p}% جی ایس ٹی تھی۔`, useGst: p => `${p}% جی ایس ٹی لگائیں`,
    vehicle: 'گاڑی نمبر', weight: 'وزن (ٹن)', builty: 'بلٹی', bl: 'بی ایل', more: 'مزید', next: 'اگلی گاڑی', hint: 'ڈرائیور، بلٹی، ہالٹنگ یا کانٹا لکھنا ہے؟ مزید دبائیں۔',
    paste: 'لسٹ پیسٹ کریں', pasteFrom: 'واٹس ایپ یا ایکسل سے', pasteHere: 'لسٹ یہاں پیسٹ کریں۔ ہر لائن میں ایک گاڑی۔', pasteAdd: n => (n === 1 ? '1 گاڑی شامل کریں' : `${n} گاڑیاں شامل کریں`), pasteNone: 'ابھی کوئی گاڑی نمبر نہیں ملا',
    driver: 'ڈرائیور کا نام', phone: 'ڈرائیور کا فون', driverBefore: 'پہلے والا ڈرائیور:', haltC: 'ہالٹنگ، کلائنٹ دے گا', haltV: 'ہالٹنگ، وینڈر کو ملے گی', weighC: 'کانٹا، کلائنٹ دے گا', weighV: 'کانٹا، وینڈر کو ملے گا', shift: 'لوکل / شفٹ',
    onlyC: 'کلائنٹ دے گا، صرف اس گاڑی کا', onlyV: 'وینڈر کو ملے گا، صرف اس گاڑی کا', remove: 'یہ لائن ہٹائیں',
    route: 'کہاں سے کہاں', goods: 'مال', vtype: 'گاڑی کی قسم', vendor: 'وینڈر', province: 'صوبہ', choose: 'چنیں', writeNew: 'نیا لکھیں', newVendor: 'نیا وینڈر', needRoute: 'کہاں سے کہاں، یہ لکھیں', needVendor: 'وینڈر چنیں', needGoods: 'مال چنیں',
    how: 'صرف تین کام', how1: '1. کلائنٹ دبائیں۔', how2: '2. اس کا کام دبائیں۔ باقی خود بھر جائے گا۔', how3: '3. گاڑی نمبر اور وزن لکھیں۔', how4: 'پھر محفوظ کریں دبائیں۔',
    vehicles: n => (n === 1 ? '1 گاڑی' : `${n} گاڑیاں`), totalWeight: 'کل وزن', tons: n => `${n} ٹن`, freight: 'فریٹ', profit: 'پی جی ٹی کا منافع', loss: 'پی جی ٹی کا نقصان', rs: v => `${v} روپے`,
    date: 'تاریخ', today: 'آج', yesterday: 'گزشتہ روز', otherDay: 'دوسری', dateAhead: 'یہ تاریخ ابھی نہیں آئی', dateOld: 'یہ تاریخ 2 مہینے سے زیادہ پرانی ہے',
    status: 'حالت', Booked: 'بک', 'In Transit': 'راستے میں', Delivered: 'پہنچ گئی',
    save: 'محفوظ کریں', saveN: n => (n === 1 ? '1 ٹرپ محفوظ کریں' : `${n} ٹرپس محفوظ کریں`), saving: (i, n) => (n === 1 ? 'محفوظ ہو رہی ہے…' : `${n} میں سے ${i} محفوظ ہو رہی ہے…`), needAmounts: 'پہلے رقم لکھیں', needAnswer: 'پہلے سرخ پیغام کا جواب دیں', needWeight: 'وزن لکھیں',
    saved: list => `محفوظ ہو گئیں: ${list}۔ اب اسی کام کی اگلی گاڑی لکھیں۔`, waiting: n => (n === 1 ? '1 لائن ابھی مکمل نہیں' : `${n} لائنیں ابھی مکمل نہیں`),
    noInternet: 'انٹرنیٹ نہیں چل رہا۔ کچھ ضائع نہیں ہوا۔ انٹرنیٹ آنے پر دوبارہ محفوظ کریں دبائیں۔', kept: 'آپ کی پچھلی لائنیں یہیں ہیں۔ دیکھ لیں، پھر محفوظ کریں دبائیں۔', fresh: 'نئے سرے سے', freshSure: 'کیا یہ لائنیں ہٹا دیں؟ یہ ابھی محفوظ نہیں ہوئیں۔', keptToast: n => (n === 1 ? '1 لائن ابھی محفوظ نہیں۔ نئی ٹرپ میں موجود ہے۔' : `${n} لائنیں ابھی محفوظ نہیں۔ نئی ٹرپ میں موجود ہیں۔`), fullFirst: n => `پہلی گاڑی مکمل فارم میں ہے۔ ${n === 1 ? 'باقی 1 لائن نئی ٹرپ میں موجود ہے۔' : `باقی ${n} لائنیں نئی ٹرپ میں موجود ہیں۔`}`, tryAgain: 'دوبارہ کوشش کریں',
    right: 'یہ ٹھیک ہے', unknownWeight: 'وزن ابھی معلوم نہیں', needAmount: 'رقم لکھیں', unknownAmount: 'ابھی معلوم نہیں', use: v => `یہ لکھیں: ${v}`,
    heavy: (w, fit) => `${w} ٹن بہت زیادہ ہے۔${fit ? ` کیا یہ ${fit} ہے؟` : ''}`, light: (w, fit) => `${w} ٹن بہت کم ہے۔${fit ? ` کیا یہ ${fit} ہے؟` : ''}`,
    notPlate: v => `${v} پورا گاڑی نمبر نہیں ہے`, twice: v => `${v} دو بار لکھی ہے`, savedAlready: (v, d) => `${v} اس کلائنٹ کے لیے ${d} کو پہلے ہی محفوظ ہے`,
    builtyUsed: (b, d, v) => `بلٹی ${b} پہلے استعمال ہو چکی ہے: ${d}، ${v}`, builtyTwice: b => `بلٹی ${b} دو بار لکھی ہے`,
    low: v => `رقم بہت کم ہے۔ عام طور پر: ${v}`, high: v => `رقم بہت زیادہ ہے۔ عام طور پر: ${v}`, slim: 'اس کام میں منافع 8% سے کم ہے', lossNote: 'وینڈر کو کلائنٹ سے زیادہ مل رہا ہے۔ پی جی ٹی کا نقصان ہے۔',
    delivered: v => `${v} پہنچ گئی`, waited: 'کیا گاڑی 24 گھنٹے سے زیادہ کھڑی رہی؟', weighed: 'کیا کانٹے کا کوئی خرچ ہے؟', no: 'نہیں', yes: 'ہاں', paysRs: 'کلائنٹ دے گا، روپے', getsRs: 'وینڈر کو ملے گا، روپے', saveDelivered: 'پہنچ گئی، محفوظ کریں', busy: 'محفوظ ہو رہا ہے…', writeAmount: 'رقم لکھیں، یا نہیں دبائیں',
  },
};

const KEY = 'pgt_trip_lang';
/** The language chosen on this computer or phone. */
export const readTripLang = () => { try { return localStorage.getItem(KEY) === 'ur' ? 'ur' : 'en'; } catch { return 'en'; } };
export const keepTripLang = lang => { try { localStorage.setItem(KEY, lang); } catch { /* private window */ } };

/** The Urdu letters are fetched only when they are needed. */
export function urduLetters(lang) {
  if (lang !== 'ur' || document.getElementById('pgt-urdu')) return;
  const link = document.createElement('link');
  link.id = 'pgt-urdu'; link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@500;700&display=swap';
  document.head.appendChild(link);
}
