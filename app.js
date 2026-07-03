const STORAGE_KEY = "waybill-scanner-state";
const DEFAULT_STATE = {
  settings: {
    scriptUrl: "https://script.google.com/macros/s/AKfycbxCQvue3c0SZ-htaBWJUfjb56PgagTgmFUsURR6bzaStK2zJ-7vCfF5MlbQg5K2eakbAw/exec",
    speechEnabled: true,
    employeeName: "",
  },
  logs: [],
  pending: [],
};

const COURIER_RULES = [
  {
    courier: "Ninja Van",
    test: (value) => value.startsWith("PHNJ"),
    tone: { frequency: 740, duration: 180, hold: 90 },
  },
  {
    courier: "YTO",
    test: (value) => value.startsWith("200"),
    tone: { frequency: 580, duration: 180, hold: 90 },
  },
  {
    courier: "J&T Express",
    test: (value) => value.startsWith("JT") || /^\d{12}$/.test(value),
    tone: { frequency: 500, duration: 210, hold: 70 },
  },
  {
    courier: "Lazada",
    test: (value) => value.startsWith("MP"),
    tone: { frequency: 660, duration: 170, hold: 80 },
  },
  {
    courier: "SPX",
    test: (value) => /^PH\d+[A-Z]$/.test(value),
    tone: { frequency: 820, duration: 160, hold: 70 },
  },
  {
    courier: "Flash Express",
    test: (value) => value.startsWith("P"),
    tone: { frequency: 900, duration: 130, hold: 60 },
  },
];

const elements = {};
const state = loadState();
let audioContext = null;
let currentHistoryId = 0;
let cachedVoices = [];

boot();

function boot() {
  bindElements();
  restoreState();
  bindEvents();
  renderAll();
  focusScanner();
  setInterval(runAutoSync, 10 * 60 * 1000);
}

function bindElements() {
  elements.connectionStatus = document.getElementById("connectionStatus");
  elements.syncTarget = document.getElementById("syncTarget");
  elements.settingsButton = document.getElementById("settingsButton");
  elements.employeeName = document.getElementById("employeeName");
  elements.scanInput = document.getElementById("scanInput");
  elements.totalScans = document.getElementById("totalScans");
  elements.queuedCount = document.getElementById("queuedCount");
  elements.duplicateCount = document.getElementById("duplicateCount");
  elements.lastSyncStatus = document.getElementById("lastSyncStatus");
  elements.latestResult = document.getElementById("latestResult");
  elements.historyList = document.getElementById("historyList");
  elements.clearHistoryButton = document.getElementById("clearHistoryButton");
  elements.syncNowButton = document.getElementById("syncNowButton");
  elements.settingsDialog = document.getElementById("settingsDialog");
  elements.settingsForm = document.getElementById("settingsForm");
  elements.scriptUrl = document.getElementById("scriptUrl");
  elements.speechEnabled = document.getElementById("speechEnabled");
  elements.historyItemTemplate = document.getElementById("historyItemTemplate");
  currentHistoryId = state.logs.reduce((max, record) => Math.max(max, record.id), 0);
}

function bindEvents() {
  elements.scanInput.addEventListener("keydown", onScanKeyDown);
  elements.employeeName.addEventListener("input", onEmployeeNameChange);
  elements.settingsButton.addEventListener("click", openSettings);
  elements.settingsForm.addEventListener("submit", saveSettings);
  elements.clearHistoryButton.addEventListener("click", clearHistory);
  elements.syncNowButton.addEventListener("click", handleSyncClick);
  window.addEventListener("online", handleConnectionChange);
  window.addEventListener("offline", handleConnectionChange);
  window.addEventListener("focus", () => {
    focusScanner();
  });
  if ("speechSynthesis" in window) {
    window.speechSynthesis.onvoiceschanged = cacheVoices;
    cacheVoices();
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return structuredClone(DEFAULT_STATE);
    }

    const parsed = JSON.parse(raw);
    return {
      settings: { ...DEFAULT_STATE.settings, ...parsed.settings },
      logs: Array.isArray(parsed.logs) ? parsed.logs : Array.isArray(parsed.records) ? parsed.records : [],
      pending: Array.isArray(parsed.pending) ? parsed.pending : [],
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function restoreState() {
  elements.scriptUrl.value = state.settings.scriptUrl;
  elements.speechEnabled.checked = state.settings.speechEnabled;
  elements.employeeName.value = state.settings.employeeName || "";
  elements.syncTarget.textContent = state.settings.scriptUrl ? "Sync ready" : "Not configured";
  handleConnectionChange();
}

function renderAll() {
  elements.totalScans.textContent = String(state.logs.length);
  elements.queuedCount.textContent = String(state.pending.length);
  elements.duplicateCount.textContent = String(state.logs.filter((record) => record.isDuplicate).length);
  elements.historyList.innerHTML = "";

  const recentRecords = state.logs.slice(-8).reverse();
  for (const record of recentRecords) {
    elements.historyList.appendChild(renderHistoryItem(record));
  }

  if (state.logs.length === 0) {
    elements.latestResult.className = "empty-state";
    elements.latestResult.textContent = "No scans yet. Start scanning to see results.";
  } else {
    elements.latestResult.replaceChildren(renderResultCard(state.logs[state.logs.length - 1]));
  }
}

function renderHistoryItem(record) {
  const fragment = elements.historyItemTemplate.content.cloneNode(true);
  fragment.querySelector(".waybill").textContent = record.waybill;
  fragment.querySelector(".meta").textContent = `${record.employeeName || "Unknown"} | ${record.courier} | ${formatTime(record.scannedAt)} | ${record.status}`;
  const badge = fragment.querySelector(".badge");
  badge.textContent = record.isDuplicate ? "Duplicate" : record.courier;
  badge.classList.add(record.isDuplicate ? "bad" : "ok");
  return fragment;
}

function renderResultCard(record) {
  const card = document.createElement("article");
  card.className = "result-card";

  const title = document.createElement("div");
  title.className = "result-title";

  const heading = document.createElement("div");
  heading.innerHTML = `<strong>${record.waybill}</strong><p class="meta">${formatTime(record.scannedAt)}</p>`;

  const badge = document.createElement("span");
  badge.className = `badge ${record.isDuplicate ? "bad" : "ok"}`;
  badge.textContent = record.isDuplicate ? "Duplicate Waybill" : record.courier;

  title.append(heading, badge);

  const details = document.createElement("div");
  details.innerHTML = `
    <p><strong>Employee:</strong> ${record.employeeName || "Unknown"}</p>
    <p><strong>Courier:</strong> ${record.courier}</p>
    <p><strong>Saved:</strong> ${record.status}</p>
    <p><strong>Source:</strong> ${record.source}</p>
  `;

  card.append(title, details);
  return card;
}

async function onScanKeyDown(event) {
  if (event.key !== "Enter") {
    return;
  }

  event.preventDefault();
  const rawValue = elements.scanInput.value.trim().toUpperCase();
  const employeeName = elements.employeeName.value.trim();
  elements.scanInput.value = "";

  if (!rawValue) {
    return;
  }

  const duplicate = state.logs.some((record) => record.waybill === rawValue) || state.pending.some((record) => record.waybill === rawValue);
  const courier = classifyCourier(rawValue);
  const record = {
    id: ++currentHistoryId,
    waybill: rawValue,
    courier,
    scannedAt: new Date().toISOString(),
    employeeName: employeeName || "Unknown",
    isDuplicate: duplicate,
    status: duplicate ? "duplicate" : "pending",
    source: navigator.onLine ? "online scan" : "offline scan",
  };

  state.logs.push(record);

  if (!duplicate) {
    state.pending.push(record);
  }

  saveState();
  renderAll();
  await announce(record);

  focusScanner();
}

function classifyCourier(value) {
  for (const rule of COURIER_RULES) {
    if (rule.test(value)) {
      return rule.courier;
    }
  }

  return "Others";
}

async function announce(record) {
  if (record.isDuplicate) {
    await speak("Duplicate Waybill found", { frequency: 220, duration: 350, hold: 120, repeats: 2 });
    return;
  }

  const rule = COURIER_RULES.find((entry) => entry.courier === record.courier);
  const tone = rule?.tone ?? { frequency: 620, duration: 170, hold: 70 };
  await speak(record.courier, tone);
}

async function speak(text, tone) {
  playTone(tone.frequency, tone.duration, tone.hold, tone.repeats ?? 1);

  if (!state.settings.speechEnabled || !("speechSynthesis" in window)) {
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.5;
  utterance.pitch = 1.3;
  utterance.volume = 1;
  utterance.voice = getFemaleVoice();
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);

  await new Promise((resolve) => {
    utterance.onend = resolve;
    utterance.onerror = resolve;
  });
}

function cacheVoices() {
  if (!("speechSynthesis" in window)) {
    cachedVoices = [];
    return;
  }

  cachedVoices = window.speechSynthesis.getVoices();
}

function getFemaleVoice() {
  if (cachedVoices.length === 0 && "speechSynthesis" in window) {
    cacheVoices();
  }

  const femalePatterns = [
    /female/i,
    /samantha/i,
    /victoria/i,
    /karen/i,
    /zira/i,
    /jenny/i,
    /microsoft.*zira/i,
    /google uk english female/i,
  ];

  return (
    cachedVoices.find((voice) => femalePatterns.some((pattern) => pattern.test(voice.name))) ||
    cachedVoices.find((voice) => voice.default) ||
    cachedVoices[0] ||
    null
  );
}

function playTone(frequency, duration, hold = 70, repeats = 1) {
  if (!frequency || !duration) {
    return;
  }

  ensureAudioContext();
  if (!audioContext) {
    return;
  }

  let startAt = audioContext.currentTime;
  for (let index = 0; index < repeats; index += 1) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.value = 0.001;
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(startAt);
    gain.gain.exponentialRampToValueAtTime(0.18, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration / 1000);
    oscillator.stop(startAt + duration / 1000 + 0.02);
    startAt += (duration + hold) / 1000;
  }
}

function ensureAudioContext() {
  if (!audioContext) {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    audioContext = context;
  }

  if (audioContext.state === "suspended") {
    audioContext.resume().catch(() => {});
  }
}

async function postRecord(scriptUrl, record) {
  return new Promise((resolve, reject) => {
    const callbackName = `waybillSync_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const url = new URL(scriptUrl);
    url.searchParams.set("mode", "append");
    url.searchParams.set("waybill", record.waybill);
    url.searchParams.set("courier", record.courier);
  url.searchParams.set("scannedAt", record.scannedAt);
  url.searchParams.set("employeeName", record.employeeName);
  url.searchParams.set("duplicate", String(record.isDuplicate));
  url.searchParams.set("source", record.source);
    url.searchParams.set("callback", callbackName);

    const script = document.createElement("script");
    const cleanup = () => {
      delete window[callbackName];
      script.remove();
    };

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Sync request timed out"));
    }, 12000);

    window[callbackName] = (payload) => {
      window.clearTimeout(timeout);
      cleanup();
      if (!payload || payload.ok === false) {
        reject(new Error(payload?.error || "Sync failed"));
        return;
      }

      resolve(payload);
    };

    script.onerror = () => {
      window.clearTimeout(timeout);
      cleanup();
      reject(new Error("Unable to reach Google Sheets sync endpoint"));
    };

    script.src = url.toString();
    document.head.appendChild(script);
  });
}

function openSettings() {
  elements.settingsDialog.showModal();
}

function saveSettings(event) {
  event.preventDefault();
  state.settings.scriptUrl = elements.scriptUrl.value.trim();
  state.settings.speechEnabled = elements.speechEnabled.checked;
  elements.syncTarget.textContent = state.settings.scriptUrl ? "Sync ready" : "Not configured";
  saveState();
  elements.settingsDialog.close();
}

function clearHistory() {
  if (!confirm("Clear local scan history and queued records?")) {
    return;
  }

  state.logs = [];
  state.pending = [];
  currentHistoryId = 0;
  saveState();
  renderAll();
}

function handleConnectionChange() {
  const online = navigator.onLine;
  const hasTarget = Boolean(state.settings.scriptUrl.trim());
  elements.connectionStatus.textContent = online ? "Online" : "Offline";
  elements.connectionStatus.style.color = online ? "var(--success)" : "var(--warning)";
  if (!hasTarget) {
    elements.syncTarget.textContent = "Not configured";
  } else {
    elements.syncTarget.textContent = online ? "Ready for manual sync" : "Will sync when you click sync";
  }
}

async function handleSyncClick() {
  const pendingSnapshot = structuredClone(state.pending);
  const logsSnapshot = structuredClone(state.logs);
  const batchStamp = buildBatchStamp();
  const exportFiles = [
    {
      filename: `waybill-pending-${batchStamp}.txt`,
      content: buildTabSeparatedExport(pendingSnapshot, {
        title: "Pending Waybills",
        generatedAt: new Date().toISOString(),
      }),
    },
    {
      filename: `waybill-logs-${batchStamp}.txt`,
      content: buildTabSeparatedExport(logsSnapshot, {
        title: "Waybill Logs",
        generatedAt: new Date().toISOString(),
      }),
    },
  ];

  if (pendingSnapshot.length === 0) {
    downloadBatchFiles(exportFiles);
    elements.lastSyncStatus.textContent = "Exported logs, no pending items to upload.";
    return;
  }

  const uploadResult = await uploadPendingRecords({ updateStatus: true, mode: "manual" });
  downloadBatchFiles([
    {
      filename: `waybill-pending-${batchStamp}.txt`,
      content: buildTabSeparatedExport(uploadResult.stillPending, {
        title: "Pending Waybills",
        generatedAt: new Date().toISOString(),
      }),
    },
    {
      filename: `waybill-logs-${batchStamp}.txt`,
      content: buildTabSeparatedExport(state.logs, {
        title: "Waybill Logs",
        generatedAt: new Date().toISOString(),
      }),
    },
  ]);

  elements.lastSyncStatus.textContent = uploadResult.stillPending.length === 0 ? "Uploaded and exported this batch." : "Some items stayed pending after sync.";
}

async function runAutoSync() {
  if (!navigator.onLine || !state.settings.scriptUrl.trim() || state.pending.length === 0) {
    return;
  }

  await uploadPendingRecords({ updateStatus: false, mode: "auto" });
}

async function uploadPendingRecords({ updateStatus, mode }) {
  if (state.isSyncing) {
    return { stillPending: [...state.pending], mode };
  }

  if (!navigator.onLine || !state.settings.scriptUrl.trim() || state.pending.length === 0) {
    return { stillPending: [...state.pending], mode };
  }

  state.isSyncing = true;
  const scriptUrl = state.settings.scriptUrl.trim();
  const queue = structuredClone(state.pending);
  const stillPending = [];

  try {
    for (const record of queue) {
      try {
        const response = await postRecord(scriptUrl, record);
        if (response.duplicate) {
          record.isDuplicate = true;
          record.status = "duplicate";
          const liveRecord = state.logs.find((entry) => entry.id === record.id);
          if (liveRecord) {
            liveRecord.isDuplicate = true;
            liveRecord.status = "duplicate";
          }
          continue;
        }

        record.status = "saved";
        const liveRecord = state.logs.find((entry) => entry.id === record.id);
        if (liveRecord) {
          liveRecord.status = "saved";
        }
      } catch {
        record.status = "not_saved";
        const liveRecord = state.logs.find((entry) => entry.id === record.id);
        if (liveRecord) {
          liveRecord.status = "not_saved";
        }
        stillPending.push(record);
      }
    }

    state.pending = stillPending;
    saveState();
    renderAll();

    if (updateStatus) {
      elements.lastSyncStatus.textContent = stillPending.length === 0
        ? `Synced ${mode} batch.`
        : `Some items stayed pending after ${mode} sync.`;
    }

    return { stillPending, mode };
  } finally {
    state.isSyncing = false;
  }
}

function downloadBatchFiles(files) {
  for (const file of files) {
    downloadTextFile(file.filename, file.content, "text/plain");
  }
}

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildBatchStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-") + "_" + [pad(date.getHours()), pad(date.getMinutes()), pad(date.getSeconds())].join("-");
}

function buildTabSeparatedExport(records, { title, generatedAt }) {
  const headers = ["Saved At", "Employee Name", "Waybill", "Courier", "Scanned At", "Source", "Status"];
  const lines = [
    `${title}`,
    `Generated At\t${generatedAt}`,
    `Count\t${records.length}`,
    "",
    headers.join("\t"),
    ...records.map((record) => [
      formatExportDate(record.savedAt || record.scannedAt || generatedAt),
      record.employeeName || "Unknown",
      record.waybill || "",
      record.courier || "",
      record.scannedAt || "",
      record.source || "",
      record.status || "",
    ].map(escapeTabValue).join("\t")),
  ];

  return `${lines.join("\r\n")}\r\n`;
}

function escapeTabValue(value) {
  return String(value).replace(/\r?\n/g, " ").replace(/\t/g, "    ");
}

function formatExportDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function focusScanner() {
  setTimeout(() => elements.scanInput.focus(), 0);
}

function onEmployeeNameChange() {
  state.settings.employeeName = elements.employeeName.value.trim();
  saveState();
}

function formatTime(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
