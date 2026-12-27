(() => {
  "use strict";

  const STORAGE_KEY = "quota_wheel_state_v1";
  const DARK_INK = "#1D1B18";
  const LIGHT_INK = "#FAF7F2";
  const LAST_ITEM_TEXT = "ดีใจด้วยคุณได้ของประเภทนี้ชิ้นสุดท้ายแล้ว ต้องการรับหรือไม่";

  const DEFAULT_ITEMS = [
    { name: "แก้วน้ำมินิมอล", qty: 2 },
    { name: "สมุดโน้ต", qty: 3 },
    { name: "กระเป๋าผ้า", qty: 1 },
    { name: "คูปองกาแฟ", qty: 2 }
  ];

  const els = {
    canvas: document.getElementById("wheelCanvas"),
    spinBtn: document.getElementById("spinBtn"),
    spinCenterBtn: document.getElementById("spinCenterBtn"),
    emptyWheelState: document.getElementById("emptyWheelState"),
    activeCount: document.getElementById("activeCount"),
    remainingTotal: document.getElementById("remainingTotal"),
    statusText: document.getElementById("statusText"),
    addForm: document.getElementById("addForm"),
    itemName: document.getElementById("itemName"),
    itemQty: document.getElementById("itemQty"),
    formError: document.getElementById("formError"),
    itemList: document.getElementById("itemList"),
    emptyListHint: document.getElementById("emptyListHint"),
    historyList: document.getElementById("historyList"),
    emptyHistoryHint: document.getElementById("emptyHistoryHint"),
    resetCountsBtn: document.getElementById("resetCountsBtn"),
    clearAllBtn: document.getElementById("clearAllBtn"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    saveBtn: document.getElementById("saveBtn"),
    saveStatus: document.getElementById("saveStatus"),
    undoBtn: document.getElementById("undoBtn"),
    soundToggle: document.getElementById("soundToggle"),
    soundIcon: document.getElementById("soundIcon"),
    soundLabel: document.getElementById("soundLabel"),
    confirmModal: document.getElementById("confirmModal"),
    modalSwatch: document.getElementById("modalSwatch"),
    modalBadge: document.getElementById("modalBadge"),
    modalTitle: document.getElementById("modalTitle"),
    modalMessage: document.getElementById("modalMessage"),
    modalMeta: document.getElementById("modalMeta"),
    acceptBtn: document.getElementById("acceptBtn"),
    rejectBtn: document.getElementById("rejectBtn"),
    toast: document.getElementById("toast")
  };

  const ctx = els.canvas.getContext("2d");

  let state = {
    items: [],
    history: [],
    soundEnabled: true,
    rotation: 0
  };

  let isSpinning = false;
  let pendingItemId = null;
  let undoStack = [];
  let audioCtx = null;
  let toastTimer = null;

  /* ---------- Color & Contrast Helpers (WCAG 2.1) ---------- */

  function hslToRgb(h, s, l) {
    const sNorm = s / 100;
    const lNorm = l / 100;
    const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = lNorm - c / 2;

    let rPrime = 0;
    let gPrime = 0;
    let bPrime = 0;

    if (h < 60) [rPrime, gPrime, bPrime] = [c, x, 0];
    else if (h < 120) [rPrime, gPrime, bPrime] = [x, c, 0];
    else if (h < 180) [rPrime, gPrime, bPrime] = [0, c, x];
    else if (h < 240) [rPrime, gPrime, bPrime] = [0, x, c];
    else if (h < 300) [rPrime, gPrime, bPrime] = [x, 0, c];
    else [rPrime, gPrime, bPrime] = [c, 0, x];

    return {
      r: Math.round((rPrime + m) * 255),
      g: Math.round((gPrime + m) * 255),
      b: Math.round((bPrime + m) * 255)
    };
  }

  function rgbToHex(r, g, b) {
    return (
      "#" +
      [r, g, b]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function hexToRgb(hex) {
    const cleaned = hex.replace("#", "");
    const value = parseInt(cleaned, 16);
    return {
      r: (value >> 16) & 255,
      g: (value >> 8) & 255,
      b: value & 255
    };
  }

  function srgbToLinear(channel) {
    const v = channel / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function getLuminance({ r, g, b }) {
    return (
      0.2126 * srgbToLinear(r) +
      0.7152 * srgbToLinear(g) +
      0.0722 * srgbToLinear(b)
    );
  }

  function getContrastRatio(hexA, hexB) {
    const lumA = getLuminance(hexToRgb(hexA));
    const lumB = getLuminance(hexToRgb(hexB));
    const lighter = Math.max(lumA, lumB);
    const darker = Math.min(lumA, lumB);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function pickAccessibleTextColor(bgHex) {
    const darkContrast = getContrastRatio(bgHex, DARK_INK);
    const lightContrast = getContrastRatio(bgHex, LIGHT_INK);
    return darkContrast >= lightContrast ? DARK_INK : LIGHT_INK;
  }

  function hueDistance(a, b) {
    const diff = Math.abs(a - b) % 360;
    return Math.min(diff, 360 - diff);
  }

  function generatePleasantColor(existingHues = []) {
    let bestCandidate = null;
    let bestScore = -1;

    for (let attempt = 0; attempt < 24; attempt++) {
      const h = Math.floor(Math.random() * 360);
      const s = 34 + Math.floor(Math.random() * 36); // muted to balanced saturation
      const l = 34 + Math.floor(Math.random() * 40); // avoid extreme black or near-white
      const rgb = hslToRgb(h, s, l);
      const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      const textColor = pickAccessibleTextColor(hex);
      const contrast = getContrastRatio(hex, textColor);

      if (contrast < 4.5) continue;

      const minDist =
        existingHues.length === 0
          ? 180
          : Math.min(...existingHues.map((eh) => hueDistance(eh, h)));

      const score = minDist + contrast * 2;
      if (score > bestScore) {
        bestScore = score;
        bestCandidate = { color: hex, textColor, hue: h };
      }

      if (minDist >= 42) break;
    }

    if (bestCandidate) return bestCandidate;

    const fallbackHex = "#4A6B62";
    return {
      color: fallbackHex,
      textColor: pickAccessibleTextColor(fallbackHex),
      hue: 164
    };
  }

  /* ---------- Randomness & IDs ---------- */

  function randomFloat() {
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint32Array(1);
      window.crypto.getRandomValues(arr);
      return arr[0] / (0xffffffff + 1);
    }
    return Math.random();
  }

  function makeId() {
    return (
      Date.now().toString(36) +
      "-" +
      Math.floor(randomFloat() * 1e6).toString(36)
    );
  }

  /* ---------- Sound Effects (Web Audio API) ---------- */

  function ensureAudio() {
    if (!state.soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTick() {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.032);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  function playChime() {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /* ---------- Storage ---------- */

  function saveState(showFeedback = false) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      const now = new Date();
      const timeStr = now.toLocaleTimeString("th-TH", {
        hour: "2-digit",
        minute: "2-digit"
      });
      els.saveStatus.textContent = `บันทึกล่าสุด ${timeStr}`;
      if (showFeedback) {
        showToast("บันทึกข้อมูลเรียบร้อยแล้ว");
      }
    } catch {
      els.saveStatus.textContent = "บันทึกไม่สำเร็จ";
      if (showFeedback) {
        showToast("ไม่สามารถบันทึกลงเบราว์เซอร์ได้");
      }
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.items)) {
          state.items = parsed.items.map((item) => {
            const color = typeof item.color === "string" ? item.color : "#4A6B62";
            const total = Math.max(1, Number(item.total) || 1);
            const remaining = Math.min(total, Math.max(0, Number(item.remaining) || 0));
            return {
              id: item.id || makeId(),
              name: String(item.name || "").trim() || "รายการ",
              total,
              remaining,
              color,
              textColor: pickAccessibleTextColor(color),
              hue: typeof item.hue === "number" ? item.hue : 0
            };
          });
          state.history = Array.isArray(parsed.history) ? parsed.history : [];
          state.soundEnabled = parsed.soundEnabled !== false;
          state.rotation = typeof parsed.rotation === "number" ? parsed.rotation : 0;
          return;
        }
      }
    } catch {
      // Fallback to starter items below
    }

    const usedHues = [];
    state.items = DEFAULT_ITEMS.map((seed) => {
      const generated = generatePleasantColor(usedHues);
      usedHues.push(generated.hue);
      return {
        id: makeId(),
        name: seed.name,
        total: seed.qty,
        remaining: seed.qty,
        color: generated.color,
        textColor: generated.textColor,
        hue: generated.hue
      };
    });
    saveState(false);
  }

  /* ---------- UI Helpers ---------- */

  function getActiveItems() {
    return state.items.filter((item) => item.remaining > 0);
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  function truncateText(text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + "…";
  }

  function updateSoundUI() {
    els.soundToggle.setAttribute("aria-pressed", String(state.soundEnabled));
    els.soundIcon.textContent = state.soundEnabled ? "🔊" : "🔇";
    els.soundLabel.textContent = state.soundEnabled ? "เสียงเปิด" : "เสียงปิด";
  }

  /* ---------- Wheel Drawing ---------- */

  function drawWheel() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = els.canvas.getBoundingClientRect();
    const cssSize = Math.max(260, Math.round(rect.width || 460));
    const targetPx = Math.round(cssSize * dpr);

    if (els.canvas.width !== targetPx || els.canvas.height !== targetPx) {
      els.canvas.width = targetPx;
      els.canvas.height = targetPx;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const cx = cssSize / 2;
    const cy = cssSize / 2;
    const radius = cssSize / 2 - 10;
    const active = getActiveItems();

    if (active.length === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#E8E2D8";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#CFC6B8";
      ctx.stroke();
      ctx.restore();
      return;
    }

    const sliceAngle = (Math.PI * 2) / active.length;

    // Draw slices
    active.forEach((item, index) => {
      const start = state.rotation + index * sliceAngle;
      const end = start + sliceAngle;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = item.color;
      ctx.fill();

      // Subtle hairline divider between slices
      if (active.length > 1) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(247, 244, 238, 0.72)";
        ctx.stroke();
      }

      // Label inside slice
      const mid = start + sliceAngle / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(mid);

      ctx.fillStyle = item.textColor;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";

      const fontSize =
        active.length <= 4
          ? 18
          : active.length <= 8
          ? 15
          : active.length <= 14
          ? 13
          : 11;

      const labelRadius = radius - 22;
      const maxTextWidth = radius - 86;

      ctx.font = `600 ${fontSize}px "IBM Plex Sans Thai", -apple-system, sans-serif`;
      const nameText = truncateText(item.name, maxTextWidth);
      ctx.fillText(nameText, labelRadius, -6);

      ctx.font = `500 ${Math.max(10, fontSize - 3)}px "IBM Plex Sans Thai", -apple-system, sans-serif`;
      ctx.globalAlpha = 0.88;
      ctx.fillText(`เหลือ ${item.remaining} ชิ้น`, labelRadius, fontSize * 0.72);
      ctx.restore();
    });

    // Crisp outer rim
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#F7F4EE";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#C6BCB0";
    ctx.stroke();

    ctx.restore();
  }

  /* ---------- Rendering ---------- */

  function render() {
    const active = getActiveItems();
    const totalRemaining = active.reduce((sum, item) => sum + item.remaining, 0);

    els.activeCount.textContent = active.length;
    els.remainingTotal.textContent = totalRemaining;

    const hasActive = active.length > 0;
    els.emptyWheelState.hidden = hasActive;
    els.spinBtn.disabled = isSpinning || !hasActive;
    els.spinCenterBtn.disabled = isSpinning || !hasActive;
    els.spinCenterBtn.hidden = !hasActive;
    els.undoBtn.disabled = isSpinning || undoStack.length === 0;

    renderItemList();
    renderHistory();
    drawWheel();
  }

  function renderItemList() {
    els.itemList.innerHTML = "";
    els.emptyListHint.hidden = state.items.length > 0;

    state.items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "item-row" + (item.remaining === 0 ? " is-empty" : "");

      const swatchBtn = document.createElement("button");
      swatchBtn.type = "button";
      swatchBtn.className = "swatch-btn";
      swatchBtn.style.backgroundColor = item.color;
      swatchBtn.style.color = item.textColor;
      swatchBtn.title = "คลิกเพื่อสุ่มสีใหม่";
      swatchBtn.textContent = "↻";
      swatchBtn.addEventListener("click", () => rerollColor(item.id));

      const info = document.createElement("div");
      info.className = "item-info";

      const nameEl = document.createElement("span");
      nameEl.className = "item-name";
      nameEl.textContent = item.name;

      const subEl = document.createElement("span");
      subEl.className = "item-sub";
      subEl.textContent =
        item.remaining === 0
          ? "ครบจำนวนแล้ว (นำออกจากวงล้อ)"
          : `คงเหลือ ${item.remaining} จาก ${item.total} ชิ้น`;

      info.append(nameEl, subEl);

      const qtyCtrl = document.createElement("div");
      qtyCtrl.className = "qty-control";

      const minusBtn = document.createElement("button");
      minusBtn.type = "button";
      minusBtn.className = "qty-btn";
      minusBtn.textContent = "−";
      minusBtn.title = "ลดจำนวน 1";
      minusBtn.disabled = item.remaining <= 0 || isSpinning;
      minusBtn.addEventListener("click", () => adjustQty(item.id, -1));

      const qtyVal = document.createElement("span");
      qtyVal.className = "qty-value";
      qtyVal.textContent = `${item.remaining}`;

      const plusBtn = document.createElement("button");
      plusBtn.type = "button";
      plusBtn.className = "qty-btn";
      plusBtn.textContent = "+";
      plusBtn.title = "เพิ่มจำนวน 1";
      plusBtn.disabled = isSpinning;
      plusBtn.addEventListener("click", () => adjustQty(item.id, 1));

      qtyCtrl.append(minusBtn, qtyVal, plusBtn);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "delete-btn";
      delBtn.textContent = "✕";
      delBtn.title = `ลบ ${item.name}`;
      delBtn.disabled = isSpinning;
      delBtn.addEventListener("click", () => deleteItem(item.id));

      li.append(swatchBtn, info, qtyCtrl, delBtn);
      els.itemList.append(li);
    });
  }

  function renderHistory() {
    els.historyList.innerHTML = "";
    els.emptyHistoryHint.hidden = state.history.length > 0;

    state.history.forEach((entry) => {
      const li = document.createElement("li");
      li.className = "history-item";

      const left = document.createElement("div");
      left.className = "history-left";

      const dot = document.createElement("span");
      dot.className = "history-dot";
      dot.style.backgroundColor = entry.color || "#4A6B62";

      const name = document.createElement("span");
      name.className = "history-name";
      name.textContent = entry.name;

      left.append(dot, name);

      if (entry.wasLast) {
        const tag = document.createElement("span");
        tag.className = "history-tag";
        tag.textContent = "ชิ้นสุดท้าย";
        left.append(tag);
      }

      const time = document.createElement("span");
      time.className = "history-time";
      time.textContent = entry.time;

      li.append(left, time);
      els.historyList.append(li);
    });
  }

  /* ---------- Actions ---------- */

  function addItem(rawName, rawQty) {
    const name = rawName.trim();
    const qty = parseInt(rawQty, 10);

    if (!name) {
      els.formError.textContent = "กรุณากรอกชื่อประเภท";
      els.formError.hidden = false;
      els.itemName.focus();
      return;
    }

    if (!Number.isInteger(qty) || qty < 1) {
      els.formError.textContent = "จำนวนชิ้นต้องเป็นเลขตั้งแต่ 1 ขึ้นไป";
      els.formError.hidden = false;
      els.itemQty.focus();
      return;
    }

    els.formError.hidden = true;

    const existingHues = state.items.map((i) => i.hue);
    const { color, textColor, hue } = generatePleasantColor(existingHues);

    state.items.push({
      id: makeId(),
      name,
      total: qty,
      remaining: qty,
      color,
      textColor,
      hue
    });

    els.itemName.value = "";
    els.itemQty.value = "1";
    els.itemName.focus();

    saveState(false);
    render();
    showToast(`เพิ่ม "${name}" (${qty} ชิ้น)`);
  }

  function rerollColor(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    const otherHues = state.items.filter((i) => i.id !== id).map((i) => i.hue);
    const generated = generatePleasantColor(otherHues);
    item.color = generated.color;
    item.textColor = generated.textColor;
    item.hue = generated.hue;
    saveState(false);
    render();
  }

  function adjustQty(id, delta) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    const nextRemaining = Math.max(0, item.remaining + delta);
    if (nextRemaining === item.remaining) return;
    item.remaining = nextRemaining;
    if (nextRemaining > item.total) {
      item.total = nextRemaining;
    }
    saveState(false);
    render();
  }

  function deleteItem(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;
    state.items = state.items.filter((i) => i.id !== id);
    saveState(false);
    render();
    showToast(`ลบ "${item.name}" แล้ว`);
  }

  function resetCounts() {
    if (state.items.length === 0) return;
    state.items.forEach((item) => {
      item.remaining = item.total;
    });
    saveState(false);
    render();
    els.statusText.textContent = "รีเซ็ตจำนวนทั้งหมดแล้ว";
    showToast("รีเซ็ตจำนวนชิ้นกลับเป็นค่าเริ่มต้นแล้ว");
  }

  function clearAll() {
    if (state.items.length === 0) return;
    const ok = window.confirm("ต้องการล้างรายการทั้งหมดออกจากวงล้อหรือไม่?");
    if (!ok) return;
    state.items = [];
    undoStack = [];
    saveState(false);
    render();
    els.statusText.textContent = "ล้างรายการทั้งหมดแล้ว";
  }

  function clearHistory() {
    if (state.history.length === 0) return;
    state.history = [];
    saveState(false);
    render();
    showToast("ล้างประวัติการรับแล้ว");
  }

  function undoLastConfirm() {
    if (undoStack.length === 0 || isSpinning) return;
    const prev = undoStack.pop();
    const item = state.items.find((i) => i.id === prev.itemId);
    if (item) {
      item.remaining = prev.prevRemaining;
      item.total = Math.max(item.total, item.remaining);
    }
    if (state.history.length > 0 && state.history[0].id === prev.historyId) {
      state.history.shift();
    }
    saveState(false);
    render();
    els.statusText.textContent = `ย้อนกลับรายการ "${prev.name}" แล้ว`;
    showToast("ย้อนกลับการยืนยันล่าสุดแล้ว");
  }

  /* ---------- Spin Engine ---------- */

  function normalizeAngle(rad) {
    const full = Math.PI * 2;
    return ((rad % full) + full) % full;
  }

  function spin() {
    const active = getActiveItems();
    if (isSpinning || active.length === 0) return;

    isSpinning = true;
    els.spinBtn.disabled = true;
    els.spinCenterBtn.disabled = true;
    els.undoBtn.disabled = true;
    els.statusText.textContent = "กำลังหมุนวงล้อ...";

    const sliceAngle = (Math.PI * 2) / active.length;
    const chosenIndex = Math.floor(randomFloat() * active.length);
    const chosenItem = active[chosenIndex];

    // Land comfortably inside the chosen slice (never right on a border)
    const offsetInSlice = sliceAngle * (0.18 + randomFloat() * 0.64);
    const pointerAngle = Math.PI * 1.5; // 12 o'clock on canvas

    const desiredMod = normalizeAngle(
      pointerAngle - (chosenIndex * sliceAngle + offsetInSlice)
    );
    const currentMod = normalizeAngle(state.rotation);
    const deltaMod = normalizeAngle(desiredMod - currentMod);
    const extraTurns = 5 + Math.floor(randomFloat() * 3);

    const startRotation = state.rotation;
    const totalDelta = extraTurns * Math.PI * 2 + deltaMod;
    const targetRotation = startRotation + totalDelta;
    const duration = 4200 + Math.floor(randomFloat() * 600);
    const startTime = performance.now();

    let lastTickStep = Math.floor(
      normalizeAngle(pointerAngle - startRotation) / sliceAngle
    );

    function frame(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Smooth cubic/quartic deceleration
      const eased = 1 - Math.pow(1 - t, 4);
      state.rotation = startRotation + totalDelta * eased;

      const tickStep = Math.floor(
        ((pointerAngle - state.rotation) / sliceAngle)
      );
      if (tickStep !== lastTickStep) {
        lastTickStep = tickStep;
        if (active.length > 1) playTick();
      }

      drawWheel();

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        state.rotation = normalizeAngle(targetRotation);
        isSpinning = false;
        saveState(false);
        render();
        playChime();
        openConfirmModal(chosenItem);
      }
    }

    requestAnimationFrame(frame);
  }

  /* ---------- Confirmation Modal ---------- */

  function openConfirmModal(item) {
    pendingItemId = item.id;
    const isLast = item.remaining === 1;

    els.modalSwatch.style.backgroundColor = item.color;
    els.modalBadge.textContent = isLast ? "ชิ้นสุดท้าย" : "รอโฮสต์ยืนยัน";
    els.modalTitle.textContent = item.name;
    els.modalMessage.textContent = isLast
      ? LAST_ITEM_TEXT
      : "ต้องการยืนยันให้รับของประเภทนี้หรือไม่";
    els.modalMeta.textContent = isLast
      ? "หากกดยืนยัน รายการนี้จะถูกลบออกจากวงล้อทันที"
      : `คงเหลือปัจจุบัน ${item.remaining} จาก ${item.total} ชิ้น`;

    els.confirmModal.hidden = false;
    els.statusText.textContent = `รอโฮสต์ยืนยันผล: ${item.name}`;
    els.acceptBtn.focus();
  }

  function closeModal() {
    els.confirmModal.hidden = true;
    pendingItemId = null;
  }

  function confirmAccept() {
    if (!pendingItemId) return;
    const item = state.items.find((i) => i.id === pendingItemId);
    if (!item) {
      closeModal();
      return;
    }

    const prevRemaining = item.remaining;
    const wasLast = prevRemaining === 1;
    item.remaining = Math.max(0, item.remaining - 1);

    const historyId = makeId();
    const timeStr = new Date().toLocaleTimeString("th-TH", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });

    state.history.unshift({
      id: historyId,
      name: item.name,
      color: item.color,
      wasLast,
      time: timeStr
    });

    undoStack.push({
      itemId: item.id,
      name: item.name,
      prevRemaining,
      historyId
    });

    closeModal();
    saveState(false);
    render();

    if (item.remaining === 0) {
      els.statusText.textContent = `"${item.name}" ครบจำนวนแล้ว และนำออกจากวงล้อแล้ว`;
      showToast(`นำ "${item.name}" ออกจากวงล้อแล้ว`);
    } else {
      els.statusText.textContent = `ยืนยัน "${item.name}" แล้ว (เหลือ ${item.remaining} ชิ้น)`;
    }
  }

  function confirmReject() {
    if (!pendingItemId) return;
    const item = state.items.find((i) => i.id === pendingItemId);
    const label = item ? item.name : "";
    closeModal();
    els.statusText.textContent = `ไม่รับ "${label}" — คงจำนวนไว้เท่าเดิม`;
    showToast("คงจำนวนบนวงล้อไว้เท่าเดิม");
    render();
  }

  /* ---------- Event Binding ---------- */

  function bindEvents() {
    els.addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      addItem(els.itemName.value, els.itemQty.value);
    });

    els.spinBtn.addEventListener("click", spin);
    els.spinCenterBtn.addEventListener("click", spin);

    els.resetCountsBtn.addEventListener("click", resetCounts);
    els.clearAllBtn.addEventListener("click", clearAll);
    els.clearHistoryBtn.addEventListener("click", clearHistory);
    els.undoBtn.addEventListener("click", undoLastConfirm);
    els.saveBtn.addEventListener("click", () => saveState(true));

    els.soundToggle.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      updateSoundUI();
      saveState(false);
    });

    els.acceptBtn.addEventListener("click", confirmAccept);
    els.rejectBtn.addEventListener("click", confirmReject);

    // Prevent accidental click-outside dismissal while confirming host decision
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !els.confirmModal.hidden) {
        confirmReject();
      }
    });

    window.addEventListener("resize", () => {
      drawWheel();
    });
  }

  /* ---------- Init ---------- */

  loadState();
  updateSoundUI();
  bindEvents();
  render();
})();