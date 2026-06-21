const STORAGE_KEY = "sekyeong-legend-save";
const SETTINGS_KEY = "sekyeong-legend-settings";

const JUMPSCARE_SCENES = new Set([
  "stall-death",
  "bad-hide",
  "chase-death",
  "room21-death",
  "studio-file",
  "final-chase",
]);

const ITEM_ICONS = {
  usb: "U",
  memo: "M",
  schedule: "T",
  key23: "K",
  hammer: "H",
  flashlight: "L",
  blueClue: "3",
  redClue: "7",
  yellowClue: "4",
  greenClue: "6",
};

const state = {
  sceneId: STORY.startScene,
  items: new Set(),
  history: [],
  objective: STORY.initialObjective,
};

const settings = {
  jumpscare: true,
  bgm: true,
  sfx: true,
  typing: true,
};

const typing = {
  active: false,
  fullText: "",
  index: 0,
  timer: null,
  token: 0,
  scene: null,
};

const audio = {
  ctx: null,
  bgm: null,
  lastTypeSound: 0,
};

let gameStarted = false;
let lastJumpscareScene = "";

const els = {
  mainMenu: document.getElementById("mainMenu"),
  startGameButton: document.getElementById("startGameButton"),
  jumpscareOverlay: document.getElementById("jumpscareOverlay"),
  itemDetailOverlay: document.getElementById("itemDetailOverlay"),
  itemDetailTitle: document.getElementById("itemDetailTitle"),
  itemDetailText: document.getElementById("itemDetailText"),
  itemDetailClose: document.getElementById("itemDetailClose"),
  stage: document.getElementById("stage"),
  sceneImage: document.getElementById("sceneImage"),
  stageFlash: document.getElementById("stageFlash"),
  stagePulse: document.getElementById("stagePulse"),
  sceneLocation: document.getElementById("sceneLocation"),
  sceneTitle: document.getElementById("sceneTitle"),
  sceneTime: document.getElementById("sceneTime"),
  sceneText: document.getElementById("sceneText"),
  objective: document.getElementById("objective"),
  itemDock: document.getElementById("itemDock"),
  itemSlots: document.getElementById("itemSlots"),
  storyTray: document.querySelector(".story-tray"),
  textPanel: document.querySelector(".text-panel"),
  choicePanel: document.querySelector(".choice-panel"),
  choices: document.getElementById("choices"),
  inventory: document.getElementById("inventory"),
  puzzleForm: document.getElementById("puzzleForm"),
  puzzleLabel: document.getElementById("puzzleLabel"),
  puzzleInput: document.getElementById("puzzleInput"),
  puzzleFeedback: document.getElementById("puzzleFeedback"),
  backButton: document.getElementById("backButton"),
  restartButton: document.getElementById("restartButton"),
  settingControls: {
    jumpscare: [document.getElementById("menuJumpscareToggle"), document.getElementById("gameJumpscareToggle")],
    bgm: [document.getElementById("menuBgmToggle"), document.getElementById("gameBgmToggle")],
    sfx: [document.getElementById("menuSfxToggle"), document.getElementById("gameSfxToggle")],
    typing: [document.getElementById("menuTypingToggle"), document.getElementById("gameTypingToggle")],
  },
};

function save() {
  const payload = {
    sceneId: state.sceneId,
    items: [...state.items],
    history: state.history,
    objective: state.objective,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function load() {
  try {
    const payload = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!payload || !STORY.scenes[payload.sceneId]) return false;
    state.sceneId = payload.sceneId;
    state.items = new Set(payload.items || []);
    state.history = Array.isArray(payload.history) ? payload.history : [];
    state.objective = payload.objective || STORY.initialObjective;
    return true;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return false;
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function loadSettings() {
  try {
    const payload = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (!payload) return;
    Object.keys(settings).forEach((key) => {
      if (typeof payload[key] === "boolean") {
        settings[key] = payload[key];
      }
    });
  } catch {
    localStorage.removeItem(SETTINGS_KEY);
  }
}

function setFreshState() {
  state.sceneId = STORY.startScene;
  state.items = new Set();
  state.history = [];
  state.objective = STORY.initialObjective;
  lastJumpscareScene = "";
}

function resetGame() {
  setFreshState();
  save();
  playChoiceSound();
  render();
}

function getScene() {
  return STORY.scenes[state.sceneId];
}

function addItems(items = []) {
  items.forEach((item) => state.items.add(item));
}

function hasAll(items = []) {
  return items.every((item) => state.items.has(item));
}

function hasAny(items = []) {
  return items.some((item) => state.items.has(item));
}

function canUse(choice) {
  if (choice.requiresItems && !hasAll(choice.requiresItems)) return false;
  if (choice.requiresAnyItem && !hasAny(choice.requiresAnyItem)) return false;
  return true;
}

function startGame({ reset = false } = {}) {
  gameStarted = true;
  if (reset) {
    setFreshState();
    save();
  } else {
    load();
  }

  primeAudio();
  if (settings.bgm) {
    startBgm();
  }

  els.mainMenu.classList.add("is-hidden");
  playChoiceSound();
  render();
}

function goTo(sceneId, options = {}) {
  const current = getScene();
  if (options.reset) {
    resetGame();
    return;
  }

  if (!STORY.scenes[sceneId]) {
    console.warn(`Unknown scene: ${sceneId}`);
    return;
  }

  if (!options.skipHistory && current) {
    state.history.push(state.sceneId);
  }

  addItems(options.addItems);
  state.sceneId = sceneId;

  const next = getScene();
  if (next.objective) {
    state.objective = next.objective;
  }

  save();
  playChoiceSound();
  render();
}

function render() {
  const scene = getScene();
  if (!scene) return;

  typing.token += 1;
  const token = typing.token;
  clearTypingTimer();

  els.stage.dataset.ambience = scene.ambience || "clue";
  els.sceneImage.src = scene.image;
  els.sceneImage.alt = scene.title;
  els.sceneLocation.textContent = scene.location || "";
  els.sceneTitle.textContent = scene.title || "";
  els.sceneTime.textContent = scene.time || "";
  els.objective.textContent = scene.objective || state.objective || "";
  els.backButton.disabled = state.history.length === 0;
  renderItemDock();

  hideInteractions();
  triggerFlash();
  scheduleJumpscare(scene, token);
  startTyping(scene, token);
}

function hideInteractions() {
  els.storyTray.classList.add("is-typing");
  els.choicePanel.hidden = true;
  els.choices.innerHTML = "";
  els.inventory.innerHTML = "";
  els.puzzleForm.hidden = true;
  els.puzzleFeedback.textContent = "";
}

function revealInteractions(scene, token) {
  if (token !== typing.token) return;
  typing.active = false;
  els.sceneText.classList.remove("is-typing");
  els.storyTray.classList.remove("is-typing");
  els.choicePanel.hidden = false;
  renderInventory();
  renderChoices(scene);
  renderPuzzle(scene);
}

function startTyping(scene, token) {
  typing.scene = scene;
  typing.fullText = scene.text || "";
  typing.index = 0;
  els.sceneText.textContent = "";

  if (!settings.typing || !typing.fullText) {
    finishTyping(token);
    return;
  }

  typing.active = true;
  els.sceneText.classList.add("is-typing");

  const tick = () => {
    if (token !== typing.token) return;
    const char = typing.fullText[typing.index];
    typing.index += 1;
    els.sceneText.textContent = typing.fullText.slice(0, typing.index);

    if (char && !/\s/.test(char)) {
      playTypingSound();
    }

    if (typing.index >= typing.fullText.length) {
      finishTyping(token);
      return;
    }

    const next = typing.fullText[typing.index - 1];
    const delay = /[.!?…。]/.test(next) ? 110 : next === "\n" ? 130 : 18;
    typing.timer = window.setTimeout(tick, delay);
  };

  typing.timer = window.setTimeout(tick, 160);
}

function finishTyping(token = typing.token) {
  if (token !== typing.token) return;
  clearTypingTimer();
  els.sceneText.textContent = typing.fullText;
  revealInteractions(typing.scene, token);
}

function clearTypingTimer() {
  if (typing.timer) {
    window.clearTimeout(typing.timer);
    typing.timer = null;
  }
}

function renderInventory() {
  els.inventory.innerHTML = "";
  const items = [...state.items];
  if (items.length === 0) {
    const empty = document.createElement("span");
    empty.className = "chip";
    empty.textContent = "단서 없음";
    els.inventory.append(empty);
    return;
  }

  items.forEach((item) => {
    const chip = document.createElement("span");
    chip.className = `chip ${CLUE_CLASSES[item] || ""}`.trim();
    chip.textContent = ITEM_LABELS[item] || item;
    els.inventory.append(chip);
  });
}

function renderItemDock() {
  const items = [...state.items];
  els.itemDock.hidden = items.length === 0;
  els.itemSlots.innerHTML = "";

  items.forEach((item) => {
    const slot = document.createElement("button");
    slot.className = `item-slot ${CLUE_CLASSES[item] || ""}`.trim();
    slot.type = "button";
    slot.title = ITEM_LABELS[item] || item;
    slot.addEventListener("click", () => openItemDetail(item));

    const icon = document.createElement("span");
    icon.className = "item-icon";
    icon.textContent = ITEM_ICONS[item] || "ITEM";

    const name = document.createElement("span");
    name.className = "item-name";
    name.textContent = ITEM_LABELS[item] || item;

    slot.append(icon, name);
    els.itemSlots.append(slot);
  });
}

function openItemDetail(item) {
  const label = ITEM_LABELS[item] || item;
  const detail = ITEM_DETAILS[item] || "아직 자세한 정보가 없다.";
  els.itemDetailTitle.textContent = label;
  els.itemDetailText.textContent = detail;
  els.itemDetailOverlay.classList.add("is-active");
  els.itemDetailOverlay.setAttribute("aria-hidden", "false");
  playChoiceSound();
}

function closeItemDetail() {
  els.itemDetailOverlay.classList.remove("is-active");
  els.itemDetailOverlay.setAttribute("aria-hidden", "true");
}

function renderChoices(scene) {
  els.choices.innerHTML = "";
  (scene.choices || []).forEach((choice) => {
    const button = document.createElement("button");
    button.className = `choice-button ${choice.tone || ""}`.trim();
    button.type = "button";
    button.textContent = choice.label;
    button.dataset.to = choice.to;
    button.disabled = !canUse(choice);
    button.addEventListener("click", () => {
      goTo(choice.to, {
        addItems: choice.addItems,
        reset: choice.reset,
      });
    });
    els.choices.append(button);
  });
}

function renderPuzzle(scene) {
  const puzzle = scene.puzzle;
  els.puzzleFeedback.textContent = "";
  els.puzzleInput.value = "";

  if (!puzzle) {
    els.puzzleForm.hidden = true;
    return;
  }

  els.puzzleForm.hidden = false;
  els.puzzleLabel.textContent = puzzle.label;
  els.puzzleInput.maxLength = puzzle.length;
  els.puzzleInput.placeholder = "0".repeat(puzzle.length);
}

function submitPuzzle(event) {
  event.preventDefault();
  const scene = getScene();
  const puzzle = scene.puzzle;
  if (!puzzle) return;

  const value = els.puzzleInput.value.trim();
  if (puzzle.requireItems && !hasAll(puzzle.requireItems)) {
    els.puzzleFeedback.textContent = puzzle.lockedMessage;
    playFailSound();
    pulseStage();
    return;
  }

  if (value === puzzle.answer) {
    playUnlockSound();
    goTo(puzzle.successTo);
    return;
  }

  els.puzzleFeedback.textContent = puzzle.failMessage || "틀렸다.";
  playFailSound();
  pulseStage();
}

function triggerFlash() {
  els.stageFlash.classList.remove("is-active");
  requestAnimationFrame(() => {
    els.stageFlash.classList.add("is-active");
  });
}

function pulseStage() {
  els.stagePulse.classList.remove("is-active");
  requestAnimationFrame(() => {
    els.stagePulse.classList.add("is-active");
  });
}

function scheduleJumpscare(scene, token) {
  if (!settings.jumpscare || !JUMPSCARE_SCENES.has(state.sceneId)) return;
  const sceneId = state.sceneId;
  if (lastJumpscareScene === sceneId) return;
  lastJumpscareScene = sceneId;

  window.setTimeout(() => {
    if (token !== typing.token || state.sceneId !== sceneId) return;
    triggerJumpscare();
  }, scene.ambience === "death" ? 240 : 680);
}

function triggerJumpscare() {
  if (!settings.jumpscare) return;
  els.jumpscareOverlay.classList.remove("is-active");
  playJumpscareSound();
  requestAnimationFrame(() => {
    els.jumpscareOverlay.classList.add("is-active");
  });
  window.setTimeout(() => {
    els.jumpscareOverlay.classList.remove("is-active");
  }, 920);
}

function goBack() {
  const previous = state.history.pop();
  if (!previous) return;
  state.sceneId = previous;
  save();
  playChoiceSound();
  render();
}

function ensureAudio() {
  if (!audio.ctx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    audio.ctx = new AudioContext();
  }
  if (audio.ctx.state === "suspended") {
    audio.ctx.resume();
  }
  return audio.ctx;
}

function primeAudio() {
  const ctx = ensureAudio();
  if (!ctx) return;
  playTone(180, 0.04, "sine", 0.012);
}

function playTone(frequency, duration, type = "sine", gainValue = 0.04, delay = 0) {
  if (!settings.sfx && type !== "bgm") return;
  const ctx = ensureAudio();
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type === "bgm" ? "sine" : type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(gainValue, 0.0002), start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function playNoise(duration = 0.24, gainValue = 0.08) {
  if (!settings.sfx) return;
  const ctx = ensureAudio();
  if (!ctx) return;

  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }

  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = gainValue;
  source.connect(gain);
  gain.connect(ctx.destination);
  source.start();
}

function playTypingSound() {
  if (!settings.sfx || !audio.ctx) return;
  const now = performance.now();
  if (now - audio.lastTypeSound < 36) return;
  audio.lastTypeSound = now;
  playTone(620 + Math.random() * 90, 0.026, "triangle", 0.012);
}

function playChoiceSound() {
  playTone(260, 0.055, "triangle", 0.026);
}

function playUnlockSound() {
  playTone(360, 0.08, "sine", 0.034);
  playTone(580, 0.1, "sine", 0.03, 0.07);
}

function playFailSound() {
  playTone(110, 0.14, "sawtooth", 0.032);
  playNoise(0.12, 0.028);
}

function playJumpscareSound() {
  if (!settings.sfx) return;
  playNoise(0.48, 0.2);
  playTone(78, 0.42, "sawtooth", 0.13);
  playTone(420, 0.2, "square", 0.04, 0.04);
}

function startBgm() {
  if (!settings.bgm || audio.bgm) return;
  const ctx = ensureAudio();
  if (!ctx) return;

  const master = ctx.createGain();
  const low = ctx.createOscillator();
  const lowGain = ctx.createGain();
  const high = ctx.createOscillator();
  const highGain = ctx.createGain();

  low.type = "sine";
  low.frequency.value = 48;
  lowGain.gain.value = 0.7;

  high.type = "triangle";
  high.frequency.value = 96;
  high.detune.value = -9;
  highGain.gain.value = 0.32;

  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.052, ctx.currentTime + 1.2);

  low.connect(lowGain);
  high.connect(highGain);
  lowGain.connect(master);
  highGain.connect(master);
  master.connect(ctx.destination);

  low.start();
  high.start();
  audio.bgm = { master, low, high };
}

function stopBgm() {
  if (!audio.bgm || !audio.ctx) return;
  const { master, low, high } = audio.bgm;
  const stopAt = audio.ctx.currentTime + 0.35;
  master.gain.cancelScheduledValues(audio.ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.0001, stopAt);
  low.stop(stopAt + 0.02);
  high.stop(stopAt + 0.02);
  audio.bgm = null;
}

function syncSettingsControls() {
  Object.entries(els.settingControls).forEach(([key, controls]) => {
    controls.forEach((control) => {
      if (control) control.checked = settings[key];
    });
  });
}

function updateSetting(key, value) {
  settings[key] = value;
  saveSettings();
  syncSettingsControls();

  if (key === "bgm") {
    if (value && gameStarted) {
      startBgm();
    } else {
      stopBgm();
    }
  }

  if (key === "typing" && typing.active && !value) {
    finishTyping();
  }
}

function bindSettingsControls() {
  Object.entries(els.settingControls).forEach(([key, controls]) => {
    controls.forEach((control) => {
      if (!control) return;
      control.addEventListener("change", () => updateSetting(key, control.checked));
    });
  });
}

function bindEvents() {
  els.startGameButton.addEventListener("click", () => startGame({ reset: true }));
  els.puzzleForm.addEventListener("submit", submitPuzzle);
  els.backButton.addEventListener("click", goBack);
  els.restartButton.addEventListener("click", resetGame);
  els.itemDetailClose.addEventListener("click", closeItemDetail);
  els.itemDetailOverlay.addEventListener("click", (event) => {
    if (event.target === els.itemDetailOverlay) closeItemDetail();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeItemDetail();
  });
  els.textPanel.addEventListener("click", () => {
    if (typing.active) finishTyping();
  });
}

loadSettings();
load();
syncSettingsControls();
bindSettingsControls();
bindEvents();
