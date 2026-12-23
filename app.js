/* ==========================================================================
   Serenity 情報雷達 — App Logic
   Reads auto-synced data/feed.json + local user research notes
   ========================================================================== */

(() => {
  'use strict';

  const NOTES_KEY = 'serenity_radar_user_notes_v1';

  const CHOKEPOINT_STEPS = [
    '1. 終端需求是否為高確定性的 2～3 年資本開支主線（非短期炒作）？',
    '2. 是否屬於物理或工藝上「無法繞過」的單點瓶頸（全球僅 2～3 家能供應）？',
    '3. 擴產週期是否超過 12～24 個月，短期內競爭對手無法快速搶單？',
    '4. 市場是否尚未充分定價（小市值、低機構覆蓋，或因非基本面因素錯殺）？',
    '5. 是否有明確催化劑（實單公告、大廠認證、財報指引或分拆上市）？',
    '6. 技術面是否已脫離發文當日暴拉 FOMO 區，並已用波段作戰室設好 1R 停損？'
  ];

  let feedData = null;
  let userNotes = loadNotes();
  let activeCategory = 'ALL';
  let searchQuery = '';
  let stepChecks = CHOKEPOINT_STEPS.map(() => false);
  let toastTimer = null;

  function loadNotes() {
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveNotes() {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(userNotes));
    } catch {
      showToast('無法儲存本機筆記');
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function formatSyncTime(iso) {
    if (!iso) return '未同步';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n) => String(n).padStart(2, '0');
    return `同步 ${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function categoryBadgeClass(cat, sentiment) {
    if (cat === '風險與警示' || sentiment === 'bearish') return 'badge-bear';
    if (cat === '實單與驗證' || sentiment === 'bullish') return 'badge-bull';
    if (cat === '個人筆記') return 'badge-gold';
    if (cat === '市場與大盤') return 'badge-neutral';
    return 'badge-cyan';
  }

  async function fetchFeed(manual = false) {
    try {
      const suffix = manual ? `?t=${Date.now()}` : '';
      const res = await fetch(`./data/feed.json${suffix}`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      feedData = await res.json();
      renderAll();
      if (manual) showToast('已更新最新 Serenity 動態');
    } catch {
      showToast('讀取最新動態失敗，請稍後重試');
    }
  }

  function renderStance() {
    if (!feedData) return;
    const stance = feedData.market_stance || {};
    document.getElementById('last-synced-label').textContent = formatSyncTime(feedData.last_synced_utc);
    document.getElementById('stance-headline').textContent = stance.status || '追蹤中';
    document.getElementById('stance-body').textContent = stance.summary || '';
  }

  function renderFeed() {
    const listEl = document.getElementById('feed-list');
    const synced = (feedData && Array.isArray(feedData.updates)) ? feedData.updates : [];
    const merged = [...userNotes, ...synced];

    const q = searchQuery.trim().toLowerCase();
    const filtered = merged.filter((item) => {
      if (activeCategory !== 'ALL' && item.category !== activeCategory) return false;
      if (!q) return true;
      const haystack = `${item.title || ''} ${item.summary || ''} ${item.takeaway || ''} ${(item.tickers || []).join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="card" style="text-align: center; padding: 28px 16px; color: var(--text-secondary);">
          找不到符合條件的動態，試著清除搜尋字或切換分類。
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((item) => {
        const badgeCls = categoryBadgeClass(item.category, item.sentiment);
        const isUserNote = item.category === '個人筆記';
        const tickersHtml = (item.tickers || [])
          .map((t) => `<button class="ticker-pill mono" data-tk="${escapeHtml(t)}" type="button">$${escapeHtml(t)}</button>`)
          .join('');

        return `
          <article class="feed-card">
            <div class="feed-meta">
              <span class="badge ${badgeCls}">${escapeHtml(item.category || '追蹤動態')}</span>
              <span class="feed-date mono">${escapeHtml(item.date || '')}</span>
            </div>
            <h3 class="feed-title">${escapeHtml(item.title)}</h3>
            <p class="feed-summary">${escapeHtml(item.summary)}</p>
            ${item.takeaway ? `<div class="feed-takeaway">${escapeHtml(item.takeaway)}</div>` : ''}
            ${tickersHtml ? `<div class="ticker-row">${tickersHtml}</div>` : ''}
            <div class="feed-footer">
              <span>${escapeHtml(item.source || '')}</span>
              <div style="display: flex; gap: 10px; align-items: center;">
                ${isUserNote ? `<button class="feed-link" style="color: var(--bear);" data-del-note="${escapeHtml(item.id)}" type="button">刪除</button>` : ''}
                ${item.url ? `<a class="feed-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">查看原文 ↗</a>` : ''}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-tk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sym = btn.dataset.tk;
        const input = document.getElementById('feed-search');
        if (searchQuery.toUpperCase() === sym.toUpperCase()) {
          searchQuery = '';
          input.value = '';
          showToast('已清除代號篩選');
        } else {
          searchQuery = sym;
          input.value = sym;
          showToast(`已篩選 $${sym} 相關動態`);
        }
        renderFeed();
      });
    });

    listEl.querySelectorAll('[data-del-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        userNotes = userNotes.filter((n) => n.id !== btn.dataset.delNote);
        saveNotes();
        renderFeed();
        showToast('已刪除個人筆記');
      });
    });
  }

  function renderChokepointMap() {
    const el = document.getElementById('chokepoint-list');
    const sectors = (feedData && Array.isArray(feedData.chokepoint_map)) ? feedData.chokepoint_map : [];
    el.innerHTML = sectors
      .map(
        (sec) => `
        <article class="sector-card">
          <h3 class="sector-name">${escapeHtml(sec.sector)}</h3>
          <p class="sector-thesis">${escapeHtml(sec.thesis)}</p>
          <div class="map-ticker-list">
            ${(sec.tickers || [])
              .map(
                (t) => `
                <div class="map-ticker-item">
                  <div class="map-ticker-head">
                    <span class="map-symbol mono">$${escapeHtml(t.symbol)}</span>
                    <span class="badge badge-neutral mono">${escapeHtml(t.market)}</span>
                  </div>
                  <div class="map-role">${escapeHtml(t.role)}</div>
                  <div class="map-note">${escapeHtml(t.note)}</div>
                </div>
              `
              )
              .join('')}
          </div>
        </article>
      `
      )
      .join('');
  }

  function renderPlaybookChecklist() {
    const el = document.getElementById('chokepoint-checklist');
    const done = stepChecks.filter(Boolean).length;
    document.getElementById('playbook-progress').textContent = `${done} / ${CHOKEPOINT_STEPS.length}`;

    el.innerHTML = CHOKEPOINT_STEPS.map(
      (txt, i) => `
      <button class="check-btn ${stepChecks[i] ? 'checked' : ''}" data-step="${i}" type="button">
        <span class="check-box">
          ${
            stepChecks[i]
              ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
              : ''
          }
        </span>
        <span>${escapeHtml(txt)}</span>
      </button>
    `
    ).join('');

    el.querySelectorAll('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.step);
        stepChecks[i] = !stepChecks[i];
        renderPlaybookChecklist();
      });
    });
  }

  function renderAll() {
    renderStance();
    renderFeed();
    renderChokepointMap();
    renderPlaybookChecklist();
  }

  /* ========================================================================
     Navigation, Search & Note Sheet Bindings
     ======================================================================== */

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-panel').forEach((p) =>
        p.classList.toggle('active', p.id === `panel-${target}`)
      );
      document.querySelectorAll('.tab-btn').forEach((b) =>
        b.classList.toggle('active', b === btn)
      );
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  document.querySelectorAll('#category-filters .filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeCategory = chip.dataset.cat;
      document.querySelectorAll('#category-filters .filter-chip').forEach((c) =>
        c.classList.toggle('active', c === chip)
      );
      renderFeed();
    });
  });

  document.getElementById('feed-search').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderFeed();
  });

  document.getElementById('btn-refresh').addEventListener('click', () => fetchFeed(true));

  const sheetBackdrop = document.getElementById('sheet-backdrop');
  function closeSheet() {
    sheetBackdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  document.getElementById('btn-add-note').addEventListener('click', () => {
    sheetBackdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  });
  document.getElementById('sheet-close').addEventListener('click', closeSheet);
  sheetBackdrop.addEventListener('click', (e) => {
    if (e.target === sheetBackdrop) closeSheet();
  });

  document.getElementById('form-note').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('note-title').value.trim();
    const rawTickers = document.getElementById('note-tickers').value.trim();
    const summary = document.getElementById('note-summary').value.trim();
    const url = document.getElementById('note-url').value.trim();

    if (!title || !summary) return;
    const tickers = rawTickers
      ? rawTickers
          .split(/[\s,，]+/)
          .map((t) => t.replace(/^\$/, '').toUpperCase())
          .filter(Boolean)
      : [];

    userNotes.unshift({
      id: `note-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      category: '個人筆記',
      sentiment: 'neutral',
      title,
      summary,
      takeaway: '個人追蹤備忘：進場前請回到波段作戰室檢核 1R 部位與停損位。',
      tickers,
      source: '我的本機研究筆記',
      url: url || ''
    });

    saveNotes();
    e.target.reset();
    closeSheet();
    renderFeed();
    showToast('已儲存追蹤筆記');
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  renderPlaybookChecklist();
  fetchFeed(false);
})();
