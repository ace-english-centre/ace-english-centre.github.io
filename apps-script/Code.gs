// ACE Language Centre — приём заявок с лендинга в Google Таблицу.
// Пишет в отдельную вкладку, месячные вкладки с пробными не трогает.

const SPREADSHEET_ID = '10qyunNEJ9JzQ2NSeyDmtOEWwbhfAZHAr_uWd2naBPjI';
const SHEET_NAME = 'Заявки з сайту';
const NOTIFY_EMAIL = ''; // email для уведомлений о новой заявке, например 'name@gmail.com'. Пусто = без писем.

const HEADERS = ['Дата', "Ім'я", 'Телефон', 'Коментар'];

// Проверки на стороне сервера: сайт можно обойти и слать запросы напрямую,
// поэтому всё, что важно, проверяется здесь, а не только в браузере.
const MAX_BODY = 5000;           // байт в запросе
const NAME_MIN = 2;
const NAME_MAX = 50;
const COMMENT_MAX = 1000;
const PHONE_RE = /^\+380\d{9}$/;  // +380 и ровно 9 цифр
const PHONE_COOLDOWN_SEC = 600;   // повтор с того же номера в течение 10 минут молча игнорируется
const HOURLY_LIMIT = 30;          // больше 30 заявок в час на весь сайт — отказ (защита от спама)

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || '';
    if (!raw || raw.length > MAX_BODY) return json_({ ok: false, error: 'bad_request' });

    let data;
    try { data = JSON.parse(raw); } catch (parseErr) { return json_({ ok: false, error: 'bad_request' }); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return json_({ ok: false, error: 'bad_request' });

    // honeypot: боты заполняют скрытое поле website — делаем вид, что всё ок
    if (data.website) return json_({ ok: true });

    const name = text_(data.name, false);
    if (name.length < NAME_MIN || name.length > NAME_MAX) return json_({ ok: false, error: 'invalid_name' });

    const phone = String(data.phone == null ? '' : data.phone).replace(/[^\d+]/g, '');
    if (!PHONE_RE.test(phone)) return json_({ ok: false, error: 'invalid_phone' });

    const comment = text_(data.comment, true).slice(0, COMMENT_MAX);

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const cache = CacheService.getScriptCache();

      // повторная отправка того же номера — заявка уже есть, второй строки не нужно
      const phoneKey = 'p:' + phone;
      if (cache.get(phoneKey)) return json_({ ok: true });

      // общий лимит в час (по IP нельзя: Apps Script не видит адрес отправителя)
      const hourKey = 'h:' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMddHH');
      const count = Number(cache.get(hourKey) || 0);
      if (count >= HOURLY_LIMIT) return json_({ ok: false, error: 'busy' });

      const now = Utilities.formatDate(new Date(), 'Europe/Kiev', 'yyyy-MM-dd HH:mm');
      getSheet_().appendRow([now, safe_(name), safe_(phone), safe_(comment)]);

      cache.put(phoneKey, '1', PHONE_COOLDOWN_SEC);
      cache.put(hourKey, String(count + 1), 3600);
    } finally {
      lock.releaseLock();
    }

    if (NOTIFY_EMAIL) {
      MailApp.sendEmail(NOTIFY_EMAIL, 'Нова заявка ACE: ' + name,
        "Ім'я: " + name + '\nТелефон: ' + phone + '\nКоментар: ' + comment);
    }
    return json_({ ok: true });
  } catch (err) {
    console.error(err);                                   // подробности — только в журнале Apps Script
    return json_({ ok: false, error: 'server_error' });   // браузеру — без деталей
  }
}

// Проверка: открой URL веб-приложения в браузере — должно показать {"ok":true,"status":"ready"}
function doGet() {
  return json_({ ok: true, status: 'ready' });
}

// Запусти один раз из редактора: Google попросит разрешения, и создастся вкладка.
function setup() {
  getSheet_();
}

function getSheet_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

// Строка без управляющих символов; переводы строк оставляем только в комментарии.
function text_(v, multiline) {
  let s = v == null ? '' : String(v);
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
                : s.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return s.replace(/[ \t]+/g, ' ').trim();
}

// Не даёт вставить формулу в таблицу (=, +, -, @ в начале).
function safe_(v) {
  v = String(v);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
