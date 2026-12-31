// The key after "#" in the address is checked by the Apps Script. It is never sent to this site and must never be written here.
const API_URL = "https://script.google.com/macros/s/AKfycbwkV_d1-Jl0dLzQLX5URCgxXecjHNHTxAR0KtcbuCD8piiOqCXDrZIm-6FeegTivinD/exec";
const TIMEOUT_MS = 45000;
const DRAFT_KEY = "band-admin-draft"; // Unsaved form only. The key in the address is never stored.
const $ = (id) => document.getElementById(id);
const narrowQuery = window.matchMedia("(max-width: 760px)");

let events = [];
let current = null; // The event being edited, or { id: "" } for a new one.
let savedForm = "";
let busy = false;

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").classList.toggle("is-error", isError);
}

async function call(action, data = {}) {
  const key = window.location.hash.slice(1);
  if (!key) throw new Error("請用完整的後台網址開啟這一頁。");
  let result;
  try {
    // A plain text body keeps this a simple request; Apps Script cannot answer a CORS preflight.
    const response = await fetch(API_URL, {
      method: "POST",
      body: JSON.stringify({ ...data, action, key }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    result = await response.json();
  } catch {
    const error = new Error(action === "list"
      ? "連不上歌單。請確認網路，以及 Apps Script 已經更新部署。"
      : "沒有收到回應，不確定有沒有寫進試算表。");
    error.isUncertain = action !== "list";
    throw error;
  }
  if (!result.ok) throw new Error(result.error || "發生錯誤，請再試一次。");
  return result;
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("#app button, #app input, #tabs button, #undo, .list-form button, .list-form input").forEach((el) => { el.disabled = value; });
}

function applySnapshot(result) {
  events = result.events.sort((a, b) => b.date.localeCompare(a.date));
  $("undoBox").hidden = !result.undo;
  $("undoSummary").textContent = result.undo;
  renderList();
  applyLists(result.lists);
}

function renderList() {
  $("eventList").replaceChildren(...events.map((event) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const videos = event.songs.filter(({ video }) => video).length;
    const info = document.createElement("small");
    button.type = "button";
    info.textContent = `${event.date.replaceAll("-", ".")}，${event.songs.length} 首歌${videos ? `，${videos} 支影片` : ""}`;
    button.append(event.title, info);
    if (current?.id === event.id) button.setAttribute("aria-current", "true");
    button.addEventListener("click", () => leaveEditor(() => openEditor(event)));
    item.append(button);
    return item;
  }));
}

function splitSong(text) {
  const [song, ...artist] = text.split(" / ");
  return [song.trim(), artist.join(" / ").trim()];
}

function addSongRow(data = {}) {
  const item = $("songTemplate").content.firstElementChild.cloneNode(true);
  const [song, artist] = splitSong(data.song || "");
  Object.entries({ song, artist, link: data.link || "", video: data.video || "" }).forEach(([name, value]) => {
    item.querySelector(`[name="${name}"]`).value = value;
  });
  if (data.row !== undefined) item.dataset.row = data.row;
  $("songs").append(item);
  return item;
}

function readForm() {
  return {
    date: $("date").value,
    title: $("title").value.trim(),
    songs: Array.from($("songs").children, (item) => {
      const value = (name) => item.querySelector(`[name="${name}"]`).value.trim();
      return {
        row: item.dataset.row === undefined ? null : Number(item.dataset.row),
        song: [value("song"), value("artist")].filter(Boolean).join(" / "),
        link: value("link"),
        video: value("video")
      };
    })
  };
}

function isDirty() {
  return Boolean(current) && JSON.stringify(readForm()) !== savedForm;
}

function writeDraft() {
  try {
    if (isDirty()) window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ id: current.id, rev: current.rev, form: readForm() }));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {}
}

function clearDraft() {
  try { window.localStorage.removeItem(DRAFT_KEY); } catch {}
}

/** Reopens a form that was closed before it was saved. Keeps the old rev, so a newer version is still noticed on save. */
function restoreDraft() {
  let draft = null;
  try { draft = JSON.parse(window.localStorage.getItem(DRAFT_KEY)); } catch {}
  if (!Array.isArray(draft?.form?.songs)) return false;
  const latest = events.find(({ id }) => id === draft.id);
  if (matchesForm(findByForm(draft.form), draft.form)) {
    clearDraft();
    return false;
  }
  openEditor(latest || { id: draft.id, title: draft.form.title });
  current = { ...current, rev: draft.rev, songs: latest?.songs || [] };
  fillForm(draft.form);
  return true;
}

function fillForm({ date, title, songs }) {
  $("date").value = date || "";
  $("title").value = title || "";
  $("songs").replaceChildren();
  songs.forEach((song) => addSongRow({ ...song, row: song.row ?? undefined }));
  updateMoveButtons();
}

const tidy = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

function findByForm(form) {
  return events.find(({ date, title }) => date === form.date && tidy(title) === tidy(form.title));
}

function matchesForm(event, form) {
  return Boolean(event) && event.songs.length === form.songs.length && event.songs.every((song, index) =>
    ["song", "link", "video"].every((name) => tidy(song[name]) === tidy(form.songs[index][name])));
}

function openEditor(event) {
  current = event;
  $("editorHeading").textContent = event.id ? event.title : "新增演出";
  fillForm({ date: event.date, title: event.title, songs: event.songs || [{}] });
  $("remove").hidden = !event.id;
  $("formMessage").textContent = "";
  $("editor").querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  $("editor").hidden = false;
  $("placeholder").hidden = true;
  $("app").classList.add("is-editing");
  savedForm = JSON.stringify(readForm());
  renderList();
  if (narrowQuery.matches) window.scrollTo(0, 0);
  $("editorHeading").focus({ preventScroll: true });
}

function closeEditor() {
  current = null;
  $("editor").hidden = true;
  $("placeholder").hidden = false;
  $("app").classList.remove("is-editing");
  renderList();
}

function ask(text, yes) {
  $("confirmText").textContent = text;
  $("confirmYes").textContent = yes;
  $("confirm").returnValue = "no";
  $("confirm").showModal();
  return new Promise((resolve) => {
    $("confirm").addEventListener("close", () => resolve($("confirm").returnValue === "yes"), { once: true });
  });
}

async function leaveEditor(next) {
  if (isDirty() && !await ask("這場還有沒儲存的修改，要放棄嗎？", "放棄修改")) return;
  clearDraft();
  next();
}

function updateMoveButtons() {
  document.querySelectorAll(".songs").forEach(({ children }) => {
    Array.from(children).forEach((item, index) => {
      const up = item.querySelector('[data-move="-1"]');
      if (!up) return; // Announcements are sorted by date, so they have no move buttons.
      up.disabled = index === 0;
      item.querySelector('[data-move="1"]').disabled = index === children.length - 1;
    });
  });
}

/** Handles the move and remove buttons of one row. Returns false for any other click. */
function editRow(event) {
  const button = event.target.closest("button");
  const item = button?.closest(".song");
  if (!item) return false;
  if (button.dataset.move === "-1") item.previousElementSibling?.before(item);
  else if (button.dataset.move === "1") item.nextElementSibling?.after(item);
  else item.remove();
  updateMoveButtons();
  if (button.dataset.move) (button.disabled ? item.querySelector("[data-move]:not(:disabled)") : button)?.focus();
  return true;
}

function isYouTubeLink(text) {
  try {
    const url = new URL(text);
    const host = url.hostname.replace(/^(www|m|music)\./, "");
    if (!/^https?:$/.test(url.protocol)) return false;
    const path = url.pathname.split("/").filter(Boolean);
    let id = "";
    if (host === "youtu.be") id = path[0];
    else if (host === "youtube.com") id = ["shorts", "live", "embed"].includes(path[0]) ? path[1] : url.searchParams.get("v");
    return /^[\w-]{11}$/.test(id || "");
  } catch { return false; }
}

function validate() {
  const problems = [];
  const check = (input, isValid, message) => {
    if (isValid) input.removeAttribute("aria-invalid");
    else {
      input.setAttribute("aria-invalid", "true");
      problems.push({ input, message });
    }
  };
  check($("date"), $("date").value, "請填日期。");
  check($("title"), $("title").value.trim(), "請填活動名稱。");
  $("songs").querySelectorAll('[name="song"]').forEach((input) => check(input, input.value.trim(), "有一首歌還沒填歌名。"));
  $("songs").querySelectorAll('[name="link"], [name="video"]').forEach((input) => {
    // Links that were already in the spreadsheet may stay as they are.
    const value = input.value.trim();
    const original = current.songs?.[input.closest(".song").dataset.row]?.[input.name];
    check(input, !value || value === original || isYouTubeLink(value), "請貼上單支影片的 YouTube 網址。");
  });
  if (!$("songs").children.length) problems.push({ input: $("addSong"), message: "至少要有一首歌。" });
  $("formMessage").textContent = problems[0]?.message || "";
  problems[0]?.input.focus();
  return !problems.length;
}

function showError(message) {
  setStatus(message, true);
  if (current) $("formMessage").textContent = message;
}

/** Runs one request. When it fails, recover() gets the error and may handle it by returning true. */
async function run(action, data, progress, done, after, recover = async () => false) {
  if (busy) return;
  setStatus(progress);
  setBusy(true);
  let failure = null;
  try {
    const result = await call(action, data);
    setBusy(false);
    applySnapshot(result);
    after();
    setStatus(done);
  } catch (error) {
    failure = error;
  }
  if (!failure) return;
  let handled = false;
  try {
    if (failure.isUncertain || isConflict(failure)) {
      setStatus("正在向試算表確認目前的內容…");
      applySnapshot(await call("list"));
      setBusy(false);
      updateMoveButtons();
      handled = await recover(failure);
    }
  } catch {
    failure = new Error(current
      ? "目前連不上試算表，不確定有沒有寫進去。你填的內容還留在這一頁，連線恢復後再按一次就會重新核對。"
      : "目前連不上試算表，不確定有沒有完成。連線恢復後請重新整理確認。");
  }
  if (handled) return;
  setBusy(false);
  updateMoveButtons();
  showError(failure.message);
}

// Matches the wording in apps-script/Code.gs, so the deployed script does not need an update.
function isConflict({ message }) {
  return /剛剛被改過|已經有同名的活動/.test(message);
}

const SAVED_MESSAGE = "已存進試算表，網站重新整理後就會更新。";

function finishSave(form) {
  clearDraft();
  openEditor(findByForm(form) || { id: "" });
}

function save() {
  const form = readForm();
  return run("save", { ...form, id: current.id, rev: current.rev }, "正在儲存…", SAVED_MESSAGE, () => finishSave(form),
    (error) => recoverSave(error, form));
}

async function recoverSave(error, form) {
  if (matchesForm(findByForm(form), form)) {
    finishSave(form);
    setStatus(SAVED_MESSAGE);
    return true;
  }
  const latest = events.find(({ id }) => id === current.id);
  const isUnchanged = current.id ? latest?.rev === current.rev : !findByForm(form);
  if (isUnchanged) {
    showError("這次沒有存進去，你填的內容還在，請再按一次「儲存」。");
    return true;
  }
  // A new event with a name that is already taken needs another name or date, not an overwrite.
  if (!current.id || (latest?.rev === current.rev)) return false;

  setStatus("這場已經在別處被修改，還沒有儲存。", true);
  const overwrite = await ask(latest
    ? "你編輯的時候，這場已經在別處被修改。要用你現在填的內容蓋過去嗎？選「取消」會保留你填的內容，先不儲存。"
    : "你編輯的時候，這場已經在別處被刪除或改名。要用你現在填的內容重新建立一場嗎？", latest ? "用我的內容" : "重新建立");
  if (!overwrite) {
    showError("還沒有儲存。想看最新的內容，請從演出列表重新點這一場。");
    return true;
  }
  // Row numbers point at the old version, so match the songs again to keep their extra columns.
  const unused = new Map((latest?.songs || []).map((song) => [song.row, tidy(song.song)]));
  const names = readForm().songs.map(({ song }) => tidy(song));
  Array.from($("songs").children).forEach((item, index) => {
    const row = Array.from(unused.keys()).find((key) => unused.get(key) === names[index]);
    if (row === undefined) delete item.dataset.row;
    else {
      item.dataset.row = row;
      unused.delete(row);
    }
  });
  current = latest || { id: "" };
  await save();
  return true;
}

async function recoverRemove(removed) {
  const latest = events.find(({ id }) => id === removed.id);
  clearDraft();
  if (!latest) {
    closeEditor();
    setStatus("已刪除。");
    return true;
  }
  openEditor(latest);
  showError(latest.rev === removed.rev
    ? "這次沒有刪除成功，請再試一次。"
    : "這場剛剛在別處被修改，所以還沒刪除。已載入最新內容，請看過再決定。");
  return true;
}

/** The script undoes whatever came last, so check first that it is still the change shown on this page. */
async function undoLast() {
  if (busy) return;
  const getShown = () => JSON.stringify([$("undoSummary").textContent, events, Object.values(lists).map(({ latest }) => latest)]);
  const shown = getShown();
  setStatus("正在確認上一次修改…");
  setBusy(true);
  try {
    const result = await call("list");
    setBusy(false);
    applySnapshot(result);
  } catch (error) {
    setBusy(false);
    setStatus(error.message, true);
    return;
  }
  closeEditor();
  if (getShown() !== shown) {
    setStatus("試算表剛剛在別處被修改，所以還沒復原。列表已更新，請確認「上一次修改」是你要復原的那一筆。", true);
    return;
  }
  await run("undo", {}, "正在復原…", "已復原上一次修改。", closeEditor, async (error) => {
    if (!error.isUncertain) return false;
    const isUndone = getShown() !== shown;
    setStatus(isUndone ? "已復原上一次修改。" : "這次沒有復原成功，請再試一次。", !isUndone);
    return true;
  });
}

$("editor").addEventListener("submit", (submitEvent) => {
  submitEvent.preventDefault();
  if (busy || !validate()) return;
  save();
});

$("editor").addEventListener("input", (event) => {
  event.target.removeAttribute("aria-invalid");
  $("formMessage").textContent = "";
  writeDraft();
});

$("remove").addEventListener("click", async () => {
  if (!await ask(`要刪除「${current.title}」和它的 ${current.songs.length} 首歌嗎？刪除後可以按「復原這次修改」救回來。`, "刪除")) return;
  const removed = current;
  run("remove", { id: removed.id, rev: removed.rev }, "正在刪除…", "已刪除。", () => {
    clearDraft();
    closeEditor();
  }, () => recoverRemove(removed));
});

$("undo").addEventListener("click", () => leaveEditor(undoLast));
$("addEvent").addEventListener("click", () => leaveEditor(() => openEditor({ id: "" })));
$("back").addEventListener("click", () => leaveEditor(closeEditor));
$("addSong").addEventListener("click", () => {
  addSongRow().querySelector('[name="song"]').focus();
  updateMoveButtons();
});
$("songs").addEventListener("click", (event) => {
  if (!editRow(event)) return;
  if (!event.target.closest("[data-move]")) $("addSong").focus();
  writeDraft();
});

/* ---------- Homepage lists: cover videos and the pictures next to "關於忘憂" ---------- */

const PHOTO_EDGE = 1280;
const PHOTO_LENGTH = 400000; // Characters of base64, about 300 KB.
const PHOTO_LIMIT = 12;
const lists = Object.fromEntries(["next", "covers", "photos"].map((name) => [name, { name, form: $(`${name}Form`), rev: "", saved: "[]", latest: null }]));
const listItemsEl = ({ form }) => form.querySelector(".songs");
const listMessage = ({ form }, text) => { form.querySelector(".form-message").textContent = text; };

function readList(list) {
  // Same field order as LISTS in apps-script/Code.gs, because the two are compared as text.
  const fields = { next: ["date", "title", "time", "place", "link"], covers: ["title", "link"], photos: ["note"] }[list.name];
  return Array.from(listItemsEl(list).children, (item) => ({
    ...(list.name === "photos" ? { image: item.dataset.image } : {}),
    ...Object.fromEntries(fields.map((name) => [name, tidy(item.querySelector(`[name="${name}"]`).value)]))
  }));
}

const isListDirty = (list) => JSON.stringify(readList(list)) !== list.saved;

function addListItem(list, data = {}, atTop = false) {
  const item = $(`${list.name}Template`).content.firstElementChild.cloneNode(true);
  item.querySelectorAll("input").forEach((input) => { input.value = data[input.name] || ""; });
  if (list.name === "photos") {
    item.dataset.image = data.image;
    showPhoto(item.querySelector("img"), data.image);
  }
  listItemsEl(list)[atTop ? "prepend" : "append"](item);
  return item;
}

async function showPhoto(image, value) {
  const id = /^上傳:(.+)$/.exec(value)?.[1];
  if (!id) {
    image.src = value;
    return;
  }
  try {
    const result = await (await fetch(`${API_URL}?photo=${encodeURIComponent(id)}`)).json();
    if (result.ok) image.src = `data:${result.type};base64,${result.data}`;
  } catch {}
}

function fillList(list) {
  listItemsEl(list).replaceChildren();
  list.latest.items.forEach((item) => addListItem(list, item));
  list.rev = list.latest.rev;
  list.saved = JSON.stringify(readList(list));
  listMessage(list, "");
  updateMoveButtons();
}

/** Takes the newest lists from the spreadsheet, without touching a list that is being edited. */
function applyLists(latest) {
  Object.values(lists).forEach((list) => {
    list.latest = latest?.[list.name] || null;
    if (list.latest && list.latest.rev !== list.rev && !isListDirty(list)) fillList(list);
  });
}

function showView(view) {
  $("tabs").querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === view)));
  $("app").hidden = view !== "shows";
  Object.values(lists).forEach((list) => {
    list.form.hidden = view !== list.name;
    const isReady = Boolean(list.latest);
    list.form.querySelectorAll("[data-add], .file, .actions button").forEach((el) => { el.hidden = !isReady; });
    if (view === list.name && !isReady) listMessage(list, "這個功能要先更新 Apps Script：換上新版程式碼、執行 setup，再把部署更新成新版本。");
  });
}

function validateList(list) {
  let problem = null;
  if (list.name === "next") {
    list.form.querySelectorAll(".songs input").forEach((input) => {
      const value = input.value.trim();
      const isValid = input.name === "link" ? !value || /^https?:\/\/\S+$/i.test(value) : value || !input.required;
      if (isValid) return input.removeAttribute("aria-invalid");
      input.setAttribute("aria-invalid", "true");
      problem ||= { input, text: { date: "請填日期。", title: "請填活動名稱。", link: "活動連結要用 https:// 開頭。" }[input.name] };
    });
  }
  if (list.name === "covers") {
    list.form.querySelectorAll(".songs input").forEach((input) => {
      const isValid = input.name === "link" ? isYouTubeLink(input.value.trim()) : input.value.trim();
      if (isValid) return input.removeAttribute("aria-invalid");
      input.setAttribute("aria-invalid", "true");
      problem ||= { input, text: input.name === "link" ? "請貼上單支影片的 YouTube 網址。" : "有一支影片還沒填歌名。" };
    });
  }
  listMessage(list, problem?.text || "");
  problem?.input.focus();
  return !problem;
}

async function saveList(list) {
  if (busy) return;
  const showListError = (text) => { setStatus(text, true); listMessage(list, text); };
  listMessage(list, "");
  setBusy(true);
  let error = null;
  try {
    // Send new pictures first. One that was already sent keeps its number, so trying again does not send it twice.
    const pending = Array.from(listItemsEl(list).children).filter((item) => item.dataset.image?.startsWith("data:"));
    for (const [index, item] of pending.entries()) {
      setStatus(`正在上傳圖片（${index + 1} / ${pending.length}）…`);
      const [, type, data] = /^data:([^;]+);base64,(.+)$/.exec(item.dataset.image);
      item.dataset.image = (await call("upload", { type, data })).image;
    }
    setStatus("正在儲存…");
    const result = await call("saveList", { name: list.name, rev: list.rev, items: readList(list) });
    finishList(list, result);
  } catch (failure) {
    error = failure;
  }
  if (error && (error.isUncertain || isConflict(error))) {
    try {
      setStatus("正在向試算表確認目前的內容…");
      const result = await call("list");
      const latest = result.lists?.[list.name];
      if (latest && JSON.stringify(latest.items) === JSON.stringify(readList(list))) {
        finishList(list, result);
        error = null;
      } else {
        setBusy(false);
        applySnapshot(result);
        if (latest && latest.rev !== list.rev) {
          if (await ask("你編輯的時候，這份清單已經在別處被修改。要用你現在填的內容蓋過去嗎？", "用我的內容")) {
            list.rev = latest.rev;
            return saveList(list);
          }
          error = new Error("還沒有儲存，你填的內容還在。想看最新的內容，請重新整理這一頁。");
        } else error = new Error("這次沒有存進去，你填的內容還在，請再按一次「儲存」。");
      }
    } catch {
      error = new Error("目前連不上試算表，不確定有沒有寫進去。你填的內容還留在這一頁，連線恢復後再按一次就會重新核對。");
    }
  }
  setBusy(false);
  updateMoveButtons();
  if (error) showListError(error.message);
}

function finishList(list, result) {
  list.saved = JSON.stringify(readList(list));
  // The rows on screen already match, so only the version needs updating.
  if (JSON.stringify(result.lists[list.name].items) === list.saved) list.rev = result.lists[list.name].rev;
  applySnapshot(result);
  setStatus(SAVED_MESSAGE);
}

/** Shrinks a picture in the browser, which also removes the location stored in phone photos. */
async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (let quality = 0.85; quality > 0.3; quality -= 0.1) {
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= PHOTO_LENGTH) return data;
  }
  throw new Error("Too large");
}

Object.values(lists).forEach((list) => {
  list.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!busy && validateList(list)) saveList(list);
  });
  list.form.addEventListener("input", (event) => {
    event.target.removeAttribute("aria-invalid");
    listMessage(list, "");
  });
  listItemsEl(list).addEventListener("click", editRow);
});

[lists.next, lists.covers].forEach((list) => list.form.querySelector("[data-add]").addEventListener("click", () => {
  addListItem(list, {}, true).querySelector("input").focus();
  updateMoveButtons();
}));

$("photoFiles").addEventListener("change", async (event) => {
  const files = Array.from(event.target.files);
  const list = lists.photos;
  const failed = [];
  let skipped = 0;
  for (const file of files) {
    if (listItemsEl(list).children.length >= PHOTO_LIMIT) {
      skipped += 1;
      continue;
    }
    try { addListItem(list, { image: await shrinkPhoto(file) }); } catch { failed.push(file.name); }
  }
  event.target.value = "";
  updateMoveButtons();
  listMessage(list, [
    failed.length ? `這些檔案打不開，請換成 JPG 或 PNG：${failed.join("、")}。` : "",
    skipped ? `最多 ${PHOTO_LIMIT} 張，有 ${skipped} 張沒有加入。` : ""
  ].join(""));
  if (!failed.length && !skipped && files.length) setStatus("圖片已加入，按「儲存」後才會放上網站。");
});

$("tabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) showView(button.dataset.view);
});

window.addEventListener("beforeunload", (event) => { if (isDirty() || Object.values(lists).some(isListDirty)) event.preventDefault(); });
window.addEventListener("hashchange", () => window.location.reload());

call("list").then((result) => {
  applySnapshot(result);
  $("tabs").hidden = false;
  showView("shows");
  if (result.hasVideo && restoreDraft()) {
    setStatus("上次有還沒儲存的修改，已經幫你放回來。確認後請按「儲存」，不要的話按「返回演出列表」。");
    return;
  }
  setStatus(result.hasVideo ? "修改會直接寫進試算表。" : "試算表還沒有「演出影片」欄，請先在 Apps Script 執行 setup。", !result.hasVideo);
}).catch((error) => setStatus(error.message, true));
