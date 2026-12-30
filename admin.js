// The key after "#" in the address is checked by the Apps Script. It is never sent to this site and must never be written here.
const API_URL = "https://script.google.com/macros/s/AKfycbwkV_d1-Jl0dLzQLX5URCgxXecjHNHTxAR0KtcbuCD8piiOqCXDrZIm-6FeegTivinD/exec";
const TIMEOUT_MS = 45000;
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
    throw new Error(action === "list"
      ? "連不上歌單。請確認網路，以及 Apps Script 已經更新部署。"
      : "沒有收到回應，不確定有沒有存進去。請重新整理確認後再修改。");
  }
  if (!result.ok) throw new Error(result.error || "發生錯誤，請再試一次。");
  return result;
}

function setBusy(value) {
  busy = value;
  document.querySelectorAll("#app button, #app input").forEach((el) => { el.disabled = value; });
}

function applySnapshot(result) {
  events = result.events.sort((a, b) => b.date.localeCompare(a.date));
  $("undoBox").hidden = !result.undo;
  $("undoSummary").textContent = result.undo;
  renderList();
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

function openEditor(event) {
  current = event;
  $("editorHeading").textContent = event.id ? event.title : "新增演出";
  $("date").value = event.date || "";
  $("title").value = event.title || "";
  $("songs").replaceChildren();
  (event.songs || [{}]).forEach(addSongRow);
  $("remove").hidden = !event.id;
  $("formMessage").textContent = "";
  $("editor").querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  $("editor").hidden = false;
  $("placeholder").hidden = true;
  $("app").classList.add("is-editing");
  savedForm = JSON.stringify(readForm());
  updateMoveButtons();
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
  next();
}

function updateMoveButtons() {
  const items = Array.from($("songs").children);
  items.forEach((item, index) => {
    item.querySelector('[data-move="-1"]').disabled = index === 0;
    item.querySelector('[data-move="1"]').disabled = index === items.length - 1;
  });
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

async function run(action, data, progress, done, after) {
  if (busy) return;
  setStatus(progress);
  setBusy(true);
  try {
    const result = await call(action, data);
    setBusy(false);
    applySnapshot(result);
    after();
    setStatus(done);
  } catch (error) {
    setBusy(false);
    updateMoveButtons();
    setStatus(error.message, true);
    if (current) $("formMessage").textContent = error.message;
  }
}

$("editor").addEventListener("submit", (submitEvent) => {
  submitEvent.preventDefault();
  if (busy || !validate()) return;
  const form = readForm();
  run("save", { ...form, id: current.id, rev: current.rev }, "正在儲存…", "已存進試算表，網站重新整理後就會更新。", () => {
    openEditor(events.find(({ date, title }) => date === form.date && title === form.title.replace(/\s+/g, " ")) || { id: "" });
  });
});

$("editor").addEventListener("input", (event) => {
  event.target.removeAttribute("aria-invalid");
  $("formMessage").textContent = "";
});

$("remove").addEventListener("click", async () => {
  if (!await ask(`要刪除「${current.title}」和它的 ${current.songs.length} 首歌嗎？刪除後可以按「復原這次修改」救回來。`, "刪除")) return;
  run("remove", { id: current.id, rev: current.rev }, "正在刪除…", "已刪除。", closeEditor);
});

$("undo").addEventListener("click", () => leaveEditor(() => run("undo", {}, "正在復原…", "已復原上一次修改。", closeEditor)));
$("addEvent").addEventListener("click", () => leaveEditor(() => openEditor({ id: "" })));
$("back").addEventListener("click", () => leaveEditor(closeEditor));
$("addSong").addEventListener("click", () => {
  addSongRow().querySelector('[name="song"]').focus();
  updateMoveButtons();
});
$("songs").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  const item = button?.closest(".song");
  if (!item) return;
  if (button.dataset.move === "-1") item.previousElementSibling?.before(item);
  else if (button.dataset.move === "1") item.nextElementSibling?.after(item);
  else {
    item.remove();
    $("addSong").focus();
  }
  updateMoveButtons();
  if (button.dataset.move) (button.disabled ? item.querySelector("[data-move]:not(:disabled)") : button)?.focus();
});
window.addEventListener("beforeunload", (event) => { if (isDirty()) event.preventDefault(); });
window.addEventListener("hashchange", () => window.location.reload());

call("list").then((result) => {
  applySnapshot(result);
  $("app").hidden = false;
  setStatus(result.hasVideo ? "修改會直接寫進試算表。" : "試算表還沒有「演出影片」欄，請先在 Apps Script 執行 setup。", !result.hasVideo);
}).catch((error) => setStatus(error.message, true));
