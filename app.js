/**
 * Hackathon Hunters — Client Engine
 * Clean, zero-dependency UI for browsing, filtering, tracking, and exporting
 * live hackathons aggregated from Devpost, Unstop, and Devfolio.
 */

const INR_PER_USD = 85;
const EUR_TO_USD = 1.08;
const GBP_TO_USD = 1.27;
const FALLBACK_LOGO = 'assets/logo.jpg';

const STORAGE_KEYS = {
  bookmarks: 'hh_bookmarks',
  kanban: 'hh_kanban',
  customEvents: 'hh_custom_events',
  viewMode: 'hh_view_mode'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url) {
  if (!url || typeof url !== 'string') return '#';
  const trimmed = url.trim();
  if (trimmed === '#') return '#';
  try {
    const parsed = new URL(trimmed, window.location.href);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '#';
  }
  return '#';
}

function getNormalizedUsdPrize(h) {
  const amount = Number(h && h.totalPrizePool) || 0;
  if (!amount) return 0;
  if (h.currency === '₹') return Math.round(amount / INR_PER_USD);
  if (h.currency === '€') return Math.round(amount * EUR_TO_USD);
  if (h.currency === '£') return Math.round(amount * GBP_TO_USD);
  return amount;
}

function formatPrizeDisplay(h) {
  const amount = Number(h && h.totalPrizePool) || 0;
  if (!amount) return 'TBA';
  return `${h.currency || '$'}${amount.toLocaleString()}`;
}

function formatCompactUsd(amount) {
  if (!amount) return '$0';
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(2)}M`;
  if (amount >= 1000) return `$${Math.round(amount / 1000)}k`;
  return `$${amount.toLocaleString()}`;
}

function formatDateReadable(iso) {
  if (!iso) return 'TBA';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBA';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatRelativeTime(iso) {
  if (!iso) return 'recently';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/₹/g, 'INR ')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function safeReadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function getSourceDotClass(source) {
  if (source === 'Devpost') return 'bg-sky-400';
  if (source === 'Unstop') return 'bg-amber-400';
  if (source === 'Devfolio') return 'bg-emerald-400';
  return 'bg-zinc-400';
}

function inferSource(h) {
  if (h.source) return h.source;
  if (String(h.id).startsWith('devpost-')) return 'Devpost';
  if (String(h.id).startsWith('unstop-')) return 'Unstop';
  if (String(h.id).startsWith('devfolio-')) return 'Devfolio';
  return 'Custom';
}

document.addEventListener('DOMContentLoaded', () => {
  const baseHackathons = (window.HACKATHONS_DATA && Array.isArray(window.HACKATHONS_DATA))
    ? window.HACKATHONS_DATA
    : [];

  const meta = window.DATA_META || null;
  const savedCustomEvents = safeReadStorage(STORAGE_KEYS.customEvents, []);
  const customEvents = Array.isArray(savedCustomEvents) ? savedCustomEvents : [];
  const savedBookmarks = safeReadStorage(STORAGE_KEYS.bookmarks, []);
  const savedKanban = safeReadStorage(STORAGE_KEYS.kanban, {});
  const savedViewMode = safeReadStorage(STORAGE_KEYS.viewMode, 'grid');

  const state = {
    hackathons: [...customEvents, ...baseHackathons].map(h => ({ ...h, source: inferSource(h) })),
    customEvents,
    tickerUpdates: (window.LIVE_TICKER_UPDATES && Array.isArray(window.LIVE_TICKER_UPDATES))
      ? window.LIVE_TICKER_UPDATES
      : [],
    bookmarks: new Set(Array.isArray(savedBookmarks) ? savedBookmarks : []),
    kanban: (savedKanban && typeof savedKanban === 'object') ? savedKanban : {},

    searchQuery: '',
    selectedStatus: 'all',
    selectedSource: 'all',
    selectedMode: 'all',
    selectedTag: 'all',
    sortBy: 'prize',
    viewMode: savedViewMode === 'list' ? 'list' : 'grid',

    activeModalEventId: null,
    activeModalTab: 'overview',
    activeView: 'radar'
  };

  state.hackathons.forEach(h => {
    if (!state.kanban[h.id]) {
      state.kanban[h.id] = state.bookmarks.has(h.id) ? 'bookmarked' : 'none';
    }
  });

  const elements = {
    tickerMove: document.getElementById('tickerMove'),
    syncMetaText: document.getElementById('syncMetaText'),
    footerSyncTime: document.getElementById('footerSyncTime'),
    statLiveCount: document.getElementById('statLiveCount'),
    statUpcomingCount: document.getElementById('statUpcomingCount'),
    statPrizeTotal: document.getElementById('statPrizeTotal'),
    navBoardCount: document.getElementById('navBoardCount'),

    searchInput: document.getElementById('searchInput'),
    statusTabs: document.getElementById('statusTabs'),
    sourceFilter: document.getElementById('sourceFilter'),
    modeFilter: document.getElementById('modeFilter'),
    tagFilter: document.getElementById('tagFilter'),
    sortFilter: document.getElementById('sortFilter'),
    viewGridBtn: document.getElementById('viewGridBtn'),
    viewListBtn: document.getElementById('viewListBtn'),
    resultsCount: document.getElementById('resultsCount'),
    clearFiltersBtn: document.getElementById('clearFiltersBtn'),

    hackathonsGrid: document.getElementById('hackathonsGrid'),
    emptyState: document.getElementById('emptyState'),

    viewRadar: document.getElementById('viewRadar'),
    viewKanban: document.getElementById('viewKanban'),

    navRadarBtn: document.getElementById('navRadarBtn'),
    navKanbanBtn: document.getElementById('navKanbanBtn'),
    navAddBtn: document.getElementById('navAddBtn'),

    intelModal: document.getElementById('intelModal'),
    intelModalLogo: document.getElementById('intelModalLogo'),
    intelModalSource: document.getElementById('intelModalSource'),
    intelModalStatus: document.getElementById('intelModalStatus'),
    intelModalTitle: document.getElementById('intelModalTitle'),
    intelModalOrganizer: document.getElementById('intelModalOrganizer'),
    intelModalContent: document.getElementById('intelModalContent'),
    intelTabBtns: document.querySelectorAll('.intel-tab-btn'),
    closeIntelModalBtn: document.getElementById('closeIntelModalBtn'),
    intelBookmarkBtn: document.getElementById('intelBookmarkBtn'),
    intelApplyBtn: document.getElementById('intelApplyBtn'),
    exportPdfBtn: document.getElementById('exportPdfBtn'),

    kanbanCols: {
      bookmarked: document.getElementById('colBookmarked'),
      applied: document.getElementById('colApplied'),
      building: document.getElementById('colBuilding'),
      submitted: document.getElementById('colSubmitted'),
      won: document.getElementById('colWon')
    },
    kanbanCounts: {
      bookmarked: document.getElementById('countBookmarked'),
      applied: document.getElementById('countApplied'),
      building: document.getElementById('countBuilding'),
      submitted: document.getElementById('countSubmitted'),
      won: document.getElementById('countWon')
    },

    addEventModal: document.getElementById('addEventModal'),
    closeAddEventModalBtn: document.getElementById('closeAddEventModalBtn'),
    addEventForm: document.getElementById('addEventForm'),
    printableDossier: document.getElementById('printableDossier')
  };

  initApp();

  function initApp() {
    renderTicker();
    renderHeaderStats();
    populateTagFilterOptions();
    syncViewToggleButtons();
    renderGrid();
    updateBoardCount();
    setupEventListeners();
    startCountdownTimerEngine();
  }

  function renderTicker() {
    if (!elements.tickerMove) return;
    if (state.tickerUpdates.length === 0) {
      elements.tickerMove.innerHTML = `<span class="text-zinc-500 mx-4 font-mono">Waiting for live index data</span>`;
      return;
    }
    const items = [...state.tickerUpdates, ...state.tickerUpdates];
    elements.tickerMove.innerHTML = items.map(u => `
      <span class="inline-flex items-center space-x-2 mx-5">
        <span class="text-[10px] font-mono uppercase tracking-wider text-zinc-400">${escapeHtml(u.tag)}</span>
        <span class="text-zinc-200">${escapeHtml(u.text)}</span>
        <span class="text-zinc-600 font-mono text-[10px]">${escapeHtml(u.time)}</span>
      </span>
    `).join('');
  }

  function renderHeaderStats() {
    const liveCount = state.hackathons.filter(h => h.status === 'live').length;
    const upcomingCount = state.hackathons.filter(h => h.status === 'upcoming').length;
    const totalPrizeUsd = state.hackathons.reduce((acc, h) => acc + getNormalizedUsdPrize(h), 0);

    if (elements.statLiveCount) elements.statLiveCount.textContent = liveCount;
    if (elements.statUpcomingCount) elements.statUpcomingCount.textContent = upcomingCount;
    if (elements.statPrizeTotal) {
      elements.statPrizeTotal.textContent = formatCompactUsd(totalPrizeUsd);
      elements.statPrizeTotal.title = `Approx. $${totalPrizeUsd.toLocaleString()} USD combined (INR/EUR/GBP normalized)`;
    }

    if (elements.syncMetaText) {
      if (meta && meta.sources) {
        const parts = Object.entries(meta.sources)
          .filter(([, count]) => count > 0)
          .map(([name, count]) => `${name} ${count}`);
        const rel = formatRelativeTime(meta.lastUpdated);
        elements.syncMetaText.textContent = `${parts.join(' · ')} · Updated ${rel}`;
      } else {
        elements.syncMetaText.textContent = `${state.hackathons.length} events indexed`;
      }
    }

    if (elements.footerSyncTime) {
      elements.footerSyncTime.textContent = meta?.lastUpdated
        ? `Last sync: ${new Date(meta.lastUpdated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
        : 'Auto-syncs via GitHub Actions';
    }
  }

  function updateBoardCount() {
    const count = state.hackathons.filter(h => state.kanban[h.id] && state.kanban[h.id] !== 'none').length;
    if (elements.navBoardCount) {
      elements.navBoardCount.textContent = count;
    }
  }

  function populateTagFilterOptions() {
    if (!elements.tagFilter) return;
    const tagsSet = new Set();
    const exclude = new Set(['devpost', 'unstop', 'devfolio']);
    state.hackathons.forEach(h => (h.tags || []).forEach(t => {
      const clean = String(t || '').trim();
      if (clean && !exclude.has(clean.toLowerCase())) tagsSet.add(clean);
    }));

    const prev = state.selectedTag;
    let html = `<option value="all">All themes</option>`;
    Array.from(tagsSet).sort().forEach(tag => {
      const escaped = escapeHtml(tag);
      html += `<option value="${escaped}">${escaped}</option>`;
    });
    elements.tagFilter.innerHTML = html;

    if (prev !== 'all' && tagsSet.has(prev)) {
      elements.tagFilter.value = prev;
    } else {
      state.selectedTag = 'all';
      elements.tagFilter.value = 'all';
    }
  }

  function hasActiveFilters() {
    return (
      state.searchQuery.trim() !== '' ||
      state.selectedStatus !== 'all' ||
      state.selectedSource !== 'all' ||
      state.selectedMode !== 'all' ||
      state.selectedTag !== 'all'
    );
  }

  function getFilteredHackathons() {
    return state.hackathons.filter(h => {
      if (state.searchQuery.trim()) {
        const q = state.searchQuery.toLowerCase().trim();
        const hay = [
          h.title,
          h.organizer,
          h.source,
          h.location,
          h.shortTeaser,
          ...(h.tags || [])
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (state.selectedStatus !== 'all' && h.status !== state.selectedStatus) return false;
      if (state.selectedSource !== 'all' && h.source !== state.selectedSource) return false;
      if (state.selectedMode !== 'all' && h.mode !== state.selectedMode) return false;
      if (state.selectedTag !== 'all' && !(h.tags || []).includes(state.selectedTag)) return false;

      return true;
    }).sort((a, b) => {
      if (state.sortBy === 'prize') {
        const diff = getNormalizedUsdPrize(b) - getNormalizedUsdPrize(a);
        if (diff !== 0) return diff;
      } else if (state.sortBy === 'participants') {
        const diff = (Number(b.participantsCount) || 0) - (Number(a.participantsCount) || 0);
        if (diff !== 0) return diff;
      } else if (state.sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      const aTime = new Date(a.timelines?.submissionDeadline || 0).getTime();
      const bTime = new Date(b.timelines?.submissionDeadline || 0).getTime();
      return aTime - bTime;
    });
  }

  function syncViewToggleButtons() {
    if (!elements.viewGridBtn || !elements.viewListBtn) return;
    if (state.viewMode === 'grid') {
      elements.viewGridBtn.className = 'p-1.5 rounded bg-zinc-800 text-zinc-100 transition-colors';
      elements.viewListBtn.className = 'p-1.5 rounded text-zinc-500 hover:text-zinc-200 transition-colors';
    } else {
      elements.viewListBtn.className = 'p-1.5 rounded bg-zinc-800 text-zinc-100 transition-colors';
      elements.viewGridBtn.className = 'p-1.5 rounded text-zinc-500 hover:text-zinc-200 transition-colors';
    }
  }

  function renderGrid() {
    if (!elements.hackathonsGrid || !elements.emptyState) return;
    const list = getFilteredHackathons();

    if (elements.resultsCount) {
      elements.resultsCount.textContent = `${list.length} ${list.length === 1 ? 'result' : 'results'}`;
    }
    if (elements.clearFiltersBtn) {
      elements.clearFiltersBtn.classList.toggle('hidden', !hasActiveFilters());
    }

    if (list.length === 0) {
      elements.hackathonsGrid.classList.add('hidden');
      elements.emptyState.classList.remove('hidden');
      return;
    }

    elements.emptyState.classList.add('hidden');
    elements.hackathonsGrid.classList.remove('hidden');

    if (state.viewMode === 'list') {
      elements.hackathonsGrid.className = 'flex flex-col gap-2';
      elements.hackathonsGrid.innerHTML = list.map(h => createRowHTML(h)).join('');
    } else {
      elements.hackathonsGrid.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4';
      elements.hackathonsGrid.innerHTML = list.map(h => createCardHTML(h)).join('');
    }

    list.forEach(h => {
      const el = document.getElementById(`card-${h.id}`);
      if (!el) return;

      el.querySelectorAll('.btn-deep-intel').forEach(btn => {
        btn.addEventListener('click', () => openDeepIntelModal(h.id));
      });

      const bookmarkBtn = el.querySelector('.btn-bookmark');
      if (bookmarkBtn) {
        bookmarkBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleBookmark(h.id);
        });
      }

      const deleteBtn = el.querySelector('.btn-delete-custom');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteCustomEvent(h.id);
        });
      }
    });

    updateCountdowns();
  }

  function createCardHTML(h) {
    const isBookmarked = state.bookmarks.has(h.id);
    const isCustom = String(h.id).startsWith('custom-');
    const regUrl = safeUrl(h.registrationUrl);
    const logoUrl = safeUrl(h.logo) !== '#' ? safeUrl(h.logo) : FALLBACK_LOGO;
    const prizeText = formatPrizeDisplay(h);
    const displayTags = (h.tags || [])
      .filter(t => String(t).toLowerCase() !== String(h.source).toLowerCase())
      .slice(0, 3);

    return `
      <article id="card-${escapeHtml(h.id)}" class="event-card rounded-xl p-4 flex flex-col justify-between gap-4">
        <div class="space-y-3">
          <!-- Top meta row -->
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-400">
                <span class="w-1.5 h-1.5 rounded-full ${getSourceDotClass(h.source)}"></span>
                <span>${escapeHtml(h.source)}</span>
              </span>
              <span class="text-zinc-700">·</span>
              <span class="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span class="status-dot ${h.status === 'live' ? 'status-dot-live' : 'status-dot-upcoming'}"></span>
                <span>${h.status === 'live' ? 'Live' : 'Upcoming'}</span>
              </span>
            </div>

            <div class="flex items-center gap-1">
              ${isCustom ? `
                <button type="button" class="btn-delete-custom p-1.5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 transition-colors" title="Delete custom event" aria-label="Delete custom event">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                </button>
              ` : ''}
              <button type="button" class="btn-bookmark p-1.5 rounded-md ${isBookmarked ? 'text-amber-400 bg-zinc-900' : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900'} transition-colors" title="${isBookmarked ? 'Saved to board' : 'Save to board'}" aria-label="Bookmark event">
                <svg class="w-3.5 h-3.5" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Title & organizer -->
          <div class="flex items-start gap-3">
            <img src="${logoUrl}" alt="" class="w-9 h-9 rounded-lg object-cover bg-zinc-800/80 ring-1 ring-inset ring-zinc-700/60 shrink-0" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_LOGO}'"/>
            <div class="min-w-0 flex-1">
              <button type="button" class="btn-deep-intel text-left w-full">
                <h3 class="text-sm font-semibold text-zinc-100 hover:text-white leading-snug line-clamp-2">${escapeHtml(h.title)}</h3>
              </button>
              <p class="text-xs text-zinc-500 mt-0.5 line-clamp-1">${escapeHtml(h.organizer)}</p>
            </div>
          </div>

          <!-- Key figures -->
          <div class="flex items-baseline justify-between gap-2 pt-2 border-t border-zinc-800/80">
            <div>
              <span class="block text-[10px] uppercase tracking-wider text-zinc-500">Prize</span>
              <span class="text-sm font-semibold font-mono ${prizeText === 'TBA' ? 'text-zinc-500' : 'text-zinc-100'}">${escapeHtml(prizeText)}</span>
            </div>
            <div class="text-right">
              <span class="block text-[10px] uppercase tracking-wider text-zinc-500">Closes in</span>
              <span id="countdown-${escapeHtml(h.id)}" class="text-xs font-mono text-zinc-300">—</span>
            </div>
          </div>

          <!-- Mode + location + tags -->
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[11px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded">${escapeHtml(h.mode)}</span>
            ${displayTags.map(t => `<span class="text-[11px] text-zinc-400 bg-zinc-900/60 border border-zinc-800/70 px-2 py-0.5 rounded line-clamp-1 max-w-[140px]">${escapeHtml(t)}</span>`).join('')}
          </div>
        </div>

        <!-- Footer actions -->
        <div class="flex items-center gap-2 pt-1">
          <button type="button" class="btn-deep-intel flex-1 py-1.5 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium transition-colors">
            Details
          </button>
          <a href="${regUrl}" target="_blank" rel="noopener noreferrer" class="py-1.5 px-3 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors inline-flex items-center gap-1 shrink-0">
            <span>Apply</span>
            <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25" />
            </svg>
          </a>
        </div>
      </article>
    `;
  }

  function createRowHTML(h) {
    const isBookmarked = state.bookmarks.has(h.id);
    const regUrl = safeUrl(h.registrationUrl);
    const logoUrl = safeUrl(h.logo) !== '#' ? safeUrl(h.logo) : FALLBACK_LOGO;
    const prizeText = formatPrizeDisplay(h);

    return `
      <article id="card-${escapeHtml(h.id)}" class="event-card rounded-lg px-4 py-3 flex items-center gap-4">
        <img src="${logoUrl}" alt="" class="w-8 h-8 rounded-md object-cover bg-zinc-800/80 ring-1 ring-inset ring-zinc-700/60 shrink-0" loading="lazy" onerror="this.onerror=null;this.src='${FALLBACK_LOGO}'"/>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <button type="button" class="btn-deep-intel text-left truncate">
              <h3 class="text-sm font-medium text-zinc-100 hover:text-white truncate">${escapeHtml(h.title)}</h3>
            </button>
          </div>
          <div class="flex items-center gap-2 text-[11px] text-zinc-500 mt-0.5 truncate">
            <span class="inline-flex items-center gap-1 font-mono text-zinc-400">
              <span class="w-1.5 h-1.5 rounded-full ${getSourceDotClass(h.source)}"></span>
              ${escapeHtml(h.source)}
            </span>
            <span>·</span>
            <span class="truncate">${escapeHtml(h.organizer)}</span>
            <span class="hidden sm:inline">·</span>
            <span class="hidden sm:inline font-mono">${escapeHtml(h.mode)}</span>
          </div>
        </div>

        <div class="hidden md:block text-right w-24 shrink-0">
          <span class="block text-xs font-mono font-medium ${prizeText === 'TBA' ? 'text-zinc-500' : 'text-zinc-100'}">${escapeHtml(prizeText)}</span>
        </div>

        <div class="hidden lg:block text-right w-28 shrink-0">
          <span id="countdown-${escapeHtml(h.id)}" class="text-xs font-mono text-zinc-400">—</span>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" class="btn-bookmark p-1.5 rounded-md ${isBookmarked ? 'text-amber-400 bg-zinc-900' : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900'} transition-colors" title="Save to board" aria-label="Bookmark event">
            <svg class="w-3.5 h-3.5" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" />
            </svg>
          </button>
          <a href="${regUrl}" target="_blank" rel="noopener noreferrer" class="py-1 px-2.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium transition-colors">
            Open
          </a>
        </div>
      </article>
    `;
  }

  function startCountdownTimerEngine() {
    updateCountdowns();
    setInterval(updateCountdowns, 1000);
  }

  function updateCountdowns() {
    const now = Date.now();
    state.hackathons.forEach(h => {
      const el = document.getElementById(`countdown-${h.id}`);
      if (!el) return;

      const target = new Date(h.timelines?.submissionDeadline || 0).getTime();
      if (Number.isNaN(target)) {
        el.textContent = 'TBA';
        el.className = 'text-xs font-mono text-zinc-500';
        return;
      }

      const diff = target - now;
      if (diff <= 0) {
        el.textContent = 'Closed';
        el.className = 'text-xs font-mono text-rose-400';
        return;
      }

      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);

      if (days < 3) {
        el.className = 'text-xs font-mono text-amber-400';
      } else {
        el.className = 'text-xs font-mono text-zinc-300';
      }

      el.textContent = days > 0
        ? `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`
        : `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    });
  }

  function toggleBookmark(eventId) {
    if (state.bookmarks.has(eventId)) {
      state.bookmarks.delete(eventId);
      if (state.kanban[eventId] === 'bookmarked') state.kanban[eventId] = 'none';
    } else {
      state.bookmarks.add(eventId);
      if (!state.kanban[eventId] || state.kanban[eventId] === 'none') {
        state.kanban[eventId] = 'bookmarked';
      }
    }
    saveState();
    updateBoardCount();
    renderGrid();
    if (state.activeView === 'kanban') renderKanban();
  }

  function updateKanbanStatus(eventId, newStatus) {
    state.kanban[eventId] = newStatus;
    if (newStatus === 'none') {
      state.bookmarks.delete(eventId);
    } else {
      state.bookmarks.add(eventId);
    }
    saveState();
    updateBoardCount();
    renderGrid();
    renderKanban();
  }

  function deleteCustomEvent(eventId) {
    state.customEvents = state.customEvents.filter(e => e.id !== eventId);
    state.hackathons = state.hackathons.filter(e => e.id !== eventId);
    state.bookmarks.delete(eventId);
    delete state.kanban[eventId];
    saveState();
    updateBoardCount();
    renderHeaderStats();
    populateTagFilterOptions();
    renderGrid();
    if (state.activeView === 'kanban') renderKanban();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(Array.from(state.bookmarks)));
      localStorage.setItem(STORAGE_KEYS.kanban, JSON.stringify(state.kanban));
      localStorage.setItem(STORAGE_KEYS.customEvents, JSON.stringify(state.customEvents));
      localStorage.setItem(STORAGE_KEYS.viewMode, JSON.stringify(state.viewMode));
    } catch (err) {
      console.warn('Unable to persist state to localStorage:', err);
    }
  }

  function openDeepIntelModal(eventId) {
    const h = state.hackathons.find(item => item.id === eventId);
    if (!h) return;

    state.activeModalEventId = eventId;
    state.activeModalTab = 'overview';

    elements.intelModalLogo.src = safeUrl(h.logo) !== '#' ? safeUrl(h.logo) : FALLBACK_LOGO;
    elements.intelModalLogo.onerror = () => { elements.intelModalLogo.onerror = null; elements.intelModalLogo.src = FALLBACK_LOGO; };
    elements.intelModalSource.textContent = h.source || 'Listing';
    elements.intelModalStatus.innerHTML = `<span class="status-dot ${h.status === 'live' ? 'status-dot-live' : 'status-dot-upcoming'}"></span><span>${h.status === 'live' ? 'Open now' : 'Upcoming'}</span>`;
    elements.intelModalStatus.className = `text-[11px] font-medium inline-flex items-center gap-1.5 ${h.status === 'live' ? 'text-emerald-400' : 'text-blue-400'}`;
    elements.intelModalTitle.textContent = h.title;
    elements.intelModalOrganizer.textContent = `${h.organizer} · ${h.mode} · ${h.location}`;

    const applyUrl = safeUrl(h.registrationUrl);
    elements.intelApplyBtn.href = applyUrl;
    elements.intelApplyBtn.classList.toggle('opacity-50', applyUrl === '#');
    elements.intelApplyBtn.classList.toggle('pointer-events-none', applyUrl === '#');

    updateModalBookmarkBtnState();
    renderIntelTabContent();

    elements.intelModal.classList.remove('hidden');
    elements.intelModal.classList.add('flex');
    document.body.classList.add('overflow-hidden');
  }

  function closeIntelModal() {
    elements.intelModal.classList.add('hidden');
    elements.intelModal.classList.remove('flex');
    if (elements.addEventModal.classList.contains('hidden')) {
      document.body.classList.remove('overflow-hidden');
    }
  }

  function updateModalBookmarkBtnState() {
    const isBookmarked = state.bookmarks.has(state.activeModalEventId);
    elements.intelBookmarkBtn.textContent = isBookmarked ? 'Saved' : 'Bookmark';
    elements.intelBookmarkBtn.className = isBookmarked
      ? 'px-3 py-1.5 rounded-lg bg-zinc-800 text-amber-300 text-xs font-medium border border-zinc-700 transition-colors'
      : 'px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-medium border border-zinc-800 transition-colors';
  }

  function renderIntelTabContent() {
    const h = state.hackathons.find(item => item.id === state.activeModalEventId);
    if (!h) return;

    elements.intelTabBtns.forEach(btn => {
      const isSelected = btn.dataset.tab === state.activeModalTab;
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      if (isSelected) {
        btn.className = 'intel-tab-btn py-2.5 text-xs font-medium border-b-2 border-zinc-100 text-zinc-100 transition-colors shrink-0';
      } else {
        btn.className = 'intel-tab-btn py-2.5 text-xs font-medium border-b-2 border-transparent text-zinc-400 hover:text-zinc-200 transition-colors shrink-0';
      }
    });

    const elig = h.eligibility || {};
    const timelines = h.timelines || {};
    const rules = h.rules || {};
    const playbook = h.winningPlaybook || {};

    let html = '';

    if (state.activeModalTab === 'overview') {
      const roles = Array.isArray(elig.allowedRoles) && elig.allowedRoles.length > 0
        ? elig.allowedRoles.join(', ')
        : 'All builders';

      html = `
        <div class="space-y-5">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="bg-zinc-950/70 p-3.5 rounded-lg border border-zinc-800">
              <span class="text-[10px] uppercase tracking-wider text-zinc-500 block">Prize pool</span>
              <p class="text-base font-semibold font-mono text-zinc-100 mt-1">${escapeHtml(formatPrizeDisplay(h))}</p>
            </div>
            <div class="bg-zinc-950/70 p-3.5 rounded-lg border border-zinc-800">
              <span class="text-[10px] uppercase tracking-wider text-zinc-500 block">Team size</span>
              <p class="text-sm font-medium font-mono text-zinc-200 mt-1.5">${escapeHtml(elig.teamSizeMin ?? 1)}–${escapeHtml(elig.teamSizeMax ?? 4)}</p>
            </div>
            <div class="bg-zinc-950/70 p-3.5 rounded-lg border border-zinc-800">
              <span class="text-[10px] uppercase tracking-wider text-zinc-500 block">Deadline</span>
              <p class="text-xs font-medium font-mono text-zinc-200 mt-1.5">${escapeHtml(formatDateReadable(timelines.submissionDeadline))}</p>
            </div>
            <div class="bg-zinc-950/70 p-3.5 rounded-lg border border-zinc-800">
              <span class="text-[10px] uppercase tracking-wider text-zinc-500 block">Registered</span>
              <p class="text-sm font-medium font-mono text-zinc-200 mt-1.5">${h.participantsCount ? Number(h.participantsCount).toLocaleString() : '—'}</p>
            </div>
          </div>

          <div class="space-y-2">
            <h4 class="text-xs font-medium text-zinc-400">Summary</h4>
            <p class="text-sm text-zinc-200 leading-relaxed">${escapeHtml(h.shortTeaser)}</p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-zinc-800">
            <div>
              <span class="text-zinc-500 block">Eligibility</span>
              <span class="text-zinc-200 mt-0.5 block">${escapeHtml(roles)}${elig.studentOnly ? ' (Students only)' : ''}</span>
            </div>
            <div>
              <span class="text-zinc-500 block">Region</span>
              <span class="text-zinc-200 mt-0.5 block">${escapeHtml(elig.geography || 'Global')}</span>
            </div>
            <div class="sm:col-span-2">
              <span class="text-zinc-500 block">Prerequisites</span>
              <span class="text-zinc-300 mt-0.5 block">${escapeHtml(elig.prerequisites || 'Check official listing.')}</span>
            </div>
          </div>
        </div>
      `;
    } else if (state.activeModalTab === 'tracks') {
      const tracks = Array.isArray(h.tracks) ? h.tracks : [];
      html = tracks.length === 0
        ? `<div class="p-8 text-center text-xs text-zinc-500 border border-zinc-800 rounded-lg bg-zinc-950/40">No separate tracks listed in the public feed. Open the official listing for full track and bounty details.</div>`
        : `
          <div class="space-y-3">
            ${tracks.map(t => `
              <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-4 space-y-2">
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <h4 class="text-sm font-medium text-zinc-100">${escapeHtml(t.title)}</h4>
                  <span class="text-xs font-mono text-zinc-300 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded self-start">${escapeHtml(t.prize)}</span>
                </div>
                <p class="text-xs text-zinc-400 leading-relaxed">${escapeHtml(t.problemStatement)}</p>
              </div>
            `).join('')}
          </div>
        `;
    } else if (state.activeModalTab === 'rules') {
      html = `
        <div class="space-y-3 text-xs">
          <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-4 space-y-1">
            <span class="text-zinc-500">Repository & submission</span>
            <p class="text-zinc-200">${escapeHtml(rules.repoRequirement || 'Follow submission rules on the official event page.')}</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3.5">
              <span class="text-zinc-500 block">Demo video</span>
              <span class="text-zinc-200 font-medium mt-1 block">${rules.demoVideoMaxSecs ? `Max ${escapeHtml(rules.demoVideoMaxSecs)}s` : 'Check rules'}</span>
            </div>
            <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3.5">
              <span class="text-zinc-500 block">Live URL</span>
              <span class="text-zinc-200 font-medium mt-1 block">${rules.liveUrlRequired === true ? 'Required' : rules.liveUrlRequired === false ? 'Optional' : 'Check rules'}</span>
            </div>
            <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3.5">
              <span class="text-zinc-500 block">Slide deck</span>
              <span class="text-zinc-200 font-medium mt-1 block">${rules.slideDeckRequired === true ? 'Required' : rules.slideDeckRequired === false ? 'Optional' : 'Check rules'}</span>
            </div>
          </div>
          ${rules.codeFreshness ? `
            <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-4 space-y-1">
              <span class="text-zinc-500">Code freshness</span>
              <p class="text-zinc-300">${escapeHtml(rules.codeFreshness)}</p>
            </div>
          ` : ''}
        </div>
      `;
    } else if (state.activeModalTab === 'playbook') {
      const proTips = Array.isArray(playbook.proTips) ? playbook.proTips : [];
      html = `
        <div class="space-y-4 text-xs">
          <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-4 space-y-1">
            <span class="text-zinc-500">Suggested stack</span>
            <p class="text-zinc-200 font-mono">${escapeHtml(playbook.techStackRecommendation || 'Check sponsor requirements on the event page.')}</p>
          </div>
          ${proTips.length > 0 ? `
            <div class="bg-zinc-950/60 border border-zinc-800 rounded-lg p-4 space-y-2">
              <span class="text-zinc-500">Submission checklist</span>
              <ul class="space-y-2 text-zinc-300 list-disc list-inside leading-relaxed">
                ${proTips.map(tip => `<li>${escapeHtml(tip)}</li>`).join('')}
              </ul>
            </div>
          ` : ''}
        </div>
      `;
    }

    elements.intelModalContent.innerHTML = html;
  }

  function populatePrintableDossier(h) {
    if (!elements.printableDossier) return;
    const elig = h.eligibility || {};
    const rules = h.rules || {};
    elements.printableDossier.innerHTML = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; color: #09090b; line-height: 1.5;">
        <h1 style="margin:0 0 4px 0; font-size:20px;">${escapeHtml(h.title)}</h1>
        <p style="margin:0 0 12px 0; color:#52525b; font-size:13px;">
          ${escapeHtml(h.source)} | ${escapeHtml(h.organizer)} | ${escapeHtml(h.mode)} (${escapeHtml(h.location)}) | Prize: ${escapeHtml(formatPrizeDisplay(h))}
        </p>
        <hr style="border:none; border-top:1px solid #d4d4d8; margin:12px 0;" />
        <p style="font-size:13px;">${escapeHtml(h.shortTeaser)}</p>
        <p style="font-size:12px; color:#3f3f46;">
          <strong>Team Size:</strong> ${escapeHtml(elig.teamSizeMin ?? 1)}-${escapeHtml(elig.teamSizeMax ?? 4)} |
          <strong>Deadline:</strong> ${escapeHtml(formatDateReadable(h.timelines?.submissionDeadline))}
        </p>
        <p style="font-size:12px;"><strong>Rules:</strong> ${escapeHtml(rules.repoRequirement || 'See official listing')}</p>
        <p style="font-size:11px; color:#71717a; margin-top:16px;">URL: ${escapeHtml(safeUrl(h.registrationUrl))}</p>
      </div>
    `;
  }

  function exportEventDossierPDF() {
    const h = state.hackathons.find(item => item.id === state.activeModalEventId);
    if (!h) return;

    populatePrintableDossier(h);

    const exportBtn = elements.exportPdfBtn;
    const originalText = exportBtn ? exportBtn.textContent : 'Export PDF';
    if (exportBtn) {
      exportBtn.textContent = 'Exporting...';
      exportBtn.disabled = true;
    }

    try {
      if (window.jspdf && window.jspdf.jsPDF) {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 42;
        const contentWidth = pageWidth - margin * 2;
        let y = 48;

        const elig = h.eligibility || {};
        const rules = h.rules || {};
        const playbook = h.winningPlaybook || {};

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(113, 113, 122);
        doc.text(sanitizePdfText(`${h.source}  |  ${h.status === 'live' ? 'OPEN NOW' : 'UPCOMING'}`), margin, y);
        y += 18;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(17);
        doc.setTextColor(9, 9, 11);
        const titleLines = doc.splitTextToSize(sanitizePdfText(h.title), contentWidth);
        doc.text(titleLines, margin, y);
        y += titleLines.length * 20 + 4;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(82, 82, 91);
        doc.text(sanitizePdfText(`${h.organizer}  |  ${h.mode} (${h.location})`), margin, y);
        y += 16;

        doc.setDrawColor(228, 228, 231);
        doc.line(margin, y, pageWidth - margin, y);
        y += 18;

        // Key meta grid
        doc.setFillColor(244, 244, 245);
        doc.roundedRect(margin, y, contentWidth, 44, 4, 4, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(113, 113, 122);
        doc.text('PRIZE POOL', margin + 12, y + 15);
        doc.text('TEAM SIZE', margin + 140, y + 15);
        doc.text('DEADLINE', margin + 250, y + 15);
        doc.text('REGISTERED', margin + 390, y + 15);

        doc.setFontSize(10);
        doc.setTextColor(9, 9, 11);
        doc.text(sanitizePdfText(formatPrizeDisplay(h)), margin + 12, y + 31);
        doc.text(`${elig.teamSizeMin ?? 1}-${elig.teamSizeMax ?? 4} members`, margin + 140, y + 31);
        doc.text(formatDateReadable(h.timelines?.submissionDeadline), margin + 250, y + 31);
        doc.text(h.participantsCount ? String(h.participantsCount) : '-', margin + 390, y + 31);
        y += 62;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(9, 9, 11);
        doc.text('Summary', margin, y);
        y += 14;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(63, 63, 70);
        const teaserLines = doc.splitTextToSize(sanitizePdfText(h.shortTeaser || ''), contentWidth);
        doc.text(teaserLines, margin, y);
        y += teaserLines.length * 13 + 14;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(9, 9, 11);
        doc.text('Rules & Eligibility', margin, y);
        y += 14;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(63, 63, 70);
        const ruleLines = doc.splitTextToSize(sanitizePdfText(`Prerequisites: ${elig.prerequisites || 'See official page.'}`), contentWidth);
        doc.text(ruleLines, margin, y);
        y += ruleLines.length * 12 + 4;
        const repoLines = doc.splitTextToSize(sanitizePdfText(`Repository: ${rules.repoRequirement || 'See official page.'}`), contentWidth);
        doc.text(repoLines, margin, y);
        y += repoLines.length * 12 + 12;

        if (playbook.techStackRecommendation) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(9, 9, 11);
          doc.text('Notes', margin, y);
          y += 14;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(63, 63, 70);
          const stackLines = doc.splitTextToSize(sanitizePdfText(playbook.techStackRecommendation), contentWidth);
          doc.text(stackLines, margin, y);
        }

        doc.setDrawColor(228, 228, 231);
        doc.line(margin, pageHeight - 34, pageWidth - margin, pageHeight - 34);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(113, 113, 122);
        doc.text(sanitizePdfText(`Hackathon Hunters  |  ${h.registrationUrl || ''}`), margin, pageHeight - 21);

        const fileName = `${sanitizePdfText(h.title).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Hackathon'}_Brief.pdf`;
        doc.save(fileName);
      } else {
        window.print();
      }
    } catch (err) {
      console.warn('PDF export failed, falling back to print:', err);
      window.print();
    } finally {
      if (exportBtn) {
        exportBtn.textContent = originalText;
        exportBtn.disabled = false;
      }
    }
  }

  function renderKanban() {
    const categories = [
      { key: 'bookmarked', label: 'Bookmarked' },
      { key: 'applied', label: 'Applied' },
      { key: 'building', label: 'Building' },
      { key: 'submitted', label: 'Submitted' },
      { key: 'won', label: 'Won / Done' }
    ];

    categories.forEach(({ key }) => {
      const colEl = elements.kanbanCols[key];
      const countEl = elements.kanbanCounts[key];
      if (!colEl) return;

      const items = state.hackathons.filter(h => state.kanban[h.id] === key);
      if (countEl) countEl.textContent = items.length;

      if (items.length === 0) {
        colEl.innerHTML = `<div class="py-6 text-center text-[11px] text-zinc-600">Empty</div>`;
        return;
      }

      colEl.innerHTML = items.map(h => `
        <div class="bg-zinc-950/70 p-3 rounded-lg border border-zinc-800 space-y-2 hover:border-zinc-700 transition-colors">
          <button type="button" data-open-id="${escapeHtml(h.id)}" class="btn-kanban-open flex items-start gap-2 w-full text-left">
            <img src="${safeUrl(h.logo) !== '#' ? safeUrl(h.logo) : FALLBACK_LOGO}" alt="" class="w-5 h-5 rounded object-cover bg-zinc-900 border border-zinc-800 shrink-0 mt-0.5" onerror="this.onerror=null;this.src='${FALLBACK_LOGO}'"/>
            <span class="text-xs font-medium text-zinc-200 hover:text-white line-clamp-2 flex-1 leading-snug">${escapeHtml(h.title)}</span>
          </button>

          <div class="flex items-center justify-between text-[11px] font-mono text-zinc-500">
            <span class="text-zinc-300">${escapeHtml(formatPrizeDisplay(h))}</span>
            <span>${escapeHtml(h.source)}</span>
          </div>

          <select data-kanban-id="${escapeHtml(h.id)}" class="kanban-status-select w-full bg-zinc-900 text-zinc-300 text-[11px] rounded-md px-2 py-1 border border-zinc-800 focus:outline-none focus:border-zinc-600">
            ${categories.map(c => `<option value="${c.key}" ${c.key === key ? 'selected' : ''}>${c.label}</option>`).join('')}
            <option value="none">Remove</option>
          </select>
        </div>
      `).join('');

      colEl.querySelectorAll('.btn-kanban-open').forEach(btn => {
        btn.addEventListener('click', () => openDeepIntelModal(btn.dataset.openId));
      });

      colEl.querySelectorAll('.kanban-status-select').forEach(select => {
        select.addEventListener('change', (e) => {
          updateKanbanStatus(select.dataset.kanbanId, e.target.value);
        });
      });
    });
  }

  function resetFilters() {
    state.searchQuery = '';
    state.selectedStatus = 'all';
    state.selectedSource = 'all';
    state.selectedMode = 'all';
    state.selectedTag = 'all';

    elements.searchInput.value = '';
    elements.sourceFilter.value = 'all';
    elements.modeFilter.value = 'all';
    elements.tagFilter.value = 'all';

    elements.statusTabs.querySelectorAll('.status-tab-btn').forEach(b => {
      if (b.dataset.status === 'all') {
        b.className = 'status-tab-btn px-3 py-1 text-xs font-medium rounded-md bg-zinc-100 text-zinc-950 transition-colors';
      } else {
        b.className = 'status-tab-btn px-3 py-1 text-xs font-medium rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-colors inline-flex items-center space-x-1.5';
      }
    });

    renderGrid();
  }

  function setupEventListeners() {
    elements.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderGrid();
    });

    elements.statusTabs.querySelectorAll('.status-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        elements.statusTabs.querySelectorAll('.status-tab-btn').forEach(b => {
          b.className = 'status-tab-btn px-3 py-1 text-xs font-medium rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent hover:border-zinc-800 transition-colors inline-flex items-center space-x-1.5';
        });
        btn.className = 'status-tab-btn px-3 py-1 text-xs font-medium rounded-md bg-zinc-100 text-zinc-950 transition-colors inline-flex items-center space-x-1.5';
        state.selectedStatus = btn.dataset.status || 'all';
        renderGrid();
      });
    });

    elements.sourceFilter.addEventListener('change', (e) => {
      state.selectedSource = e.target.value;
      renderGrid();
    });

    elements.modeFilter.addEventListener('change', (e) => {
      state.selectedMode = e.target.value;
      renderGrid();
    });

    elements.tagFilter.addEventListener('change', (e) => {
      state.selectedTag = e.target.value;
      renderGrid();
    });

    elements.sortFilter.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderGrid();
    });

    if (elements.clearFiltersBtn) {
      elements.clearFiltersBtn.addEventListener('click', resetFilters);
    }

    if (elements.viewGridBtn && elements.viewListBtn) {
      elements.viewGridBtn.addEventListener('click', () => {
        state.viewMode = 'grid';
        saveState();
        syncViewToggleButtons();
        renderGrid();
      });
      elements.viewListBtn.addEventListener('click', () => {
        state.viewMode = 'list';
        saveState();
        syncViewToggleButtons();
        renderGrid();
      });
    }

    elements.navRadarBtn.addEventListener('click', () => switchMainView('radar'));
    elements.navKanbanBtn.addEventListener('click', () => switchMainView('kanban'));

    elements.navAddBtn.addEventListener('click', () => toggleAddEventModal(true));
    elements.closeAddEventModalBtn.addEventListener('click', () => toggleAddEventModal(false));
    elements.closeIntelModalBtn.addEventListener('click', closeIntelModal);

    elements.intelModal.addEventListener('click', (e) => {
      if (e.target === elements.intelModal) closeIntelModal();
    });
    elements.addEventModal.addEventListener('click', (e) => {
      if (e.target === elements.addEventModal) toggleAddEventModal(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!elements.intelModal.classList.contains('hidden')) closeIntelModal();
        if (!elements.addEventModal.classList.contains('hidden')) toggleAddEventModal(false);
      } else if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        if (state.activeView !== 'radar') switchMainView('radar');
        elements.searchInput.focus();
      }
    });

    elements.intelTabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeModalTab = btn.dataset.tab || 'overview';
        renderIntelTabContent();
      });
    });

    elements.intelBookmarkBtn.addEventListener('click', () => {
      if (state.activeModalEventId) {
        toggleBookmark(state.activeModalEventId);
        updateModalBookmarkBtnState();
      }
    });

    if (elements.exportPdfBtn) {
      elements.exportPdfBtn.addEventListener('click', exportEventDossierPDF);
    }

    elements.addEventForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('addTitle').value.trim();
      const organizer = document.getElementById('addOrganizer').value.trim();
      const prize = Math.max(0, parseInt(document.getElementById('addPrize').value, 10) || 0);
      const mode = document.getElementById('addMode').value;
      const tags = document.getElementById('addTags').value.split(',').map(s => s.trim()).filter(Boolean);
      const days = Math.max(1, parseInt(document.getElementById('addDays').value, 10) || 14);
      const teaser = document.getElementById('addTeaser').value.trim();
      const urlInput = document.getElementById('addUrl');
      const regUrl = urlInput ? safeUrl(urlInput.value.trim()) : '#';

      const newEvent = {
        id: 'custom-' + Date.now(),
        source: 'Custom',
        title,
        organizer,
        logo: FALLBACK_LOGO,
        status: 'live',
        statusLabel: 'Live',
        mode,
        location: mode === 'Online' ? 'Global Virtual' : mode === 'Hybrid' ? 'Hybrid' : 'In-Person',
        totalPrizePool: prize,
        currency: '$',
        participantsCount: 0,
        featured: false,
        tags: tags.length ? tags : ['Custom'],
        shortTeaser: teaser,
        timelines: {
          registrationDeadline: new Date(Date.now() + days * 86400000).toISOString(),
          revealDate: new Date().toISOString(),
          submissionDeadline: new Date(Date.now() + days * 86400000).toISOString(),
          winnerAnnouncement: null
        },
        eligibility: {
          minAge: 18,
          allowedRoles: ['Developers', 'Designers', 'Students'],
          teamSizeMin: 1,
          teamSizeMax: 4,
          geography: 'Global',
          studentOnly: false,
          prerequisites: 'Custom event added locally.'
        },
        tracks: [],
        judges: [],
        rules: { repoRequirement: 'Check event listing.' },
        winningPlaybook: { techStackRecommendation: 'Any stack permitted by the event.' },
        registrationUrl: regUrl,
        submissionUrl: regUrl
      };

      state.customEvents.unshift(newEvent);
      state.hackathons.unshift(newEvent);
      state.kanban[newEvent.id] = 'none';
      saveState();

      renderHeaderStats();
      populateTagFilterOptions();
      renderGrid();
      toggleAddEventModal(false);
      elements.addEventForm.reset();
    });
  }

  function switchMainView(viewName) {
    state.activeView = viewName;
    elements.viewRadar.classList.add('hidden');
    elements.viewKanban.classList.add('hidden');

    const activeNav = 'px-3 py-1 rounded-md text-xs font-medium bg-zinc-800 text-zinc-100 transition-colors flex items-center space-x-1.5';
    const inactiveNav = 'px-3 py-1 rounded-md text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors flex items-center space-x-1.5';

    if (viewName === 'radar') {
      elements.viewRadar.classList.remove('hidden');
      elements.navRadarBtn.className = activeNav;
      elements.navKanbanBtn.className = inactiveNav;
      renderGrid();
    } else {
      elements.viewKanban.classList.remove('hidden');
      elements.navKanbanBtn.className = activeNav;
      elements.navRadarBtn.className = inactiveNav;
      renderKanban();
    }
  }

  function toggleAddEventModal(show) {
    if (show) {
      elements.addEventModal.classList.remove('hidden');
      elements.addEventModal.classList.add('flex');
      document.body.classList.add('overflow-hidden');
    } else {
      elements.addEventModal.classList.add('hidden');
      elements.addEventModal.classList.remove('flex');
      if (elements.intelModal.classList.contains('hidden')) {
        document.body.classList.remove('overflow-hidden');
      }
    }
  }
});
