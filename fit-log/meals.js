'use strict';
/* 식단 기록 + 사진 칼로리 분석 (app.js 다음에 로드됨) */

const SLOTS = { breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식' };
const API_KEY_STORE = KEY + '.apiKey';
let mealEditingId = null;
let mealSlot = guessSlot();

function guessSlot() {
  const h = new Date().getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mealKcal = (m) => Math.round((m.qty || 1) * (m.kcal || 0));
function dayKcal(k) {
  return (db.meals[k] || []).reduce((a, m) => a + mealKcal(m), 0);
}

/* ---------- 목록 ---------- */
function renderMeals() {
  const list = db.meals[current] || [];
  const total = dayKcal(current);
  $('mealTotal').textContent = list.length ? `${total.toLocaleString()} kcal` : '';
  let html = '';
  for (const [slot, label] of Object.entries(SLOTS)) {
    const items = list.filter((m) => m.slot === slot);
    if (!items.length) continue;
    const sum = items.reduce((a, m) => a + mealKcal(m), 0);
    html += `<div class="meal-slot"><span>${label}</span><span>${sum.toLocaleString()} kcal</span></div><ul class="ex-list">`;
    html += items.map((m) => `
      <li class="ex-item" data-id="${m.id}">
        <div class="ex-main" data-act="edit">
          <div class="ex-name">${esc(m.name)}</div>
          <div class="ex-detail">${esc(`${m.qty || 1}개 × ${m.kcal || 0}kcal = ${mealKcal(m).toLocaleString()}kcal`)}</div>
        </div>
        <button class="del" data-act="del" aria-label="삭제">✕</button>
      </li>`).join('');
    html += '</ul>';
  }
  $('mealList').innerHTML = html;
}

$('mealList').addEventListener('click', (ev) => {
  const li = ev.target.closest('.ex-item');
  const act = ev.target.closest('[data-act]');
  if (!li || !act) return;
  const list = db.meals[current] || [];
  const item = list.find((x) => x.id === li.dataset.id);
  if (!item) return;
  if (act.dataset.act === 'del') {
    if (!confirm(`'${item.name}' 기록을 삭제할까요?`)) return;
    db.meals[current] = list.filter((x) => x.id !== item.id);
    if (!db.meals[current].length) delete db.meals[current];
    save();
    if (mealEditingId === item.id) resetMealForm();
    renderMeals();
    toast('삭제됨');
  } else {
    mealEditingId = item.id;
    setSlot(item.slot);
    $('mealName').value = item.name;
    $('mealQty').value = item.qty ?? '';
    $('mealKcal').value = item.kcal ?? '';
    updateSum();
    $('mealSubmit').textContent = '수정 저장';
    $('mealCancel').hidden = false;
    $('mealName').focus();
  }
});

/* ---------- 입력 폼 ---------- */
function setSlot(slot) {
  mealSlot = slot;
  for (const b of $('slotSeg').children) b.classList.toggle('on', b.dataset.slot === slot);
}
$('slotSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setSlot(b.dataset.slot);
});

function updateSum() {
  const q = parseFloat($('mealQty').value) || 1;
  const k = parseFloat($('mealKcal').value) || 0;
  $('mealSum').textContent = `${Math.round(q * k).toLocaleString()}`;
}
$('mealQty').addEventListener('input', updateSum);
$('mealKcal').addEventListener('input', updateSum);

// 예전에 입력한 음식을 고르면 칼로리 자동 채우기
const lastKcalByName = () => {
  const map = {};
  for (const k of Object.keys(db.meals).sort()) for (const m of db.meals[k]) map[m.name] = m.kcal;
  return map;
};
$('mealName').addEventListener('change', () => {
  const k = lastKcalByName()[$('mealName').value.trim()];
  if (k && !$('mealKcal').value) { $('mealKcal').value = k; updateSum(); }
});
function renderMealNames() {
  const counts = {};
  for (const list of Object.values(db.meals)) for (const m of list) counts[m.name] = (counts[m.name] || 0) + 1;
  $('mealNames').innerHTML = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 80)
    .map((n) => `<option value="${esc(n)}"></option>`).join('');
}

function addMeals(items) {
  const list = db.meals[current] || (db.meals[current] = []);
  for (const it of items) list.push({ id: newId(), ...it });
  save();
  renderMeals();
  renderMealNames();
}

$('mealForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const name = $('mealName').value.trim();
  if (!name) return;
  const qty = parseFloat($('mealQty').value);
  const kcal = parseFloat($('mealKcal').value);
  const data = {
    slot: mealSlot,
    name,
    qty: isNaN(qty) || qty <= 0 ? 1 : qty,
    kcal: isNaN(kcal) || kcal < 0 ? 0 : Math.round(kcal),
  };
  if (mealEditingId) {
    const list = db.meals[current] || [];
    const i = list.findIndex((x) => x.id === mealEditingId);
    if (i >= 0) list[i] = { ...list[i], ...data };
    save();
    renderMeals();
    renderMealNames();
    toast('수정됨');
  } else {
    addMeals([data]);
    toast('음식 추가됨');
  }
  resetMealForm();
});

function resetMealForm() {
  mealEditingId = null;
  $('mealForm').reset();
  updateSum();
  $('mealSubmit').textContent = '+ 음식 추가';
  $('mealCancel').hidden = true;
  setSlot(current === today() ? guessSlot() : mealSlot);
}
$('mealCancel').onclick = resetMealForm;

/* ---------- 칼로리 그래프 ---------- */
function renderKcalChart(days) {
  const vals = days.map((k) => dayKcal(k));
  const logged = vals.filter((v) => v > 0);
  if (!logged.length) {
    $('kcalChart').innerHTML = '<div class="empty">이 기간에 식단 기록이 없어요</div>';
    $('kcalSummary').textContent = '';
    return;
  }
  const W = 600, H = 240, L = 56, R = 12, T = 14, B = 36;
  const max = Math.max(500, Math.ceil(Math.max(...vals) / 500) * 500);
  const bw = (W - L - R) / days.length;
  const y = (v) => T + (1 - v / max) * (H - T - B);
  let g = '';
  for (let s = 0; s <= 4; s++) {
    const v = (max * s) / 4;
    g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/>`;
    g += `<text x="${L - 6}" y="${y(v) + 6}" text-anchor="end" font-size="18" fill="var(--muted)">${Math.round(v)}</text>`;
  }
  const every = Math.ceil(days.length / 6);
  days.forEach((k, i) => {
    const v = vals[i];
    if (v > 0) {
      g += `<rect class="kbar" x="${(L + i * bw + bw * 0.15).toFixed(1)}" y="${y(v).toFixed(1)}" width="${Math.max(1, bw * 0.7).toFixed(1)}" height="${(H - B - y(v)).toFixed(1)}" rx="2"><title>${k} ${v.toLocaleString()}kcal</title></rect>`;
    }
    if ((days.length - 1 - i) % every === 0) {
      const d = fromKey(k);
      g += `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="18" fill="var(--muted)">${d.getMonth() + 1}/${d.getDate()}</text>`;
    }
  });
  $('kcalChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="섭취 칼로리 그래프">${g}</svg>`;
  const avg = Math.round(logged.reduce((a, b) => a + b, 0) / logged.length);
  $('kcalSummary').textContent = `기록한 ${logged.length}일 평균 ${avg.toLocaleString()} kcal`;
}

/* ---------- API 키 설정 ---------- */
function getApiKey() {
  try { return localStorage.getItem(API_KEY_STORE) || ''; } catch (e) { return ''; }
}
function renderApiKeyState() {
  const k = getApiKey();
  $('apiKey').value = '';
  $('apiKeyState').textContent = k ? `저장된 키: ${k.slice(0, 10)}…${k.slice(-4)}` : '저장된 키가 없어요';
}
$('apiKeySave').onclick = () => {
  const v = $('apiKey').value.trim();
  if (!v.startsWith('sk-ant-')) { toast('sk-ant- 로 시작하는 키를 넣어주세요'); return; }
  try { localStorage.setItem(API_KEY_STORE, v); toast('API 키 저장됨'); } catch (e) { toast('저장 실패'); }
  renderApiKeyState();
};
$('apiKeyClear').onclick = () => {
  if (!confirm('저장된 API 키를 지울까요?')) return;
  try { localStorage.removeItem(API_KEY_STORE); } catch (e) { /* 무시 */ }
  renderApiKeyState();
  toast('API 키 삭제됨');
};

/* ---------- 사진 칼로리 분석 ---------- */
// Anthropic 공식 SDK를 필요할 때만 불러옴 (오프라인일 때 앱 기본 기능은 그대로 동작)
const SDK_URL = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.12.0/+esm';
let sdkPromise = null;
const loadSdk = () => (sdkPromise ||= import(SDK_URL).catch((e) => { sdkPromise = null; throw e; }));

const FOOD_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '한국어 음식 이름' },
          qty: { type: 'number', description: '사진에 보이는 개수(또는 인분)' },
          kcal_per_unit: { type: 'number', description: '1개(1인분)당 추정 칼로리' },
        },
        required: ['name', 'qty', 'kcal_per_unit'],
        additionalProperties: false,
      },
    },
    note: { type: 'string', description: '추정 근거나 주의점을 한국어 한두 문장으로' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};

const PROMPT = `이 사진에 있는 음식을 하나씩 찾아서 각 음식의 이름, 개수(또는 인분), 1개(1인분)당 칼로리를 추정해 주세요.
- 이름은 한국어로, 사용자가 식단 기록에 그대로 쓸 수 있게 짧게 써 주세요.
- 개수는 사진에서 보이는 양 기준으로 추정하고, 셀 수 없는 음식은 인분으로 표현해 주세요.
- 칼로리는 한국에서 흔한 1회 제공량 기준의 현실적인 값으로 추정해 주세요.
- 음식이 없으면 items를 비우고 note에 이유를 써 주세요.`;

// 사진을 1280px 이하 JPEG로 줄여서 전송량과 비용을 줄임
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  let src = bmp;
  if (!src) {
    src = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
  const scale = Math.min(1, 1280 / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * scale);
  c.height = Math.round(h0 * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/jpeg', 0.85);
  return { dataUrl, base64: dataUrl.split(',')[1] };
}

async function analyzePhoto(base64) {
  const { default: Anthropic } = await loadSdk();
  const client = new Anthropic({ apiKey: getApiKey(), dangerouslyAllowBrowser: true });
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: FOOD_SCHEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } },
          { type: 'text', text: PROMPT },
        ],
      }],
    });
    if (response.stop_reason === 'refusal') throw new Error('이 사진은 분석할 수 없어요.');
    if (response.stop_reason === 'max_tokens') throw new Error('응답이 너무 길어 중간에 끊겼어요. 다시 시도해 주세요.');
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(text);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('API 키가 올바르지 않아요. 전체 기록 탭에서 키를 확인해 주세요.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('이 API 키로는 사용할 수 없어요. 결제 정보나 권한을 확인해 주세요.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('요청이 많아요. 잠시 후 다시 시도해 주세요.');
    if (e instanceof Anthropic.BadRequestError) {
      const msg = String(e.message || '');
      if (/credit|balance|billing/i.test(msg)) throw new Error('API 크레딧이 부족해요. Anthropic 콘솔에서 충전해 주세요.');
      throw new Error('요청이 거부됐어요: ' + msg.slice(0, 120));
    }
    if (e instanceof Anthropic.APIConnectionError) throw new Error('인터넷 연결을 확인해 주세요.');
    if (e instanceof Anthropic.APIError) throw new Error(`분석 서버 오류(${e.status ?? '?'}). 잠시 후 다시 시도해 주세요.`);
    throw e;
  }
}

function openSheet(dataUrl) {
  if (dataUrl) $('sheetImg').src = dataUrl; else $('sheetImg').removeAttribute('src');
  $('sheetAdd').hidden = true;
  $('sheet').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  $('sheet').hidden = true;
  document.body.style.overflow = '';
  $('sheetImg').removeAttribute('src');
}
$('sheetClose').onclick = closeSheet;
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

function renderAiResult(result) {
  const items = result.items || [];
  const note = result.note ? `<p class="hint">${esc(result.note)}</p>` : '';
  if (!items.length) {
    $('sheetBody').innerHTML = `<p class="center">음식을 찾지 못했어요.</p>${note}`;
    return;
  }
  $('sheetBody').innerHTML = `
    <div class="seg slot-seg" id="aiSlotSeg" style="margin-bottom:6px">
      ${Object.entries(SLOTS).map(([k, v]) => `<button type="button" data-slot="${k}" class="${k === mealSlot ? 'on' : ''}">${v}</button>`).join('')}
    </div>
    ${items.map((it, i) => `
      <div class="ai-item" data-i="${i}">
        <input type="checkbox" checked aria-label="추가" />
        <div class="ai-fields">
          <label>음식<input type="text" class="ai-name" value="${esc(it.name)}" /></label>
          <label>개수<input type="number" inputmode="decimal" step="0.5" min="0" class="ai-qty" value="${Math.round(it.qty * 10) / 10 || 1}" /></label>
          <label>1개당 kcal<input type="number" inputmode="numeric" min="0" class="ai-kcal" value="${Math.round(it.kcal_per_unit) || 0}" /></label>
        </div>
      </div>`).join('')}
    <p class="ai-total" id="aiTotal"></p>
    ${note}
    <p class="hint">AI 추정치라 실제와 다를 수 있어요. 숫자를 고친 뒤 추가하세요.</p>`;
  const updateTotal = () => {
    let t = 0;
    for (const row of $('sheetBody').querySelectorAll('.ai-item')) {
      if (!row.querySelector('input[type=checkbox]').checked) continue;
      t += (parseFloat(row.querySelector('.ai-qty').value) || 1) * (parseFloat(row.querySelector('.ai-kcal').value) || 0);
    }
    $('aiTotal').textContent = `합계 약 ${Math.round(t).toLocaleString()} kcal`;
  };
  $('sheetBody').addEventListener('input', updateTotal);
  $('aiSlotSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    for (const x of $('aiSlotSeg').children) x.classList.toggle('on', x === b);
  });
  updateTotal();
  $('sheetAdd').hidden = false;
}

$('sheetAdd').onclick = () => {
  const slot = $('aiSlotSeg')?.querySelector('.on')?.dataset.slot || mealSlot;
  const picked = [];
  for (const row of $('sheetBody').querySelectorAll('.ai-item')) {
    if (!row.querySelector('input[type=checkbox]').checked) continue;
    const name = row.querySelector('.ai-name').value.trim();
    if (!name) continue;
    const qty = parseFloat(row.querySelector('.ai-qty').value);
    const kcal = parseFloat(row.querySelector('.ai-kcal').value);
    picked.push({ slot, name, qty: isNaN(qty) || qty <= 0 ? 1 : qty, kcal: isNaN(kcal) || kcal < 0 ? 0 : Math.round(kcal) });
  }
  if (!picked.length) { toast('추가할 음식을 선택해 주세요'); return; }
  addMeals(picked);
  closeSheet();
  toast(`${picked.length}개 음식 추가됨`);
};

$('photoBtn').onclick = () => {
  if (!getApiKey()) {
    alert('사진 분석을 쓰려면 먼저 API 키를 저장해야 해요.\n\n아래 "전체 기록" 탭 → "사진 칼로리 분석 설정"에서 키를 넣어 주세요.');
    return;
  }
  $('photoInput').click();
};

$('photoInput').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('photoBtn').disabled = true;
  try {
    const { dataUrl, base64 } = await shrinkImage(file);
    openSheet(dataUrl);
    $('sheetBody').innerHTML = '<div class="spinner"></div><p class="center hint">AI가 음식을 분석하고 있어요… (10~30초)</p>';
    const result = await analyzePhoto(base64);
    if (!$('sheet').hidden) renderAiResult(result);
  } catch (err) {
    if ($('sheet').hidden) openSheet(null);
    const msg = err && err.message && /[가-힣]/.test(err.message) ? err.message : '분석에 실패했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';
    $('sheetBody').innerHTML = `<p class="center">⚠️ ${esc(msg)}</p>`;
  } finally {
    $('photoBtn').disabled = false;
  }
};

/* ---------- 시작 ---------- */
resetMealForm();
renderMeals();
renderMealNames();
renderApiKeyState();
