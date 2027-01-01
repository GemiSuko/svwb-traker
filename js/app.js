// =========================================================================
// 定数・マスター定義
// =========================================================================
const STORAGE_KEY = 'svwb_2pick_v3';
const SAMPLE_PORTAL_URL = 'https://shadowverse-wb.com/ja/deck/detail/?hash=6.7.cpRO.cpRO.cpwe.da3k.fU5G.fU5Q.fUaM.fUaM.fUdU.fsVm.fsVm.fslO.gEwG.gEwG.gFCs.gFf8.gMEs.gMUU.gdKm.gdKm.gdaE.gdaE.gdaE.gdaE.gdaO.gdaO.gdps.gdps.gds-.ge3e|cpwe.gdps&lang=ja';

const CLASSES = [
  { id: 'elf',       name: 'エルフ',     color: '#22c55e', bg: 'rgba(34,197,94,.16)',   border: 'rgba(34,197,94,.55)' },
  { id: 'royal',     name: 'ロイヤル',   color: '#eab308', bg: 'rgba(234,179,8,.16)',   border: 'rgba(234,179,8,.55)' },
  { id: 'witch',     name: 'ウィッチ',   color: '#3b82f6', bg: 'rgba(59,130,246,.16)',  border: 'rgba(59,130,246,.55)' },
  { id: 'dragon',    name: 'ドラゴン',   color: '#f97316', bg: 'rgba(249,115,22,.16)',  border: 'rgba(249,115,22,.55)' },
  { id: 'nightmare', name: 'ナイトメア', color: '#ef4444', bg: 'rgba(220,38,38,.22)',   border: 'rgba(239,68,68,.65)' },
  { id: 'bishop',    name: 'ビショップ', color: '#e2e8f0', bg: 'rgba(226,232,240,.16)', border: 'rgba(226,232,240,.55)' },
  { id: 'nemesis',   name: 'ネメシス',   color: '#06b6d4', bg: 'rgba(6,182,212,.16)',   border: 'rgba(6,182,212,.55)' },
];
const CLASS_MAP = Object.fromEntries(CLASSES.map(c => [c.id, c]));

const OFFER_QUALITIES = ['神提示', '良', '普通', '渋い', '事故提示'];
const DEFAULT_DECK_TAGS = ['アグロ','ミッドレンジ','コントロール','除去豊富','回復あり','ドロー不足','フィニッシャーあり','打点不足','事故りやすい','高バリュー'];
const REASON_TAGS = ['キーカード引き勝ち','キーカード引けず','デッキパワー負け','テンポ勝ち','テンポ負け','リソース切れ','トップ勝負','ミスプレイ','リーサル逃し','相手上振れ','相手事故'];

const DEFAULT_SEASONS = [
  { name: 'トゥインクル・スノーフェスタ（前期）', note: '', isDefault: true },
  { name: 'トゥインクル・スノーフェスタ（後期）', note: '', isDefault: false },
];

// =========================================================================
// アプリ状態
// =========================================================================
let state = {
  seasons: [],
  activeRun: null,
  runs: [],
  cardDict: {}, // { code: { code, name, cost, classHint, note, updatedAt } }
  customDeckTags: [],
  gasConfig: { url: '', token: '', lastSync: '' },
};

const ui = {
  tab: 'play',
  newSeason: 'トゥインクル・スノーフェスタ（前期）',
  newClass: 'bishop',
  newOq: '普通',
  newRating: 0,
  newOffers: [],
  newKeys: [],
  newDeckTags: new Set(),
  lastAutoClass: { new: '', er: '' },
  lastAutoSuffix: { new: '', er: '' },
  autoOfferLabels: { new: new Set(), er: new Set() },
  matchOpp: 'nightmare',
  matchTurn: 'first',
  matchReasons: new Set(),
  expandedRuns: new Set(),
  reasonChartMode: 'loss',
  keySort: 'avg',
};

// =========================================================================
// ユーティリティ（XSS対策・URL検証・hash解析・タグ移行）
// =========================================================================
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function nowIso() { return new Date().toISOString(); }
function fmtDateTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth()+1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function toDateInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
function toDateTimeLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function recalcRunScore(r) {
  const ms = r.matches || [];
  r.wins = ms.filter(m => m.result === 'win').length;
  r.losses = ms.filter(m => m.result === 'loss').length;
}
function isRunScoreSynced(r) {
  const ms = r.matches || [];
  if (!ms.length) return false;
  const w = ms.filter(m => m.result === 'win').length;
  const l = ms.filter(m => m.result === 'loss').length;
  return w === Number(r.wins) && l === Number(r.losses);
}
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2400);
}
function openModal(html) { document.getElementById('modal-box').innerHTML = html; document.getElementById('modal-overlay').classList.add('open'); }
function closeModal() { document.getElementById('modal-overlay').classList.remove('open'); }
function copyText(text, msg) {
  if (!text) return;
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => showToast(msg || 'コピーしました')).catch(() => fallbackCopy(text, msg));
  } else fallbackCopy(text, msg);
}
function fallbackCopy(text, msg) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); showToast(msg || 'コピーしました'); } catch { showToast('コピー失敗'); }
  document.body.removeChild(ta);
}

function validateUrl(raw) {
  return SvwbDeckParser.validateUrl(raw);
}
function parseDeckUrl(raw) {
  return SvwbDeckParser.parseDeckUrl(raw);
}
function cardDetailLinkHtml(code) {
  const cardId = SvwbDeckParser.decodeCardCode(code);
  if (!cardId) return '';
  const url = SvwbDeckParser.buildCardDetailUrl(cardId);
  return `<a class="card-id-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="公式カード詳細を開く">${cardId} ↗</a>`;
}

function cardLabel(codeOrName) {
  const c = String(codeOrName || '').trim();
  const entry = state.cardDict[c];
  if (entry && entry.name) return `${entry.name}`;
  return c;
}
function matchesCardInList(list, code) {
  if (!Array.isArray(list) || !code) return false;
  const name = state.cardDict[code]?.name || '';
  return list.some(item => {
    const s = String(item || '').trim();
    return s === code || (name && s === name);
  });
}
function removeCardFromList(list, code) {
  const name = state.cardDict[code]?.name || '';
  for (let i = list.length - 1; i >= 0; i--) {
    const s = String(list[i] || '').trim();
    if (s === code || (name && s === name)) list.splice(i, 1);
  }
}
function upgradeCodeInList(list, code, newName, autoSet) {
  if (!Array.isArray(list) || !code || !newName) return;
  let changed = false;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === code) {
      list[i] = newName;
      changed = true;
    }
  }
  if (changed) {
    const uniq = [...new Set(list)];
    list.length = 0;
    uniq.forEach(x => list.push(x));
  }
  if (autoSet && autoSet.has(code)) {
    autoSet.delete(code);
    autoSet.add(newName);
  }
}

function normalizeReasonTags(tags) {
  if (!Array.isArray(tags)) return [];
  const mapped = tags.map(t => (t === '序盤テンポ負け' ? 'テンポ負け' : t));
  return [...new Set(mapped)];
}
function migrateAllReasonTags() {
  state.runs.forEach(r => {
    if (Array.isArray(r.matches)) {
      r.matches.forEach(m => { m.reasonTags = normalizeReasonTags(m.reasonTags); });
    }
  });
  if (state.activeRun && Array.isArray(state.activeRun.matches)) {
    state.activeRun.matches.forEach(m => { m.reasonTags = normalizeReasonTags(m.reasonTags); });
  }
}

function classBadge(clsId) {
  const c = CLASS_MAP[clsId] || CLASSES[0];
  return `<span class="cls-badge" style="background:${c.bg};border-color:${c.border};color:${c.id==='nightmare'?'#fca5a5':c.color};"><span class="cls-dot" style="background:${c.color};"></span>${esc(c.name)}</span>`;
}
function oqBadge(oq) {
  if (!oq) return '';
  return `<span class="oq-badge oq-${esc(oq)}">${esc(oq)}</span>`;
}
function starsText(n) {
  const v = Number(n) || 0;
  return v ? '★'.repeat(v) + '☆'.repeat(5 - v) : '未評価';
}
function legendHtml() {
  return `<div class="parse-legend">
    <span class="legend-chip legend-key">黄枠：キーカード</span>
    <span class="legend-chip legend-offer">水色枠：初期提示</span>
    <span class="legend-chip legend-both">二重枠：キー＋初期提示</span>
  </div>`;
}

// =========================================================================
// 永続化
// =========================================================================
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      state.seasons = Array.isArray(p.seasons) && p.seasons.length ? p.seasons : structuredClone(DEFAULT_SEASONS);
      state.activeRun = p.activeRun || null;
      state.runs = Array.isArray(p.runs) ? p.runs : [];
      state.cardDict = p.cardDict && typeof p.cardDict === 'object' ? p.cardDict : {};
      state.customDeckTags = Array.isArray(p.customDeckTags) ? p.customDeckTags : [];
      state.gasConfig = p.gasConfig || { url: '', token: '', lastSync: '' };
    } else {
      state.seasons = structuredClone(DEFAULT_SEASONS);
      state.cardDict = {
        gdaE: { code: 'gdaE', name: '氷塊の人形師', cost: '4', classHint: 'ネメシス', note: 'card_id: 11172110', updatedAt: '' },
      };
    }
  } catch (e) {
    console.error(e);
    state.seasons = structuredClone(DEFAULT_SEASONS);
  }
  migrateAllReasonTags();
  const def = state.seasons.find(s => s.isDefault) || state.seasons[0];
  if (def) ui.newSeason = def.name;
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { showToast('保存に失敗しました'); }
  refreshDatalist();
}
function refreshDatalist() {
  const names = new Set();
  Object.values(state.cardDict).forEach(d => { if (d.name) names.add(d.name); if (d.code) names.add(d.code); });
  state.runs.forEach(r => { (r.initialOffers||[]).forEach(x=>names.add(x)); (r.keyCards||[]).forEach(x=>names.add(x)); });
  document.getElementById('card-suggest').innerHTML = Array.from(names).slice(0, 200).map(n => `<option value="${esc(n)}"></option>`).join('');
}

// =========================================================================
// タブ・ヘッダー
// =========================================================================
function switchTab(tab) {
  ui.tab = tab;
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.getElementById('panel-' + tab).classList.add('active');
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  updateBadges();
  if (tab === 'play') renderPlayTab();
  if (tab === 'dashboard') { populateFilters(); renderDashboard(); }
  if (tab === 'history') { populateFilters(); renderHistory(); }
  if (tab === 'dict') renderDictTab();
  if (tab === 'sync') renderSyncTab();
}
function updateBadges() {
  document.getElementById('badge-sample').classList.toggle('hidden', !state.runs.some(r => r.isSample));
  const ab = document.getElementById('badge-active');
  if (state.activeRun) {
    const c = CLASS_MAP[state.activeRun.classId] || CLASSES[0];
    document.getElementById('badge-active-text').textContent = `${c.name} ${state.activeRun.wins}-${state.activeRun.losses}`;
    ab.classList.remove('hidden');
  } else ab.classList.add('hidden');
}

// =========================================================================
// シーズン管理モーダル
// =========================================================================
function openSeasonModal() {
  const rows = state.seasons.map((s, i) => `
    <div class="flex flex-wrap items-center justify-between gap-6" style="padding:8px; background:var(--bg-950); border:1px solid var(--border-soft); border-radius:8px; margin-bottom:6px;">
      <div style="flex:1; min-width:140px;">
        <div style="font-weight:800; font-size:12.5px;">${esc(s.name)} ${s.isDefault ? '<span class="pill pill-gold" style="padding:1px 6px;font-size:10px;">デフォルト</span>' : ''}</div>
        ${s.note ? `<div class="text-sub" style="font-size:11px;">${esc(s.note)}</div>` : ''}
      </div>
      <div class="flex gap-6">
        ${!s.isDefault ? `<button class="btn btn-xs" onclick="setDefaultSeason(${i})">既定にする</button>` : ''}
        <button class="btn btn-xs" onclick="renameSeason(${i})">名前変更</button>
        <button class="btn btn-xs btn-danger" onclick="deleteSeason(${i})" ${state.seasons.length<=1?'disabled':''}>削除</button>
      </div>
    </div>
  `).join('');
  openModal(`
    <h3 class="modal-title">シーズン管理</h3>
    ${rows}
    <div style="border-top:1px solid var(--border-soft); padding-top:10px; margin-top:10px;">
      <div class="field-label mb-6">新規シーズン追加</div>
      <div class="grid grid-2 grid-2-sm-1" style="margin-bottom:8px;">
        <input id="sm-new-name" type="text" class="input input-sm" placeholder="例：〇〇（前期）" />
        <input id="sm-new-note" type="text" class="input input-sm" placeholder="メモ（任意）" />
      </div>
      <button class="btn btn-gold btn-sm" onclick="addSeason()">追加する</button>
    </div>
    <div class="flex justify-between mt-12"><span></span><button class="btn" onclick="closeModal()">閉じる</button></div>
  `);
}
function addSeason() {
  const name = document.getElementById('sm-new-name').value.trim();
  if (!name) { showToast('シーズン名を入力してください'); return; }
  if (state.seasons.some(s => s.name === name)) { showToast('同じ名前のシーズンがあります'); return; }
  state.seasons.push({ name, note: document.getElementById('sm-new-note').value.trim(), isDefault: false });
  saveState(); openSeasonModal(); renderNewRunForm();
}
function setDefaultSeason(i) {
  state.seasons.forEach((s, idx) => s.isDefault = idx === i);
  ui.newSeason = state.seasons[i].name;
  saveState(); openSeasonModal(); renderNewRunForm();
}
function renameSeason(i) {
  const old = state.seasons[i];
  openModal(`
    <h3 class="modal-title">シーズン名変更</h3>
    <input id="rn-name" type="text" class="input" value="${esc(old.name)}" />
    <input id="rn-note" type="text" class="input mt-8" value="${esc(old.note || '')}" placeholder="メモ（任意）" />
    <div class="flex justify-between mt-12">
      <button class="btn" onclick="openSeasonModal()">戻る</button>
      <button class="btn btn-gold" onclick="doRenameSeason(${i})">更新</button>
    </div>
  `);
}
function doRenameSeason(i) {
  const nn = document.getElementById('rn-name').value.trim();
  if (!nn) return;
  const oldName = state.seasons[i].name;
  state.seasons[i].name = nn;
  state.seasons[i].note = document.getElementById('rn-note').value.trim();
  state.runs.forEach(r => { if (r.season === oldName) r.season = nn; });
  if (state.activeRun && state.activeRun.season === oldName) state.activeRun.season = nn;
  if (ui.newSeason === oldName) ui.newSeason = nn;
  saveState(); openSeasonModal(); renderNewRunForm();
}
function deleteSeason(i) {
  if (state.seasons.length <= 1) return;
  const removed = state.seasons.splice(i, 1)[0];
  if (removed.isDefault) state.seasons[0].isDefault = true;
  if (ui.newSeason === removed.name) ui.newSeason = state.seasons[0].name;
  saveState(); openSeasonModal(); renderNewRunForm();
}

// =========================================================================
// URL解析プレビュー（クラス・初期提示自動登録 / 黄枠・水色枠 / card_idリンク）
// =========================================================================
function fillSampleUrl(target) {
  if (target === 'new') {
    document.getElementById('new-deck-url').value = SAMPLE_PORTAL_URL;
    onDeckUrlInput('new');
    showToast('サンプルURLを解析し、クラス・初期提示を自動登録しました');
  }
}

function syncAutoFromParsed(prefix, parsed) {
  // クラス自動選択（既知コードのみ）
  if (parsed.classId && ui.lastAutoClass[prefix] !== parsed.hashClassId) {
    if (prefix === 'new') {
      ui.newClass = parsed.classId;
      renderNewRunForm();
    } else if (prefix === 'er') {
      const sel = document.getElementById('er-class');
      if (sel) sel.value = parsed.classId;
    }
    ui.lastAutoClass[prefix] = parsed.hashClassId;
  }

  // 初期提示（| 以降）の自動登録
  const suffixKey = (parsed.suffixCodes || []).join(',');
  if (suffixKey !== ui.lastAutoSuffix[prefix]) {
    const targetOffers = prefix === 'new' ? ui.newOffers : (window._editTarget ? window._editTarget.offers : null);
    if (targetOffers) {
      const prevAuto = ui.autoOfferLabels[prefix];
      for (let i = targetOffers.length - 1; i >= 0; i--) {
        if (prevAuto.has(targetOffers[i])) targetOffers.splice(i, 1);
      }
      const nextAuto = new Set();
      (parsed.suffixCodes || []).forEach(c => {
        const lbl = cardLabel(c);
        if (!matchesCardInList(targetOffers, c) && !targetOffers.includes(lbl)) {
          targetOffers.push(lbl);
        }
        nextAuto.add(lbl);
      });
      ui.autoOfferLabels[prefix] = nextAuto;
      ui.lastAutoSuffix[prefix] = suffixKey;
      if (prefix === 'new') renderDraftChips('new', true);
      else renderModalCardChips(true);
    }
  }
}

function refreshParsePreview(prefix) {
  const input = document.getElementById(prefix + '-deck-url');
  const box = document.getElementById(prefix + '-parse-preview');
  if (!input || !box) return;
  const url = input.value;
  if (!url.trim()) { box.innerHTML = ''; return; }
  const parsed = parseDeckUrl(url);
  if (!parsed.check.valid || !parsed.ok) { box.innerHTML = ''; return; }
  renderParsePreview(prefix, parsed, box);
}

function onDeckUrlInput(prefix) {
  const url = document.getElementById(prefix + '-deck-url').value;
  const msgEl = document.getElementById(prefix + '-url-msg');
  const box = document.getElementById(prefix + '-parse-preview');
  if (!url.trim()) {
    msgEl.innerHTML = '';
    box.innerHTML = '';
    ui.lastAutoClass[prefix] = '';
    const targetOffers = prefix === 'new' ? ui.newOffers : (window._editTarget ? window._editTarget.offers : null);
    if (targetOffers && ui.autoOfferLabels[prefix].size > 0) {
      const prevAuto = ui.autoOfferLabels[prefix];
      for (let i = targetOffers.length - 1; i >= 0; i--) {
        if (prevAuto.has(targetOffers[i])) targetOffers.splice(i, 1);
      }
      ui.autoOfferLabels[prefix] = new Set();
      if (prefix === 'new') renderDraftChips('new', true);
      else renderModalCardChips(true);
    }
    ui.lastAutoSuffix[prefix] = '';
    return;
  }
  const parsed = parseDeckUrl(url);
  if (!parsed.check.valid) {
    msgEl.innerHTML = `<span class="text-loss">⚠ ${esc(parsed.check.msg)}</span>`;
    box.innerHTML = ''; return;
  }
  if (!parsed.ok) {
    msgEl.innerHTML = `<span style="color:#fcd34d;">有効なURL（hashパラメータなし）</span>`;
    box.innerHTML = ''; return;
  }
  syncAutoFromParsed(prefix, parsed);
  msgEl.innerHTML = `<span class="text-win">✓ ポータルURL解析成功（${parsed.totalCards}枚 / ${parsed.uniqueCount}種）</span>`;
  renderParsePreview(prefix, parsed, box);
}

function renderParsePreview(prefix, parsed, box) {
  const offersList = prefix === 'new' ? ui.newOffers : (window._editTarget ? window._editTarget.offers : []);
  const keysList = prefix === 'new' ? ui.newKeys : (window._editTarget ? window._editTarget.keys : []);

  const suffixHtml = parsed.suffixEntries.length ? `
    <div class="parse-suffix">
      <div class="flex flex-wrap items-center justify-between gap-6">
        <div>
          <strong style="color:#7dd3fc;">「|」以降（初期提示・自動登録対象）:</strong>
          <div>
            ${parsed.suffixEntries.map(it => {
              const name = state.cardDict[it.code]?.name;
              const isKey = matchesCardInList(keysList, it.code);
              const pillCls = ['code-pill', 'is-offer', isKey ? 'is-key' : ''].filter(Boolean).join(' ');
              return `<span class="suffix-item">
                <span class="${pillCls}">${esc(it.code)}</span>
                ${cardDetailLinkHtml(it.code)}
                ${name ? `<span style="font-size:11px;color:#bae6fd;">${esc(name)}</span>` : ''}
              </span>`;
            }).join('')}
          </div>
        </div>
        <button type="button" class="btn btn-xs btn-portal" onclick="applySuffixToOffers('${prefix}', '${esc(parsed.suffixCodes.join(','))}')">初期提示へ再反映</button>
      </div>
    </div>` : '';

  const itemsHtml = parsed.entries.map(it => {
    const entry = state.cardDict[it.code] || {};
    const label = entry.name ? esc(entry.name) : '未登録';
    const isKey = matchesCardInList(keysList, it.code);
    const isOfferChip = matchesCardInList(offersList, it.code);
    const isOffer = (parsed.suffixCodes || []).includes(it.code) || isOfferChip;
    const itemCls = ['parse-card-item', isKey ? 'is-key' : '', isOffer ? 'is-offer' : ''].filter(Boolean).join(' ');
    const metaTxt = it.meta ? `P${it.meta.packCode}/${it.meta.className}/${it.meta.rarityName}/${it.meta.typeName}/#${it.meta.serial}` : '';
    return `
      <div class="${itemCls}">
        <div class="flex items-center justify-between gap-6">
          <div class="flex flex-wrap items-center gap-6" style="min-width:0;">
            <span class="code-pill">${esc(it.code)}</span>
            ${cardDetailLinkHtml(it.code)}
            <strong style="color:#fff;font-family:var(--mono);">×${it.count}</strong>
          </div>
          <div class="flex gap-6">
            <button type="button" class="btn btn-xs btn-toggle-key ${isKey ? 'active' : ''}" onclick="quickAddFromParse('${prefix}','key','${esc(it.code)}')">${isKey ? '✓ キー' : '+キー'}</button>
            <button type="button" class="btn btn-xs btn-toggle-offer ${isOfferChip ? 'active' : ''}" onclick="quickAddFromParse('${prefix}','offer','${esc(it.code)}')">${isOfferChip ? '✓ 提示' : '+提示'}</button>
          </div>
        </div>
        <div class="flex items-center justify-between gap-6">
          <span style="font-size:11.5px;color:${entry.name?'#86efac':'var(--text-muted)'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${label}</span>
          ${metaTxt ? `<span class="parse-meta">${esc(metaTxt)}</span>` : ''}
        </div>
        <div class="flex gap-6">
          <input id="pd-n-${prefix}-${esc(it.code)}" class="input input-sm" style="flex:1;" placeholder="日本語カード名" value="${esc(entry.name || '')}" />
          <input id="pd-c-${prefix}-${esc(it.code)}" class="input input-sm" style="width:52px;" placeholder="ｺｽﾄ" value="${esc(entry.cost || '')}" />
          <button type="button" class="btn btn-xs btn-gold" onclick="saveInlineDict('${prefix}','${esc(it.code)}')">辞書保存</button>
        </div>
      </div>`;
  }).join('');

  box.innerHTML = `
    <div class="parse-box">
      <div class="flex flex-wrap items-center gap-8 mb-8" style="font-size:12px;">
        <span class="pill">形式: <strong class="mono">${esc(parsed.formatName || parsed.hashFormat)}</strong> (${esc(parsed.hashFormat)})</span>
        <span class="pill">クラス: <strong class="mono">${esc(parsed.className || parsed.hashClassId)}</strong> (${esc(parsed.hashClassId)})</span>
        <span class="pill pill-gold">合計 ${parsed.totalCards}枚 / ${parsed.uniqueCount}種</span>
      </div>
      ${suffixHtml}
      ${legendHtml()}
      <div class="parse-card-grid">${itemsHtml}</div>
    </div>`;
}

function saveInlineDict(prefix, code) {
  const name = document.getElementById(`pd-n-${prefix}-${code}`).value.trim();
  const cost = document.getElementById(`pd-c-${prefix}-${code}`).value.trim();
  if (!name) { showToast('カード名を入力してください'); return; }
  state.cardDict[code] = { code, name, cost, classHint: state.cardDict[code]?.classHint || '', note: state.cardDict[code]?.note || '', updatedAt: nowIso() };
  upgradeCodeInList(ui.newOffers, code, name, ui.autoOfferLabels.new);
  upgradeCodeInList(ui.newKeys, code, name, null);
  if (window._editTarget) {
    upgradeCodeInList(window._editTarget.offers, code, name, ui.autoOfferLabels.er);
    upgradeCodeInList(window._editTarget.keys, code, name, null);
  }
  saveState();
  if (prefix === 'new') renderDraftChips('new');
  else renderModalCardChips();
  showToast(`辞書登録: ${code} → ${name}`);
}

function applySuffixToOffers(prefix, csv) {
  const arr = csv.split(',').filter(Boolean);
  const target = prefix === 'new' ? ui.newOffers : (window._editTarget ? window._editTarget.offers : null);
  if (!target) return;
  arr.forEach(c => {
    const lbl = cardLabel(c);
    if (!matchesCardInList(target, c) && !target.includes(lbl)) target.push(lbl);
    ui.autoOfferLabels[prefix].add(lbl);
  });
  if (prefix === 'new') renderDraftChips('new');
  else renderModalCardChips();
  showToast('「|」以降のコードを初期提示へ反映しました');
}

function quickAddFromParse(prefix, kind, code) {
  const lbl = cardLabel(code);
  const target = prefix === 'new'
    ? (kind === 'key' ? ui.newKeys : ui.newOffers)
    : (window._editTarget ? (kind === 'key' ? window._editTarget.keys : window._editTarget.offers) : null);
  if (!target) return;

  if (matchesCardInList(target, code)) {
    removeCardFromList(target, code);
    showToast(`${lbl} を${kind === 'key' ? 'キーカード' : '初期提示'}から外しました`);
  } else {
    target.push(lbl);
    showToast(`${lbl} を${kind === 'key' ? 'キーカード' : '初期提示'}に追加`);
  }
  if (prefix === 'new') renderDraftChips('new');
  else renderModalCardChips();
}

// =========================================================================
// TAB 1: 挑戦・記録
// =========================================================================
function renderPlayTab() {
  updateBadges();
  if (state.activeRun) {
    document.getElementById('active-run-section').classList.remove('hidden');
    document.getElementById('new-run-section').classList.add('hidden');
    renderActiveRun();
  } else {
    document.getElementById('active-run-section').classList.add('hidden');
    document.getElementById('new-run-section').classList.remove('hidden');
    renderNewRunForm();
  }
}

function renderNewRunForm() {
  document.getElementById('new-season-chips').innerHTML = state.seasons.map(s => `
    <button type="button" class="chip ${ui.newSeason === s.name ? 'selected' : ''}" onclick="ui.newSeason='${esc(s.name)}'; renderNewRunForm();">${esc(s.name)}</button>
  `).join('');
  document.getElementById('new-cls-grid').innerHTML = CLASSES.map(c => `
    <button type="button" class="cls-btn ${ui.newClass === c.id ? 'selected' : ''}" onclick="ui.newClass='${c.id}'; renderNewRunForm();">
      <span class="cls-dot" style="background:${c.color};"></span><span>${c.name}</span>
    </button>
  `).join('');
  document.getElementById('new-oq-grid').innerHTML = OFFER_QUALITIES.map(q => `
    <button type="button" class="oq-btn ${ui.newOq === q ? 'selected' : ''}" onclick="ui.newOq='${q}'; renderNewRunForm();">${q}</button>
  `).join('');
  document.getElementById('new-star-grid').innerHTML = [1,2,3,4,5].map(n => `
    <button type="button" class="oq-btn ${ui.newRating === n ? 'selected' : ''}" onclick="ui.newRating=${ui.newRating===n?0:n}; renderNewRunForm();">★${n}</button>
  `).join('');
  const allTags = [...DEFAULT_DECK_TAGS, ...state.customDeckTags];
  document.getElementById('new-deck-tags').innerHTML = allTags.map(t => `
    <button type="button" class="chip ${ui.newDeckTags.has(t) ? 'selected' : ''}" onclick="ui.newDeckTags.has('${esc(t)}')?ui.newDeckTags.delete('${esc(t)}'):ui.newDeckTags.add('${esc(t)}'); renderNewRunForm();">${esc(t)}</button>
  `).join('');

  renderDraftChips('new', true);

  document.getElementById('bulk-season').innerHTML = state.seasons.map(s => `<option value="${esc(s.name)}" ${s.name===ui.newSeason?'selected':''}>${esc(s.name)}</option>`).join('');
  document.getElementById('bulk-class').innerHTML = CLASSES.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  document.getElementById('bulk-oq').innerHTML = OFFER_QUALITIES.map(q => `<option value="${q}">${q}</option>`).join('');
  if (!document.getElementById('bulk-date').value) document.getElementById('bulk-date').value = toDateInput();
}

function renderDraftChips(prefix, skipPreview) {
  if (prefix !== 'new') return;
  document.getElementById('new-offer-chips').innerHTML = ui.newOffers.map((x, i) => `<span class="chip chip-offer">${esc(x)}<span class="chip-x" onclick="ui.newOffers.splice(${i},1);renderDraftChips('new');">×</span></span>`).join('');
  document.getElementById('new-key-chips').innerHTML = ui.newKeys.map((x, i) => `<span class="chip chip-key">${esc(x)}<span class="chip-x" onclick="ui.newKeys.splice(${i},1);renderDraftChips('new');">×</span></span>`).join('');
  if (!skipPreview) refreshParsePreview('new');
}
function addDraftCard(prefix, kind) {
  const input = document.getElementById(`${prefix}-${kind}-input`);
  const val = input.value.trim();
  if (!val) return;
  const lbl = cardLabel(val);
  const arr = kind === 'offer' ? ui.newOffers : ui.newKeys;
  if (!arr.includes(lbl)) arr.push(lbl);
  input.value = '';
  renderDraftChips(prefix);
}
function addCustomDeckTag() {
  const el = document.getElementById('new-custom-tag');
  const v = el.value.trim();
  if (!v) return;
  if (!DEFAULT_DECK_TAGS.includes(v) && !state.customDeckTags.includes(v)) state.customDeckTags.push(v);
  ui.newDeckTags.add(v);
  el.value = '';
  saveState(); renderNewRunForm();
}

function startNewRun() {
  const urlRaw = document.getElementById('new-deck-url').value;
  const parsed = parseDeckUrl(urlRaw);
  if (!parsed.check.valid) { showToast(parsed.check.msg); return; }
  const ts = nowIso();
  state.activeRun = {
    id: uid(),
    date: ts,
    season: ui.newSeason,
    classId: ui.newClass,
    wins: 0,
    losses: 0,
    status: 'active',
    offerQuality: ui.newOq,
    initialOffers: [...ui.newOffers],
    skippedOffers: document.getElementById('new-skipped-offers').value.trim(),
    keyCards: [...ui.newKeys],
    deckRating: ui.newRating || '',
    deckTags: Array.from(ui.newDeckTags),
    deckUrl: parsed.check.url || '',
    hashFormat: parsed.ok ? parsed.hashFormat : '',
    hashClassId: parsed.ok ? parsed.hashClassId : '',
    deckCodes: parsed.ok ? parsed.deckCodes : [],
    suffixCodes: parsed.ok ? parsed.suffixCodes : [],
    memo: document.getElementById('new-deck-memo').value.trim(),
    matches: [],
    updatedAt: ts,
  };
  ui.newOffers = [];
  ui.newKeys = [];
  ui.newDeckTags.clear();
  ui.newRating = 0;
  ui.matchReasons.clear();
  ui.lastAutoClass.new = '';
  ui.lastAutoSuffix.new = '';
  ui.autoOfferLabels.new = new Set();
  document.getElementById('new-deck-url').value = '';
  document.getElementById('new-parse-preview').innerHTML = '';
  document.getElementById('new-url-msg').innerHTML = '';
  document.getElementById('new-skipped-offers').value = '';
  document.getElementById('new-deck-memo').value = '';
  saveState(); renderPlayTab();
  showToast('挑戦を開始しました');
}

function addBulkRun() {
  const parsed = parseDeckUrl(document.getElementById('bulk-url').value);
  if (!parsed.check.valid) { showToast(parsed.check.msg); return; }
  const dStr = document.getElementById('bulk-date').value;
  const iso = dStr ? new Date(dStr + 'T12:00:00').toISOString() : nowIso();
  const autoClass = (parsed.ok && parsed.classId) ? parsed.classId : document.getElementById('bulk-class').value;
  const autoOffers = (parsed.ok && parsed.suffixCodes.length) ? parsed.suffixCodes.map(c => cardLabel(c)) : [];
  state.runs.unshift({
    id: uid(),
    date: iso,
    season: document.getElementById('bulk-season').value,
    classId: autoClass,
    wins: Number(document.getElementById('bulk-wins').value),
    losses: Number(document.getElementById('bulk-losses').value),
    status: 'completed',
    offerQuality: document.getElementById('bulk-oq').value,
    initialOffers: autoOffers,
    skippedOffers: '',
    keyCards: [],
    deckRating: Number(document.getElementById('bulk-rating').value) || '',
    deckTags: [],
    deckUrl: parsed.check.url || '',
    hashFormat: parsed.ok ? parsed.hashFormat : '',
    hashClassId: parsed.ok ? parsed.hashClassId : '',
    deckCodes: parsed.ok ? parsed.deckCodes : [],
    suffixCodes: parsed.ok ? parsed.suffixCodes : [],
    memo: document.getElementById('bulk-memo').value.trim(),
    matches: [],
    updatedAt: iso,
  });
  document.getElementById('bulk-url').value = '';
  document.getElementById('bulk-memo').value = '';
  saveState(); showToast('一括結果を履歴に追加しました');
}

function renderActiveRun() {
  const r = state.activeRun; if (!r) return;
  document.getElementById('ar-season-badge').textContent = r.season;
  const c = CLASS_MAP[r.classId] || CLASSES[0];
  const cb = document.getElementById('ar-class-badge');
  cb.style.background = c.bg; cb.style.borderColor = c.border; cb.style.color = c.id==='nightmare'?'#fca5a5':c.color;
  cb.innerHTML = `<span class="cls-dot" style="background:${c.color};"></span>${esc(c.name)}`;
  document.getElementById('ar-score').textContent = `${r.wins}勝 ${r.losses}敗`;
  document.getElementById('ar-win-txt').textContent = `${r.wins} / 7`;
  document.getElementById('ar-lose-txt').textContent = `${r.losses} / 2`;
  document.getElementById('btn-undo').disabled = r.matches.length === 0;
  document.getElementById('ar-win-dots').innerHTML = Array.from({length:7}, (_,i)=>`<div class="dot-win-box ${i<r.wins?'filled':''}"></div>`).join('');
  document.getElementById('ar-lose-dots').innerHTML = Array.from({length:2}, (_,i)=>`<div class="dot-lose-box ${i<r.losses?'filled':''}"></div>`).join('');

  document.getElementById('ar-oq-badge').innerHTML = oqBadge(r.offerQuality);
  document.getElementById('ar-stars').textContent = starsText(r.deckRating);
  const act = document.getElementById('ar-deck-actions'); act.innerHTML = '';
  if (r.deckUrl && validateUrl(r.deckUrl).valid) {
    const a = document.createElement('a'); a.className = 'btn btn-xs btn-portal'; a.href = r.deckUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'ポータルを開く ↗';
    act.appendChild(a);
    const cp = document.createElement('button'); cp.className = 'btn btn-xs'; cp.textContent = 'URLコピー'; cp.onclick = () => copyText(r.deckUrl, 'URLをコピーしました');
    act.appendChild(cp);
  }
  const displayOffers = (r.initialOffers && r.initialOffers.length)
    ? r.initialOffers
    : (r.suffixCodes || []).map(code => cardLabel(code));
  document.getElementById('ar-deck-summary').innerHTML = `
    <div class="flex flex-wrap gap-6">
      ${displayOffers.map(x=>`<span class="chip chip-offer" style="padding:2px 8px;font-size:11px;">提示: ${esc(x)}</span>`).join('')}
      ${(r.keyCards||[]).map(x=>`<span class="chip chip-key" style="padding:2px 8px;font-size:11px;">キー: ${esc(x)}</span>`).join('')}
      ${(r.deckTags||[]).map(x=>`<span class="mini-tag">${esc(x)}</span>`).join('')}
    </div>
    ${r.memo ? `<div class="text-sub mt-6">メモ: ${esc(r.memo)}</div>` : ''}
  `;

  document.getElementById('ar-next-num').textContent = r.matches.length + 1;
  document.getElementById('ar-opp-grid').innerHTML = CLASSES.map(oc => `
    <button type="button" class="cls-btn ${ui.matchOpp === oc.id ? 'selected' : ''}" onclick="ui.matchOpp='${oc.id}'; renderActiveRun();">
      <span class="cls-dot" style="background:${oc.color};"></span><span>${oc.name}</span>
    </button>
  `).join('');
  document.getElementById('ar-turn-first').classList.toggle('selected', ui.matchTurn === 'first');
  document.getElementById('ar-turn-second').classList.toggle('selected', ui.matchTurn === 'second');
  document.getElementById('ar-reason-tags').innerHTML = REASON_TAGS.map(t => `
    <button type="button" class="chip chip-reason ${ui.matchReasons.has(t)?'selected':''}" onclick="ui.matchReasons.has('${t}')?ui.matchReasons.delete('${t}'):ui.matchReasons.add('${t}'); renderActiveRun();">${t}</button>
  `).join('');

  const logEl = document.getElementById('ar-match-log');
  if (!r.matches.length) logEl.innerHTML = '<div class="text-sub" style="text-align:center;font-size:12px;padding:10px;">まだ試合がありません</div>';
  else logEl.innerHTML = [...r.matches].reverse().map((m, i) => {
    const idx = r.matches.length - 1 - i;
    return `<div class="match-row">
      <span class="mono text-sub">#${idx+1}</span>
      <span class="res-tag ${m.result==='win'?'res-win':'res-loss'}">${m.result==='win'?'WIN':'LOSE'}</span>
      ${classBadge(m.oppClass)}
      <span class="mini-tag">${m.turnOrder==='first'?'先攻':'後攻'}</span>
      ${(m.reasonTags||[]).map(t=>`<span class="mini-tag">${esc(t)}</span>`).join('')}
      <span class="text-sub" style="flex:1;min-width:80px;">${esc(m.memo||'')}</span>
      <span class="text-sub mono" style="font-size:10.5px;">${fmtDateTime(m.recordedAt)}</span>
      <span class="match-actions">
        <button type="button" class="btn btn-xs" onclick="openEditMatchModal(null, ${idx}, true)">編集</button>
        <button type="button" class="btn btn-xs btn-danger" onclick="deleteActiveMatch(${idx})">削除</button>
      </span>
    </div>`;
  }).join('');
}

function recordMatch(result) {
  const r = state.activeRun; if (!r) return;
  r.matches.push({
    matchId: uid(),
    runId: r.id,
    matchNo: r.matches.length + 1,
    season: r.season,
    myClass: r.classId,
    oppClass: ui.matchOpp,
    turnOrder: ui.matchTurn,
    result,
    reasonTags: Array.from(ui.matchReasons),
    memo: document.getElementById('ar-match-memo').value.trim(),
    recordedAt: nowIso(),
  });
  recalcRunScore(r);
  r.updatedAt = nowIso();
  document.getElementById('ar-match-memo').value = '';
  ui.matchReasons.clear();
  saveState(); renderActiveRun(); updateBadges();
  if (r.wins >= 7 || r.losses >= 2) openFinishModal(true);
  else showToast(`${result==='win'?'WIN':'LOSE'} を記録（${r.wins}-${r.losses}）`);
}
function undoLastMatch() {
  const r = state.activeRun; if (!r || !r.matches.length) return;
  r.matches.pop();
  recalcRunScore(r);
  r.updatedAt = nowIso();
  saveState(); renderActiveRun(); updateBadges();
}
function deleteActiveMatch(idx) {
  const r = state.activeRun; if (!r) return;
  r.matches.splice(idx, 1);
  r.matches.forEach((m, i) => m.matchNo = i + 1);
  recalcRunScore(r);
  r.updatedAt = nowIso();
  saveState(); renderActiveRun(); updateBadges();
}

function openEditMatchModal(runId, matchIdx, isActive) {
  const r = isActive ? state.activeRun : state.runs.find(x => x.id === runId);
  if (!r) return;
  const isNew = matchIdx < 0;
  const m = isNew ? null : (r.matches || [])[matchIdx];
  if (!isNew && !m) return;

  const currentReasons = normalizeReasonTags(m ? m.reasonTags : []);
  const availableTags = [...new Set([...REASON_TAGS, ...currentReasons])];
  const synced = isRunScoreSynced(r);

  window._editMatchTarget = {
    runId: isActive ? null : r.id,
    matchIdx: isNew ? -1 : matchIdx,
    isActive: Boolean(isActive),
    result: m ? m.result : 'win',
    oppClass: m ? m.oppClass : (ui.matchOpp || 'nightmare'),
    turnOrder: m ? m.turnOrder : (ui.matchTurn || 'first'),
    reasons: new Set(currentReasons),
    availableTags,
    recordedAt: m ? (m.recordedAt || nowIso()) : nowIso(),
  };
  const t = window._editMatchTarget;

  const title = isNew
    ? '試合ログを追加'
    : `第 ${matchIdx + 1} 戦を編集`;

  openModal(`
    <h3 class="modal-title">${title}</h3>
    <div class="field">
      <div class="field-label">勝敗</div>
      <div class="grid grid-2">
        <button type="button" id="em-res-win" class="res-toggle-btn win ${t.result==='win'?'selected':''}" onclick="setEditMatchResult('win')">勝ち（WIN）</button>
        <button type="button" id="em-res-loss" class="res-toggle-btn loss ${t.result==='loss'?'selected':''}" onclick="setEditMatchResult('loss')">負け（LOSE）</button>
      </div>
    </div>
    <div class="field">
      <div class="field-label">相手クラス</div>
      <div class="grid grid-7">
        ${CLASSES.map(oc => `
          <button type="button" class="cls-btn ${t.oppClass===oc.id?'selected':''}" data-em-opp="${oc.id}" onclick="setEditMatchOpp('${oc.id}')">
            <span class="cls-dot" style="background:${oc.color};"></span><span>${oc.name}</span>
          </button>
        `).join('')}
      </div>
    </div>
    <div class="grid grid-2 grid-2-sm-1">
      <div class="field">
        <div class="field-label">先攻 / 後攻</div>
        <div class="grid grid-2">
          <button type="button" id="em-turn-first" class="turn-btn first ${t.turnOrder==='first'?'selected':''}" onclick="setEditMatchTurn('first')">先攻</button>
          <button type="button" id="em-turn-second" class="turn-btn second ${t.turnOrder==='second'?'selected':''}" onclick="setEditMatchTurn('second')">後攻</button>
        </div>
      </div>
      <div class="field">
        <label class="field-label" for="em-datetime">記録日時</label>
        <input id="em-datetime" type="datetime-local" class="input input-mono input-sm" value="${toDateTimeLocalInput(t.recordedAt)}" />
      </div>
    </div>
    <div class="field">
      <div class="field-label">勝因・敗因タグ（複数選択）</div>
      <div class="chip-group">
        ${availableTags.map((tag, i) => `
          <button type="button" class="chip chip-reason ${t.reasons.has(tag)?'selected':''}" data-em-reason-idx="${i}" onclick="toggleEditMatchReason(${i})">${esc(tag)}</button>
        `).join('')}
      </div>
    </div>
    <div class="field">
      <label class="field-label" for="em-memo">1行メモ（任意）</label>
      <input id="em-memo" type="text" class="input" value="${esc(m?.memo || '')}" placeholder="例：〇〇引かれず押し負け" />
    </div>
    ${!isActive ? `
      <label class="check-row mb-8">
        <input id="em-recalc" type="checkbox" ${synced ? 'checked' : ''} />
        <span>この挑戦の勝敗数（現在 ${r.wins}勝${r.losses}敗）を試合ログから自動再計算する</span>
      </label>
    ` : ''}
    <div class="flex justify-between gap-8 mt-12">
      <button type="button" class="btn" onclick="window._editMatchTarget=null; closeModal();">キャンセル</button>
      <button type="button" class="btn btn-gold" onclick="saveEditMatchModal()">${isNew ? '追加する' : '変更を保存'}</button>
    </div>
  `);
}

function setEditMatchResult(res) {
  if (!window._editMatchTarget) return;
  window._editMatchTarget.result = res;
  document.getElementById('em-res-win')?.classList.toggle('selected', res === 'win');
  document.getElementById('em-res-loss')?.classList.toggle('selected', res === 'loss');
}
function setEditMatchOpp(clsId) {
  if (!window._editMatchTarget) return;
  window._editMatchTarget.oppClass = clsId;
  document.querySelectorAll('[data-em-opp]').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.emOpp === clsId);
  });
}
function setEditMatchTurn(turn) {
  if (!window._editMatchTarget) return;
  window._editMatchTarget.turnOrder = turn;
  document.getElementById('em-turn-first')?.classList.toggle('selected', turn === 'first');
  document.getElementById('em-turn-second')?.classList.toggle('selected', turn === 'second');
}
function toggleEditMatchReason(idx) {
  const t = window._editMatchTarget;
  if (!t) return;
  const tag = t.availableTags[idx];
  if (!tag) return;
  if (t.reasons.has(tag)) t.reasons.delete(tag);
  else t.reasons.add(tag);
  const btn = document.querySelector(`[data-em-reason-idx="${idx}"]`);
  if (btn) btn.classList.toggle('selected', t.reasons.has(tag));
}

function saveEditMatchModal() {
  const t = window._editMatchTarget;
  if (!t) return;
  const r = t.isActive ? state.activeRun : state.runs.find(x => x.id === t.runId);
  if (!r) return;
  if (!Array.isArray(r.matches)) r.matches = [];

  const dtVal = document.getElementById('em-datetime')?.value || '';
  let recordedAt = t.recordedAt || nowIso();
  if (dtVal) {
    const dt = new Date(dtVal);
    if (!isNaN(dt.getTime())) recordedAt = dt.toISOString();
  }
  const memo = (document.getElementById('em-memo')?.value || '').trim();
  const baseMatch = (t.matchIdx >= 0 && r.matches[t.matchIdx]) ? r.matches[t.matchIdx] : null;

  const updated = {
    matchId: baseMatch?.matchId || uid(),
    runId: r.id,
    matchNo: baseMatch?.matchNo || (r.matches.length + 1),
    season: r.season,
    myClass: r.classId,
    oppClass: t.oppClass,
    turnOrder: t.turnOrder,
    result: t.result,
    reasonTags: Array.from(t.reasons),
    memo,
    recordedAt,
  };

  if (t.matchIdx >= 0 && baseMatch) r.matches[t.matchIdx] = updated;
  else r.matches.push(updated);
  r.matches.forEach((m, i) => { m.matchNo = i + 1; });

  const shouldRecalc = t.isActive || Boolean(document.getElementById('em-recalc')?.checked);
  if (shouldRecalc) recalcRunScore(r);

  r.updatedAt = nowIso();
  window._editMatchTarget = null;
  saveState();
  closeModal();
  updateBadges();

  if (t.isActive) {
    renderActiveRun();
    const note = (r.wins >= 7 || r.losses >= 2) ? '（終了条件に到達）' : '';
    showToast(`第${updated.matchNo}戦を更新しました（${r.wins}-${r.losses}）${note}`);
  } else {
    renderHistory();
    showToast(t.matchIdx >= 0 ? `第${updated.matchNo}戦を更新しました` : `第${updated.matchNo}戦を追加しました`);
  }
}

function deleteHistoryMatch(runId, matchIdx) {
  const r = state.runs.find(x => x.id === runId);
  if (!r || !Array.isArray(r.matches) || !r.matches[matchIdx]) return;
  if (!confirm(`第${matchIdx + 1}戦の試合ログを削除しますか？`)) return;

  const wasSynced = isRunScoreSynced(r);
  r.matches.splice(matchIdx, 1);
  r.matches.forEach((m, i) => { m.matchNo = i + 1; });
  if (wasSynced) recalcRunScore(r);
  r.updatedAt = nowIso();
  saveState();
  updateBadges();
  renderHistory();
  showToast('試合ログを削除しました');
}

function openFinishModal(isAuto) {
  const r = state.activeRun; if (!r) return;
  openModal(`
    <h3 class="modal-title">${r.wins>=7?'7勝完走おめでとうございます！':isAuto?'2敗到達・挑戦終了':'途中終了・確定保存'}</h3>
    <div class="flex items-center gap-8 mb-8">${classBadge(r.classId)}<span class="score-big" style="font-size:20px;">${r.wins}勝 ${r.losses}敗</span></div>
    <div class="field"><label class="field-label">総括メモ（任意）</label><textarea id="fin-memo" class="textarea" rows="2">${esc(r.memo)}</textarea></div>
    <div class="flex justify-between gap-8 mt-12">
      <button class="btn" onclick="closeModal()">キャンセル</button>
      <button class="btn btn-gold" onclick="confirmFinishRun()">確定して履歴に保存</button>
    </div>
  `);
}
function confirmFinishRun() {
  const r = state.activeRun; if (!r) return;
  r.memo = document.getElementById('fin-memo').value.trim();
  r.status = 'completed'; r.updatedAt = nowIso();
  state.runs.unshift(r); state.activeRun = null;
  saveState(); closeModal(); renderPlayTab();
  showToast('履歴に保存しました');
}

function openEditActiveRunModal() { openEditRunModal(null, true); }

function openEditRunModal(id, isActive) {
  const r = isActive ? state.activeRun : state.runs.find(x => x.id === id);
  if (!r) return;
  window._editTarget = { id, isActive, offers: [...(r.initialOffers||[])], keys: [...(r.keyCards||[])], tags: new Set(r.deckTags||[]) };
  ui.lastAutoClass.er = r.hashClassId || '';
  ui.lastAutoSuffix.er = (r.suffixCodes || []).join(',');
  ui.autoOfferLabels.er = new Set();

  openModal(`
    <h3 class="modal-title">戦績・デッキ・提示情報を編集</h3>
    <div class="grid grid-2 grid-2-sm-1">
      <div class="field"><label class="field-label">シーズン</label><select id="er-season" class="select">${state.seasons.map(s=>`<option value="${esc(s.name)}" ${s.name===r.season?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div>
      <div class="field"><label class="field-label">クラス</label><select id="er-class" class="select">${CLASSES.map(c=>`<option value="${c.id}" ${c.id===r.classId?'selected':''}>${c.name}</option>`).join('')}</select></div>
    </div>
    ${!isActive ? `<div class="grid grid-3">
      <div class="field"><label class="field-label">勝</label><input id="er-wins" type="number" min="0" max="7" class="input mono" value="${r.wins}" /></div>
      <div class="field"><label class="field-label">敗</label><input id="er-losses" type="number" min="0" max="2" class="input mono" value="${r.losses}" /></div>
      <div class="field"><label class="field-label">日付</label><input id="er-date" type="date" class="input" value="${toDateInput(r.date)}" /></div>
    </div>`:''}
    <div class="field">
      <div class="field-label"><span>デッキURL</span><span id="er-url-msg" style="font-size:11px;"></span></div>
      <input id="er-deck-url" type="text" class="input input-mono input-sm" value="${esc(r.deckUrl||'')}" oninput="onDeckUrlInput('er')" />
      <div id="er-parse-preview"></div>
    </div>
    <div class="grid grid-2 grid-2-sm-1">
      <div class="field"><label class="field-label">初期提示評価</label><select id="er-oq" class="select">${OFFER_QUALITIES.map(q=>`<option value="${q}" ${q===r.offerQuality?'selected':''}>${q}</option>`).join('')}</select></div>
      <div class="field"><label class="field-label">デッキ評価</label><select id="er-rating" class="select"><option value="">未評価</option>${[5,4,3,2,1].map(n=>`<option value="${n}" ${Number(r.deckRating)===n?'selected':''}>★${n}</option>`).join('')}</select></div>
    </div>
    <div class="field">
      <label class="field-label">初期提示カード</label>
      <div class="flex gap-6"><input id="er-off-in" list="card-suggest" class="input input-sm" placeholder="追加..." /><button type="button" class="btn btn-xs" onclick="addModalCard('offers','er-off-in')">追加</button></div>
      <div id="er-off-chips" class="chip-group mt-6"></div>
    </div>
    <div class="field">
      <label class="field-label">キーカード</label>
      <div class="flex gap-6"><input id="er-key-in" list="card-suggest" class="input input-sm" placeholder="追加..." /><button type="button" class="btn btn-xs" onclick="addModalCard('keys','er-key-in')">追加</button></div>
      <div id="er-key-chips" class="chip-group mt-6"></div>
    </div>
    <div class="field"><label class="field-label">見送り提示メモ</label><input id="er-skip" type="text" class="input input-sm" value="${esc(r.skippedOffers||'')}" /></div>
    <div class="field"><label class="field-label">デッキメモ</label><textarea id="er-memo" class="textarea" rows="2">${esc(r.memo||'')}</textarea></div>
    <div class="flex justify-between mt-12">
      <button class="btn" onclick="closeModal()">キャンセル</button>
      <button class="btn btn-gold" onclick="saveEditRunModal()">保存</button>
    </div>
  `);
  renderModalCardChips(true);
  if (r.deckUrl) refreshParsePreview('er');
}
function addModalCard(kind, inputId) {
  const el = document.getElementById(inputId); const v = el.value.trim(); if (!v) return;
  const lbl = cardLabel(v);
  if (!window._editTarget[kind].includes(lbl)) window._editTarget[kind].push(lbl);
  el.value = ''; renderModalCardChips();
}
function renderModalCardChips(skipPreview) {
  const t = window._editTarget;
  if (!t) return;
  document.getElementById('er-off-chips').innerHTML = t.offers.map((x,i)=>`<span class="chip chip-offer">${esc(x)}<span class="chip-x" onclick="window._editTarget.offers.splice(${i},1);renderModalCardChips();">×</span></span>`).join('');
  document.getElementById('er-key-chips').innerHTML = t.keys.map((x,i)=>`<span class="chip chip-key">${esc(x)}<span class="chip-x" onclick="window._editTarget.keys.splice(${i},1);renderModalCardChips();">×</span></span>`).join('');
  if (!skipPreview) refreshParsePreview('er');
}
function saveEditRunModal() {
  const t = window._editTarget;
  const r = t.isActive ? state.activeRun : state.runs.find(x => x.id === t.id);
  if (!r) return;
  const parsed = parseDeckUrl(document.getElementById('er-deck-url').value);
  if (!parsed.check.valid) { showToast(parsed.check.msg); return; }
  r.season = document.getElementById('er-season').value;
  r.classId = document.getElementById('er-class').value;
  if (Array.isArray(r.matches)) {
    r.matches.forEach(m => { m.season = r.season; m.myClass = r.classId; });
  }
  if (!t.isActive) {
    r.wins = Math.max(0, Math.min(7, Number(document.getElementById('er-wins').value)||0));
    r.losses = Math.max(0, Math.min(2, Number(document.getElementById('er-losses').value)||0));
    const ds = document.getElementById('er-date').value;
    if (ds) r.date = new Date(ds + 'T12:00:00').toISOString();
  }
  r.deckUrl = parsed.check.url || '';
  r.hashFormat = parsed.ok ? parsed.hashFormat : '';
  r.hashClassId = parsed.ok ? parsed.hashClassId : '';
  r.deckCodes = parsed.ok ? parsed.deckCodes : [];
  r.suffixCodes = parsed.ok ? parsed.suffixCodes : [];
  r.offerQuality = document.getElementById('er-oq').value;
  r.deckRating = Number(document.getElementById('er-rating').value) || '';
  r.initialOffers = [...t.offers];
  r.keyCards = [...t.keys];
  r.skippedOffers = document.getElementById('er-skip').value.trim();
  r.memo = document.getElementById('er-memo').value.trim();
  r.updatedAt = nowIso();
  ui.lastAutoClass.er = '';
  ui.lastAutoSuffix.er = '';
  ui.autoOfferLabels.er = new Set();
  saveState(); closeModal();
  if (t.isActive) renderActiveRun(); else renderHistory();
  showToast('更新しました');
}

// =========================================================================
// フィルタ初期化
// =========================================================================
function populateFilters() {
  const sOpt = `<option value="all">全シーズン</option>` + state.seasons.map(s=>`<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
  const pOpt =
    `<option value="all">全期間</option>` +
    `<option value="today">今日（4:00〜翌3:59）</option>` +
    (state.seasons.length
      ? `<optgroup label="シーズン別">` +
        state.seasons.map(s=>`<option value="season:${esc(s.name)}">${esc(s.name)}</option>`).join('') +
        `</optgroup>`
      : '');
  const cOpt = `<option value="all">全クラス</option>` + CLASSES.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
  const oOpt = `<option value="all">全提示評価</option>` + OFFER_QUALITIES.map(q=>`<option value="${q}">${q}</option>`).join('');
  [['df-period',pOpt],['hf-season',sOpt],['df-class',cOpt],['hf-class',cOpt],['hf-oq',oOpt]].forEach(([id,h]) => {
    const el = document.getElementById(id); if (!el) return;
    const prev = el.value; el.innerHTML = h;
    if (prev && [...el.options].some(o=>o.value===prev)) el.value = prev;
  });
}

// =========================================================================
// 分析ダッシュボード補助（JST 4:00区切り / 2Pick 稼ぎ計算）
// =========================================================================
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

const PICK_ENTRY_FEE = 1000;
const PACK_VALUE_RUPIES = 500;
const PICK_REWARDS = {
  0: { packs: 1, rupies: 100 },
  1: { packs: 1, rupies: 300 },
  2: { packs: 1, rupies: 500 },
  3: { packs: 1, rupies: 700 },
  4: { packs: 1, rupies: 850 },
  5: { packs: 1, rupies: 1000 },
  6: { packs: 1, rupies: 1250 },
  7: { packs: 2, rupies: 1500 },
};

// 実行環境のタイムゾーンに依存せず Asia/Tokyo (UTC+9) 基準で 04:00〜翌03:59:59.999 を算出
function getInGameDayRangeJst(nowMs = Date.now()) {
  const jstNowMs = nowMs + JST_OFFSET_MS;
  const gameDayIndex = Math.floor((jstNowMs - FOUR_HOURS_MS) / DAY_MS);
  const startMs = gameDayIndex * DAY_MS + FOUR_HOURS_MS - JST_OFFSET_MS;
  const endMs = startMs + DAY_MS - 1;
  return { startMs, endMs };
}

function formatJstDateTime(ms) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + JST_OFFSET_MS);
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function parseRunDateMs(rawDate) {
  if (!rawDate) return NaN;
  const ms = new Date(rawDate).getTime();
  return Number.isFinite(ms) ? ms : NaN;
}

function isCompletedRun(r) {
  return Boolean(r) && String(r.status || '').trim().toLowerCase() === 'completed';
}

function calcRunEarnings(r) {
  if (!isCompletedRun(r)) return null;
  if (r.wins === '' || r.wins === null || r.wins === undefined) return null;
  const wins = Number(r.wins);
  if (!Number.isInteger(wins) || !Object.prototype.hasOwnProperty.call(PICK_REWARDS, wins)) return null;
  const reward = PICK_REWARDS[wins];
  const rupies = (reward.packs * PACK_VALUE_RUPIES + reward.rupies) - PICK_ENTRY_FEE;
  const packs = rupies / PACK_VALUE_RUPIES;
  return { rupies, packs };
}

function calcPeriodEarnings(runs) {
  let completedCount = 0;
  let excludedIncompleteCount = 0;
  let invalidScoreCount = 0;
  let totalRupies = 0;

  runs.forEach(r => {
    if (!isCompletedRun(r)) {
      excludedIncompleteCount++;
      return;
    }
    const e = calcRunEarnings(r);
    if (!e) {
      invalidScoreCount++;
      return;
    }
    completedCount++;
    totalRupies += e.rupies;
  });

  const totalPacks = totalRupies / PACK_VALUE_RUPIES;
  const avgRupies = completedCount > 0 ? totalRupies / completedCount : null;
  return {
    completedCount,
    excludedIncompleteCount,
    invalidScoreCount,
    totalRupies,
    totalPacks,
    avgRupies,
  };
}

function formatSignedInt(n) {
  const rounded = Math.round(Number(n) || 0);
  if (rounded > 0) return `+${rounded.toLocaleString('ja-JP')}`;
  if (rounded < 0) return rounded.toLocaleString('ja-JP');
  return '0';
}

function formatSignedPacks(packs) {
  const val = Number(packs) || 0;
  const fixed = val.toFixed(1);
  const num = Number(fixed);
  if (num > 0) return `+${fixed}パック`;
  if (num < 0) return `${fixed}パック`;
  return '0.0パック';
}

function buildEarningsKpiHtml(earnings) {
  const hasData = earnings.completedCount > 0;
  const valClass = !hasData
    ? 'kpi-val'
    : (earnings.totalRupies > 0 ? 'kpi-val text-win' : (earnings.totalRupies < 0 ? 'kpi-val text-loss' : 'kpi-val'));
  const mainText = hasData ? formatSignedInt(earnings.totalRupies) : '0';
  const packText = hasData ? formatSignedPacks(earnings.totalPacks) : '0.0パック';
  const avgText = hasData ? `平均 ${formatSignedInt(earnings.avgRupies)}/周` : '平均 -/周';
  const notes = [`完了 ${earnings.completedCount}件`];
  if (earnings.excludedIncompleteCount > 0) notes.push(`未完了 ${earnings.excludedIncompleteCount}件除外`);
  if (earnings.invalidScoreCount > 0) notes.push(`集計外 ${earnings.invalidScoreCount}件除外`);

  return `
    <div class="kpi kpi-earnings">
      <div>
        <div class="kpi-label">期間内の稼ぎ（直買い比・ルピ換算 / 1パック=500・入場料=1,000）</div>
        <div class="${valClass}">${mainText}</div>
      </div>
      <div class="kpi-earnings-meta">
        <div class="kpi-earnings-pack">${packText}</div>
        <div class="kpi-sub">${avgText}</div>
        <div class="kpi-sub">${notes.join(' / ')}</div>
      </div>
    </div>`;
}

function resetDashFilters() {
  const fp = document.getElementById('df-period');
  if (fp) fp.value = 'all';
  document.getElementById('df-class').value = 'all';
  document.getElementById('df-rating').value = 'all';
  renderDashboard();
}

// =========================================================================
// TAB 2: 分析ダッシュボード（インラインSVG）
// =========================================================================
function renderDashboard() {
  const fp = document.getElementById('df-period')?.value || 'all';
  const fc = document.getElementById('df-class').value;
  const fr = document.getElementById('df-rating').value;
  const todayRange = fp === 'today' ? getInGameDayRangeJst() : null;
  const selectedSeason = fp.startsWith('season:') ? fp.slice('season:'.length) : null;

  const runs = state.runs.filter(r => {
    if (todayRange) {
      const ms = parseRunDateMs(r.date);
      if (!Number.isFinite(ms) || ms < todayRange.startMs || ms > todayRange.endMs) return false;
    }
    if (selectedSeason !== null && r.season !== selectedSeason) return false;
    if (fc !== 'all' && r.classId !== fc) return false;
    if (fr === 'none' && r.deckRating) return false;
    if (fr !== 'all' && fr !== 'none' && String(r.deckRating) !== fr) return false;
    return true;
  });

  const el = document.getElementById('dash-content');
  const earnings = calcPeriodEarnings(runs);
  const periodInfoHtml = todayRange
    ? `<div class="dash-period-note">
        <span class="pill pill-season">対象期間（JST）: ${formatJstDateTime(todayRange.startMs)} 〜 ${formatJstDateTime(todayRange.endMs)}</span>
        <span class="text-sub mono" style="font-size:11.5px;">該当 ${runs.length}件</span>
      </div>`
    : (selectedSeason !== null
      ? `<div class="dash-period-note">
          <span class="pill pill-season">対象シーズン: ${esc(selectedSeason)}</span>
          <span class="text-sub mono" style="font-size:11.5px;">該当 ${runs.length}件</span>
        </div>`
      : '');

  if (!state.runs.length || !runs.length) {
    const emptyMsg = !state.runs.length
      ? 'まだ戦績がありません（0件）。「挑戦・記録」タブから記録するか「サンプルデータを読み込む」をお試しください。'
      : '条件に一致する戦績がありません（0件）。';
    el.innerHTML = `
      ${periodInfoHtml}
      <div class="grid grid-3" style="margin-bottom:13px;">
        <div class="kpi"><div class="kpi-label">総挑戦数</div><div class="kpi-val">0件</div></div>
        <div class="kpi"><div class="kpi-label">平均勝数 / 最高勝数</div><div class="kpi-val gold">- <span style="font-size:13px;color:var(--text-sub);">/ -</span></div></div>
        <div class="kpi"><div class="kpi-label">7勝回数（達成率）</div><div class="kpi-val gold">0 <span style="font-size:13px;">(0.0%)</span></div></div>
        <div class="kpi"><div class="kpi-label">通算試合勝率</div><div class="kpi-val">-</div><div class="kpi-sub">0勝 - 0敗</div></div>
        <div class="kpi"><div class="kpi-label">先攻勝率</div><div class="kpi-val" style="color:var(--first);">-</div><div class="kpi-sub">0勝 - 0敗</div></div>
        <div class="kpi"><div class="kpi-label">後攻勝率</div><div class="kpi-val" style="color:var(--second);">-</div><div class="kpi-sub">0勝 - 0敗</div></div>
      </div>
      ${buildEarningsKpiHtml(earnings)}
      <div class="empty-box">${emptyMsg}</div>`;
    return;
  }

  let totW=0, totL=0, maxW=0, seven=0, fW=0, fL=0, sW=0, sL=0;
  const winDist = [0,0,0,0,0,0,0,0];
  const byCls = Object.fromEntries(CLASSES.map(c=>[c.id,{runs:0,w:0,l:0,seven:0}]));
  const bySeason = {};
  const byOq = Object.fromEntries(OFFER_QUALITIES.map(q=>[q,{runs:0,w:0,l:0}]));
  const byKey = {}; const byOffer = {};
  const reasonW = {}, reasonL = {};
  const mx = {}; CLASSES.forEach(a=>{ mx[a.id]={}; CLASSES.forEach(b=>mx[a.id][b.id]={w:0,l:0}); });

  runs.forEach(r => {
    const rw = Number(r.wins) || 0;
    const rl = Number(r.losses) || 0;
    totW += rw; totL += rl; if (rw > maxW) maxW = rw; if (rw === 7) seven++;
    if (rw >= 0 && rw <= 7) winDist[rw]++;
    const cs = byCls[r.classId]; if (cs){ cs.runs++; cs.w += rw; cs.l += rl; if (rw === 7) cs.seven++; }
    if (!bySeason[r.season]) bySeason[r.season] = {runs:0,w:0,l:0,seven:0};
    bySeason[r.season].runs++; bySeason[r.season].w += rw; bySeason[r.season].l += rl; if (rw === 7) bySeason[r.season].seven++;
    if (byOq[r.offerQuality]) { byOq[r.offerQuality].runs++; byOq[r.offerQuality].w += rw; byOq[r.offerQuality].l += rl; }
    (r.keyCards||[]).forEach(k => { if(!byKey[k]) byKey[k]={runs:0,w:0,l:0,seven:0}; byKey[k].runs++; byKey[k].w += rw; byKey[k].l += rl; if (rw === 7) byKey[k].seven++; });
    const offerList = (r.initialOffers && r.initialOffers.length) ? r.initialOffers : (r.suffixCodes || []).map(c => cardLabel(c));
    offerList.forEach(k => { if(!byOffer[k]) byOffer[k]={runs:0,w:0,l:0}; byOffer[k].runs++; byOffer[k].w += rw; byOffer[k].l += rl; });
    (r.matches||[]).forEach(m => {
      if (m.turnOrder==='first'){ if(m.result==='win') fW++; else fL++; } else { if(m.result==='win') sW++; else sL++; }
      (m.reasonTags||[]).forEach(t => { if(m.result==='win') reasonW[t]=(reasonW[t]||0)+1; else reasonL[t]=(reasonL[t]||0)+1; });
      if (mx[r.classId] && mx[r.classId][m.oppClass]) { if(m.result==='win') mx[r.classId][m.oppClass].w++; else mx[r.classId][m.oppClass].l++; }
    });
  });

  const totM = totW + totL;
  const wr = totM ? totW/totM*100 : 0;
  const avgW = totW / runs.length;
  const fR = (fW+fL) ? fW/(fW+fL)*100 : 0;
  const sR = (sW+sL) ? sW/(sW+sL)*100 : 0;

  const maxD = Math.max(1, ...winDist);
  const barSvg = `<svg viewBox="0 0 420 155" style="width:100%;height:auto;display:block;">` +
    winDist.map((cnt, w) => {
      const h = cnt ? Math.max(8, (cnt/maxD)*105) : 2;
      const x = 16 + w * 49;
      const y = 126 - h;
      const fill = w===7 ? '#f5c542' : w>=4 ? '#38bdf8' : '#475569';
      return `<rect x="${x}" y="${y}" width="34" height="${h}" rx="5" fill="${fill}" />` +
        `<text x="${x+17}" y="${y-5}" text-anchor="middle" fill="#e2e8f0" font-size="11" font-weight="bold">${cnt}</text>` +
        `<text x="${x+17}" y="144" text-anchor="middle" fill="${w===7?'#fde047':'#94a3b8'}" font-size="11">${w}勝</text>`;
    }).join('') + `</svg>`;

  const oqSvg = `<svg viewBox="0 0 400 155" style="width:100%;height:auto;display:block;">` +
    OFFER_QUALITIES.map((q, i) => {
      const s = byOq[q]; const avg = s.runs ? s.w/s.runs : 0;
      const y = 12 + i * 28; const bw = (avg/7)*235;
      const col = q==='神提示'?'#facc15':q==='良'?'#22c55e':q==='普通'?'#38bdf8':q==='渋い'?'#f97316':'#ef4444';
      return `<text x="64" y="${y+13}" text-anchor="end" fill="#cbd5e1" font-size="11.5" font-weight="bold">${q}</text>` +
        `<rect x="72" y="${y}" width="235" height="17" rx="4" fill="#070b14" stroke="#1e2a45" />` +
        `<rect x="72" y="${y}" width="${bw}" height="17" rx="4" fill="${col}" />` +
        `<text x="316" y="${y+13}" fill="#f1f5f9" font-size="11" font-family="monospace">${s.runs?avg.toFixed(2)+'勝':'-'} (${s.runs})</text>`;
    }).join('') + `</svg>`;

  const activeReasons = ui.reasonChartMode === 'loss' ? reasonL : reasonW;
  const rEntries = Object.entries(activeReasons).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const rMax = Math.max(1, ...rEntries.map(x=>x[1]));
  const reasonSvg = rEntries.length ? `<svg viewBox="0 0 400 ${rEntries.length*26+10}" style="width:100%;height:auto;display:block;">` +
    rEntries.map(([t, c], i) => {
      const y = 8 + i*26; const bw = (c/rMax)*210;
      return `<text x="122" y="${y+12}" text-anchor="end" fill="#cbd5e1" font-size="11">${esc(t)}</text>` +
        `<rect x="130" y="${y}" width="210" height="16" rx="4" fill="#070b14" />` +
        `<rect x="130" y="${y}" width="${bw}" height="16" rx="4" fill="${ui.reasonChartMode==='loss'?'#ef4444':'#22c55e'}" />` +
        `<text x="348" y="${y+12}" fill="#f1f5f9" font-size="11" font-family="monospace">${c}</text>`;
    }).join('') + `</svg>` : `<div class="text-sub" style="font-size:12px;padding:18px;text-align:center;">該当データなし</div>`;

  const keyRows = Object.entries(byKey).sort((a,b) => {
    if (ui.keySort==='runs') return b[1].runs - a[1].runs;
    return (b[1].w/b[1].runs) - (a[1].w/a[1].runs);
  }).map(([k, s]) => `<tr><td><strong>${esc(k)}</strong></td><td class="num">${s.runs}</td><td class="num">${(s.w/s.runs).toFixed(2)}</td><td class="num">${s.seven}</td><td class="num">${(s.w/(s.w+s.l||1)*100).toFixed(1)}%</td></tr>`).join('');

  const offerRows = Object.entries(byOffer).sort((a,b)=>b[1].runs-a[1].runs)
    .map(([k, s]) => `<tr><td>${esc(k)}</td><td class="num">${s.runs}</td><td class="num">${(s.w/s.runs).toFixed(2)}</td><td class="num">${(s.w/(s.w+s.l||1)*100).toFixed(1)}%</td></tr>`).join('');

  const seasonRows = Object.entries(bySeason).map(([name, s]) => `
    <tr><td>${esc(name)}</td><td class="num">${s.runs}</td><td class="num">${(s.w/s.runs).toFixed(2)}</td><td class="num">${(s.w/(s.w+s.l||1)*100).toFixed(1)}%</td><td class="num">${s.seven}</td></tr>
  `).join('');

  const clsRows = CLASSES.map(c => {
    const s = byCls[c.id]; const mt = s.w+s.l;
    return `<tr><td>${classBadge(c.id)}</td><td class="num">${s.runs}</td><td class="num">${s.runs?(s.w/s.runs).toFixed(2):'-'}</td><td class="num">${mt?(s.w/mt*100).toFixed(1)+'%':'-'}</td><td class="num">${s.runs?(s.seven/s.runs*100).toFixed(1)+'%':'-'}</td></tr>`;
  }).join('');

  let mxHtml = `<table class="matrix-table"><thead><tr><th class="sticky-col">自 \\ 相手</th>` +
    CLASSES.map(b => `<th style="${b.id==='nightmare'?'color:#fca5a5;':''}">${b.name.slice(0,2)}</th>`).join('') + `</tr></thead><tbody>`;
  CLASSES.forEach(a => {
    mxHtml += `<tr><th class="sticky-col" style="${a.id==='nightmare'?'color:#fca5a5;':''}"><span class="cls-dot" style="background:${a.color};margin-right:4px;"></span>${a.name}</th>`;
    CLASSES.forEach(b => {
      const cell = mx[a.id][b.id]; const t = cell.w+cell.l;
      if (!t) mxHtml += `<td class="mx-none">-</td>`;
      else { const p = cell.w/t*100; mxHtml += `<td class="${p>=55?'mx-good':p>=45?'mx-mid':'mx-bad'}"><div class="mono" style="font-weight:800;">${p.toFixed(0)}%</div><div style="font-size:10px;">${cell.w}-${cell.l}</div></td>`; }
    });
    mxHtml += `</tr>`;
  });
  mxHtml += `</tbody></table>`;

  el.innerHTML = `
    ${periodInfoHtml}
    <div class="grid grid-3" style="margin-bottom:13px;">
      <div class="kpi"><div class="kpi-label">総挑戦数</div><div class="kpi-val">${runs.length}</div></div>
      <div class="kpi"><div class="kpi-label">平均勝数 / 最高勝数</div><div class="kpi-val gold">${avgW.toFixed(2)} <span style="font-size:13px;color:var(--text-sub);">/ ${maxW}勝</span></div></div>
      <div class="kpi"><div class="kpi-label">7勝回数（達成率）</div><div class="kpi-val gold">${seven} <span style="font-size:13px;">(${(seven/runs.length*100).toFixed(1)}%)</span></div></div>
      <div class="kpi"><div class="kpi-label">通算試合勝率</div><div class="kpi-val">${wr.toFixed(1)}%</div><div class="kpi-sub">${totW}勝 - ${totL}敗</div></div>
      <div class="kpi"><div class="kpi-label">先攻勝率</div><div class="kpi-val" style="color:var(--first);">${fR.toFixed(1)}%</div><div class="kpi-sub">${fW}勝 - ${fL}敗</div></div>
      <div class="kpi"><div class="kpi-label">後攻勝率</div><div class="kpi-val" style="color:var(--second);">${sR.toFixed(1)}%</div><div class="kpi-sub">${sW}勝 - ${sL}敗</div></div>
    </div>

    ${buildEarningsKpiHtml(earnings)}

    <div class="grid grid-2 grid-2-sm-1">
      <div class="card"><h3 class="card-title"><span class="accent-bar"></span>勝利数分布（0〜7勝）</h3>${barSvg}</div>
      <div class="card"><h3 class="card-title"><span class="accent-bar"></span>初期提示評価別 平均勝数</h3>${oqSvg}</div>
    </div>

    <div class="grid grid-2 grid-2-sm-1">
      <div class="card">
        <div class="flex items-center justify-between mb-6">
          <h3 class="card-title mb-0"><span class="accent-bar"></span>敗因 / 勝因タグ集計</h3>
          <div class="flex gap-6">
            <button class="btn btn-xs ${ui.reasonChartMode==='loss'?'btn-danger':''}" onclick="ui.reasonChartMode='loss';renderDashboard();">敗戦時</button>
            <button class="btn btn-xs ${ui.reasonChartMode==='win'?'btn-gold':''}" onclick="ui.reasonChartMode='win';renderDashboard();">勝利時</button>
          </div>
        </div>
        ${reasonSvg}
      </div>
      <div class="card"><h3 class="card-title"><span class="accent-bar"></span>シーズン別比較</h3><div class="table-wrap"><table><thead><tr><th>シーズン</th><th class="num">Run</th><th class="num">平均勝</th><th class="num">勝率</th><th class="num">7勝</th></tr></thead><tbody>${seasonRows}</tbody></table></div></div>
    </div>

    <div class="grid grid-2 grid-2-sm-1">
      <div class="card"><h3 class="card-title"><span class="accent-bar"></span>キーカード別成績</h3><div class="table-wrap"><table><thead><tr><th>カード</th><th class="num sortable" onclick="ui.keySort='runs';renderDashboard();">採用</th><th class="num sortable" onclick="ui.keySort='avg';renderDashboard();">平均勝</th><th class="num">7勝</th><th class="num">勝率</th></tr></thead><tbody>${keyRows||'<tr><td colspan="5" class="text-sub" style="text-align:center;">キーカード未登録</td></tr>'}</tbody></table></div></div>
      <div class="card"><h3 class="card-title"><span class="accent-bar"></span>初期提示カード別成績</h3><div class="table-wrap"><table><thead><tr><th>カード</th><th class="num">登場</th><th class="num">平均勝</th><th class="num">勝率</th></tr></thead><tbody>${offerRows||'<tr><td colspan="4" class="text-sub" style="text-align:center;">初期提示カード未登録</td></tr>'}</tbody></table></div></div>
    </div>

    <div class="card"><h3 class="card-title"><span class="accent-bar"></span>クラス別成績</h3><div class="table-wrap"><table><thead><tr><th>クラス</th><th class="num">挑戦数</th><th class="num">平均勝数</th><th class="num">勝率</th><th class="num">7勝率</th></tr></thead><tbody>${clsRows}</tbody></table></div></div>
    <div class="card"><h3 class="card-title"><span class="accent-bar"></span>対クラス相性マトリクス（縦：自クラス × 横：相手クラス）</h3><div class="table-wrap">${mxHtml}</div></div>
  `;
}

// =========================================================================
// TAB 3: 履歴・デッキ一覧
// =========================================================================
function renderHistory() {
  const fs = document.getElementById('hf-season').value;
  const fc = document.getElementById('hf-class').value;
  const fo = document.getElementById('hf-oq').value;
  const fr = document.getElementById('hf-rating').value;
  const fw = document.getElementById('hf-wins').value;
  const q = document.getElementById('hf-search').value.trim().toLowerCase();

  const list = state.runs.filter(r => {
    if (fs!=='all' && r.season!==fs) return false;
    if (fc!=='all' && r.classId!==fc) return false;
    if (fo!=='all' && r.offerQuality!==fo) return false;
    if (fr!=='all' && String(r.deckRating)!==fr) return false;
    if (fw!=='all') { if (fw==='3' ? r.wins>3 : String(r.wins)!==fw) return false; }
    if (q) {
      const codeNames = [...(r.deckCodes||[]), ...(r.suffixCodes||[])]
        .map(c => c + ' ' + (SvwbDeckParser.decodeCardCode(c)||'') + ' ' + (state.cardDict[c]?.name||''))
        .join(' ');
      const hay = [r.season, r.memo, r.deckUrl, r.skippedOffers, ...(r.initialOffers||[]), ...(r.keyCards||[]), ...(r.deckTags||[]), codeNames].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  document.getElementById('hist-count').textContent = `${list.length} 件`;
  const el = document.getElementById('hist-list');
  if (!list.length) { el.innerHTML = `<div class="empty-box">該当する履歴がありません。</div>`; return; }

  el.innerHTML = '';
  list.forEach(r => {
    const exp = ui.expandedRuns.has(r.id);
    const displayOffers = (r.initialOffers && r.initialOffers.length)
      ? r.initialOffers
      : (r.suffixCodes || []).map(code => cardLabel(code));

    const card = document.createElement('div');
    card.className = `hist-card ${r.wins===7?'perfect':''}`;
    const head = document.createElement('div'); head.className = 'hist-head';
    head.onclick = () => { exp ? ui.expandedRuns.delete(r.id) : ui.expandedRuns.add(r.id); renderHistory(); };
    head.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:5px;flex:1;min-width:0;">
        <div class="flex flex-wrap items-center gap-6">
          <span class="pill pill-season" style="padding:1px 7px;font-size:10px;">${esc(r.season)}</span>
          ${classBadge(r.classId)}
          <span class="mono" style="font-size:14px;font-weight:900;color:${r.wins===7?'var(--gold-300)':'#fff'};">${r.wins}勝${r.losses}敗</span>
          ${oqBadge(r.offerQuality)}
          <span class="text-gold mono" style="font-size:11.5px;">${starsText(r.deckRating)}</span>
          ${r.isSample?'<span class="pill pill-warn" style="padding:1px 6px;font-size:10px;">サンプル</span>':''}
          <span class="text-sub mono" style="font-size:11px;">${fmtDateTime(r.date)}</span>
        </div>
        <div class="flex flex-wrap gap-6">
          ${displayOffers.map(x=>`<span class="chip chip-offer" style="padding:1px 7px;font-size:10.5px;">提示:${esc(x)}</span>`).join('')}
          ${(r.keyCards||[]).map(x=>`<span class="chip chip-key" style="padding:1px 7px;font-size:10.5px;">キー:${esc(x)}</span>`).join('')}
          ${(r.deckTags||[]).map(x=>`<span class="mini-tag">${esc(x)}</span>`).join('')}
        </div>
      </div>`;
    const acts = document.createElement('div'); acts.className = 'flex items-center gap-6'; acts.onclick = e => e.stopPropagation();
    if (r.deckUrl && validateUrl(r.deckUrl).valid) {
      const a = document.createElement('a'); a.className = 'btn btn-xs btn-portal'; a.href = r.deckUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'ポータル ↗'; acts.appendChild(a);
      const cp = document.createElement('button'); cp.className = 'btn btn-xs'; cp.textContent = 'コピー'; cp.onclick = () => copyText(r.deckUrl, 'URLをコピーしました'); acts.appendChild(cp);
    }
    const eb = document.createElement('button'); eb.className = 'btn btn-xs'; eb.textContent = '編集'; eb.onclick = () => openEditRunModal(r.id, false); acts.appendChild(eb);
    const db = document.createElement('button'); db.className = 'btn btn-xs btn-danger'; db.textContent = '削除'; db.onclick = () => { state.runs = state.runs.filter(x=>x.id!==r.id); saveState(); updateBadges(); renderHistory(); showToast('削除しました'); }; acts.appendChild(db);
    head.appendChild(acts);
    card.appendChild(head);

    if (exp) {
      const body = document.createElement('div'); body.className = 'hist-body';
      const cnt = {}; (r.deckCodes||[]).forEach(c => cnt[c]=(cnt[c]||0)+1);
      const fmtLbl = SvwbDeckParser.FORMAT_MAP[r.hashFormat];
      const suffixHtml = (r.suffixCodes||[]).length
        ? `<div class="mb-6" style="font-size:11.5px;"><strong>|以降:</strong> ${(r.suffixCodes||[]).map(c=>{
            const isKey = matchesCardInList(r.keyCards, c);
            const pillCls = ['code-pill', 'is-offer', isKey ? 'is-key' : ''].filter(Boolean).join(' ');
            return `<span class="suffix-item"><span class="${pillCls}">${esc(c)}${state.cardDict[c]?.name?' '+esc(state.cardDict[c].name):''}</span>${cardDetailLinkHtml(c)}</span>`;
          }).join('')}</div>`
        : '';
      const codeHtml = (Object.keys(cnt).length || (r.suffixCodes||[]).length) ? `<div class="parse-box" style="margin:0 0 10px;">
        <div class="field-label mb-6">
          <span>採用コード（${(r.deckCodes||[]).length}枚 / ${Object.keys(cnt).length}種）${fmtLbl?` / ${esc(fmtLbl)}`:''}</span>
        </div>
        ${suffixHtml}
        ${legendHtml()}
        <div class="flex flex-wrap gap-6">${Object.entries(cnt).map(([c,n])=>{
          const isKey = matchesCardInList(r.keyCards, c);
          const isOffer = (r.suffixCodes||[]).includes(c) || matchesCardInList(r.initialOffers, c);
          const pillCls = ['code-pill', isKey ? 'is-key' : '', isOffer ? 'is-offer' : ''].filter(Boolean).join(' ');
          return `<span class="suffix-item" style="margin:0;"><span class="${pillCls}">${esc(c)}${state.cardDict[c]?.name?' '+esc(state.cardDict[c].name):''} ×${n}</span>${cardDetailLinkHtml(c)}</span>`;
        }).join('')}</div>
      </div>` : '';

      const matchListHtml = (r.matches||[]).length
        ? r.matches.map((m,i)=>`<div class="match-row">
            <span class="mono text-sub">#${i+1}</span>
            <span class="res-tag ${m.result==='win'?'res-win':'res-loss'}">${m.result==='win'?'WIN':'LOSE'}</span>
            ${classBadge(m.oppClass)}
            <span class="mini-tag">${m.turnOrder==='first'?'先攻':'後攻'}</span>
            ${(m.reasonTags||[]).map(t=>`<span class="mini-tag">${esc(t)}</span>`).join('')}
            <span class="text-sub" style="flex:1;min-width:80px;">${esc(m.memo||'')}</span>
            <span class="text-sub mono" style="font-size:10.5px;">${fmtDateTime(m.recordedAt)}</span>
            <span class="match-actions">
              <button type="button" class="btn btn-xs" data-act="edit-match" data-idx="${i}">編集</button>
              <button type="button" class="btn btn-xs btn-danger" data-act="del-match" data-idx="${i}">削除</button>
            </span>
          </div>`).join('')
        : '<div class="text-sub" style="font-size:12px;">個別試合ログなし</div>';

      body.innerHTML = `
        ${r.memo?`<div style="font-size:12px;margin-bottom:8px;"><strong>メモ:</strong> ${esc(r.memo)}</div>`:''}
        ${r.skippedOffers?`<div style="font-size:12px;margin-bottom:8px;"><strong>見送り提示:</strong> ${esc(r.skippedOffers)}</div>`:''}
        ${codeHtml}
        <div class="flex items-center justify-between gap-6 mb-6" style="margin-top:8px;">
          <span class="field-label mb-0">試合ログ（${(r.matches||[]).length}件）</span>
          <button type="button" class="btn btn-xs btn-portal" data-act="add-match">+ 試合を追加</button>
        </div>
        ${matchListHtml}`;

      body.querySelector('[data-act="add-match"]')?.addEventListener('click', () => openEditMatchModal(r.id, -1, false));
      body.querySelectorAll('[data-act="edit-match"]').forEach(btn => {
        btn.addEventListener('click', () => openEditMatchModal(r.id, Number(btn.dataset.idx), false));
      });
      body.querySelectorAll('[data-act="del-match"]').forEach(btn => {
        btn.addEventListener('click', () => deleteHistoryMatch(r.id, Number(btn.dataset.idx)));
      });
      card.appendChild(body);
    }
    el.appendChild(card);
  });
}

// =========================================================================
// TAB 4: カード辞書
// =========================================================================
function saveDictFromForm() {
  const code = document.getElementById('dict-code').value.trim();
  const name = document.getElementById('dict-name').value.trim();
  if (!code || !name) { showToast('コードとカード名は必須です'); return; }
  state.cardDict[code] = {
    code, name,
    cost: document.getElementById('dict-cost').value.trim(),
    classHint: document.getElementById('dict-cls').value.trim(),
    note: document.getElementById('dict-note').value.trim(),
    updatedAt: nowIso(),
  };
  ['dict-code','dict-name','dict-cost','dict-cls','dict-note'].forEach(id => document.getElementById(id).value = '');
  saveState(); renderDictTab(); showToast('辞書に保存しました');
}
function importDictBulk() {
  const lines = document.getElementById('dict-bulk').value.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  let n = 0;
  lines.forEach(line => {
    const parts = line.includes('\t') ? line.split('\t') : line.split(',');
    const code = (parts[0]||'').trim(); const name = (parts[1]||'').trim();
    if (!code || !name) return;
    state.cardDict[code] = { code, name, cost:(parts[2]||'').trim(), classHint:(parts[3]||'').trim(), note:(parts[4]||'').trim(), updatedAt: nowIso() };
    n++;
  });
  document.getElementById('dict-bulk').value = '';
  saveState(); renderDictTab(); showToast(`${n} 件をインポートしました`);
}
function renderDictTab() {
  const allCodes = new Set();
  state.runs.forEach(r => { (r.deckCodes||[]).forEach(c=>allCodes.add(c)); (r.suffixCodes||[]).forEach(c=>allCodes.add(c)); });
  if (state.activeRun) { (state.activeRun.deckCodes||[]).forEach(c=>allCodes.add(c)); (state.activeRun.suffixCodes||[]).forEach(c=>allCodes.add(c)); }
  const unreg = [...allCodes].filter(c => !state.cardDict[c] || !state.cardDict[c].name).sort();
  document.getElementById('unreg-count').textContent = `${unreg.length} 件`;
  document.getElementById('unreg-list').innerHTML = unreg.length ? `<div class="parse-card-grid">` + unreg.map(c => `
    <div class="parse-card-item">
      <div class="flex flex-wrap items-center gap-6"><span class="code-pill">${esc(c)}</span>${cardDetailLinkHtml(c)}</div>
      <div class="flex items-center gap-6"><input id="ur-${esc(c)}" class="input input-sm" style="flex:1;" placeholder="日本語カード名" /><button class="btn btn-xs btn-gold" onclick="saveUnreg('${esc(c)}')">登録</button></div>
    </div>`).join('') + `</div>` : `<div class="text-sub" style="font-size:12px;">未登録コードはありません</div>`;

  const q = document.getElementById('dict-search').value.trim().toLowerCase();
  const sort = document.getElementById('dict-sort').value;
  let list = Object.values(state.cardDict).filter(d => !q || (d.code+(SvwbDeckParser.decodeCardCode(d.code)||'')+d.name+d.classHint+d.note).toLowerCase().includes(q));
  list.sort((a,b) => sort==='name' ? a.name.localeCompare(b.name,'ja') : sort==='updated' ? (b.updatedAt||'').localeCompare(a.updatedAt||'') : a.code.localeCompare(b.code));
  document.getElementById('dict-table-wrap').innerHTML = list.length ? `<table><thead><tr><th>コード</th><th>card_id / 公式</th><th>カード名</th><th>コスト</th><th>クラスメモ</th><th>備考</th><th>操作</th></tr></thead><tbody>` +
    list.map(d => `<tr><td class="mono">${esc(d.code)}</td><td>${cardDetailLinkHtml(d.code)||'-'}</td><td><strong>${esc(d.name)}</strong></td><td class="mono">${esc(d.cost)}</td><td>${esc(d.classHint)}</td><td class="text-sub">${esc(d.note)}</td><td><button class="btn btn-xs btn-danger" onclick="delete state.cardDict['${esc(d.code)}'];saveState();renderDictTab();">削除</button></td></tr>`).join('') +
    `</tbody></table>` : `<div class="text-sub" style="font-size:12px;text-align:center;padding:12px;">登録済みカードがありません</div>`;
}
function saveUnreg(code) {
  const name = document.getElementById('ur-' + code).value.trim();
  if (!name) return;
  state.cardDict[code] = { code, name, cost:'', classHint:'', note:'', updatedAt: nowIso() };
  saveState(); renderDictTab(); showToast(`${code} → ${name} を登録`);
}

// =========================================================================
// TAB 5: スプレッドシート連携 & Code.gs
// =========================================================================
const HEADERS = {
  runs:    ['runId','date','season','className','wins','losses','status','offerQuality','initialOffers','skippedOffers','keyCards','deckRating','deckTags','deckUrl','hashFormat','hashClassId','deckCodes','suffixCodes','memo','updatedAt'],
  matches: ['matchId','runId','matchNo','season','myClass','oppClass','turnOrder','result','reasonTags','memo','recordedAt'],
  cards:   ['code','name','cost','classHint','note','updatedAt'],
  seasons: ['seasonName','note','isDefault'],
};

function buildSheetRows(sheet) {
  if (sheet === 'runs') {
    return state.runs.map(r => [
      r.id, r.date, r.season, CLASS_MAP[r.classId]?.name||r.classId, r.wins, r.losses, r.status,
      r.offerQuality||'', (r.initialOffers||[]).join(','), r.skippedOffers||'', (r.keyCards||[]).join(','),
      r.deckRating||'', (r.deckTags||[]).join(','), r.deckUrl||'', r.hashFormat||'', r.hashClassId||'',
      (r.deckCodes||[]).join('.'), (r.suffixCodes||[]).join('.'), r.memo||'', r.updatedAt||''
    ]);
  }
  if (sheet === 'matches') {
    const out = [];
    state.runs.forEach(r => (r.matches||[]).forEach((m,i) => out.push([
      m.matchId||uid(), r.id, m.matchNo||(i+1), m.season||r.season, CLASS_MAP[m.myClass||r.classId]?.name||'',
      CLASS_MAP[m.oppClass]?.name||m.oppClass, m.turnOrder==='first'?'先攻':'後攻', m.result==='win'?'WIN':'LOSE',
      (m.reasonTags||[]).join(','), m.memo||'', m.recordedAt||''
    ])));
    return out;
  }
  if (sheet === 'cards') {
    return Object.values(state.cardDict).map(c => [c.code, c.name, c.cost||'', c.classHint||'', c.note||'', c.updatedAt||'']);
  }
  if (sheet === 'seasons') {
    return state.seasons.map(s => [s.name, s.note||'', s.isDefault?'TRUE':'FALSE']);
  }
  return [];
}

function copySheetTSV(sheet) {
  const lines = [HEADERS[sheet].join('\t'), ...buildSheetRows(sheet).map(r => r.map(v => String(v).replace(/[\t\r\n]/g, ' ')).join('\t'))];
  copyText(lines.join('\n'), `${sheet.toUpperCase()} のTSVをコピーしました`);
}
function downloadSheetCSV(sheet) {
  const q = v => `"${String(v==null?'':v).replace(/"/g,'""')}"`;
  const lines = [HEADERS[sheet].map(q).join(','), ...buildSheetRows(sheet).map(r => r.map(q).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `svwb_2pick_${sheet}_${toDateInput()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  showToast(`${sheet.toUpperCase()} CSVを出力しました`);
}

const CODE_GS = `// ============================================================
// シャドバWB 2Pick 戦績＆デッキ記録ツール用 Google Apps Script
// 使い方: スプレッドシート > 拡張機能 > Apps Script に貼り付け
//         > デプロイ > 新しいデプロイ > ウェブアプリ
//         > アクセスできるユーザー: 全員
// ============================================================
const TOKEN = ''; // 公開リポジトリ上では空のまま。実運用するGAS側のみ設定

const SHEET_HEADERS = {
  Runs:    ['runId','date','season','className','wins','losses','status','offerQuality','initialOffers','skippedOffers','keyCards','deckRating','deckTags','deckUrl','hashFormat','hashClassId','deckCodes','suffixCodes','memo','updatedAt'],
  Matches: ['matchId','runId','matchNo','season','myClass','oppClass','turnOrder','result','reasonTags','memo','recordedAt'],
  Cards:   ['code','name','cost','classHint','note','updatedAt'],
  Seasons: ['seasonName','note','isDefault'],
};

// 数値や日付への自動変換を防ぎたい列（1始まりではなく列名で指定）
const TEXT_COLUMNS = {
  Runs:    ['runId','date','hashFormat','hashClassId','deckCodes','suffixCodes','memo','updatedAt'],
  Matches: ['matchId','runId','memo','recordedAt'],
  Cards:   ['code','name','cost','note','updatedAt'],
  Seasons: ['seasonName','note'],
};

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    const headers = SHEET_HEADERS[name];
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    sh.setFrozenRows(1);
  });
}

function checkToken(token) {
  if (!TOKEN) return true;
  return String(token || '') === TOKEN;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeRows(rows, width) {
  if (!Array.isArray(rows)) return [];
  return rows.map(r => {
    const out = new Array(width).fill('');
    if (Array.isArray(r)) {
      for (let i = 0; i < width && i < r.length; i++) {
        out[i] = r[i] == null ? '' : r[i];
      }
    }
    return out;
  });
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!checkToken(p.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
  setupSheets();
  if (p.action === 'ping') return jsonOut({ ok: true, message: 'pong' });
  if (p.action === 'getAll') {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const read = name => {
      const sh = ss.getSheetByName(name);
      const lastRow = sh.getLastRow();
      const hdrLen = SHEET_HEADERS[name].length;
      if (lastRow <= 1) return [];
      const vals = sh.getRange(1, 1, lastRow, hdrLen).getValues();
      const hdr = vals[0];
      return vals.slice(1)
        .filter(row => row[0] !== '' && row[0] !== null)
        .map(row => {
          const o = {};
          hdr.forEach((h, i) => { o[h] = row[i]; });
          return o;
        });
    };
    return jsonOut({
      ok: true,
      data: {
        runs: read('Runs'),
        matches: read('Matches'),
        cards: read('Cards'),
        seasons: read('Seasons'),
      }
    });
  }
  return jsonOut({ ok: true, message: 'SVWB 2Pick Sync Ready' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!checkToken(body.token)) return jsonOut({ ok: false, error: 'Unauthorized' });
    setupSheets();
    if (body.action === 'syncAll' && body.data) {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const write = (name, rawRows) => {
        const sh = ss.getSheetByName(name);
        const hdr = SHEET_HEADERS[name];
        const rows = normalizeRows(rawRows, hdr.length);

        // ヘッダーと右側列（集計式やメモ等）を壊さず対象データ領域だけクリア
        const lastRow = sh.getLastRow();
        if (lastRow > 1) {
          sh.getRange(2, 1, lastRow - 1, hdr.length).clearContent();
        }
        sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);

        if (rows.length) {
          const needRows = rows.length + 1;
          if (sh.getMaxRows() < needRows) {
            sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
          }
          // 値を入れる前にテキスト書式(@)を設定して0落ち・日付化を防ぐ
          (TEXT_COLUMNS[name] || []).forEach(colName => {
            const idx = hdr.indexOf(colName);
            if (idx !== -1) {
              sh.getRange(2, idx + 1, rows.length, 1).setNumberFormat('@');
            }
          });
          sh.getRange(2, 1, rows.length, hdr.length).setValues(rows);
        }
        sh.setFrozenRows(1);
      };
      write('Runs', body.data.runs || []);
      write('Matches', body.data.matches || []);
      write('Cards', body.data.cards || []);
      write('Seasons', body.data.seasons || []);
      return jsonOut({ ok: true, syncedAt: new Date().toISOString() });
    }
    return jsonOut({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}`;

function renderSyncTab() {
  document.getElementById('gas-url').value = state.gasConfig.url || '';
  document.getElementById('gas-token').value = state.gasConfig.token || '';
  document.getElementById('gas-status').textContent = state.gasConfig.lastSync ? `最終同期：${fmtDateTime(state.gasConfig.lastSync)}` : '最終同期：未実施';
  document.getElementById('code-gs-view').textContent = CODE_GS;
}
function copyCodeGs() { copyText(CODE_GS, 'Code.gs をコピーしました'); }
function saveGasConfig() {
  state.gasConfig.url = document.getElementById('gas-url').value.trim();
  state.gasConfig.token = document.getElementById('gas-token').value.trim();
  saveState(); showToast('GAS設定を保存しました');
}
async function gasTest() {
  saveGasConfig();
  if (!state.gasConfig.url) { showToast('GAS URLを入力してください'); return; }
  try {
    const u = state.gasConfig.url + '?action=ping' + (state.gasConfig.token ? '&token=' + encodeURIComponent(state.gasConfig.token) : '');
    const res = await fetch(u); const json = await res.json();
    showToast(json.ok ? '接続成功！' : '接続エラー: ' + (json.error||''));
  } catch (e) { showToast('接続に失敗しました（URL/デプロイ設定を確認）'); }
}
async function gasPush() {
  saveGasConfig();
  if (!state.gasConfig.url) { showToast('GAS URLを入力してください'); return; }
  try {
    const res = await fetch(state.gasConfig.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'syncAll',
        token: state.gasConfig.token,
        data: { runs: buildSheetRows('runs'), matches: buildSheetRows('matches'), cards: buildSheetRows('cards'), seasons: buildSheetRows('seasons') }
      })
    });
    const json = await res.json();
    if (json.ok) {
      state.gasConfig.lastSync = nowIso(); saveState(); renderSyncTab();
      showToast('スプレッドシートへ全件送信しました！');
    } else showToast('送信エラー: ' + (json.error||''));
  } catch (e) { showToast('送信に失敗しました'); }
}
async function gasPull() {
  saveGasConfig();
  if (!state.gasConfig.url) { showToast('GAS URLを入力してください'); return; }
  try {
    const u = state.gasConfig.url + '?action=getAll' + (state.gasConfig.token ? '&token=' + encodeURIComponent(state.gasConfig.token) : '');
    const res = await fetch(u); const json = await res.json();
    if (!json.ok || !json.data) { showToast('読込エラー: ' + (json.error||'')); return; }
    const nameToId = Object.fromEntries(CLASSES.map(c=>[c.name, c.id]));
    const matchesByRun = {};
    (json.data.matches||[]).forEach(m => {
      if (!matchesByRun[m.runId]) matchesByRun[m.runId] = [];
      matchesByRun[m.runId].push({
        matchId: String(m.matchId||uid()), runId: String(m.runId), matchNo: Number(m.matchNo)||1,
        season: String(m.season||''), myClass: nameToId[m.myClass]||m.myClass, oppClass: nameToId[m.oppClass]||m.oppClass||'royal',
        turnOrder: m.turnOrder==='後攻'?'second':'first', result: m.result==='LOSE'?'loss':'win',
        reasonTags: normalizeReasonTags(m.reasonTags ? String(m.reasonTags).split(',').filter(Boolean) : []),
        memo: String(m.memo||''), recordedAt: String(m.recordedAt||nowIso()),
      });
    });
    if (Array.isArray(json.data.seasons) && json.data.seasons.length) {
      state.seasons = json.data.seasons.map(s => ({ name:String(s.seasonName||''), note:String(s.note||''), isDefault: String(s.isDefault)==='TRUE'||s.isDefault===true })).filter(s=>s.name);
    }
    state.cardDict = {};
    (json.data.cards||[]).forEach(c => { if(c.code) state.cardDict[c.code] = { code:String(c.code), name:String(c.name||''), cost:String(c.cost||''), classHint:String(c.classHint||''), note:String(c.note||''), updatedAt:String(c.updatedAt||'') }; });
    state.runs = (json.data.runs||[]).map(r => ({
      id: String(r.runId||uid()), date: String(r.date||nowIso()), season: String(r.season||''),
      classId: nameToId[r.className]||r.className||'elf', wins: Number(r.wins)||0, losses: Number(r.losses)||0,
      status: String(r.status||'completed'), offerQuality: String(r.offerQuality||''),
      initialOffers: r.initialOffers?String(r.initialOffers).split(',').filter(Boolean):[],
      skippedOffers: String(r.skippedOffers||''),
      keyCards: r.keyCards?String(r.keyCards).split(',').filter(Boolean):[],
      deckRating: r.deckRating?Number(r.deckRating):'',
      deckTags: r.deckTags?String(r.deckTags).split(',').filter(Boolean):[],
      deckUrl: String(r.deckUrl||''), hashFormat: String(r.hashFormat||''), hashClassId: String(r.hashClassId||''),
      deckCodes: r.deckCodes?String(r.deckCodes).split('.').filter(Boolean):[],
      suffixCodes: r.suffixCodes?String(r.suffixCodes).split('.').filter(Boolean):[],
      memo: String(r.memo||''), matches: matchesByRun[r.runId]||[], updatedAt: String(r.updatedAt||''),
    }));
    migrateAllReasonTags();
    state.gasConfig.lastSync = nowIso(); saveState(); renderSyncTab(); updateBadges();
    showToast('スプレッドシートから読み込みました！');
  } catch (e) { showToast('読込に失敗しました'); }
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `svwb_2pick_v3_${toDateInput()}.json`; a.click(); URL.revokeObjectURL(a.href);
  showToast('JSONバックアップを保存しました');
}
function importJSON(e) {
  const f = e.target.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const p = JSON.parse(ev.target.result);
      if (Array.isArray(p.seasons) && p.seasons.length) state.seasons = p.seasons;
      state.activeRun = p.activeRun || null;
      state.runs = Array.isArray(p.runs) ? p.runs : [];
      state.cardDict = p.cardDict || {};
      state.customDeckTags = p.customDeckTags || [];
      if (p.gasConfig) state.gasConfig = p.gasConfig;
      migrateAllReasonTags();
      saveState(); updateBadges(); renderPlayTab();
      showToast('JSONを復元しました');
    } catch { showToast('JSONの読み込みに失敗しました'); }
  };
  reader.readAsText(f); e.target.value = '';
}

// =========================================================================
// サンプルデータ & リセット
// =========================================================================
function loadSampleData() {
  state.runs = state.runs.filter(r => !r.isSample);
  const parsed = parseDeckUrl(SAMPLE_PORTAL_URL);
  const now = Date.now();
  const s1 = 'トゥインクル・スノーフェスタ（前期）';
  const s2 = 'トゥインクル・スノーフェスタ（後期）';
  const demos = [
    { season:s1, cls:'nemesis', w:7, l:0, oq:'神提示', rate:5, offers:['プロシードハート・オーキス','プレジャーコネクター・ラズリ'], keys:['静寂を齎す者・ヴィズヤ'], tags:['ミッドレンジ','除去豊富'], memo:'サンプル：ヴィズヤ通し勝ち', url:SAMPLE_PORTAL_URL, mTag:'キーカード引き勝ち' },
    { season:s1, cls:'nightmare', w:6, l:2, oq:'良', rate:4, offers:['デモ提示A'], keys:['デモキーN'], tags:['ミッドレンジ','回復あり'], memo:'7戦目トップ負け', url:'', mTag:'トップ勝負' },
    { season:s2, cls:'royal', w:7, l:1, oq:'神提示', rate:5, offers:['デモ提示B'], keys:['デモキーR'], tags:['アグロ','高バリュー'], memo:'先攻で押し切り完走', url:'', mTag:'テンポ負け' },
    { season:s2, cls:'dragon', w:2, l:2, oq:'事故提示', rate:2, offers:['デモ提示C'], keys:[], tags:['事故りやすい','ドロー不足'], memo:'リソース切れ負け', url:'', mTag:'リソース切れ' },
    { season:s1, cls:'bishop', w:4, l:2, oq:'普通', rate:3, offers:['デモ提示D'], keys:['デモキーB'], tags:['フィニッシャーあり'], memo:'デッキパワー負け', url:'', mTag:'デッキパワー負け' },
  ];
  demos.forEach((d, i) => {
    const seq = Array(d.w).fill('win').concat(Array(d.l).fill('loss'));
    const matches = seq.map((res, j) => ({
      matchId: uid(), runId: '', matchNo: j+1, season: d.season, myClass: d.cls,
      oppClass: CLASSES[(i+j*2)%CLASSES.length].id, turnOrder: j%2===0?'first':'second',
      result: res, reasonTags: [res==='win'?'テンポ勝ち':d.mTag], memo: '', recordedAt: new Date(now - i*86400000 - (seq.length-j)*400000).toISOString()
    }));
    const id = 'sample_' + uid();
    matches.forEach(m => m.runId = id);
    state.runs.push({
      id, date: new Date(now - i*86400000).toISOString(), season: d.season, classId: d.cls,
      wins: d.w, losses: d.l, status: 'completed', offerQuality: d.oq, initialOffers: d.offers,
      skippedOffers: '', keyCards: d.keys, deckRating: d.rate, deckTags: d.tags,
      deckUrl: d.url, hashFormat: d.url?parsed.hashFormat:'', hashClassId: d.url?parsed.hashClassId:'',
      deckCodes: d.url?parsed.deckCodes:[], suffixCodes: d.url?parsed.suffixCodes:[],
      memo: d.memo, matches, isSample: true, updatedAt: nowIso(),
    });
  });
  saveState(); updateBadges(); showToast('サンプルデータ（5 Run）を読み込みました');
}
function clearSampleData() {
  const before = state.runs.length;
  state.runs = state.runs.filter(r => !r.isSample);
  saveState(); updateBadges(); showToast(`サンプルを ${before - state.runs.length} 件削除しました`);
}

function openResetModal() {
  openModal(`<h3 class="modal-title" style="color:#fca5a5;">全データ初期化（1/2）</h3><p class="text-sub">すべての戦績・辞書・設定を削除します。</p><div class="flex justify-between mt-12"><button class="btn" onclick="closeModal()">キャンセル</button><button class="btn btn-danger" onclick="openResetStep2()">次へ</button></div>`);
}
function openResetStep2() {
  openModal(`<h3 class="modal-title" style="color:#fca5a5;">最終確認（2/2）</h3><p class="text-sub">元に戻せません。本当に削除しますか？</p><div class="flex justify-between mt-12"><button class="btn" onclick="closeModal()">やめる</button><button class="btn btn-danger" onclick="doResetAll()">完全に削除</button></div>`);
}
function doResetAll() {
  state.activeRun = null; state.runs = []; state.cardDict = {}; state.customDeckTags = [];
  state.seasons = structuredClone(DEFAULT_SEASONS);
  ui.newSeason = state.seasons[0].name;
  ui.lastAutoClass.new = ''; ui.lastAutoSuffix.new = ''; ui.autoOfferLabels.new = new Set();
  saveState(); closeModal(); updateBadges(); switchTab('play');
  showToast('全データを初期化しました');
}

// 起動
window.addEventListener('DOMContentLoaded', () => {
  loadState();
  refreshDatalist();
  switchTab('play');
});