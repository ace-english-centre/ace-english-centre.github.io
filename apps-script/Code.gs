// ACE Language Centre — приём заявок с лендинга в Google Таблицу.
// Пишет в отдельную вкладку, месячные вкладки с пробными не трогает.

const SPREADSHEET_ID = '10qyunNEJ9JzQ2NSeyDmtOEWwbhfAZHAr_uWd2naBPjI';
const SHEET_NAME = 'Заявки з сайту';
const NOTIFY_EMAIL = ''; // email для уведомлений о новой заявке, например 'name@gmail.com'. Пусто = без писем.

const FIELDS = ['name', 'phone', 'comment', 'consent'];
const HEADERS = ['Дата', "Ім'я", 'Телефон', 'Коментар', 'Згода'];

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // honeypot: боты заполняют скрытое поле website
    if (data.website) return json_({ ok: true });
    if (!data.name || !data.phone) return json_({ ok: false, error: 'missing_fields' });

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getSheet_();
      const now = Utilities.formatDate(new Date(), 'Europe/Kiev', 'yyyy-MM-dd HH:mm');
      const row = [now].concat(FIELDS.map(function (f) {
        if (f === 'consent') return data.consent ? 'так' : 'ні';
        return clean_(data[f]);
      }));
      sheet.appendRow(row);
    } finally {
      lock.releaseLock();
    }

    if (NOTIFY_EMAIL) {
      MailApp.sendEmail(
        NOTIFY_EMAIL,
        'Нова заявка ACE: ' + clean_(data.name),
        HEADERS.slice(1).map(function (h, i) { return h + ': ' + clean_(data[FIELDS[i]]); }).join('\n')
      );
    }
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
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

// Обрезает длину и не даёт вставить формулу (=, +, -, @ в начале).
function clean_(v) {
  v = v == null ? '' : String(v).slice(0, 1000);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
