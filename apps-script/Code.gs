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

// 首頁的演出預告、翻唱影片和「關於忘憂」圖片，各用一個分頁管理。影片和圖片由上到下就是網站上的順序。
const LISTS = {
  next: {
    sheet: '下一場演出', label: '演出預告', limit: 20,
    fields: ['date', 'title', 'time', 'place', 'link'], headers: ['日期', '活動名稱', '時間', '地點', '活動連結'],
    first: []
  },
  covers: {
    sheet: '翻唱錄影', label: '翻唱影片', limit: 40, fields: ['title', 'link'], headers: ['歌名', '影片連結'],
    first: [
      ['花に亡霊', 'https://youtu.be/m69KOsz-Hl4'], ['思想犯', 'https://youtu.be/TB4X6PYYy5M'],
      ['世界は恋に落ちている', 'https://youtu.be/vR2Jm1TQBfU'], ['君の知らない物語', 'https://youtu.be/wU0r9hDDcH8']
    ]
  },
  photos: {
    sheet: '關於圖片', label: '「關於忘憂」圖片', limit: 12, fields: ['image', 'note'], headers: ['圖片', '說明'],
    first: [['https://patric891228.github.io/BandWebsite/images/band.jpg', '忘憂的團員在台上向觀眾揮手']]
  }
};
// 後台上傳的圖片切成小段存在隱藏分頁，清單裡用「上傳:編號」指到它。
const PHOTO_SHEET = '_網站圖片';
const PHOTO_PREFIX = '上傳:';
const PHOTO_CHUNK = 45000;
const PHOTO_MAX_LENGTH = 600000;
const DAY_MS = 24 * 60 * 60 * 1000;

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
  Object.keys(LISTS).forEach(function (name) {
    const list = LISTS[name];
    if (table.spreadsheet.getSheetByName(list.sheet)) return;
    const sheet = table.spreadsheet.insertSheet(list.sheet, table.spreadsheet.getSheets().length);
    sheet.getRange(1, 1, 1 + list.first.length, list.headers.length).setValues([list.headers].concat(list.first));
  });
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

/** 不帶參數時只回傳歌單，和舊版網站相容。?v=2 多回傳影片和圖片清單，?photo=編號 回傳一張圖片。 */
function doGet(request) {
  const parameter = (request && request.parameter) || {};
  if (parameter.photo) return json_(readPhoto_(String(parameter.photo)));
  const table = openTable_();
  const songs = readSongs_(table);
  if (parameter.v !== '2') return json_(songs);
  const result = { songs: songs };
  Object.keys(LISTS).forEach(function (name) {
    const list = openList_(table.spreadsheet, name);
    if (list) result[name] = list.items;
  });
  return json_(result);
}

function readSongs_(table) {
  return table.rows
    .filter(function (row) { return FIELDS.some(function (field) { return cell_(table, row, field) !== ''; }); })
    .map(function (row) {
      const item = {};
      FIELDS.forEach(function (field) {
        if (table.columns[field] !== undefined) item[field] = cell_(table, row, field);
      });
      return item;
    });
}

function doPost(request) {
  try {
    const body = JSON.parse(request.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
    if (!key || body.key !== key) return json_({ ok: false, code: 'denied', error: '這個後台網址無效。' });

    const actions = { list: function () {}, save: saveEvent_, remove: removeEvent_, undo: undo_, saveList: saveList_, upload: uploadPhoto_ };
    if (!Object.prototype.hasOwnProperty.call(actions, body.action)) throw new Error('不支援的動作。');
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const result = actions[body.action](body);
      SpreadsheetApp.flush();
      return json_(result || snapshot_());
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
    const isOwn = [LOG_SHEET, PHOTO_SHEET].concat(Object.keys(LISTS).map(function (name) { return LISTS[name].sheet; })).indexOf(sheet.getName()) >= 0;
    if (isOwn || /^備份 /.test(sheet.getName()) || !sheet.getLastRow()) continue;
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
  const lists = {};
  Object.keys(LISTS).forEach(function (name) {
    const list = openList_(table.spreadsheet, name);
    if (list) lists[name] = { items: list.items, rev: list.rev };
  });
  return {
    ok: true,
    lists: lists,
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

/* ---------- 影片與圖片清單 ---------- */

function openList_(spreadsheet, name) {
  const config = LISTS[name];
  const sheet = spreadsheet.getSheetByName(config.sheet);
  if (!sheet || !sheet.getLastRow()) return null;
  const values = sheet.getDataRange().getValues();
  const columns = config.headers.map(function (header) {
    return values[0].map(function (value) { return String(value).trim(); }).indexOf(header);
  });
  if (columns.indexOf(-1) >= 0) return null;
  const items = values.slice(1).map(function (row) {
    const item = {};
    config.fields.forEach(function (field, index) { item[field] = listText_(field, row[columns[index]], spreadsheet); });
    return item;
  }).filter(function (item) { return config.fields.some(function (field) { return item[field]; }); });
  return { name: name, config: config, sheet: sheet, columns: columns, height: values.length - 1, items: items, rev: hash_(items) };
}

/** 直接在試算表填的日期和時間會變成日期物件，轉回網站看得懂的文字。 */
function listText_(field, value, spreadsheet) {
  const timeZone = spreadsheet.getSpreadsheetTimeZone();
  if (field === 'date') return dateText_(value, timeZone);
  if (value instanceof Date) return Utilities.formatDate(value, timeZone, field === 'time' ? 'HH:mm' : 'yyyy-MM-dd');
  return String(value).trim();
}

function requireList_(spreadsheet, name) {
  if (!Object.prototype.hasOwnProperty.call(LISTS, name)) throw new Error('不支援的清單。');
  const list = openList_(spreadsheet, name);
  if (!list) throw new Error('找不到「' + LISTS[name].sheet + '」分頁，或第一列的標題被改過。請在 Apps Script 執行 setup。');
  return list;
}

function saveList_(body) {
  const spreadsheet = openTable_().spreadsheet;
  const list = requireList_(spreadsheet, body.name);
  if (list.rev !== body.rev) throw new Error('這份清單的資料剛剛被改過，請重新整理後再修改。');
  if (!Array.isArray(body.items)) throw new Error('清單格式錯誤。');
  if (body.items.length > list.config.limit) throw new Error(list.config.label + '最多 ' + list.config.limit + ' 個。');
  const items = body.items.map(function (source) {
    if (body.name === 'covers') {
      const cover = { title: text_(source.title, 150, '歌名'), link: text_(source.link, 300, '連結') };
      if (!cover.title || !cover.link) throw new Error('每支影片都要有歌名和連結。');
      return cover;
    }
    if (body.name === 'next') {
      const show = {
        date: text_(source.date, 10, '日期'), title: text_(source.title, 100, '活動名稱'), time: text_(source.time, 50, '時間'),
        place: text_(source.place, 100, '地點'), link: text_(source.link, 500, '活動連結')
      };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(show.date) || !show.title) throw new Error('每場預告都要有日期和活動名稱。');
      if (show.link && !/^https?:\/\//i.test(show.link)) throw new Error('活動連結要用 https:// 開頭。');
      return show;
    }
    const photo = { image: text_(source.image, 500, '圖片網址'), note: text_(source.note, 150, '說明') };
    if (photo.image.indexOf(PHOTO_PREFIX) === 0) {
      if (!findPhoto_(spreadsheet, photo.image.slice(PHOTO_PREFIX.length))) throw new Error('有一張圖片沒有上傳完成，請移除後重新加入。');
    } else if (!/^https:\/\//.test(photo.image)) throw new Error('圖片網址要用 https:// 開頭。');
    return photo;
  });
  const log = logSheet_(spreadsheet);
  log.appendRow([new Date(), "'修改" + list.config.label, "'" + JSON.stringify(list.items), '', '']);
  const logRow = log.getLastRow();
  writeList_(list, items);
  log.getRange(logRow, 4, 1, 2).setValues([["'list:" + list.name, "'" + hash_(items)]]);
  if (logRow > LOG_LIMIT) log.deleteRows(1, logRow - LOG_LIMIT);
  if (body.name === 'photos') removeUnusedPhotos_(spreadsheet, items);
}

function writeList_(list, items) {
  const height = Math.max(items.length, list.height);
  if (!height) return;
  if (list.sheet.getMaxRows() < height + 1) list.sheet.insertRowsAfter(list.sheet.getMaxRows(), height + 1 - list.sheet.getMaxRows());
  list.config.fields.forEach(function (field, index) {
    const values = [];
    for (let i = 0; i < height; i += 1) values.push([items[i] && items[i][field] ? "'" + items[i][field] : '']);
    list.sheet.getRange(2, list.columns[index] + 1, height, 1).setValues(values);
  });
}

function uploadPhoto_(body) {
  const type = String(body.type);
  const data = String(body.data || '');
  if (!/^image\/(jpeg|png|webp)$/.test(type) || !/^[A-Za-z0-9+\/]+=*$/.test(data)) throw new Error('只能上傳圖片。');
  if (data.length > PHOTO_MAX_LENGTH) throw new Error('圖片太大了。');
  const spreadsheet = openTable_().spreadsheet;
  let sheet = spreadsheet.getSheetByName(PHOTO_SHEET);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(PHOTO_SHEET, spreadsheet.getSheets().length);
    sheet.hideSheet();
  }
  const id = newKey_().slice(0, 24);
  const row = ["'" + id, new Date(), type];
  // 前面的單引號讓試算表把內容當文字存，不會當成公式或數字。
  for (let i = 0; i < data.length; i += PHOTO_CHUNK) row.push("'" + data.slice(i, i + PHOTO_CHUNK));
  sheet.appendRow(row);
  return { ok: true, image: PHOTO_PREFIX + id };
}

/** 回傳圖片所在的列，找不到時是 0。 */
function findPhoto_(spreadsheet, id) {
  const sheet = spreadsheet.getSheetByName(PHOTO_SHEET);
  const count = sheet ? sheet.getLastRow() : 0;
  if (!count) return 0;
  return sheet.getRange(1, 1, count, 1).getValues().map(function (row) { return String(row[0]); }).indexOf(id) + 1;
}

/** 只提供目前放在網站上的圖片，移除後就讀不到了。 */
function readPhoto_(id) {
  const spreadsheet = openTable_().spreadsheet;
  const list = openList_(spreadsheet, 'photos');
  const isListed = list && list.items.some(function (item) { return item.image === PHOTO_PREFIX + id; });
  const number = isListed ? findPhoto_(spreadsheet, id) : 0;
  if (!number) return { ok: false, error: '找不到圖片。' };
  const sheet = spreadsheet.getSheetByName(PHOTO_SHEET);
  const row = sheet.getRange(number, 1, 1, sheet.getLastColumn()).getValues()[0];
  return { ok: true, type: row[2], data: row.slice(3).join('') };
}

/** 刪掉沒在使用、也不在復原紀錄裡的圖片。一天內上傳的先留著，可能還沒儲存。 */
function removeUnusedPhotos_(spreadsheet, items) {
  const sheet = spreadsheet.getSheetByName(PHOTO_SHEET);
  const count = sheet ? sheet.getLastRow() : 0;
  if (!count) return;
  const log = logSheet_(spreadsheet);
  const used = JSON.stringify(items) + log.getRange(1, 3, log.getLastRow(), 1).getValues().join('');
  const rows = sheet.getRange(1, 1, count, 2).getValues();
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (used.indexOf(String(rows[i][0])) < 0 && Date.now() - new Date(rows[i][1]).getTime() > DAY_MS) sheet.deleteRow(i + 1);
  }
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
  if (String(last.afterId).indexOf('list:') === 0) {
    const list = requireList_(table.spreadsheet, last.afterId.slice(5));
    if (list.rev !== last.afterRev) throw new Error('這份清單的資料剛剛被改過，沒辦法直接復原。請用試算表的版本記錄還原。');
    writeList_(list, JSON.parse(last.before));
    last.sheet.deleteRow(last.number);
    return;
  }
  const current = last.afterId === 'none' ? null : findCurrent_(groupEvents_(table), last.afterId, last.afterRev);
  const rows = JSON.parse(last.before).map(unpack_);
  if (!current && rows.length) {
    const id = eventId_(dateText_(rows[0][table.columns.date], table.timeZone), String(rows[0][table.columns.title]).trim());
    if (groupEvents_(table).some(function (event) { return event.id === id; })) throw new Error('同一場活動已經重新建立，沒辦法復原。');
  }
  writeRows_(table, current, rows);
  last.sheet.deleteRow(last.number);
}
