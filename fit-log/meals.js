'use strict';
/* 식단 기록 + Claude 앱 답변 붙여넣기 (app.js 다음에 로드됨) */

const SLOTS = { breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식' };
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

/* ---------- Claude 앱에 물어보고 답변 붙여넣기 (추가 비용 없음) ---------- */
// 예전 버전에서 저장했던 API 키가 있으면 지움
try { localStorage.removeItem(KEY + '.apiKey'); } catch (e) { /* 무시 */ }

const ASK_PROMPT = `이 음식 사진의 칼로리를 알려줘.
사진에 있는 음식을 하나씩, 아래 형식으로 한 줄에 하나씩 써 줘. 다른 설명은 맨 마지막 줄에 짧게.

음식이름 | 개수 | 1개당kcal

예시)
김밥 | 1 | 480
바나나 | 2 | 90

- 셀 수 없는 음식은 인분으로 개수를 써 줘 (예: 0.5, 1)
- 칼로리는 한국에서 흔한 1회 제공량 기준으로 추정해 줘`;

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    // 예전 방식으로 복사
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
    return ok;
  }
}

$('askBtn').onclick = async () => {
  const ok = await copyText(ASK_PROMPT);
  openSheet('Claude 앱에 물어보기');
  $('sheetBody').innerHTML = `
    <ol class="steps">
      <li>${ok ? '✅ 질문 문구가 <b>복사됐어요.</b>' : '아래 문구를 길게 눌러 복사하세요.'}</li>
      <li><b>Claude 앱</b>을 열고 음식 사진을 올린 뒤, 입력창에 <b>붙여넣기</b> 해서 보내세요.</li>
      <li>Claude 답변을 <b>복사</b>한 다음 핏로그로 돌아와 <b>📋 답변 붙여넣기</b>를 누르세요.</li>
    </ol>
    <pre class="prompt-box">${esc(ASK_PROMPT)}</pre>
    <a class="btn primary block" href="https://claude.ai/new" target="_blank" rel="noopener">Claude 열기</a>`;
};

// Claude 답변에서 "음식 | 개수 | kcal" 줄을 찾아냄
function parseAnswer(text) {
  const items = [];
  for (let raw of String(text).split(/\r?\n/)) {
    let line = raw.replace(/[*`]/g, '').replace(/^\s*(?:[-•·]|\d+[.)])\s+/, '').trim();
    if (!line || /^\|?\s*:?-{2,}/.test(line)) continue; // 표 구분선
    let parts = line.replace(/^\||\|$/g, '').split(/\s*[|\t]\s*/).map((x) => x.trim()).filter(Boolean);
    let name, qty, kcal;
    if (parts.length >= 3) {
      name = parts[0];
      qty = parseFloat(parts[1].replace(/,/g, ''));
      kcal = parseFloat(parts[2].replace(/,/g, ''));
    } else {
      // "김밥 1줄 480kcal" 같은 문장형도 최대한 읽기
      const m = line.match(/^(.+?)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(?:개|인분|줄|조각|공기|그릇|컵|잔|봉지|장|알|쪽|g)?(?:\s+|\s*[,x×]\s*)(?:개당|1개당|각)?\s*(?:약\s*)?(\d[\d,]*(?:\.\d+)?)\s*kcal/i);
      if (!m) continue;
      [, name, qty, kcal] = m;
      qty = parseFloat(qty);
      kcal = parseFloat(String(kcal).replace(/,/g, ''));
    }
    if (!name || isNaN(kcal) || /음식\s*이름|^음식$/.test(name)) continue; // 머리글 줄 제외
    if (/^(합계|총|전체|대략|약|모두|총합)/.test(name.replace(/[^\p{L}]/gu, ''))) continue; // 합계 줄 제외
    name = name.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 40);
    if (!name) continue;
    items.push({ name, qty: isNaN(qty) || qty <= 0 ? 1 : qty, kcal_per_unit: kcal });
  }
  return items;
}

function openSheet(title) {
  $('sheetTitle').textContent = title;
  $('sheetAdd').hidden = true;
  $('sheet').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  $('sheet').hidden = true;
  document.body.style.overflow = '';
}
$('sheetClose').onclick = closeSheet;
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

function renderParsed(items) {
  const box = $('parsed');
  if (!items.length) {
    box.innerHTML = $('pasteArea').value.trim()
      ? '<p class="hint">음식을 찾지 못했어요. "음식 | 개수 | 칼로리" 형식인지 확인해 주세요.</p>'
      : '';
    $('sheetAdd').hidden = true;
    return;
  }
  box.innerHTML = `
    <div class="seg slot-seg" id="aiSlotSeg" style="margin:8px 0 6px">
      ${Object.entries(SLOTS).map(([k, v]) => `<button type="button" data-slot="${k}" class="${k === mealSlot ? 'on' : ''}">${v}</button>`).join('')}
    </div>
    ${items.map((it) => `
      <div class="ai-item">
        <input type="checkbox" checked aria-label="추가" />
        <div class="ai-fields">
          <label>음식<input type="text" class="ai-name" value="${esc(it.name)}" /></label>
          <label>개수<input type="number" inputmode="decimal" step="0.5" min="0" class="ai-qty" value="${Math.round(it.qty * 10) / 10}" /></label>
          <label>1개당 kcal<input type="number" inputmode="numeric" min="0" class="ai-kcal" value="${Math.round(it.kcal_per_unit)}" /></label>
        </div>
      </div>`).join('')}
    <p class="ai-total" id="aiTotal"></p>
    <p class="hint">추정치라 실제와 다를 수 있어요. 숫자를 고친 뒤 추가하세요.</p>`;
  updateParsedTotal();
  $('sheetAdd').hidden = false;
}
function updateParsedTotal() {
  let t = 0;
  for (const row of $('sheetBody').querySelectorAll('.ai-item')) {
    if (!row.querySelector('input[type=checkbox]').checked) continue;
    t += (parseFloat(row.querySelector('.ai-qty').value) || 1) * (parseFloat(row.querySelector('.ai-kcal').value) || 0);
  }
  if ($('aiTotal')) $('aiTotal').textContent = `합계 약 ${Math.round(t).toLocaleString()} kcal`;
}

$('pasteBtn').onclick = async () => {
  openSheet('답변 붙여넣기');
  $('sheetBody').innerHTML = `
    <p class="hint" style="margin-top:0">Claude 답변을 아래 칸에 붙여넣으세요. (칸을 길게 누르고 '붙여넣기')</p>
    <textarea id="pasteArea" class="paste-area" rows="6" placeholder="김밥 | 1 | 480&#10;떡볶이 | 1 | 500"></textarea>
    <div id="parsed"></div>`;
  $('pasteArea').addEventListener('input', () => renderParsed(parseAnswer($('pasteArea').value)));
  $('parsed').addEventListener('input', updateParsedTotal);
  $('parsed').addEventListener('change', updateParsedTotal);
  $('parsed').addEventListener('click', (e) => {
    const b = e.target.closest('#aiSlotSeg button');
    if (!b) return;
    for (const x of $('aiSlotSeg').children) x.classList.toggle('on', x === b);
  });
  // 클립보드에서 바로 읽기 시도 (아이폰은 '붙여넣기' 확인 버튼이 뜰 수 있음)
  try {
    const text = await navigator.clipboard.readText();
    if (text && parseAnswer(text).length && !$('pasteArea').value) {
      $('pasteArea').value = text;
      renderParsed(parseAnswer(text));
    }
  } catch (e) { /* 권한이 없으면 직접 붙여넣기 */ }
};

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

/* ---------- 시작 ---------- */
resetMealForm();
renderMeals();
renderMealNames();
