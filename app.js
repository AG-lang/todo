/**
 * Todo List — 本地存储的精美待办应用
 * 拖拽/置顶 · 子任务 · 分类 · 搜索快捷键 · 导入导出
 * 任务绑定计时 · 今日/逾期视图
 */
(() => {
  "use strict";

  const STORAGE_KEY = "todo-list-v1";
  const THEME_KEY = "todo-list-theme";
  const EXPANDED_KEY = "todo-list-expanded";

  /** @typedef {'low' | 'medium' | 'high'} Priority */
  /** @typedef {'none' | 'work' | 'life' | 'study'} Category */
  /** @typedef {{ id: string, text: string, completed: boolean }} Subtask */
  /**
   * @typedef {{
   *   id: string,
   *   text: string,
   *   completed: boolean,
   *   priority: Priority,
   *   dueDate: string | null,
   *   createdAt: number,
   *   category: Category,
   *   pinned: boolean,
   *   subtasks: Subtask[],
   *   timeSpent: number
   * }} Todo
   */

  const CATEGORY_LABEL = {
    none: "未分类",
    work: "工作",
    life: "生活",
    study: "学习",
  };

  const TIMER_CIRC = 2 * Math.PI * 52;

  const els = {
    form: document.getElementById("todoForm"),
    input: document.getElementById("todoInput"),
    dueDate: document.getElementById("dueDate"),
    list: document.getElementById("todoList"),
    empty: document.getElementById("emptyState"),
    clearCompleted: document.getElementById("clearCompleted"),
    themeBtn: document.getElementById("themeBtn"),
    dateLabel: document.getElementById("dateLabel"),
    statTotal: document.getElementById("statTotal"),
    statActive: document.getElementById("statActive"),
    statDone: document.getElementById("statDone"),
    statToday: document.getElementById("statToday"),
    statOverdue: document.getElementById("statOverdue"),
    statFocus: document.getElementById("statFocus"),
    progressRing: document.getElementById("progressRing"),
    progressPct: document.getElementById("progressPct"),
    priorityChips: document.querySelectorAll(".priority-chip"),
    categoryChips: document.querySelectorAll(".category-chip"),
    viewBtns: document.querySelectorAll(".view-btn"),
    catFilterBtns: document.querySelectorAll(".cat-filter"),
    countAll: document.getElementById("countAll"),
    countToday: document.getElementById("countToday"),
    countOverdue: document.getElementById("countOverdue"),
    countActive: document.getElementById("countActive"),
    countDone: document.getElementById("countDone"),
    searchInput: document.getElementById("searchInput"),
    searchClear: document.getElementById("searchClear"),
    exportBtn: document.getElementById("exportBtn"),
    importBtn: document.getElementById("importBtn"),
    importFile: document.getElementById("importFile"),
    helpBtn: document.getElementById("helpBtn"),
    helpModal: document.getElementById("helpModal"),
    toast: document.getElementById("toast"),
    timerPanel: document.getElementById("timerPanel"),
    timerDisplay: document.getElementById("timerDisplay"),
    timerModeLabel: document.getElementById("timerModeLabel"),
    timerRing: document.getElementById("timerRing"),
    timerToggle: document.getElementById("timerToggle"),
    timerToggleLabel: document.getElementById("timerToggleLabel"),
    timerReset: document.getElementById("timerReset"),
    timerHint: document.getElementById("timerHint"),
    timerPresets: document.querySelectorAll(".timer-preset"),
    timerCustom: document.getElementById("timerCustom"),
    customMin: document.getElementById("customMin"),
    customSec: document.getElementById("customSec"),
    customApply: document.getElementById("customApply"),
    timerTaskEmpty: document.getElementById("timerTaskEmpty"),
    timerTaskActive: document.getElementById("timerTaskActive"),
    timerTaskTitle: document.getElementById("timerTaskTitle"),
    timerTaskMeta: document.getElementById("timerTaskMeta"),
    timerUnlink: document.getElementById("timerUnlink"),
  };

  /** @type {Todo[]} */
  let todos = loadTodos();
  /** @type {'all' | 'today' | 'overdue' | 'active' | 'completed'} */
  let viewFilter = "all";
  /** @type {'all' | Category} */
  let categoryFilter = "all";
  /** @type {Priority} */
  let selectedPriority = "medium";
  /** @type {Category} */
  let selectedCategory = "none";
  let searchQuery = "";
  /** @type {Set<string>} */
  let expandedIds = loadExpanded();
  /** @type {string | null} */
  let dragId = null;
  /** @type {number | null} */
  let toastTimer = null;

  // Timer state
  /** @type {'countdown' | 'stopwatch'} */
  let timerKind = "countdown";
  /** @type {'focus' | 'break' | 'custom' | 'stopwatch'} */
  let timerMode = "focus";
  let timerDuration = 25 * 60;
  let timerRemaining = timerDuration;
  let timerElapsed = 0;
  let timerRunning = false;
  /** @type {number | null} */
  let timerInterval = null;
  /** @type {number | null} */
  let timerAnchorAt = null;
  let timerElapsedBase = 0;
  /** @type {string | null} */
  let linkedTodoId = null;
  /** @type {number | null} — wall clock when current running segment started */
  let focusSegmentStart = null;
  /** seconds already flushed for the current continuous focus session (before latest segment) */
  let focusSegmentLogged = 0;

  initTheme();
  setDateLabel();
  bindEvents();
  initTimer();
  render();

  // ========== Storage ==========
  function normalizeTodo(raw) {
    return {
      id: typeof raw.id === "string" ? raw.id : uid(),
      text: String(raw.text || "").trim() || "未命名",
      completed: Boolean(raw.completed),
      priority: ["low", "medium", "high"].includes(raw.priority) ? raw.priority : "medium",
      dueDate: raw.dueDate || null,
      createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
      category: ["none", "work", "life", "study"].includes(raw.category) ? raw.category : "none",
      pinned: Boolean(raw.pinned),
      subtasks: Array.isArray(raw.subtasks)
        ? raw.subtasks
            .map((s) => ({
              id: typeof s.id === "string" ? s.id : uid(),
              text: String(s.text || "").trim(),
              completed: Boolean(s.completed),
            }))
            .filter((s) => s.text)
        : [],
      timeSpent: typeof raw.timeSpent === "number" && raw.timeSpent > 0 ? Math.floor(raw.timeSpent) : 0,
    };
  }

  function loadTodos() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return seedTodos();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return seedTodos();
      return parsed.map(normalizeTodo);
    } catch {
      return seedTodos();
    }
  }

  function seedTodos() {
    const now = Date.now();
    const today = todayISO();
    const yday = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return d.toISOString().slice(0, 10);
    })();
    return [
      normalizeTodo({
        id: uid(),
        text: "欢迎使用 · 点 ▶ 绑定任务计时",
        completed: false,
        priority: "high",
        dueDate: today,
        createdAt: now,
        category: "study",
        pinned: true,
        subtasks: [
          { id: uid(), text: "查看今日 / 逾期视图", completed: false },
          { id: uid(), text: "拖拽排序与置顶", completed: false },
        ],
        timeSpent: 0,
      }),
      normalizeTodo({
        id: uid(),
        text: "这是一条逾期示例（可改日期）",
        completed: false,
        priority: "medium",
        dueDate: yday,
        category: "work",
        createdAt: now - 1,
      }),
      normalizeTodo({
        id: uid(),
        text: "右上角可导出 / 导入备份",
        completed: true,
        priority: "low",
        category: "life",
        createdAt: now - 2,
        timeSpent: 900,
      }),
    ];
  }

  function loadExpanded() {
    try {
      const raw = localStorage.getItem(EXPANDED_KEY);
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveExpanded() {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expandedIds]));
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
  }

  function uid() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function setDateLabel() {
    const d = new Date();
    const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    els.dateLabel.textContent = `${d.getMonth() + 1}月${d.getDate()}日 · ${weekdays[d.getDay()]}`;
  }

  function showToast(message, { error = false } = {}) {
    els.toast.textContent = message;
    els.toast.classList.toggle("error", error);
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return rm ? `${h}h ${rm}m` : `${h}h`;
  }

  // ========== Theme ==========
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
    applyTheme(saved || (prefersLight ? "light" : "dark"));
  }

  function applyTheme(theme) {
    if (theme === "light") document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");
    localStorage.setItem(THEME_KEY, theme);
  }

  function toggleTheme() {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    applyTheme(isLight ? "dark" : "light");
  }

  // ========== Focus time logging ==========
  function shouldLogFocusTime() {
    // Log for focus/custom/stopwatch; skip pure break
    return timerMode !== "break";
  }

  function flushFocusSegment() {
    if (!linkedTodoId || !shouldLogFocusTime()) {
      focusSegmentStart = null;
      return;
    }
    if (focusSegmentStart == null) return;
    const delta = Math.max(0, (Date.now() - focusSegmentStart) / 1000);
    focusSegmentStart = null;
    if (delta < 0.5) return;
    const todo = todos.find((t) => t.id === linkedTodoId);
    if (!todo) return;
    todo.timeSpent = Math.floor((todo.timeSpent || 0) + delta);
    focusSegmentLogged += delta;
    save();
  }

  function beginFocusSegment() {
    if (!linkedTodoId || !shouldLogFocusTime() || !timerRunning) return;
    focusSegmentStart = Date.now();
  }

  function liveSessionSeconds() {
    let s = focusSegmentLogged;
    if (focusSegmentStart != null) s += (Date.now() - focusSegmentStart) / 1000;
    return s;
  }

  function getTodoLiveTime(todoId) {
    const todo = todos.find((t) => t.id === todoId);
    if (!todo) return 0;
    let t = todo.timeSpent || 0;
    if (linkedTodoId === todoId && shouldLogFocusTime()) {
      t += liveSessionSeconds();
    }
    return t;
  }

  function linkTodo(id, { autoStart = true } = {}) {
    if (linkedTodoId === id) {
      if (!timerRunning && autoStart) {
        // ensure focus mode if was break
        if (timerMode === "break") {
          const focusBtn = [...els.timerPresets].find((b) => b.dataset.mode === "focus");
          if (focusBtn) selectPreset(focusBtn);
        }
        toggleTimer();
      } else if (timerRunning) {
        toggleTimer(); // pause
      }
      updateTimerTaskUI();
      render();
      return;
    }

    // Switch link: flush previous
    flushFocusSegment();
    focusSegmentLogged = 0;
    linkedTodoId = id;

    // Prefer focus when binding a task
    if (timerMode === "break") {
      const focusBtn = [...els.timerPresets].find((b) => b.dataset.mode === "focus");
      if (focusBtn) selectPreset(focusBtn);
    }

    if (autoStart && !timerRunning) {
      if (timerKind === "countdown" && timerRemaining <= 0) {
        timerRemaining = timerDuration;
      }
      startTimer();
    } else if (timerRunning) {
      beginFocusSegment();
    }

    const todo = todos.find((t) => t.id === id);
    showToast(todo ? `已绑定：${todo.text.slice(0, 24)}` : "已绑定任务");
    updateTimerTaskUI();
    render();
  }

  function unlinkTodo({ silent = false } = {}) {
    flushFocusSegment();
    focusSegmentLogged = 0;
    linkedTodoId = null;
    if (!silent) showToast("已取消任务绑定");
    updateTimerTaskUI();
    render();
  }

  function updateTimerTaskUI() {
    const todo = linkedTodoId ? todos.find((t) => t.id === linkedTodoId) : null;
    if (!todo) {
      // linked id stale
      if (linkedTodoId) linkedTodoId = null;
      els.timerTaskEmpty.hidden = false;
      els.timerTaskActive.hidden = true;
      return;
    }
    els.timerTaskEmpty.hidden = true;
    els.timerTaskActive.hidden = false;
    els.timerTaskTitle.textContent = todo.text;
    const live = getTodoLiveTime(todo.id);
    const session = linkedTodoId === todo.id ? liveSessionSeconds() : 0;
    els.timerTaskMeta.textContent =
      session > 0.5
        ? `累计 ${formatDuration(live)} · 本段 ${formatDuration(session)}`
        : `累计 ${formatDuration(live)}`;
  }

  // ========== Timer ==========
  function initTimer() {
    els.timerRing.style.strokeDasharray = String(TIMER_CIRC);
    updateTimerUI();
  }

  function modeLabel() {
    if (timerKind === "stopwatch") return "秒表";
    if (timerMode === "break") return "休息";
    if (timerMode === "custom") return "自定义";
    return "专注";
  }

  function formatTime(totalSeconds, { precise = false } = {}) {
    const s = Math.max(0, precise ? Math.floor(totalSeconds) : Math.ceil(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }

  function currentDisplaySeconds() {
    return timerKind === "stopwatch" ? timerElapsed : timerRemaining;
  }

  function updateTimerUI() {
    const display = currentDisplaySeconds();
    const text = formatTime(display, { precise: timerKind === "stopwatch" });
    els.timerDisplay.textContent = text;
    els.timerDisplay.classList.toggle("has-hours", display >= 3600);
    els.timerModeLabel.textContent = modeLabel();

    if (timerKind === "stopwatch") {
      els.timerRing.style.strokeDashoffset = String(TIMER_CIRC * (1 - (timerElapsed % 60) / 60));
    } else {
      const ratio = timerDuration > 0 ? timerRemaining / timerDuration : 0;
      els.timerRing.style.strokeDashoffset = String(TIMER_CIRC * (1 - ratio));
    }

    els.timerPanel.classList.toggle("running", timerRunning);
    els.timerPanel.classList.toggle("mode-break", timerMode === "break");
    els.timerPanel.classList.toggle("mode-stopwatch", timerKind === "stopwatch");
    els.timerPanel.classList.toggle(
      "finished",
      timerKind === "countdown" && !timerRunning && timerRemaining === 0 && timerDuration > 0
    );

    els.timerCustom.hidden = !(timerMode === "custom" && timerKind === "countdown");

    const playIcon = els.timerToggle.querySelector(".icon-play");
    const pauseIcon = els.timerToggle.querySelector(".icon-pause");

    if (timerRunning) {
      playIcon.hidden = true;
      pauseIcon.hidden = false;
      els.timerToggleLabel.textContent = "暂停";
      els.timerToggle.setAttribute("aria-label", "暂停");
      if (timerKind === "stopwatch") els.timerHint.textContent = "秒表计时中";
      else if (timerMode === "break") els.timerHint.textContent = "休息一下，放松双眼";
      else if (linkedTodoId) els.timerHint.textContent = "专注进行中，时间将记入绑定任务";
      else if (timerMode === "custom") els.timerHint.textContent = "自定义倒计时进行中";
      else els.timerHint.textContent = "专注进行中 · 可点任务 ▶ 绑定计时";
    } else if (timerKind === "stopwatch") {
      playIcon.hidden = false;
      pauseIcon.hidden = true;
      if (timerElapsed > 0) {
        els.timerToggleLabel.textContent = "继续";
        els.timerHint.textContent = `已记录 ${formatTime(timerElapsed, { precise: true })}`;
      } else {
        els.timerToggleLabel.textContent = "开始";
        els.timerHint.textContent = "秒表模式：正计时";
      }
      els.timerToggle.setAttribute("aria-label", els.timerToggleLabel.textContent);
    } else if (timerRemaining === 0) {
      playIcon.hidden = false;
      pauseIcon.hidden = true;
      els.timerToggleLabel.textContent = "再来一次";
      els.timerToggle.setAttribute("aria-label", "再来一次");
      els.timerHint.textContent =
        timerMode === "break" ? "休息结束" : linkedTodoId ? "本轮结束，时间已记入任务" : "时间到！";
    } else if (timerRemaining < timerDuration) {
      playIcon.hidden = false;
      pauseIcon.hidden = true;
      els.timerToggleLabel.textContent = "继续";
      els.timerToggle.setAttribute("aria-label", "继续");
      els.timerHint.textContent = "已暂停，点击继续";
    } else {
      playIcon.hidden = false;
      pauseIcon.hidden = true;
      els.timerToggleLabel.textContent = "开始";
      els.timerToggle.setAttribute("aria-label", "开始");
      els.timerHint.textContent =
        timerMode === "custom" ? "设置分秒后点「应用」" : "选好时长，或点任务 ▶ 开始";
    }

    els.timerPresets.forEach((btn) => {
      btn.disabled = timerRunning;
    });
    els.customApply.disabled = timerRunning;
    els.customMin.disabled = timerRunning;
    els.customSec.disabled = timerRunning;

    document.title = timerRunning
      ? `${text} · ${linkedTodoId ? "专注中" : modeLabel()}`
      : "Todo List · 精美待办";

    updateTimerTaskUI();
  }

  function tickTimer() {
    if (!timerAnchorAt) return;
    if (timerKind === "stopwatch") {
      timerElapsed = Math.max(0, (Date.now() - timerAnchorAt) / 1000 + timerElapsedBase);
      updateTimerUI();
      // light list refresh for live badges — throttle via updateTimerTaskUI only
      return;
    }
    const left = Math.max(0, (timerAnchorAt - Date.now()) / 1000);
    timerRemaining = left;
    updateTimerUI();
    if (left <= 0) finishCountdown();
  }

  function startTimer() {
    // New full session → reset “本段” counter (resume keeps focusSegmentLogged)
    if (timerKind === "stopwatch" && timerElapsed <= 0) focusSegmentLogged = 0;
    if (timerKind === "countdown") {
      if (timerRemaining <= 0) timerRemaining = timerDuration;
      if (Math.abs(timerRemaining - timerDuration) < 0.05) focusSegmentLogged = 0;
    }

    timerRunning = true;
    if (timerKind === "stopwatch") {
      timerElapsedBase = timerElapsed;
      timerAnchorAt = Date.now();
    } else {
      if (timerDuration <= 0) {
        timerRunning = false;
        els.timerHint.textContent = "请先设置大于 0 的时长";
        return;
      }
      timerAnchorAt = Date.now() + timerRemaining * 1000;
    }
    beginFocusSegment();
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = window.setInterval(tickTimer, 100);
    updateTimerUI();
    renderListHighlightOnly();
  }

  function pauseTimer() {
    if (timerAnchorAt) {
      if (timerKind === "stopwatch") {
        timerElapsed = Math.max(0, (Date.now() - timerAnchorAt) / 1000 + timerElapsedBase);
        timerElapsedBase = timerElapsed;
      } else {
        timerRemaining = Math.max(0, (timerAnchorAt - Date.now()) / 1000);
      }
    }
    flushFocusSegment();
    timerRunning = false;
    timerAnchorAt = null;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    updateTimerUI();
    render();
  }

  function resetTimer() {
    flushFocusSegment();
    focusSegmentLogged = 0;
    pauseTimer();
    if (timerKind === "stopwatch") {
      timerElapsed = 0;
      timerElapsedBase = 0;
    } else {
      timerRemaining = timerDuration;
    }
    updateTimerUI();
    render();
  }

  function finishCountdown() {
    flushFocusSegment();
    timerRunning = false;
    timerRemaining = 0;
    timerAnchorAt = null;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    updateTimerUI();
    playTimerChime();
    if ("Notification" in window && Notification.permission === "granted") {
      const title =
        timerMode === "break" ? "休息时间结束" : timerMode === "custom" ? "倒计时结束" : "专注时间结束";
      const todo = linkedTodoId ? todos.find((t) => t.id === linkedTodoId) : null;
      new Notification(title, {
        body: todo ? `「${todo.text.slice(0, 40)}」本轮完成` : "做得好！休息一下吧。",
      });
    }
    render();
  }

  function toggleTimer() {
    if (timerRunning) {
      pauseTimer();
      return;
    }
    if (timerKind === "countdown" && timerMode === "custom" && timerRemaining === timerDuration) {
      const secs = readCustomSeconds();
      if (secs > 0) {
        timerDuration = secs;
        timerRemaining = secs;
      }
    }
    if (timerKind === "countdown" && timerRemaining <= 0) timerRemaining = timerDuration;
    if (timerKind === "countdown" && timerDuration <= 0) {
      els.timerHint.textContent = "请先设置大于 0 的时长";
      return;
    }
    if ("Notification" in window && Notification.permission === "default" && timerKind === "countdown") {
      Notification.requestPermission().catch(() => {});
    }
    startTimer();
  }

  function setActivePreset(presetBtn) {
    els.timerPresets.forEach((b) => b.classList.toggle("active", b === presetBtn));
  }

  function selectPreset(btn) {
    if (timerRunning) return;
    // switching mode: no flush needed if not running
    const kind = /** @type {'countdown' | 'stopwatch'} */ (btn.dataset.kind || "countdown");
    const mode = /** @type {'focus' | 'break' | 'custom' | 'stopwatch'} */ (btn.dataset.mode || "focus");
    timerKind = kind;
    timerMode = mode;
    timerElapsed = 0;
    timerElapsedBase = 0;
    focusSegmentLogged = 0;
    setActivePreset(btn);

    if (kind === "stopwatch") {
      timerDuration = 0;
      timerRemaining = 0;
      updateTimerUI();
      return;
    }
    if (mode === "custom") {
      const secs = readCustomSeconds();
      if (secs > 0) {
        timerDuration = secs;
        timerRemaining = secs;
      } else if (timerDuration <= 0) {
        timerDuration = 25 * 60;
        timerRemaining = timerDuration;
        syncCustomInputs(timerDuration);
      } else {
        timerRemaining = timerDuration;
        syncCustomInputs(timerDuration);
      }
      updateTimerUI();
      return;
    }
    const seconds = Number(btn.dataset.seconds) || 25 * 60;
    timerDuration = seconds;
    timerRemaining = seconds;
    updateTimerUI();
  }

  function readCustomSeconds() {
    let min = parseInt(els.customMin.value, 10);
    let sec = parseInt(els.customSec.value, 10);
    if (Number.isNaN(min) || min < 0) min = 0;
    if (Number.isNaN(sec) || sec < 0) sec = 0;
    if (sec > 59) sec = 59;
    if (min > 999) min = 999;
    els.customMin.value = String(min);
    els.customSec.value = String(sec);
    return min * 60 + sec;
  }

  function syncCustomInputs(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    els.customMin.value = String(Math.floor(s / 60));
    els.customSec.value = String(s % 60);
  }

  function applyCustomDuration() {
    if (timerRunning) return;
    const secs = readCustomSeconds();
    if (secs <= 0) {
      els.timerHint.textContent = "时长至少需要 1 秒";
      return;
    }
    timerKind = "countdown";
    timerMode = "custom";
    timerDuration = secs;
    timerRemaining = secs;
    const customBtn = document.getElementById("timerCustomBtn");
    if (customBtn) setActivePreset(customBtn);
    updateTimerUI();
    els.timerHint.textContent = `已设置为 ${formatTime(secs)}`;
  }

  function playTimerChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02 + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35 + i * 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + 0.4 + i * 0.12);
      });
      setTimeout(() => ctx.close().catch(() => {}), 1200);
    } catch {
      /* ignore */
    }
  }

  // ========== Events ==========
  function isTypingTarget(el) {
    if (!el || !(el instanceof Element)) return false;
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return Boolean(el.isContentEditable);
  }

  function bindEvents() {
    els.form.addEventListener("submit", onSubmit);
    els.themeBtn.addEventListener("click", toggleTheme);
    els.clearCompleted.addEventListener("click", clearCompleted);
    els.exportBtn.addEventListener("click", exportData);
    els.importBtn.addEventListener("click", () => els.importFile.click());
    els.importFile.addEventListener("change", onImportFile);
    els.helpBtn.addEventListener("click", () => openModal());
    els.helpModal.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", closeModal);
    });
    els.timerUnlink.addEventListener("click", () => unlinkTodo());

    els.priorityChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        selectedPriority = /** @type {Priority} */ (chip.dataset.priority);
        els.priorityChips.forEach((c) => c.classList.toggle("active", c === chip));
      });
    });

    els.categoryChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        selectedCategory = /** @type {Category} */ (chip.dataset.category);
        els.categoryChips.forEach((c) => c.classList.toggle("active", c === chip));
      });
    });

    els.viewBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        setView(/** @type {typeof viewFilter} */ (btn.dataset.view));
      });
    });

    els.catFilterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        categoryFilter = /** @type {'all' | Category} */ (btn.dataset.catFilter);
        els.catFilterBtns.forEach((b) => b.classList.toggle("active", b === btn));
        render();
      });
    });

    els.searchInput.addEventListener("input", () => {
      searchQuery = els.searchInput.value.trim();
      els.searchClear.hidden = !searchQuery;
      render();
    });
    els.searchClear.addEventListener("click", () => {
      els.searchInput.value = "";
      searchQuery = "";
      els.searchClear.hidden = true;
      els.searchInput.focus();
      render();
    });

    els.timerToggle.addEventListener("click", toggleTimer);
    els.timerReset.addEventListener("click", resetTimer);
    els.timerPresets.forEach((btn) => btn.addEventListener("click", () => selectPreset(btn)));
    els.customApply.addEventListener("click", applyCustomDuration);
    els.customMin.addEventListener("keydown", (e) => {
      if (e.key === "Enter") applyCustomDuration();
    });
    els.customSec.addEventListener("keydown", (e) => {
      if (e.key === "Enter") applyCustomDuration();
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && timerRunning) tickTimer();
    });

    // Persist focus time when leaving page
    window.addEventListener("beforeunload", () => {
      flushFocusSegment();
    });

    els.list.addEventListener("click", onListClick);
    els.list.addEventListener("dblclick", onListDblClick);
    els.list.addEventListener("keydown", onListKeydown);
    els.list.addEventListener("focusout", onListFocusOut);
    els.list.addEventListener("dragstart", onDragStart);
    els.list.addEventListener("dragover", onDragOver);
    els.list.addEventListener("dragleave", onDragLeave);
    els.list.addEventListener("drop", onDrop);
    els.list.addEventListener("dragend", onDragEnd);
    els.list.addEventListener("submit", onSubtaskSubmit);

    document.addEventListener("keydown", onGlobalKeydown);
  }

  function openModal() {
    els.helpModal.hidden = false;
  }

  function closeModal() {
    els.helpModal.hidden = true;
  }

  function setView(next) {
    viewFilter = next;
    els.viewBtns.forEach((b) => b.classList.toggle("active", b.dataset.view === next));
    render();
  }

  function onGlobalKeydown(e) {
    if (e.key === "Escape") {
      if (!els.helpModal.hidden) {
        e.preventDefault();
        closeModal();
        return;
      }
      if (isTypingTarget(document.activeElement)) {
        /** @type {HTMLElement} */ (document.activeElement).blur();
      }
      return;
    }

    if (isTypingTarget(document.activeElement)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const key = e.key;
    if (key === "?" || (e.shiftKey && key === "/")) {
      e.preventDefault();
      openModal();
      return;
    }
    if (key === "n" || key === "N") {
      e.preventDefault();
      els.input.focus();
      return;
    }
    if (key === "/") {
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
      return;
    }
    const viewMap = { "1": "all", "2": "today", "3": "overdue", "4": "active", "5": "completed" };
    if (viewMap[key]) {
      e.preventDefault();
      setView(/** @type {typeof viewFilter} */ (viewMap[key]));
      return;
    }
    if (key === " " || key === "Spacebar") {
      e.preventDefault();
      toggleTimer();
    }
  }

  // ========== CRUD ==========
  function onSubmit(e) {
    e.preventDefault();
    const text = els.input.value.trim();
    if (!text) return;

    const todo = normalizeTodo({
      id: uid(),
      text,
      completed: false,
      priority: selectedPriority,
      dueDate: els.dueDate.value || null,
      createdAt: Date.now(),
      category: selectedCategory,
      pinned: false,
      subtasks: [],
      timeSpent: 0,
    });

    const firstUnpinned = todos.findIndex((t) => !t.pinned);
    if (firstUnpinned === -1) todos.push(todo);
    else todos.splice(firstUnpinned, 0, todo);

    save();
    els.input.value = "";
    els.dueDate.value = "";
    els.input.focus();
    render();
  }

  function onListClick(e) {
    const target = /** @type {HTMLElement} */ (e.target);

    const subCheck = target.closest(".subtask-check");
    if (subCheck) {
      const item = subCheck.closest(".todo-item");
      const subId = subCheck.dataset.subId;
      if (item && subId) toggleSubtask(item.dataset.id, subId);
      return;
    }

    const subDel = target.closest(".subtask-del");
    if (subDel) {
      const item = subDel.closest(".todo-item");
      const subId = subDel.dataset.subId;
      if (item && subId) removeSubtask(item.dataset.id, subId);
      return;
    }

    const item = target.closest(".todo-item");
    if (!item) return;
    const id = item.dataset.id;

    if (target.closest(".check-btn")) {
      toggleTodo(id);
      return;
    }
    if (target.closest(".action-btn.focus-btn")) {
      linkTodo(id);
      return;
    }
    if (target.closest(".action-btn.delete")) {
      removeTodo(id, item);
      return;
    }
    if (target.closest(".action-btn.pin")) {
      togglePin(id);
      return;
    }
    if (target.closest(".action-btn.subtask-toggle")) {
      toggleExpand(id);
      return;
    }
  }

  function onSubtaskSubmit(e) {
    const form = /** @type {HTMLElement} */ (e.target).closest(".subtask-add");
    if (!form) return;
    e.preventDefault();
    const item = form.closest(".todo-item");
    if (!item) return;
    const input = form.querySelector(".subtask-input");
    if (!(input instanceof HTMLInputElement)) return;
    const text = input.value.trim();
    if (!text) return;
    addSubtask(item.dataset.id, text);
    input.value = "";
    input.focus();
  }

  function onListDblClick(e) {
    const target = /** @type {HTMLElement} */ (e.target);
    const textEl = target.closest(".todo-text");
    if (!textEl || textEl.isContentEditable) return;
    if (textEl.classList.contains("subtask-text")) return;
    startEdit(textEl);
  }

  function onListKeydown(e) {
    const target = /** @type {HTMLElement} */ (e.target);
    if (!target.classList.contains("todo-text") || !target.isContentEditable) return;
    if (e.key === "Enter") {
      e.preventDefault();
      target.blur();
    }
    if (e.key === "Escape") {
      const id = target.closest(".todo-item")?.dataset.id;
      const todo = todos.find((t) => t.id === id);
      if (todo) target.textContent = todo.text;
      target.blur();
    }
  }

  function onListFocusOut(e) {
    const target = /** @type {HTMLElement} */ (e.target);
    if (!target.classList.contains("todo-text") || !target.isContentEditable) return;
    finishEdit(target);
  }

  function startEdit(textEl) {
    textEl.contentEditable = "true";
    textEl.focus();
    const range = document.createRange();
    range.selectNodeContents(textEl);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  function finishEdit(textEl) {
    const item = textEl.closest(".todo-item");
    if (!item) return;
    const id = item.dataset.id;
    const text = textEl.textContent?.trim() || "";
    textEl.contentEditable = "false";
    if (!text) {
      removeTodo(id, item);
      return;
    }
    const todo = todos.find((t) => t.id === id);
    if (todo && todo.text !== text) {
      todo.text = text;
      save();
      render();
    } else if (todo) {
      textEl.textContent = todo.text;
    }
  }

  function toggleTodo(id) {
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;
    todo.completed = !todo.completed;
    if (todo.completed) {
      todo.subtasks.forEach((s) => {
        s.completed = true;
      });
    }
    save();
    render();
  }

  function togglePin(id) {
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;
    todo.pinned = !todo.pinned;
    todos = todos.filter((t) => t.id !== id);
    if (todo.pinned) todos.unshift(todo);
    else {
      const firstUnpinned = todos.findIndex((t) => !t.pinned);
      if (firstUnpinned === -1) todos.push(todo);
      else todos.splice(firstUnpinned, 0, todo);
    }
    save();
    render();
  }

  function toggleExpand(id) {
    if (expandedIds.has(id)) expandedIds.delete(id);
    else expandedIds.add(id);
    saveExpanded();
    render();
  }

  function addSubtask(todoId, text) {
    const todo = todos.find((t) => t.id === todoId);
    if (!todo) return;
    todo.subtasks.push({ id: uid(), text, completed: false });
    if (todo.completed) todo.completed = false;
    expandedIds.add(todoId);
    saveExpanded();
    save();
    render();
  }

  function toggleSubtask(todoId, subId) {
    const todo = todos.find((t) => t.id === todoId);
    if (!todo) return;
    const sub = todo.subtasks.find((s) => s.id === subId);
    if (!sub) return;
    sub.completed = !sub.completed;
    if (todo.subtasks.length && todo.subtasks.every((s) => s.completed)) todo.completed = true;
    else if (!sub.completed) todo.completed = false;
    save();
    render();
  }

  function removeSubtask(todoId, subId) {
    const todo = todos.find((t) => t.id === todoId);
    if (!todo) return;
    todo.subtasks = todo.subtasks.filter((s) => s.id !== subId);
    save();
    render();
  }

  function removeTodo(id, itemEl) {
    if (linkedTodoId === id) unlinkTodo({ silent: true });
    const doRemove = () => {
      todos = todos.filter((t) => t.id !== id);
      expandedIds.delete(id);
      saveExpanded();
      save();
      render();
    };
    if (itemEl) {
      itemEl.classList.add("removing");
      setTimeout(doRemove, 260);
    } else doRemove();
  }

  function clearCompleted() {
    if (!todos.some((t) => t.completed)) return;
    const removedLinked = linkedTodoId && todos.find((t) => t.id === linkedTodoId)?.completed;
    todos = todos.filter((t) => !t.completed);
    if (removedLinked) unlinkTodo({ silent: true });
    save();
    render();
    showToast("已清除完成的待办");
  }

  // ========== Drag ==========
  function canDrag() {
    return !searchQuery && (viewFilter === "all" || viewFilter === "active");
  }

  function onDragStart(e) {
    const handle = /** @type {HTMLElement} */ (e.target).closest(".drag-handle");
    if (!handle || handle.getAttribute("aria-disabled") === "true") {
      e.preventDefault();
      return;
    }
    const item = handle.closest(".todo-item");
    if (!item || !(e instanceof DragEvent) || !e.dataTransfer) return;
    dragId = item.dataset.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
    item.classList.add("dragging");
  }

  function onDragOver(e) {
    if (!dragId) return;
    e.preventDefault();
    const item = /** @type {HTMLElement} */ (e.target).closest(".todo-item");
    if (!item || item.dataset.id === dragId) return;
    els.list.querySelectorAll(".todo-item.drag-over").forEach((el) => el.classList.remove("drag-over"));
    item.classList.add("drag-over");
    if (e instanceof DragEvent && e.dataTransfer) e.dataTransfer.dropEffect = "move";
  }

  function onDragLeave(e) {
    const item = /** @type {HTMLElement} */ (e.target).closest(".todo-item");
    if (item) item.classList.remove("drag-over");
  }

  function onDrop(e) {
    e.preventDefault();
    const targetItem = /** @type {HTMLElement} */ (e.target).closest(".todo-item");
    els.list.querySelectorAll(".todo-item.drag-over").forEach((el) => el.classList.remove("drag-over"));
    if (!dragId || !targetItem) return;
    const targetId = targetItem.dataset.id;
    if (!targetId || targetId === dragId) return;
    const from = todos.findIndex((t) => t.id === dragId);
    const to = todos.findIndex((t) => t.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = todos.splice(from, 1);
    const newTo = todos.findIndex((t) => t.id === targetId);
    todos.splice(newTo, 0, moved);
    save();
    render();
  }

  function onDragEnd() {
    dragId = null;
    els.list.querySelectorAll(".todo-item.dragging, .todo-item.drag-over").forEach((el) => {
      el.classList.remove("dragging", "drag-over");
    });
  }

  // ========== Import / Export ==========
  function exportData() {
    const payload = { version: 2, exportedAt: new Date().toISOString(), todos };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `todo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已导出备份文件");
  }

  function onImportFile(e) {
    const input = /** @type {HTMLInputElement} */ (e.target);
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || ""));
        let list = [];
        if (Array.isArray(data)) list = data;
        else if (data && Array.isArray(data.todos)) list = data.todos;
        else {
          showToast("导入失败：格式不正确", { error: true });
          return;
        }
        const normalized = list.map(normalizeTodo);
        if (!normalized.length) {
          showToast("文件中没有待办", { error: true });
          return;
        }
        const replace = window.confirm(
          `检测到 ${normalized.length} 条待办。\n\n【确定】替换当前全部数据\n【取消】合并到现有列表`
        );
        if (replace) todos = normalized;
        else {
          const map = new Map(todos.map((t) => [t.id, t]));
          normalized.forEach((t) => map.set(t.id, t));
          todos = [...map.values()];
        }
        linkedTodoId = null;
        focusSegmentLogged = 0;
        focusSegmentStart = null;
        save();
        render();
        showToast(replace ? "已替换导入" : "已合并导入");
      } catch {
        showToast("导入失败：JSON 无效", { error: true });
      }
    };
    reader.onerror = () => showToast("读取文件失败", { error: true });
    reader.readAsText(file);
  }

  // ========== Filters ==========
  function isToday(todo) {
    return Boolean(todo.dueDate && todo.dueDate === todayISO());
  }

  function isOverdueTodo(todo) {
    return Boolean(todo.dueDate && !todo.completed && todo.dueDate < todayISO());
  }

  function matchesView(todo) {
    if (viewFilter === "today") return isToday(todo);
    if (viewFilter === "overdue") return isOverdueTodo(todo);
    if (viewFilter === "active") return !todo.completed;
    if (viewFilter === "completed") return todo.completed;
    return true;
  }

  function getFiltered() {
    const q = searchQuery.toLowerCase();
    return todos.filter((t) => {
      if (!matchesView(t)) return false;
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (q) {
        const inText = t.text.toLowerCase().includes(q);
        const inSub = t.subtasks.some((s) => s.text.toLowerCase().includes(q));
        if (!inText && !inSub) return false;
      }
      return true;
    });
  }

  function getSorted(list) {
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      // In overdue view: earliest due first
      if (viewFilter === "overdue" || viewFilter === "today") {
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      }
      return todos.indexOf(a) - todos.indexOf(b);
    });
  }

  // ========== Render ==========
  function renderListHighlightOnly() {
    els.list.querySelectorAll(".todo-item").forEach((el) => {
      const id = el.dataset.id;
      const linked = id === linkedTodoId;
      el.classList.toggle("linked", linked);
      el.classList.toggle("running-task", linked && timerRunning);
      const btn = el.querySelector(".action-btn.focus-btn");
      if (btn) btn.classList.toggle("active", linked && timerRunning);
    });
  }

  function render() {
    const filtered = getSorted(getFiltered());
    const total = todos.length;
    const done = todos.filter((t) => t.completed).length;
    const active = total - done;
    const todayCount = todos.filter((t) => isToday(t) && !t.completed).length;
    const overdueCount = todos.filter((t) => isOverdueTodo(t)).length;
    const focusTotal = todos.reduce((sum, t) => sum + getTodoLiveTime(t.id), 0);
    const pct = total === 0 ? 0 : Math.round((done / total) * 100);

    els.statTotal.textContent = String(total);
    els.statActive.textContent = String(active);
    els.statDone.textContent = String(done);
    els.statToday.textContent = String(todayCount);
    els.statOverdue.textContent = String(overdueCount);
    els.statFocus.textContent = formatDuration(focusTotal);
    els.progressPct.textContent = `${pct}%`;

    els.countAll.textContent = String(total);
    els.countToday.textContent = String(todos.filter(isToday).length);
    els.countOverdue.textContent = String(overdueCount);
    els.countActive.textContent = String(active);
    els.countDone.textContent = String(done);

    const c = 100.53;
    els.progressRing.style.strokeDasharray = String(c);
    els.progressRing.style.strokeDashoffset = String(c - (pct / 100) * c);
    els.clearCompleted.disabled = done === 0;

    updateTimerTaskUI();

    if (filtered.length === 0) {
      els.list.innerHTML = "";
      els.empty.hidden = false;
      const h2 = els.empty.querySelector("h2");
      const p = els.empty.querySelector("p");
      if (searchQuery) {
        h2.textContent = "没有匹配结果";
        p.textContent = "试试其他关键词，或清除搜索";
      } else if (viewFilter === "today") {
        h2.textContent = "今日没有到期任务";
        p.textContent = "给任务设置今天的截止日期吧";
      } else if (viewFilter === "overdue") {
        h2.textContent = "没有逾期任务";
        p.textContent = "很棒，都跟上进度了";
      } else if (viewFilter === "completed") {
        h2.textContent = "还没有完成项";
        p.textContent = "完成任务后会出现在这里";
      } else if (viewFilter === "active") {
        h2.textContent = "全部完成！";
        p.textContent = "休息一下或添加新任务";
      } else if (categoryFilter !== "all") {
        h2.textContent = "该分类暂无待办";
        p.textContent = "换个分类或添加新任务试试";
      } else {
        h2.textContent = "暂无待办";
        p.textContent = "添加第一件事，开始高效的一天吧";
      }
      return;
    }

    els.empty.hidden = true;
    const draggable = canDrag();
    els.list.innerHTML = filtered.map((todo) => todoHTML(todo, draggable)).join("");
  }

  function todoHTML(todo, draggable) {
    const overdue = isOverdueTodo(todo);
    const dueLabel = todo.dueDate
      ? (() => {
          const [, m, d] = todo.dueDate.split("-");
          return `${Number(m)}/${Number(d)}`;
        })()
      : null;
    const expanded = expandedIds.has(todo.id);
    const doneSubs = todo.subtasks.filter((s) => s.completed).length;
    const totalSubs = todo.subtasks.length;
    const linked = linkedTodoId === todo.id;
    const liveTime = getTodoLiveTime(todo.id);
    const classes = [
      "todo-item",
      todo.completed ? "completed" : "",
      todo.pinned ? "pinned" : "",
      linked ? "linked" : "",
      linked && timerRunning ? "running-task" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const catBadge =
      todo.category !== "none"
        ? `<span class="badge badge-cat-${todo.category}">${CATEGORY_LABEL[todo.category]}</span>`
        : "";

    return `
      <li class="${classes}" data-id="${todo.id}">
        <div class="todo-main">
          <button type="button" class="drag-handle" draggable="${draggable}" aria-disabled="${!draggable}" title="${draggable ? "拖拽排序" : "当前视图不可排序"}" aria-label="拖拽排序">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/>
              <circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/>
              <circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>
            </svg>
          </button>
          <button type="button" class="check-btn" aria-label="${todo.completed ? "标记为未完成" : "标记为完成"}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
              <path d="M5 12l5 5L20 7" />
            </svg>
          </button>
          <div class="todo-body">
            <div class="todo-text" role="textbox" aria-label="待办内容">${escapeHtml(todo.text)}</div>
            <div class="todo-meta">
              ${todo.pinned ? `<span class="badge badge-pinned">置顶</span>` : ""}
              ${linked && timerRunning ? `<span class="badge badge-focusing">计时中</span>` : ""}
              <span class="badge badge-priority-${todo.priority}">${{ low: "低", medium: "中", high: "高" }[todo.priority]}优先级</span>
              ${catBadge}
              ${
                dueLabel
                  ? `<span class="badge badge-due${overdue ? " overdue" : ""}">${overdue ? "逾期 " : isToday(todo) ? "今日 " : ""}${dueLabel}</span>`
                  : ""
              }
              ${liveTime > 0 ? `<span class="badge badge-time">${formatDuration(liveTime)}</span>` : ""}
              ${totalSubs ? `<span class="badge badge-subtasks">${doneSubs}/${totalSubs} 步骤</span>` : ""}
            </div>
          </div>
          <div class="todo-actions">
            <button type="button" class="action-btn focus-btn${linked && timerRunning ? " active" : ""}" aria-label="绑定并开始计时" title="${linked ? "暂停/继续此任务" : "绑定并开始专注"}">
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7L8 5z"/>
              </svg>
            </button>
            <button type="button" class="action-btn pin${todo.pinned ? " active" : ""}" aria-label="${todo.pinned ? "取消置顶" : "置顶"}" title="${todo.pinned ? "取消置顶" : "置顶"}">
              <svg viewBox="0 0 24 24" fill="${todo.pinned ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2">
                <path d="M12 2l2.4 7.2H22l-6 4.8 2.4 7.2L12 16.8 5.6 21.2 8 14 2 9.2h7.6L12 2z"/>
              </svg>
            </button>
            <button type="button" class="action-btn subtask-toggle${expanded ? " open" : ""}" aria-label="子任务" title="子任务" aria-expanded="${expanded}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>
              </svg>
            </button>
            <button type="button" class="action-btn delete" aria-label="删除" title="删除">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14zM10 11v6M14 11v6" />
              </svg>
            </button>
          </div>
        </div>
        <div class="subtasks" ${expanded ? "" : "hidden"}>
          ${todo.subtasks.map((s) => subtaskHTML(s)).join("")}
          <form class="subtask-add" autocomplete="off">
            <input type="text" class="subtask-input" placeholder="添加子步骤…" maxlength="120" />
            <button type="submit" class="subtask-add-btn">添加</button>
          </form>
        </div>
      </li>
    `;
  }

  function subtaskHTML(sub) {
    return `
      <div class="subtask-item${sub.completed ? " done" : ""}" data-sub-id="${sub.id}">
        <button type="button" class="subtask-check${sub.completed ? " done" : ""}" data-sub-id="${sub.id}" aria-label="切换子任务">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5L20 7"/></svg>
        </button>
        <span class="subtask-text">${escapeHtml(sub.text)}</span>
        <button type="button" class="subtask-del" data-sub-id="${sub.id}" aria-label="删除子任务">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>
    `;
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
})();
