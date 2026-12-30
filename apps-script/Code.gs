/**
 * 忘憂網站的歌單 API 與後台。
 *
 * 第一次使用：貼上整份程式碼，執行 setup，再把部署更新成新版本。
 * 後台網址會出現在 setup 的執行紀錄裡。拿到網址的人就能改歌單，請不要公開。
 * 密鑰只存在這個 Apps Script 專案的指令碼屬性，不要寫進程式碼。
 */

// 只有在這份程式碼不是從試算表的「擴充功能 > Apps Script」開啟時才需要填。
const SPREADSHEET_ID = '';
const ADMIN_PAGE = 'https://patric891228.github.io/BandWebsite/admin.html';

const LOG_SHEET = '_網站修改紀錄';
const LOG_LIMIT = 50;
const VIDEO_HEADER = '演出影片';
const FIELDS = ['date', 'title', 'song', 'link', 'video'];
const HEADER_PATTERNS = {
  video: /^(演出影片|video)$/i,
  date: /日期|date/i,
  song: /歌|曲|song/i,
  link: /連結|網址|link|url|youtube|影片/i,
  title: /活動|場次|標題|名稱|演出|title|event/i
};
// 網站原本寫在程式裡的 2026.3.14 影片，用原曲影片對應，setup 時填進試算表。
const FIRST_VIDEOS = {
  ua02dloykJ4: 'RuigmipEvhM', l6SEdEIy5vo: 'mOjaWds42t4', '5CSNv9MNEC4': 'dqWCm2EjtfM',
  mpb2pQtGb5A: '-nTWX341zhc', nIQko_MvspU: 'EmM2mGA__0Y', I0xRbWqIohQ: 'fbTZL_iYMRs',
  ba0juE9ROCg: 'y5HoW51dC68'
};
const FIRST_VIDEOS_EVENT = '一輩子的少女樂團';

/* ---------- 手動執行 ---------- */

function setup() {
  const table = openTable_();
  if (table.columns.video === undefined) {
    const stamp = Utilities.formatDate(new Date(), table.timeZone, 'yyyy-MM-dd HHmmss');
    table.sheet.copyTo(table.spreadsheet).setName('備份 ' + stamp);
    const column = table.width + 1;
    if (column > table.sheet.getMaxColumns()) table.sheet.insertColumnAfter(table.sheet.getMaxColumns());
    table.sheet.getRange(1, column).setValue(VIDEO_HEADER);
    table.rows.forEach(function (row, index) {
      const match = String(row[table.columns.link]).match(/(?:youtu\.be\/|v=)([\w-]{11})/);
      const isFirstEvent = String(row[table.columns.title]).trim() === FIRST_VIDEOS_EVENT;
      if (isFirstEvent && match && FIRST_VIDEOS[match[1]]) {
        table.sheet.getRange(index + 2, column).setValue('https://youtu.be/' + FIRST_VIDEOS[match[1]]);
      }
    });
  }
  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('ADMIN_KEY')) properties.setProperty('ADMIN_KEY', newKey_());
  logAdminLink_();
}

/** 網址外流時執行這個，舊網址會立刻失效。 */
function resetAdminLink() {
  PropertiesService.getScriptProperties().setProperty('ADMIN_KEY', newKey_());
  logAdminLink_();
}

function newKey_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function logAdminLink_() {
  Logger.log('後台網址（請勿公開）：\n' + ADMIN_PAGE + '#' + PropertiesService.getScriptProperties().getProperty('ADMIN_KEY'));
}

/* ---------- 網站與後台呼叫 ---------- */

function doGet() {
  const table = openTable_();
  return json_(table.rows
    .filter(function (row) { return FIELDS.some(function (field) { return cell_(table, row, field) !== ''; }); })
    .map(function (row) {
      const item = {};
      FIELDS.forEach(function (field) {
        if (table.columns[field] !== undefined) item[field] = cell_(table, row, field);
      });
      return item;
    }));
}

function doPost(request) {
  try {
    const body = JSON.parse(request.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
    if (!key || body.key !== key) return json_({ ok: false, code: 'denied', error: '這個後台網址無效。' });

    const actions = { list: function () {}, save: saveEvent_, remove: removeEvent_, undo: undo_ };
    if (!Object.prototype.hasOwnProperty.call(actions, body.action)) throw new Error('不支援的動作。');
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      actions[body.action](body);
      SpreadsheetApp.flush();
      return json_(snapshot_());
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return json_({ ok: false, error: error.message });
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- 讀取 ---------- */

function openTable_() {
  const spreadsheet = SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('找不到試算表。請把試算表的 ID 填進程式碼最上面的 SPREADSHEET_ID。');
  const seen = [];
  const sheets = spreadsheet.getSheets();
  for (let i = 0; i < sheets.length; i += 1) {
    const sheet = sheets[i];
    if (sheet.getName() === LOG_SHEET || /^備份 /.test(sheet.getName()) || !sheet.getLastRow()) continue;
    const values = sheet.getDataRange().getValues();
    const columns = findColumns_(values[0]);
    if (['date', 'title', 'song', 'link'].every(function (field) { return columns[field] !== undefined; })) {
      return {
        spreadsheet: spreadsheet, sheet: sheet, columns: columns, width: values[0].length,
        rows: values.slice(1), timeZone: spreadsheet.getSpreadsheetTimeZone()
      };
    }
    seen.push(sheet.getName() + '：' + values[0].join('、'));
  }
  throw new Error('找不到歌單。第一列需要有日期、活動、歌曲、連結四個欄位。目前看到的是 ' + seen.join('；'));
}

function findColumns_(headers) {
  const columns = {};
  const used = {};
  Object.keys(HEADER_PATTERNS).forEach(function (field) {
    const index = headers.findIndex(function (header, i) { return !used[i] && HEADER_PATTERNS[field].test(String(header).trim()); });
    if (index >= 0) {
      columns[field] = index;
      used[index] = true;
    }
  });
  return columns;
}

function cell_(table, row, field) {
  const value = row[table.columns[field]];
  return value === undefined || value === null ? '' : value;
}

function dateText_(value, timeZone) {
  if (value instanceof Date) return Utilities.formatDate(value, timeZone, 'yyyy-MM-dd');
  const text = String(value).trim();
  const match = text.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/);
  return match ? match[1] + '-' + ('0' + match[2]).slice(-2) + '-' + ('0' + match[3]).slice(-2) : text;
}

/** 和網站用同一套規則分場次：活動名稱加日期，沒填日期的列沿用同活動的日期。 */
function groupEvents_(table) {
  const lastDates = {};
  table.rows.forEach(function (row) {
    const title = String(cell_(table, row, 'title')).trim();
    const date = dateText_(cell_(table, row, 'date'), table.timeZone);
    if (title && date && !lastDates['t' + title]) lastDates['t' + title] = date;
  });
  const events = {};
  const list = [];
  table.rows.forEach(function (row, index) {
    const title = String(cell_(table, row, 'title')).trim();
    if (!title) return;
    const date = dateText_(cell_(table, row, 'date'), table.timeZone) || lastDates['t' + title] || '';
    lastDates['t' + title] = date;
    const id = eventId_(date, title);
    if (!events[id]) {
      events[id] = { id: id, date: date, title: title, rowNumbers: [], rows: [] };
      list.push(events[id]);
    }
    events[id].rowNumbers.push(index + 2);
    events[id].rows.push(row);
  });
  list.forEach(function (event) { event.rev = hash_(event.rows.map(pack_)); });
  return list;
}

function eventId_(date, title) {
  return JSON.stringify([date, title]);
}

function hash_(value) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(value), Utilities.Charset.UTF_8));
}

function snapshot_() {
  const table = openTable_();
  const last = lastLog_(table.spreadsheet);
  return {
    ok: true,
    hasVideo: table.columns.video !== undefined,
    undo: last ? last.summary : '',
    events: groupEvents_(table).map(function (event) {
      return {
        id: event.id, rev: event.rev, date: event.date, title: event.title,
        songs: event.rows.map(function (row, index) {
          return {
            row: index,
            song: String(cell_(table, row, 'song')).trim(),
            link: String(cell_(table, row, 'link')).trim(),
            video: String(cell_(table, row, 'video')).trim()
          };
        })
      };
    })
  };
}

/* ---------- 修改 ---------- */

function findCurrent_(events, id, rev) {
  const event = events.filter(function (item) { return item.id === id; })[0];
  if (!event || event.rev !== rev) throw new Error('這場的資料剛剛被改過，請重新整理後再修改。');
  return event;
}

function text_(value, limit, label) {
  const text = String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
  if (text.length > limit) throw new Error(label + '太長了，最多 ' + limit + ' 個字。');
  return text;
}

function saveEvent_(body) {
  const table = openTable_();
  if (table.columns.video === undefined) throw new Error('試算表還沒有「' + VIDEO_HEADER + '」欄，請先在 Apps Script 執行 setup。');
  const events = groupEvents_(table);
  const current = body.id ? findCurrent_(events, body.id, body.rev) : null;

  const title = text_(body.title, 100, '活動名稱');
  const dateText = text_(body.date, 10, '日期');
  if (!title) throw new Error('請填活動名稱。');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) throw new Error('請填日期。');
  if (!Array.isArray(body.songs) || !body.songs.length) throw new Error('至少要有一首歌。');
  if (body.songs.length > 60) throw new Error('一場最多 60 首歌。');
  const id = eventId_(dateText, title);
  if (events.some(function (event) { return event.id === id && event !== current; })) throw new Error('同一天已經有同名的活動。');

  const date = Utilities.parseDate(dateText, table.timeZone, 'yyyy-MM-dd');
  const rows = body.songs.map(function (song) {
    const source = current && current.rows[song.row];
    const row = source ? source.slice() : newRow_(table, current);
    const values = {
      title: title,
      song: text_(song.song, 200, '歌名'),
      link: text_(song.link, 300, '連結'),
      video: text_(song.video, 300, '連結')
    };
    if (!values.song) throw new Error('有一首歌還沒填歌名。');
    // 日期沒變時保留原本的儲存格內容。
    if (!source || dateText_(cell_(table, row, 'date'), table.timeZone) !== dateText) row[table.columns.date] = date;
    Object.keys(values).forEach(function (field) {
      if (String(cell_(table, row, field)).trim() !== values[field]) row[table.columns[field]] = values[field];
    });
    return row;
  });
  change_(table, current, rows, id, (current ? '修改「' : '新增「') + title + '」');
}

function removeEvent_(body) {
  const table = openTable_();
  const current = findCurrent_(groupEvents_(table), body.id, body.rev);
  change_(table, current, [], '', '刪除「' + current.title + '」');
}

/** 新增的歌沿用同場其他列都相同的額外欄位，例如場地。 */
function newRow_(table, event) {
  const row = [];
  for (let i = 0; i < table.width; i += 1) {
    const first = event ? event.rows[0][i] : '';
    row.push(event && event.rows.every(function (item) { return String(item[i]) === String(first); }) ? first : '');
  }
  FIELDS.forEach(function (field) { row[table.columns[field]] = ''; });
  return row;
}

/** 先記下修改前的內容，再寫入，最後記下修改後的狀態供復原核對。 */
function change_(table, current, rows, afterId, summary) {
  const before = JSON.stringify(current ? current.rows.map(pack_) : []);
  if (before.length > 49000) throw new Error('這場的資料太多，沒辦法留下還原紀錄，請直接在試算表修改。');
  const log = logSheet_(table.spreadsheet);
  log.appendRow([new Date(), "'" + summary, "'" + before, '', '']);
  const logRow = log.getLastRow();
  writeRows_(table, current, rows);
  SpreadsheetApp.flush();
  const after = groupEvents_(openTable_()).filter(function (event) { return event.id === afterId; })[0];
  log.getRange(logRow, 4, 1, 2).setValues([["'" + (afterId || 'none'), "'" + (after ? after.rev : 'none')]]);
  if (logRow > LOG_LIMIT) log.deleteRows(1, logRow - LOG_LIMIT);
}

function writeRows_(table, current, rows) {
  const sheet = table.sheet;
  const numbers = current ? current.rowNumbers.slice() : [];
  const existing = numbers.length;
  const missing = rows.length - existing;
  if (missing > 0) {
    const after = existing ? numbers[existing - 1] : table.rows.length + 1;
    sheet.insertRowsAfter(after, missing);
    for (let i = 1; i <= missing; i += 1) numbers.push(after + i);
  }
  rows.forEach(function (row, index) {
    const old = index < existing ? current.rows[index] : [];
    row.forEach(function (value, column) {
      const previous = old[column] === undefined ? '' : old[column];
      if (JSON.stringify(pack_([value])) === JSON.stringify(pack_([previous]))) return;
      // 前面加單引號，讓試算表把文字原樣存下來，不會當成公式或日期。
      sheet.getRange(numbers[index], column + 1).setValue(typeof value === 'string' && value ? "'" + value : value);
    });
  });
  const extra = numbers.slice(rows.length);
  if (extra.length && sheet.getMaxRows() - extra.length < 2) sheet.insertRowsAfter(sheet.getMaxRows(), 2);
  extra.reverse().forEach(function (number) { sheet.deleteRow(number); });
}

/* ---------- 復原 ---------- */

function pack_(row) {
  return row.map(function (value) { return value instanceof Date ? { d: value.toISOString() } : value; });
}

function unpack_(row) {
  return row.map(function (value) { return value && value.d ? new Date(value.d) : value; });
}

function logSheet_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(LOG_SHEET);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(LOG_SHEET, spreadsheet.getSheets().length);
    sheet.hideSheet();
  }
  return sheet;
}

function lastLog_(spreadsheet) {
  const sheet = spreadsheet.getSheetByName(LOG_SHEET);
  const number = sheet ? sheet.getLastRow() : 0;
  if (!number) return null;
  const values = sheet.getRange(number, 1, 1, 5).getValues()[0];
  return { sheet: sheet, number: number, summary: String(values[1]), before: values[2], afterId: values[3], afterRev: values[4] };
}

function undo_() {
  const table = openTable_();
  const last = lastLog_(table.spreadsheet);
  if (!last) throw new Error('沒有可以復原的修改。');
  if (!last.afterId) throw new Error('上一次修改沒有完整寫入，請用試算表的版本記錄還原。');
  const current = last.afterId === 'none' ? null : findCurrent_(groupEvents_(table), last.afterId, last.afterRev);
  const rows = JSON.parse(last.before).map(unpack_);
  if (!current && rows.length) {
    const id = eventId_(dateText_(rows[0][table.columns.date], table.timeZone), String(rows[0][table.columns.title]).trim());
    if (groupEvents_(table).some(function (event) { return event.id === id; })) throw new Error('同一場活動已經重新建立，沒辦法復原。');
  }
  writeRows_(table, current, rows);
  last.sheet.deleteRow(last.number);
}
