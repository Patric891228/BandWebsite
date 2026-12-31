const eventPage = document.getElementById("eventPage");
const songPage = document.getElementById("songPage");
const eventListEl = document.getElementById("eventList");
const songListEl = document.getElementById("songList");
const subtitleEl = document.getElementById("subtitle");
const loadingEl = document.getElementById("loading");
const loadingCanvas = document.getElementById("loadingAnimation");
const loadingMessageEl = document.getElementById("loadingMessage");
const backButton = document.getElementById("backButton");
const retryButton = document.getElementById("retryButton");
const eventSearchEl = document.getElementById("eventSearch");
const eventSortEl = document.getElementById("eventSort");
const eventToolsEl = document.getElementById("eventTools");
const eventCountEl = document.getElementById("eventCount");
const eventEmptyEl = document.getElementById("eventEmpty");
const globalSongResultsEl = document.getElementById("globalSongResults");
const globalSongHeadingEl = document.getElementById("globalSongHeading");
const globalSongListEl = document.getElementById("globalSongList");
const eventDetailsEl = document.getElementById("eventDetails");
const songSearchEl = document.getElementById("songSearch");
const songCountEl = document.getElementById("songCount");
const songEmptyEl = document.getElementById("songEmpty");
const homeIntroEl = document.getElementById("homeIntro");
const bandStatsEl = document.getElementById("bandStats");
const liveScreenEl = document.getElementById("liveScreen");
const livePosterEl = document.getElementById("livePoster");
const tracksEl = document.querySelector(".tracks");
const liveEventsEl = document.getElementById("liveEvents");
const liveEventTitleEl = document.getElementById("liveEventTitle");
const liveEventDateEl = document.getElementById("liveEventDate");
const liveNoteEl = document.getElementById("liveNote");
const liveTitleEl = document.getElementById("liveTitle");
const searchSectionEl = document.querySelector(".search-section");
const coversHeadingEl = document.getElementById("coversHeading");
const coversEl = document.getElementById("covers");
const photoStripEl = document.getElementById("photoStrip");
const photoCaptionEl = document.getElementById("photoCaption");
const photoNavEl = document.getElementById("photoNav");
const photoCountEl = document.getElementById("photoCount");
const nextShowEl = document.getElementById("next");
const nextListEl = document.getElementById("nextList");
const themeToggleEl = document.getElementById("themeToggle");
const themeIconEl = document.getElementById("themeIcon");

const defaultSubtitle = "";
const dataUrl = "https://script.google.com/macros/s/AKfycbwkV_d1-Jl0dLzQLX5URCgxXecjHNHTxAR0KtcbuCD8piiOqCXDrZIm-6FeegTivinD/exec";
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const LOAD_TIMEOUT_MS = 20000;
const LIVE_EVENT_LIMIT = 5;
const NEXT_SHOW_LIMIT = 3;

function applyTheme(theme, persist = false) {
  const isDark = theme === "dark";
  document.body.dataset.theme = isDark ? "dark" : "light";
  themeToggleEl.setAttribute("aria-pressed", String(isDark));
  themeToggleEl.setAttribute("aria-label", isDark ? "切換至淺色模式" : "切換至深色模式");
  themeToggleEl.title = isDark ? "切換至淺色模式" : "切換至深色模式";
  themeIconEl.textContent = isDark ? "☀" : "☾";
  if (persist) {
    try { window.localStorage.setItem("band-website-theme", isDark ? "dark" : "light"); } catch {}
  }
}

let savedTheme = null;
try { savedTheme = window.localStorage.getItem("band-website-theme"); } catch {}
applyTheme(savedTheme || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

/** The new colours spread out from the button as a growing circle. */
let themeTransition = null;
function switchTheme() {
  const update = () => applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark", true);
  if (!document.startViewTransition || reducedMotionQuery.matches) return update();

  const { left, top, width, height } = themeToggleEl.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const root = document.documentElement;
  root.style.setProperty("--theme-x", `${x}px`);
  root.style.setProperty("--theme-y", `${y}px`);
  root.style.setProperty("--theme-radius", `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`);
  root.classList.add("is-changing-theme");
  const transition = document.startViewTransition(update);
  themeTransition = transition;
  // A quick second press cuts the first one short; that is expected, not an error.
  transition.ready.catch(() => {});
  transition.finished.finally(() => { if (themeTransition === transition) root.classList.remove("is-changing-theme"); });
}
themeToggleEl.addEventListener("click", switchTheme);

// The band introduction belongs to the list view only. Hide it at once for links to a single event.
function setEventView(isEvent) {
  document.body.classList.toggle("is-event-view", isEvent);
  if (isEvent) resetLivePlayer();
}

// The band's pick, written in index.html. It opens first whenever its event is shown.
const pickedVideoId = livePosterEl.dataset.videoId;
let featuredVideo = { id: pickedVideoId, title: liveTitleEl.textContent };

function markCurrentVideo(id, title) {
  liveTitleEl.textContent = title;
  homeIntroEl.querySelectorAll(".track, .cover").forEach((link) => {
    if (link.dataset.videoId === id) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  });
  const track = tracksEl.querySelector("[aria-current]");
  tracksEl.classList.toggle("has-current", Boolean(track));
  if (track) tracksEl.style.setProperty("--marker-y", `${track.parentElement.offsetTop}px`);
}

function playLiveVideo(id, title) {
  const frame = document.createElement("iframe");
  frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0`;
  frame.title = `忘憂 演出影片：${title}`;
  frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  frame.allowFullscreen = true;
  frame.classList.add("is-loading");
  frame.addEventListener("load", () => frame.classList.remove("is-loading"), { once: true });
  liveScreenEl.replaceChildren(frame);
  markCurrentVideo(id, title);
  frame.focus({ preventScroll: true });
}

function resetLivePlayer() {
  if (liveScreenEl.contains(livePosterEl)) return;
  liveScreenEl.replaceChildren(livePosterEl);
  markCurrentVideo(featuredVideo.id, featuredVideo.title);
}

function getLiveEvents() {
  return Array.from(eventMap.values(), (event) => ({
    ...event,
    videos: event.songs.flatMap((song) => {
      const video = parseYouTubeLink(song.video);
      return video ? [{ id: video.id, title: splitSongTitle(song.song)[0] }] : [];
    })
  })).filter(({ videos }) => videos.length)
    .sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0))
    .slice(0, LIVE_EVENT_LIMIT);
}

function formatShortDate(date) {
  return date ? `${date.getFullYear()}.${date.getMonth() + 1}.${date.getDate()}` : "";
}

function setPoster({ id, title }) {
  featuredVideo = { id, title };
  livePosterEl.dataset.videoId = id;
  livePosterEl.href = `https://www.youtube.com/watch?v=${id}`;
  livePosterEl.setAttribute("aria-label", `播放現場影片：${title}`);
  const image = livePosterEl.querySelector("img");
  if (id === pickedVideoId) {
    image.onload = image.onerror = null;
    image.src = "images/live-poster.jpg";
    return;
  }
  setYouTubeImage(image, id);
}

/** Shows the video's own YouTube cover. Older videos lack the large sizes, and YouTube answers those with a tiny grey picture. */
function setYouTubeImage(image, id) {
  const sizes = ["maxresdefault", "sddefault", "hqdefault"];
  const tryNext = () => { image.src = `https://img.youtube.com/vi/${id}/${sizes.shift()}.jpg`; };
  image.onload = image.onerror = () => {
    if (image.naturalWidth <= 120 && sizes.length) tryNext();
    else image.onload = image.onerror = null;
  };
  tryNext();
}

/** Until the spreadsheet has the list, the covers written in index.html stay. */
function renderCovers(covers) {
  if (!Array.isArray(covers)) return;
  const videos = covers.flatMap(({ title, link }) => {
    const video = parseYouTubeLink(link);
    return video ? [{ id: video.id, title: String(title || "").trim() || "翻唱影片" }] : [];
  });
  coversHeadingEl.hidden = coversEl.hidden = !videos.length;
  const playing = coversEl.querySelector("[aria-current]")?.dataset.videoId;
  coversEl.replaceChildren(...videos.map(({ id, title }) => {
    const item = document.createElement("li");
    item.innerHTML = `<a class="cover" href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer" data-video-id="${id}"><span class="cover-frame"><img width="640" height="360" loading="lazy" alt="" /></span><span class="video-title" lang="ja">${escapeHtml(title)}</span></a>`;
    if (id === playing) item.firstElementChild.setAttribute("aria-current", "true");
    setYouTubeImage(item.querySelector("img"), id);
    return item;
  }));
}

const UPLOADED_PHOTO = /^上傳:([\w-]+)$/;

/** Uploaded pictures come from the Apps Script. They never change, so keep them in the browser cache. */
async function loadUploadedPhoto(id) {
  const url = `${dataUrl}?photo=${encodeURIComponent(id)}`;
  const cache = await window.caches?.open("band-photos").catch(() => null);
  let response = await cache?.match(url);
  if (!response) {
    const result = await (await fetch(url)).json();
    if (!result.ok || !/^image\/(jpeg|png|webp)$/.test(result.type)) throw new Error("No such photo");
    const bytes = Uint8Array.from(window.atob(result.data), (char) => char.charCodeAt(0));
    response = new Response(bytes, { headers: { "Content-Type": result.type } });
    await cache?.put(url, response.clone()).catch(() => {});
  }
  return URL.createObjectURL(await response.blob());
}

function getPhotoIndex() {
  return Math.round(photoStripEl.scrollLeft / (photoStripEl.clientWidth || 1));
}

const photoLoaders = new WeakMap();

/** Notes such as "20260314-活動名稱-合照" are split up; anything else is shown as it was written. */
function formatCaption(note) {
  const [, year, month, day, title, kind] = /^(\d{4})(\d{2})(\d{2})\s*-\s*(.+?)(?:\s*-\s*([^-]{1,8}))?$/.exec(note) || [];
  if (!year) return escapeHtml(note);
  return `<span>${year}.${Number(month)}.${Number(day)}</span> ${escapeHtml(title)}${kind ? ` <span>${escapeHtml(kind)}</span>` : ""}`;
}

function updatePhotoNav() {
  const count = photoStripEl.children.length;
  const index = Math.min(getPhotoIndex(), count - 1);
  photoNavEl.hidden = count < 2;
  if (count > 1) photoStripEl.tabIndex = 0;
  else photoStripEl.removeAttribute("tabindex");
  // The picture on screen and the next one are fetched; the rest wait until the visitor gets there.
  Array.from(photoStripEl.children).slice(0, index + 2).forEach((item) => photoLoaders.get(item)?.());
  const { caption } = photoStripEl.children[index].dataset;
  if (caption !== undefined && photoCaptionEl.dataset.caption !== caption) {
    photoCaptionEl.dataset.caption = caption;
    photoCaptionEl.innerHTML = formatCaption(caption);
  }
  const text = `${index + 1} / ${count}`;
  if (photoCountEl.textContent !== text) photoCountEl.textContent = text;
  photoNavEl.querySelector('[data-step="-1"]').disabled = index <= 0;
  photoNavEl.querySelector('[data-step="1"]').disabled = index >= count - 1;
}

/** Until the first picture of the spreadsheet is ready, the one written in index.html stays. */
async function renderPhotos(photos) {
  const list = (Array.isArray(photos) ? photos : []).filter(({ image }) => UPLOADED_PHOTO.test(image) || /^https:\/\//.test(image));
  const items = list.map(({ image, note }, index) => {
    const item = document.createElement("li");
    const picture = document.createElement("img");
    picture.className = "hero-photo";
    picture.alt = note || `忘憂的照片 ${index + 1}`;
    item.dataset.caption = note || "";
    item.append(picture);
    let loading = null;
    const load = () => loading ||= new Promise((resolve) => {
      const drop = () => {
        // Keep the last picture, so the top of the page is never empty.
        if (item.isConnected && photoStripEl.children.length > 1) {
          item.remove();
          updatePhotoNav();
        }
        resolve(false);
      };
      picture.addEventListener("load", () => {
        // In tall photos people stand in the lower half, so crop more from the top.
        picture.classList.toggle("is-tall", picture.naturalWidth / picture.naturalHeight < 1.6);
        resolve(true);
      }, { once: true });
      picture.addEventListener("error", drop, { once: true });
      const uploaded = UPLOADED_PHOTO.exec(image);
      if (uploaded) loadUploadedPhoto(uploaded[1]).then((src) => { picture.src = src; }, drop);
      else picture.src = image;
    });
    photoLoaders.set(item, load);
    return item;
  });
  while (items.length && !await photoLoaders.get(items[0])()) items.shift();
  if (!items.length) return;
  photoStripEl.replaceChildren(...items);
  photoStripEl.scrollLeft = 0;
  updatePhotoNav();
}

photoNavEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-step]");
  if (!button) return;
  photoStripEl.scrollTo({
    left: (getPhotoIndex() + Number(button.dataset.step)) * photoStripEl.clientWidth,
    behavior: reducedMotionQuery.matches ? "instant" : "smooth"
  });
});
photoStripEl.addEventListener("scroll", updatePhotoNav, { passive: true });

function showLiveEvent(event) {
  const picked = event.videos.find(({ id }) => id === pickedVideoId);
  liveEventTitleEl.textContent = event.title;
  liveEventDateEl.textContent = [formatShortDate(event.date), "現場"].filter(Boolean).join(" ");
  liveNoteEl.hidden = !picked;
  tracksEl.innerHTML = event.videos.map(({ id, title }) => `<li><a class="track" href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer" data-video-id="${id}"><svg aria-hidden="true" viewBox="0 0 12 14"><path d="M1.5 1.2v11.6L11 7z" /></svg><span class="video-title" lang="ja">${escapeHtml(title)}</span></a></li>`).join("");
  liveEventsEl.querySelectorAll("button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.key === event.key));
  });
  setPoster(picked || event.videos[0]);
}

function selectLiveEvent(event) {
  showLiveEvent(event);
  liveScreenEl.replaceChildren(livePosterEl);
  markCurrentVideo(featuredVideo.id, featuredVideo.title);
}

function renderLiveEvents() {
  // Until the spreadsheet has the video column, the videos written in index.html stay.
  if (!allData.some((row) => "video" in row)) return;
  const events = getLiveEvents();
  document.querySelector(".live-layout").hidden = !events.length;
  liveEventsEl.hidden = events.length < 2;
  if (!events.length) return;
  liveEventsEl.replaceChildren(...events.map((event) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.key = event.key;
    button.innerHTML = `<span>${formatShortDate(event.date)}</span>${escapeHtml(event.title)}`;
    button.addEventListener("click", () => {
      selectLiveEvent(event);
      button.scrollIntoView({ behavior: reducedMotionQuery.matches ? "instant" : "smooth", block: "nearest", inline: "nearest" });
    });
    return button;
  }));
  // Someone may already be watching by the time the data arrives. Leave their video alone.
  const isPlaying = !liveScreenEl.contains(livePosterEl);
  const playing = homeIntroEl.querySelector("[aria-current]")?.dataset.videoId;
  const playingTitle = liveTitleEl.textContent;
  if (!isPlaying) return selectLiveEvent(events[0]);
  showLiveEvent(events.find(({ videos }) => videos.some(({ id }) => id === playing)) || events[0]);
  markCurrentVideo(playing, playingTitle);
}

homeIntroEl.addEventListener("click", (event) => {
  const link = event.target.closest("[data-video-id]");
  // Keep normal link behaviour for new-tab clicks, and when opened as a local file, where YouTube refuses to embed.
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || !window.location.protocol.startsWith("http")) return;
  event.preventDefault();
  playLiveVideo(link.dataset.videoId, link === livePosterEl ? featuredVideo.title : link.querySelector(".video-title").textContent);
  if (link !== livePosterEl) {
    liveScreenEl.scrollIntoView({ behavior: reducedMotionQuery.matches ? "instant" : "smooth", block: "nearest" });
  }
});

setEventView(new URLSearchParams(window.location.search).has("event"));

let allData = [];
let eventMap = new Map();
// Tracked separately from the "hidden" class, which changes a frame later, inside the view transition.
let isEventOpen = false;
let openEventKey = "";
let eventListScrollY = 0;
let currentSongs = [];
let requestController = null;
let loadingFrame = 0;
let loadingStart = 0;

// Motion Prompt #134 · MIT License (c) 2026 Shohei Ohtaki · https://showheyohtaki.github.io/motion-prompt/#134
// Repeater: keep the reference geometry, 4.7 s cycle, timing and easing; adapt only palette/background and omit the counter.
const REPEATER_CYCLE = 4.7;
const REPEATER_PALETTE = ["#7c9ebb", "#9bb4ca", "#bacbd9", "#d4e0e9"];
const REPEATER_WHITE = "#ffffff";
const repeaterCanvasContext = loadingCanvas.getContext("2d");

function drawRepeater(time) {
  const u = (time % REPEATER_CYCLE + REPEATER_CYCLE) % REPEATER_CYCLE;
  const ctx = repeaterCanvasContext;
  const w = loadingCanvas.width;
  const h = loadingCanvas.height;
  ctx.clearRect(0, 0, w, h);
  const N = 12, X = w / 2, Y = h / 2, R = 58, spin = 2 * Math.PI * u / REPEATER_CYCLE;
  const progress = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const easeInOutQuad = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
  const count = 1 + (N - 1) * (easeInOutQuad(progress(u, 0.35, 1.7)) - easeInOutQuad(progress(u, 3.6, 4.45)));
  const palette = document.body.dataset.theme === "dark"
    ? ["#274690", "#576CA8", "#F5F3F5", "#1B264F"]
    : REPEATER_PALETTE;

  for (let i = N - 1; i >= 0; i--) {
    const visibility = i === 0 ? 1 : Math.max(0, Math.min(1, count - i));
    if (visibility <= 0) continue;
    const angle = spin + (i === 0 ? 0 : (i - 1 + easeOutCubic(visibility)) * 2 * Math.PI / N);
    const pulse = (1 + 0.22 * Math.sin(2 * Math.PI * 2 * u / REPEATER_CYCLE - i * 0.55)) * (0.55 + 0.45 * visibility);
    ctx.save();
    ctx.translate(X + Math.cos(angle) * R, Y + Math.sin(angle) * R);
    ctx.rotate(angle + Math.PI / 2);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = palette[i % palette.length];
    ctx.beginPath();
    ctx.roundRect(-12, -30, 24, 60, 12);
    ctx.fill();
    if (i === 0) {
      ctx.strokeStyle = REPEATER_WHITE;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function animateLoading(time) {
  if (loadingEl.hidden || !loadingCanvas.isConnected) {
    loadingFrame = 0;
    return;
  }
  if (!loadingStart) loadingStart = time;
  drawRepeater((time - loadingStart) / 1000);
  loadingFrame = window.requestAnimationFrame(animateLoading);
}

function startLoadingAnimation() {
  if (loadingFrame) return;
  loadingStart = 0;
  loadingFrame = window.requestAnimationFrame(animateLoading);
}

function stopLoadingAnimation() {
  if (loadingFrame) window.cancelAnimationFrame(loadingFrame);
  loadingFrame = 0;
  loadingStart = 0;
  repeaterCanvasContext.clearRect(0, 0, loadingCanvas.width, loadingCanvas.height);
}

// The page manages scroll itself because both views share one document.
if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";

loadData();

async function loadData() {
  if (requestController) requestController.abort();
  const controller = new AbortController();
  requestController = controller;
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LOAD_TIMEOUT_MS);
  loadingEl.hidden = false;
  loadingMessageEl.hidden = true;
  loadingMessageEl.textContent = "";
  startLoadingAnimation();
  retryButton.hidden = true;
  eventEmptyEl.hidden = true;

  try {
    const response = await fetch(`${dataUrl}?v=2`, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    // An Apps Script that has not been updated yet answers with the songs only.
    const { songs: data, covers, photos, next } = Array.isArray(result) ? { songs: result } : (result || {});
    if (!Array.isArray(data)) throw new Error("資料格式錯誤");

    allData = data.filter(Boolean).map(normalizeRow);
    eventMap = buildEventMap(allData);
    const upcoming = takeUpcomingEvents();
    loadingEl.hidden = true;
    stopLoadingAnimation();
    eventToolsEl.hidden = true;
    renderBandStats();
    renderNextShows(next, upcoming);
    renderCovers(covers);
    renderLiveEvents();
    renderPhotos(photos);
    renderEvents();
    if (eventMap.size === 0) showEventEmpty("目前沒有演出資料。");
    openEventFromUrl();
  } catch (error) {
    if (error.name === "AbortError" && !timedOut) return;
    loadingEl.hidden = false;
    loadingMessageEl.textContent = timedOut
      ? "資料載入時間過長，請稍後重試。"
      : "資料載入失敗，請確認網路連線後重試。";
    loadingMessageEl.hidden = false;
    setEventView(false);
    stopLoadingAnimation();
    retryButton.hidden = false;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// Spreadsheets send all-digit names such as "1874" as numbers, so convert text fields up front.
function normalizeRow(row) {
  const toText = (value) => String(value ?? "").trim();
  return { ...row, title: toText(row.title), song: toText(row.song), artist: toText(row.artist) };
}

// Events are identified by title and date, so yearly events that share a name stay separate.
// Rows without a date belong to the nearest dated row above them with the same title,
// or to the first dated one if none came before.
function buildEventMap(data) {
  const rowsByTitle = new Map();
  data.forEach((item) => {
    if (!item?.title) return;
    if (!rowsByTitle.has(item.title)) rowsByTitle.set(item.title, []);
    rowsByTitle.get(item.title).push(item);
  });

  const map = new Map();
  rowsByTitle.forEach((rows, title) => {
    let dateKey = getDateKey(rows.find((row) => getDateKey(row.date))?.date);
    rows.forEach((row) => {
      dateKey = getDateKey(row.date) || dateKey;
      const key = JSON.stringify([title, dateKey]);
      if (!map.has(key)) map.set(key, { key, title, dateKey, date: null, rawDate: "", songs: [] });
      const event = map.get(key);
      if (!event.rawDate && row.date) {
        event.rawDate = row.date;
        event.date = parseDate(row.date);
      }
      event.songs.push(row);
    });
  });
  return map;
}

// Shows happen in Taiwan, so "today" follows Taiwan wherever the visitor is.
function getTaiwanDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Takes shows that are not over yet out of the setlist archive, so a prepared setlist stays a surprise.
 * Rows without a song name are only placeholders and are dropped as well.
 */
function takeUpcomingEvents() {
  const today = getTaiwanDateKey();
  const upcoming = [];
  eventMap.forEach((event, key) => {
    const isUpcoming = event.date && getTaiwanDateKey(event.date) >= today;
    if (isUpcoming) upcoming.push({ date: getTaiwanDateKey(event.date), title: event.title });
    event.songs = event.songs.filter((row) => row.song);
    if (isUpcoming || !event.songs.length) eventMap.delete(key);
  });
  const archived = new Set(Array.from(eventMap.values()).flatMap((event) => event.songs));
  allData = allData.filter((row) => archived.has(row) || (!row.title && row.song));
  return upcoming;
}

/** Shows announced in the "下一場演出" sheet, plus any future show that is already in the setlist sheet. */
function renderNextShows(announced, upcoming) {
  const today = getTaiwanDateKey();
  const shows = (Array.isArray(announced) ? announced : [])
    .map((show) => ({ ...show, date: String(show.date || "").trim(), title: String(show.title || "").trim() }))
    .filter(({ date, title }) => title && /^\d{4}-\d{2}-\d{2}$/.test(date) && parseDate(date) && date >= today);
  const dates = new Set(shows.map(({ date }) => date));
  shows.push(...upcoming.filter(({ date }) => !dates.has(date)));
  shows.sort((a, b) => a.date.localeCompare(b.date));
  nextListEl.replaceChildren(...shows.slice(0, NEXT_SHOW_LIMIT).map((show) => {
    const item = document.createElement("li");
    const date = parseDate(show.date);
    const weekday = date.toLocaleDateString("zh-TW", { weekday: "short" });
    const details = [show.time, show.place].map((text) => String(text || "").trim()).filter(Boolean).join("，");
    const link = /^https?:\/\//i.test(show.link || "") ? show.link : "";
    item.innerHTML = `<time class="next-date" datetime="${show.date}"><span class="next-day">${date.getMonth() + 1}.${date.getDate()}</span><span>${show.date === today ? "今天" : weekday}</span></time><div class="next-info"><h3>${escapeHtml(show.title)}</h3>${details ? `<p>${escapeHtml(details)}</p>` : ""}</div>${link ? `<a class="next-link" href="${escapeAttribute(link)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeAttribute(`${show.title} 的活動資訊`)}">活動資訊</a>` : ""}`;
    return item;
  }));
  nextShowEl.hidden = !shows.length;
}

function getDateKey(value) {
  if (!value) return "";
  const date = parseDate(value);
  if (!date) return String(value).trim();
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Links shared before dates were added to the URL only carry a title; use the latest event then.
function findEvent(title, dateKey) {
  if (!title) return null;
  const matches = Array.from(eventMap.values()).filter((event) => String(event.title) === title);
  return matches.find((event) => event.dateKey === dateKey)
    || matches.sort((a, b) => (b.date?.getTime() ?? -Infinity) - (a.date?.getTime() ?? -Infinity))[0]
    || null;
}

function getEvents() {
  const search = normalizeSearch(eventSearchEl.value);
  const events = Array.from(eventMap.values());
  const filtered = events.filter(({ title }) => !search || normalizeSearch(title).includes(search));
  const sort = eventSortEl.value;

  filtered.sort((a, b) => {
    if (sort === "title-asc") return a.title.localeCompare(b.title, "zh-TW");
    const aTime = a.date?.getTime() ?? (sort === "date-asc" ? Infinity : -Infinity);
    const bTime = b.date?.getTime() ?? (sort === "date-asc" ? Infinity : -Infinity);
    return sort === "date-asc" ? aTime - bTime : bTime - aTime;
  });
  return filtered;
}

function renderEvents() {
  eventListEl.textContent = "";
  globalSongListEl.textContent = "";
  const query = eventSearchEl.value.trim();
  const search = normalizeSearch(query);
  const matchingSongs = search ? getMatchingSongs(search) : [];
  const hasSongMatches = matchingSongs.length > 0;
  const events = getEvents();
  const hasEvents = events.length > 0;

  globalSongResultsEl.hidden = !hasSongMatches;
  if (hasSongMatches) {
    globalSongHeadingEl.textContent = `找到 ${matchingSongs.length} 首不重複歌曲`;
    renderGlobalSongResults(matchingSongs);
  }

  eventListEl.hidden = !hasEvents;
  eventCountEl.hidden = !hasEvents && hasSongMatches;
  eventCountEl.textContent = search ? `找到 ${events.length} 場演出` : `${events.length} 場演出`;
  eventEmptyEl.hidden = hasEvents || hasSongMatches;
  if (!hasEvents) {
    if (!hasSongMatches) showEventEmpty(search ? "找不到符合的演出、歌曲或歌手。" : "目前沒有演出資料。");
    return;
  }

  const fragment = document.createDocumentFragment();
  let previousYear = null;
  events.forEach((event) => {
    const year = event.date?.getFullYear() ?? null;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "event-card";
    card.dataset.key = event.key;
    card.innerHTML = `${renderCardDate(event, year !== previousYear)}<span class="event-card-title">${escapeHtml(event.title)}</span><span class="event-card-meta">${event.songs.length} 首歌</span>`;
    previousYear = year;
    card.addEventListener("click", () => showSongsForEvent(event, true));
    fragment.appendChild(card);
  });
  eventListEl.appendChild(fragment);
}

// The year is only drawn where it changes; screen readers always get the full date.
function renderCardDate({ date, rawDate }, showYear) {
  const fullDate = escapeHtml(formatDate(rawDate));
  if (!date) return `<span class="event-card-year"></span><span class="event-card-date">${fullDate}</span>`;
  return `<span class="event-card-year" aria-hidden="true">${showYear ? date.getFullYear() : ""}</span><span class="event-card-date"><span class="sr-only">${fullDate}</span><span aria-hidden="true">${date.getMonth() + 1}.${date.getDate()}</span></span>`;
}

function renderBandStats() {
  const songNames = new Set(allData.filter((song) => song?.song).map((song) => normalizeSearch(splitSongTitle(song.song)[0])));
  if (!eventMap.size || !songNames.size) return;
  bandStatsEl.textContent = `誕生於 2024 年四月，${eventMap.size} 場演出，${songNames.size} 首歌。`;
}

function getMatchingSongs(search) {
  const uniqueSongs = new Map();
  const titleCounts = new Map();
  eventMap.forEach(({ title }) => titleCounts.set(title, (titleCounts.get(title) || 0) + 1));
  const entries = Array.from(eventMap.values()).flatMap((event) => event.songs.map((song) => ({ song, event })));
  allData.forEach((song) => { if (song && !song.title) entries.push({ song, event: null }); });

  entries.forEach(({ song, event }) => {
    const [title, inlineArtist] = splitSongTitle(song.song || "");
    const artist = song.artist || inlineArtist;
    const fields = [title, artist, song.song || ""].map(normalizeSearch);
    if (!fields.some((field) => field.includes(search))) return;

    const key = `${normalizeSearch(title)}::${normalizeSearch(artist)}`;
    if (!uniqueSongs.has(key)) {
      uniqueSongs.set(key, { title, artist, link: song.link || "", events: new Map() });
    }
    const label = !event ? "未命名演出"
      : titleCounts.get(event.title) > 1 ? `${event.title}（${formatDate(event.rawDate)}）` : event.title;
    uniqueSongs.get(key).events.set(event?.key || "", label);
    if (!uniqueSongs.get(key).link && song.link) uniqueSongs.get(key).link = song.link;
  });
  return Array.from(uniqueSongs.values());
}

function renderGlobalSongResults(songs) {
  const fragment = document.createDocumentFragment();
  songs.forEach((song) => {
    const row = document.createElement("tr");
    const eventButtons = Array.from(song.events, ([key, label]) => key
      ? `<button class="song-event-link" type="button" data-event-key="${escapeAttribute(key)}">${escapeHtml(label)}</button>`
      : escapeHtml(label)
    ).join("、");
    row.innerHTML = `<td class="px-4 py-4 text-center"><div class="song-title">${escapeHtml(song.title)}</div>${song.artist ? `<div class="song-artist">${escapeHtml(song.artist)}</div>` : ""}</td><td class="px-4 py-4 text-center">${eventButtons}</td><td class="px-4 py-4 text-left">${renderThumbnail(song.link, song.title)}</td>`;
    fragment.appendChild(row);
  });
  globalSongListEl.appendChild(fragment);
}

globalSongListEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-event-key]");
  const target = button && eventMap.get(button.dataset.eventKey);
  if (target) showSongsForEvent(target, true);
});

function normalizeSearch(value = "") {
  return String(value).normalize("NFKC").trim().toLocaleLowerCase("zh-TW");
}

function showEventEmpty(message) {
  eventEmptyEl.textContent = message;
  eventEmptyEl.hidden = false;
}

function getEventFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return findEvent(params.get("event"), params.get("date"));
}

function openEventFromUrl() {
  const event = getEventFromUrl();
  if (event) showSongsForEvent(event, false, false);
  else setEventView(false);
}

function showSongsForEvent(event, updateUrl = true, animate = true) {
  if (!isEventOpen) eventListScrollY = window.scrollY;
  isEventOpen = true;
  openEventKey = event.key;
  const update = () => {
    setEventView(true);
    currentSongs = event.songs;
    subtitleEl.textContent = event.title;
    songSearchEl.value = "";
    renderEventDetails(event);
    renderSongs();
    swapPage(eventPage, songPage);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  if (animate) transitionView(update, () => [getCardTitleEl(event.key), subtitleEl]);
  else update();
  if (updateUrl) setEventUrl(event);
}
function showEventList(animate = true) {
  isEventOpen = false;
  const key = openEventKey;
  const update = () => {
    setEventView(false);
    swapPage(songPage, eventPage);
    window.scrollTo({ top: eventListScrollY, behavior: "instant" });
  };
  if (animate) transitionView(update, () => [subtitleEl, getCardTitleEl(key)]);
  else update();
}

function renderEventDetails({ songs, rawDate }) {
  const event = songs[0] || {};
  const details = [
    rawDate ? `日期：${formatDate(rawDate)}` : "",
    event.venue || event.location ? `地點：${event.venue || event.location}` : "",
    event.time ? `時間：${event.time}` : "",
    `${songs.length} 首歌曲`
  ].filter(Boolean);
  eventDetailsEl.textContent = details.join("・");
  eventDetailsEl.hidden = details.length === 0;
}

function renderSongs() {
  songListEl.textContent = "";
  const search = songSearchEl.value.trim().toLocaleLowerCase("zh-TW");
  const songs = currentSongs.filter((song) => `${song.song || ""} ${song.artist || ""} ${song.title || ""}`.toLocaleLowerCase("zh-TW").includes(search));
  songCountEl.textContent = `顯示 ${songs.length} / ${currentSongs.length} 首歌曲`;
  songEmptyEl.textContent = search ? "找不到符合的歌曲。" : "這場演出目前沒有歌曲資料。";
  songEmptyEl.hidden = songs.length > 0;

  const fragment = document.createDocumentFragment();
  songs.forEach((song) => {
    const row = document.createElement("tr");
    const [mainTitle, inlineArtist] = splitSongTitle(song.song || "");
    const artist = song.artist || inlineArtist;
    const ownVideo = parseYouTubeLink(song.video);
    const ownLink = ownVideo ? `<a class="own-video" href="${escapeAttribute(ownVideo.url)}" target="_blank" rel="noopener noreferrer">看我們的演出</a>` : "";
    row.innerHTML = `<td class="px-4 py-4 text-center"><div class="song-title">${escapeHtml(mainTitle)}</div>${artist ? `<div class="song-artist">${escapeHtml(artist)}</div>` : ""}${ownLink}</td><td class="px-4 py-4 text-left">${renderThumbnail(song.link, mainTitle)}</td>`;
    fragment.appendChild(row);
  });
  songListEl.appendChild(fragment);
}

function renderThumbnail(link, title) {
  const video = parseYouTubeLink(link);
  if (!video) return '<span class="video-unavailable">無影片</span>';
  const safeLink = escapeAttribute(video.url);
  const safeTitle = escapeAttribute(`${title} YouTube 影片`);
  return `<a class="thumbnail-link" href="${safeLink}" target="_blank" rel="noopener noreferrer" aria-label="${safeTitle}"><img class="thumbnail-image" src="https://img.youtube.com/vi/${video.id}/mqdefault.jpg" alt="${safeTitle}" loading="lazy" decoding="async" /><span class="thumbnail-fallback" hidden>縮圖無法載入</span></a>`;
}

function splitSongTitle(songTitle = "") {
  const parts = songTitle.split(" / ").map((part) => part.trim()).filter(Boolean);
  return [parts[0] || "未命名歌曲", parts[1] || ""];
}

function setEventUrl({ title, dateKey }) {
  const url = new URL(window.location.href);
  url.searchParams.set("event", title);
  if (dateKey) url.searchParams.set("date", dateKey);
  else url.searchParams.delete("date");
  window.history.pushState({ event: title, date: dateKey }, "", url);
}

function clearEventUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete("event");
  url.searchParams.delete("date");
  window.history.pushState({}, "", url);
}

backButton.addEventListener("click", () => {
  showEventList();
  clearEventUrl();
});

eventSearchEl.addEventListener("input", () => {
  renderEvents();
  // The search bar stays visible on the event page, so a new query there returns to the results.
  if (!isEventOpen || !eventSearchEl.value.trim()) return;
  showEventList(false);
  // The introduction sits above the search bar, so bring the results into view.
  searchSectionEl.scrollIntoView({ behavior: "instant", block: "start" });
  clearEventUrl();
});
eventSortEl.addEventListener("change", renderEvents);
songSearchEl.addEventListener("input", renderSongs);
retryButton.addEventListener("click", loadData);
window.addEventListener("popstate", ({ hasUAVisualTransition }) => {
  // The iPhone back swipe already animates the page itself.
  const animate = !hasUAVisualTransition;
  const event = getEventFromUrl();
  if (event) showSongsForEvent(event, false, animate);
  else if (isEventOpen) showEventList(animate);
});
songListEl.addEventListener("error", (event) => {
  if (event.target.matches(".thumbnail-image")) {
    event.target.hidden = true;
    const fallback = event.target.nextElementSibling;
    if (fallback) fallback.hidden = false;
  }
}, true);

function swapPage(fromElement, toElement) {
  toElement.classList.remove("hidden");
  fromElement.classList.add("hidden");
}

/*
 * Motion. Timings follow the Motion Prompt library (MIT License, (c) 2026 Shohei Ohtaki):
 * #060 segmented control, #073 parallax, #074 fade-in on scroll, #082 image zoom, #086 underline,
 * #093 smooth scroll, #161 view transition. https://github.com/showheyohtaki/motion-prompt
 * Everything moves with transform and opacity only, so phones do not have to redraw the layout.
 */

// Runs update() as a view transition in which sourceEl's text travels to targetEl. Browsers without support just swap.
function transitionView(update, getSharedEls) {
  if (!document.startViewTransition || reducedMotionQuery.matches) {
    update();
    return;
  }
  const [sourceEl] = getSharedEls();
  if (sourceEl) sourceEl.style.viewTransitionName = "event-title";
  let targetEl;
  const transition = document.startViewTransition(() => {
    if (sourceEl) sourceEl.style.viewTransitionName = "";
    update();
    [, targetEl] = getSharedEls();
    if (targetEl) targetEl.style.viewTransitionName = "event-title";
  });
  // A second navigation cuts the first one short; that is expected, not an error.
  transition.ready.catch(() => {});
  transition.finished.finally(() => { if (targetEl) targetEl.style.viewTransitionName = ""; });
}

function getCardTitleEl(key) {
  const card = Array.from(eventListEl.children).find((element) => element.dataset.key === key);
  return card?.querySelector(".event-card-title");
}

function revealOnScroll() {
  if (reducedMotionQuery.matches || !("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.remove("is-waiting");
      observer.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -12% 0px" });
  document.querySelectorAll("[data-reveal]").forEach((element) => {
    // Leave anything already on screen alone, so nothing blinks out on load.
    if (element.getBoundingClientRect().top < window.innerHeight) return;
    element.classList.add("reveal", "is-waiting");
    observer.observe(element);
  });
}
revealOnScroll();

function parseDate(value) {
  if (!value) return null;
  const normalized = /^\d{4}-\d{1,2}-\d{1,2}$/.test(String(value)) ? `${value}T00:00:00` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}
function formatDate(value) {
  if (!value) return "日期未提供";
  const date = parseDate(value);
  if (!date) return String(value);
  return date.toLocaleDateString("zh-TW", { year: "numeric", month: "long", day: "numeric" });
}
// Accepts watch, youtu.be, Shorts, live and embed links. Returns null for anything that is not a YouTube video.
function parseYouTubeLink(link) {
  const text = String(link || "").trim();
  if (!text) return null;
  let url;
  try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`); } catch { return null; }
  if (!["http:", "https:"].includes(url.protocol)) return null;

  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  let id = "";
  if (host === "youtu.be") id = path[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = ["shorts", "live", "embed", "v"].includes(path[0]) ? path[1] : url.searchParams.get("v");
  }
  return /^[\w-]{11}$/.test(id || "") ? { id, url: url.href } : null;
}
function escapeHtml(value = "") {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
function escapeAttribute(value = "") { return escapeHtml(value); }
