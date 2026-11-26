/**
 * ExtensionSync — Popup Controller
 * =================================
 * All UI orchestration lives here. The popup is recreated from scratch on
 * every click of the toolbar icon, so:
 *   - State is hydrated from chrome.storage on DOMContentLoaded.
 *   - The service worker is the source of truth for the payload; the popup
 *     either reads it from storage or sends a message to refresh it.
 *
 * MV3 note: no inline scripts allowed — everything is this file.
 */

/* --------------------------------------------------------------------------
 * DOM REFERENCES
 * ------------------------------------------------------------------------ */
/** Built-in Web Store relay (same value as background.js DEFAULT_STORE_PROXY). */
const DEFAULT_STORE_PROXY = 'https://r.jina.ai';

/** UI-state keys mirrored from background.js STORAGE_KEYS (shared contract). */
const STORAGE_KEYS = {
  SEARCH_HISTORY: 'extensionsync_search_history',
  SEARCH_CONTEXT: 'extensionsync_search_context'
};
const UI_STATE_VERSION = 1;
const SEARCH_HISTORY_LIMIT = 50;

const dom = {
  // Header
  syncStatus: document.getElementById('sync-status'),

  // Tabs
  tabBar: document.querySelector('.tab-bar'),

  // Panels
  panelSearch: document.getElementById('panel-search'),
  panelExport: document.getElementById('panel-export'),
  panelImport: document.getElementById('panel-import'),
  panelSync: document.getElementById('panel-sync'),
  panelConfig: document.getElementById('panel-config'),

  // Search / Export grids
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  exportAllBtn: document.getElementById('export-all-btn'),
  exportSelectedBtn: document.getElementById('export-selected-btn'),
  clearSelectionBtn: document.getElementById('clear-selection-btn'),
  exportGrid: document.getElementById('export-grid'),
  exportGridLoading: document.getElementById('export-grid-loading'),
  listMeta: document.getElementById('list-meta'),
  extensionCount: document.getElementById('extension-count'),
  stateSummary: document.getElementById('state-summary'),
  selectAllBtn: document.getElementById('select-all-btn'),
  publisherFilter: document.getElementById('publisher-filter'),
  ratingSort: document.getElementById('rating-sort'),
  filterResetBtn: document.getElementById('filter-reset-btn'),
  selectionBar: document.getElementById('selection-bar'),
  selectionCount: document.getElementById('selection-count'),
  toast: document.getElementById('toast'),

  // Chrome Web Store online search
  storeSearchInput: document.getElementById('store-search-input'),
  storeSearchBtn: document.getElementById('store-search-btn'),
  storeHistory: document.getElementById('store-history'),
  storeHistoryList: document.getElementById('store-history-list'),
  storeHistoryClear: document.getElementById('store-history-clear'),
  storeSearchStatus: document.getElementById('store-search-status'),
  storeSearchLoading: document.getElementById('store-search-loading'),
  storeSidebar: document.getElementById('store-filter-sidebar'),
  toggleFiltersBtn: document.getElementById('toggle-filters-btn'),
  toggleInsightsBtn: document.getElementById('toggle-insights-btn'),
  closeFiltersBtn: document.getElementById('close-filters-btn'),
  closeInsightsBtn: document.getElementById('close-insights-btn'),
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  storeFilterBar: document.getElementById('store-filter-bar'),
  storeSort: document.getElementById('store-sort'),
  storeVerified: document.getElementById('store-verified'),
  storeFilterUsers: document.getElementById('store-filter-users'),
  storeFilterCategory: document.getElementById('store-filter-category'),
  storeFilterRating: document.getElementById('store-filter-rating'),
  storeResults: document.getElementById('store-results'),
  storeSelectAll: document.getElementById('store-select-all'),
  storeSelectionBar: document.getElementById('store-selection-bar'),
  storeSelectionCount: document.getElementById('store-selection-count'),
  installStoreBtn: document.getElementById('install-store-btn'),
  compareStoreBtn: document.getElementById('compare-store-btn'),
  actionDock: document.getElementById('store-action-dock'),
  dockCount: document.getElementById('dock-count'),
  dockInstallBtn: document.getElementById('dock-install-btn'),
  dockExportBtn: document.getElementById('dock-export-btn'),
  dockCompareBtn: document.getElementById('dock-compare-btn'),
  dockClearBtn: document.getElementById('dock-clear-btn'),
  compareOverlay: document.getElementById('compare-overlay'),
  compareHead: document.getElementById('compare-table-head'),
  compareBody: document.getElementById('compare-table-body'),
  compareSubtitle: document.getElementById('compare-subtitle'),
  compareCloseBtn: document.getElementById('compare-close-btn'),
  lightboxOverlay: document.getElementById('lightbox-overlay'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxClose: document.getElementById('lightbox-close'),
  storeInstallHint: document.getElementById('store-install-hint'),
  storeInstallProgress: document.getElementById('store-install-progress'),
  storeInstallProgressText: document.getElementById('store-install-progress-text'),

  // Full-tab insights rail (preview first, statistics behind a second tab)
  insightsTabPreview: document.getElementById('insights-tab-preview'),
  insightsTabStats: document.getElementById('insights-tab-stats'),
  insightsPanelPreview: document.getElementById('insights-panel-preview'),
  insightsPanelStats: document.getElementById('insights-panel-stats'),
  insightCount: document.getElementById('insight-count'),
  insightCountNote: document.getElementById('insight-count-note'),
  insightVerified: document.getElementById('insight-verified'),
  insightRating: document.getElementById('insight-rating'),
  insightSelected: document.getElementById('insight-selected'),
  insightUsers: document.getElementById('insight-users'),
  statSelectedCard: document.getElementById('stat-card-selected'),
  chartRatings: document.getElementById('chart-ratings'),
  chartVerified: document.getElementById('chart-verified'),
  chartVerifiedLabels: document.getElementById('chart-verified-labels'),
  chartCategories: document.getElementById('chart-categories'),
  previewEmpty: document.getElementById('preview-empty'),
  previewContent: document.getElementById('preview-content'),
  previewIcon: document.getElementById('preview-icon'),
  previewInitials: document.getElementById('preview-initials'),
  previewName: document.getElementById('preview-name'),
  previewAuthor: document.getElementById('preview-author'),
  previewCategory: document.getElementById('preview-category'),
  previewVerified: document.getElementById('preview-verified'),
  previewMeta: document.getElementById('preview-meta'),
  previewDetails: document.getElementById('preview-details'),
  previewVersion: document.getElementById('preview-version'),
  devInsights: document.getElementById('dev-insights'),
  devTrustScore: document.getElementById('dev-trust-score'),
  devTrustBreakdown: document.getElementById('dev-trust-breakdown'),
  devIdentity: document.getElementById('dev-identity'),
  devContact: document.getElementById('dev-contact'),
  devBusiness: document.getElementById('dev-business'),
  devStore: document.getElementById('dev-store'),
  previewUpdated: document.getElementById('preview-updated'),
  previewUsers: document.getElementById('preview-users'),
  previewDesc: document.getElementById('preview-desc'),
  previewPermissions: document.getElementById('preview-permissions'),
  previewGallery: document.getElementById('preview-gallery'),
  previewGalleryHint: document.getElementById('preview-gallery-hint'),
  previewBadges: document.getElementById('preview-badges'),
  previewId: document.getElementById('preview-id'),
  previewOpenStoreBtn: document.getElementById('preview-open-store-btn'),
  previewSelectBtn: document.getElementById('preview-select-btn'),
  previewCompareBtn: document.getElementById('preview-compare-btn'),
  previewCopyBtn: document.getElementById('preview-copy-btn'),

  // Persistent view: open the full UI in its own tab
  btnOpenTab: document.getElementById('btn-open-tab'),

  // Import
  dropzone: document.getElementById('dropzone'),
  importFile: document.getElementById('import-file'),
  importDashboard: document.getElementById('import-dashboard'),
  importSummary: document.getElementById('import-summary'),
  importList: document.getElementById('import-list'),
  initializeSyncBtn: document.getElementById('initialize-sync-btn'),
  clearImportBtn: document.getElementById('clear-import-btn'),
  launchProgress: document.getElementById('launch-progress'),
  launchProgressText: document.getElementById('launch-progress-text'),

  // Settings
  lastSyncTime: document.getElementById('last-sync-time'),
  forceSyncBtn: document.getElementById('force-sync-btn'),
  endpointInput: document.getElementById('endpoint-input'),
  saveEndpointBtn: document.getElementById('save-endpoint-btn'),
  endpointStatus: document.getElementById('endpoint-status'),
  storeProxyInput: document.getElementById('store-proxy-input'),
  saveStoreProxyBtn: document.getElementById('save-store-proxy-btn'),
  storeProxyStatus: document.getElementById('store-proxy-status')
};

/* --------------------------------------------------------------------------
 * POPUP STATE
 * ------------------------------------------------------------------------ */
const state = {
  extensions: [],     // live list of installed extensions (export view)
  selected: new Set(), // ids checked for import launch
  filter: '',         // free-text name/id search
  publisher: '',      // publisher filter value
  sort: '',           // rating sort mode: '' | 'rated'
  storeResults: [],   // current online store search results
  storeSelection: new Set(), // ids of store results chosen to install
  storeMinUsers: 0,    // store search minimum user count
  storeVerified: false,// store search: verified publisher only
  storeCategory: '',   // store search category filter
  storeMinRating: 0,   // store search minimum rating filter
  storeSort: '',       // store search sort: '' | 'updated' | 'rating' | 'users'
  storeUpdatedMs: {},  // id -> last-updated epoch ms (fetched on demand)
  storeDetails: {},    // id -> lazily loaded detail (screenshots, permissions…)
  detailPending: new Set(), // ids whose detail fetch is in flight
  previewShots: [],    // full-size URLs of the current preview gallery
  previewId: null,     // id shown in the full-tab insights preview
  searchHistory: []    // [{ query, ts }] loaded from chrome.storage.local
};

/* --------------------------------------------------------------------------
 * UTILITIES
 * ------------------------------------------------------------------------ */

/** Escapes a string for safe insertion into HTML text content. */
function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = String(value ?? '');
  return div.innerHTML;
}

/** Abbreviates an extension id for compact display. */
function shortId(id) {
  return id.length > 10 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}

/** Formats an epoch timestamp into a human-readable string. */
function formatTime(epoch) {
  if (!epoch) return 'Never';
  const d = new Date(epoch);
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

/** Sets the header sync-status indicator. */
function setSyncStatus(mode) {
  dom.syncStatus.dataset.state = mode; // 'synced' | 'pending' | 'error' | 'idle'
}

/** Shows a transient global toast notification from any panel. */
function showToast(message, type = 'success') {
  clearTimeout(showToast._t);
  dom.toast.textContent = message;
  dom.toast.className = `toast is-${type}`;
  // Force reflow so the entrance transition restarts on repeated toasts.
  void dom.toast.offsetWidth;
  showToast._t = setTimeout(() => dom.toast.classList.add('is-hidden'), 3000);
}

/** Legacy alias so existing callers keep working. */
function showCallout(message, type = 'success', autoHide = true) {
  showToast(message, type);
}

/** Sends a message to the background service worker and returns its response. */
async function sendToBackground(message) {
  return chrome.runtime.sendMessage(message);
}

/* --------------------------------------------------------------------------
 * UI STATE PERSISTENCE (chrome.storage.local)
 *
 * Two versioned records keep the popup → Open in Tab → reload flow lossless:
 *   extensionsync_search_history : { version, entries: [{ query, ts }] }
 *   extensionsync_search_context : { version, query, filters, selection, … }
 * No service-worker message is involved: extension pages can read/write local
 * storage directly. Key names are mirrored in background.js STORAGE_KEYS.
 * ------------------------------------------------------------------------ */

async function readUiState(key) {
  try {
    const bag = await chrome.storage.local.get(key);
    return bag[key] ?? null;
  } catch (err) {
    console.warn('[ExtensionSync] local UI state read failed:', err);
    return null;
  }
}

async function writeUiState(key, value) {
  try {
    await chrome.storage.local.set({ [key]: value });
  } catch (err) {
    console.warn('[ExtensionSync] local UI state write failed:', err);
  }
}

/** Accepts v1 records and legacy plain arrays, always returning v1 data. */
function normalizeHistory(raw) {
  const entries = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.entries) ? raw.entries : []);
  const unique = new Map();
  for (const entry of entries) {
    const query = typeof entry === 'string'
      ? entry.trim()
      : (entry && typeof entry.query === 'string' ? entry.query.trim() : '');
    if (!query) continue;
    const key = query.toLowerCase();
    const ts = entry && typeof entry === 'object' && Number.isFinite(entry.ts)
      ? entry.ts : Date.now();
    const previous = unique.get(key);
    if (!previous || ts > previous.ts) unique.set(key, { query, ts });
  }
  return [...unique.values()]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, SEARCH_HISTORY_LIMIT);
}

/** Accepts v1 context records and legacy flat objects, always returning v1. */
function normalizeContext(raw) {
  const filters = (raw && typeof raw.filters === 'object' && raw.filters) || {};
  return {
    version: UI_STATE_VERSION,
    query: typeof raw?.query === 'string' ? raw.query : '',
    filters: {
      sort: typeof filters.sort === 'string' ? filters.sort : (raw?.storeSort || ''),
      verified: filters.verified === true || raw?.storeVerified === true,
      users: Number.isFinite(filters.users) ? filters.users : (Number(raw?.storeMinUsers) || 0),
      category: typeof filters.category === 'string' ? filters.category : (raw?.storeCategory || ''),
      rating: Number.isFinite(filters.rating) ? filters.rating : (Number(raw?.storeMinRating) || 0)
    },
    selection: Array.isArray(raw?.selection)
      ? raw.selection.filter((id) => typeof id === 'string') : [],
    previewId: typeof raw?.previewId === 'string' ? raw.previewId : null,
    savedAt: Number.isFinite(raw?.savedAt) ? raw.savedAt : Date.now()
  };
}

/** Snapshot of everything the user would miss when leaving the popup. */
function collectSearchContext() {
  return {
    version: UI_STATE_VERSION,
    query: dom.storeSearchInput.value.trim(),
    filters: {
      sort: state.storeSort,
      verified: state.storeVerified,
      users: state.storeMinUsers,
      category: state.storeCategory,
      rating: state.storeMinRating
    },
    selection: [...state.storeSelection],
    previewId: state.previewId,
    savedAt: Date.now()
  };
}

let contextSaveTimer = null;

/** Debounced auto-save for filter/selection changes. */
function scheduleContextSave() {
  clearTimeout(contextSaveTimer);
  contextSaveTimer = setTimeout(() => {
    contextSaveTimer = null;
    saveSearchContext();
  }, 250);
}

async function saveSearchContext() {
  await writeUiState(STORAGE_KEYS.SEARCH_CONTEXT, collectSearchContext());
}

/** Loads, normalizes and (if needed) migrates the recent-search history. */
async function loadSearchHistory() {
  const raw = await readUiState(STORAGE_KEYS.SEARCH_HISTORY);
  state.searchHistory = normalizeHistory(raw);
  const normalized = { version: UI_STATE_VERSION, entries: state.searchHistory };
  if (!raw || raw.version !== UI_STATE_VERSION ||
      JSON.stringify(raw.entries) !== JSON.stringify(state.searchHistory)) {
    await writeUiState(STORAGE_KEYS.SEARCH_HISTORY, normalized);
  }
  renderSearchHistory();
}

/** Renders the recent searches under the search field. */
function renderSearchHistory() {
  if (!dom.storeHistory) return;
  dom.storeHistoryList.innerHTML = state.searchHistory.length
    ? state.searchHistory.map((entry) => `
        <span class="history-item">
          <button type="button" class="history-term" data-history-query="${escapeHtml(entry.query)}"
                  title="Search again: ${escapeHtml(entry.query)}">${escapeHtml(entry.query)}</button>
          <button type="button" class="history-delete" data-history-delete="${escapeHtml(entry.query)}"
                  title="Remove this search" aria-label="Remove ${escapeHtml(entry.query)}">✕</button>
        </span>`).join('')
    : '<p class="history-empty">No recent searches yet.</p>';
  updateHistoryVisibility();
}

/** Recent searches show when the field is empty or has focus. */
function updateHistoryVisibility() {
  if (!dom.storeHistory) return;
  const hasValue = dom.storeSearchInput.value.trim().length > 0;
  const focused = document.activeElement === dom.storeSearchInput;
  dom.storeHistory.classList.toggle('is-hidden', hasValue && !focused);
}

/** Records an executed query (deduplicated, newest first, bounded). */
async function addSearchHistory(query) {
  const q = String(query || '').trim();
  if (!q) return;
  state.searchHistory = normalizeHistory([
    { query: q, ts: Date.now() },
    ...state.searchHistory
  ]);
  await writeUiState(STORAGE_KEYS.SEARCH_HISTORY, {
    version: UI_STATE_VERSION,
    entries: state.searchHistory
  });
  renderSearchHistory();
}

async function deleteHistoryEntry(query) {
  state.searchHistory = state.searchHistory.filter((e) => e.query !== query);
  await writeUiState(STORAGE_KEYS.SEARCH_HISTORY, {
    version: UI_STATE_VERSION,
    entries: state.searchHistory
  });
  renderSearchHistory();
}

async function clearSearchHistory() {
  state.searchHistory = [];
  await writeUiState(STORAGE_KEYS.SEARCH_HISTORY, {
    version: UI_STATE_VERSION,
    entries: []
  });
  renderSearchHistory();
}

/** Rehydrates query, filters and selection saved by the popup or a prior tab. */
async function restoreSearchContext() {
  const raw = await readUiState(STORAGE_KEYS.SEARCH_CONTEXT);
  if (!raw) return false;
  const ctx = normalizeContext(raw);

  dom.storeSearchInput.value = ctx.query;
  state.storeSort = ctx.filters.sort;
  state.storeVerified = ctx.filters.verified;
  state.storeMinUsers = ctx.filters.users;
  state.storeCategory = ctx.filters.category;
  state.storeMinRating = ctx.filters.rating;
  state.previewId = ctx.previewId;
  state.storeSelection = new Set(ctx.selection);

  dom.storeSort.value = ctx.filters.sort;
  dom.storeVerified.checked = ctx.filters.verified;
  dom.storeFilterUsers.value = String(ctx.filters.users);
  dom.storeFilterRating.value = String(ctx.filters.rating);

  updateHistoryVisibility();
  if (ctx.previewId || ctx.selection.length) activateInsightsTab('preview');
  if (!ctx.query) {
    updateStoreSelectionUI();
    return false;
  }
  // recordHistory:false keeps reloads from reordering the recent list.
  await runStoreSearch(ctx.query, { keepContext: true, recordHistory: false });
  // Category options are rebuilt from the freshly fetched results; applying
  // the saved value BEFORE that rebuild would silently reset it to "All".
  dom.storeFilterCategory.value = ctx.filters.category;
  return true;
}

/** Detects the Chromium-based browser. */
async function detectBrowser() {
  // Brave removes "Brave" from its User-Agent by default, but exposes the
  // navigator.brave.isBrave() flag marker — check it before the UA fallback.
  try {
    if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
      if (await navigator.brave.isBrave()) return 'Brave';
    }
  } catch {
    /* detection unavailable — fall through to UA */
  }
  const ua = navigator.userAgent;
  if (/Edg\/\d/.test(ua)) return 'Edge';
  if (/Vivaldi/.test(ua)) return 'Vivaldi';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/Brave/.test(ua)) return 'Brave';
  if (/Chrome\/\d/.test(ua)) return 'Chrome';
  if (/Chromium\/\d/.test(ua)) return 'Chromium';
  return 'Browser';
}

/**
 * Derives a compact, filesystem-safe profile label. Returns the signed-in
 * account email (if the browser exposes it via identity.getProfileUserInfo,
 * no token/OAuth popup required) — otherwise a sanitized hostname.
 */
async function detectProfileLabel() {
  try {
    const info = await chrome.identity.getProfileUserInfo();
    const email = (info && info.email) || '';
    if (/^[^@\s]+@[^@\s]+$/.test(email)) {
      // Use the local part, e.g. "john.doe" — safe for filenames.
      return email.split('@')[0].replace(/[^\w.-]+/g, '_') || 'No_Profil';
    }
  } catch {
    /* identity unavailable — fall through */
  }
  return 'No_Profil';
}

/** YYYY-MM-DD (UTC, local date is fine for backups) */
function dateStamp(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/* --------------------------------------------------------------------------
 * TAB NAVIGATION
 * ------------------------------------------------------------------------ */
function activateTab(tabName) {
  closeDrawers();
  // Update button active state.
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  // Toggle panels.
  dom.panelSearch.hidden = tabName !== 'search';
  dom.panelExport.hidden = tabName !== 'export';
  dom.panelImport.hidden = tabName !== 'import';
  dom.panelSync.hidden = tabName !== 'sync';
  dom.panelConfig.hidden = tabName !== 'config';

  // Load per-panel data when switching tabs.
  if (tabName === 'search' || tabName === 'export') {
    loadExtensions();
  } else if (tabName === 'sync') {
    loadSettingsView();
  } else if (tabName === 'config') {
    loadConfigView();
  }
}

dom.tabBar.addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (btn) activateTab(btn.dataset.tab);
});

/* --------------------------------------------------------------------------
 * EXPORT — load & render installed extensions
 * ------------------------------------------------------------------------ */

/**
 * Reads the current sync payload from the background worker (which already
 * persists it to chrome.storage.sync). Falls back to storage if the worker
 * is unresponsive.
 */
async function loadExtensions() {
  setSyncStatus('pending');
  dom.exportGridLoading.classList.remove('is-hidden');
  dom.exportGrid.innerHTML = '';
  try {
    // The popup has the management permission, so enumerate live extensions
    // DIRECTLY. Never trust a possibly-empty persisted payload — the payload
    // is only a cache for cross-device sync, not the source of truth.
    const all = await chrome.management.getAll();
    const selfId = chrome.runtime.id;

    state.extensions = all
      .filter((ext) => ext.id !== selfId && ext.type === 'extension')
      .map((ext) => ({
        name: ext.name,
        id: ext.id,
        version: ext.version,
        enabled: ext.enabled,
        mayDisable: ext.mayDisable,
        installType: ext.installType || 'unknown',
        webStoreUrl: `https://chromewebstore.google.com/detail/-/${ext.id}`,
        author: null,      // filled in from Chrome Web Store below
        rating: null,
        numRatings: null,
        users: null
      }));

    // Enrich with Web Store metadata (publisher/rating/users) when available.
    await enrichWithStoreMeta();

    setSyncStatus('synced');
    renderExportGrid();

    // Opportunistically refresh the background payload so cloud sync is up
    // to date; failures here must not break the grid we already rendered.
    try {
      sendToBackground({ type: 'REFRESH_PAYLOAD' });
    } catch {
      /* background refresh is best-effort */
    }
  } catch (error) {
    setSyncStatus('error');
    // Fall back to the synced payload if management enumeration fails.
    // Ask the background worker, which reassembles the chunked payload.
    try {
      const res = await sendToBackground({ type: 'GET_PAYLOAD' });
      if (res?.ok && Array.isArray(res.payload) && res.payload.length > 0) {
        state.extensions = res.payload;
      }
    } catch {
      /* background unreachable */
    }
    renderExportGrid();
  }
}

/**
 * Fetches Chrome Web Store metadata (publisher, rating, users) via the
 * background worker and merges it into the in-memory extension records.
 * Runs after enumeration; failures degrade to null meta fields.
 */
async function enrichWithStoreMeta() {
  try {
    const ids = state.extensions.map((e) => e.id);
    if (ids.length === 0) return;
    const res = await sendToBackground({ type: 'GET_STORE_META', ids });
    if (!res?.ok || !res.metas) return;
    for (const ext of state.extensions) {
      const meta = res.metas[ext.id];
      if (meta) {
        ext.author = meta.author || null;
        ext.rating = meta.rating ?? null;
        ext.numRatings = meta.numRatings ?? null;
        ext.users = meta.users ?? null;
      }
    }
  } catch {
    /* store meta is best-effort */
  }
}

/** Repopulates the publisher dropdown from the current extension set. */
function buildPublisherOptions() {
  const authors = new Set(
    state.extensions.map((e) => e.author).filter(Boolean)
  );
  const current = state.publisher;
  const sorted = [...authors].sort((a, b) => a.localeCompare(b));
  dom.publisherFilter.innerHTML =
    '<option value="">All publishers</option>' +
    sorted.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
  dom.publisherFilter.value = authors.has(current) ? current : '';
  if (dom.publisherFilter.value !== current) state.publisher = dom.publisherFilter.value;
}

/** Re-renders the Export grid honoring the current search + filters. */
function renderExportGrid() {
  dom.exportGridLoading.classList.add('is-hidden');
  const filter = state.filter.trim().toLowerCase();
  const pub = state.publisher;

  let visible = state.extensions.filter((ext) =>
    (!filter || ext.name.toLowerCase().includes(filter) || ext.id.includes(filter)) &&
    (!pub || ext.author === pub)
  );

  // Optional rating sort: best-rated first.
  if (state.sort === 'rated') {
    visible = [...visible].sort((a, b) => {
      const ra = a.rating ?? -1, rb = b.rating ?? -1;
      return rb - ra;
    });
  }

  dom.extensionCount.textContent = `${state.extensions.length} extension${state.extensions.length === 1 ? '' : 's'}`;

  // Enabled / disabled summary.
  const enabledCount = state.extensions.filter((e) => e.enabled).length;
  dom.stateSummary.textContent =
    `${enabledCount} active · ${state.extensions.length - enabledCount} off`;

  if (state.extensions.length === 0) {
    dom.exportGrid.innerHTML = renderEmptyState(
      'No extensions found',
      'ExtensionSync could not enumerate your installed extensions.',
      'refresh'
    );
    dom.selectAllBtn.textContent = 'Select all';
    dom.selectAllBtn.dataset.state = 'none';
    updateSelectionBar();
    return;
  }

  if (visible.length === 0) {
    const filtered = Boolean(state.filter.trim()) || Boolean(state.publisher) || Boolean(state.sort);
    dom.exportGrid.innerHTML = renderEmptyState(
      filtered ? 'No matches for current filters' : 'No extensions to show',
      'Try a different name, extension ID, or clear the filters.',
      'clear'
    );
    dom.selectAllBtn.textContent = 'Select all';
    dom.selectAllBtn.dataset.state = 'none';
    updateSelectionBar();
    return;
  }

  dom.exportGrid.innerHTML = visible
    .map((ext) => renderExtensionCard(ext))
    .join('');

  // Keep the publisher dropdown in sync with what we actually have.
  buildPublisherOptions();

  // Toggle the reset control when any filter is active.
  const filtering = Boolean(state.filter.trim()) || Boolean(state.publisher) || Boolean(state.sort);
  dom.filterResetBtn.classList.toggle('is-hidden', !filtering);

  // Determine select-all state.
  updateSelectAllState(visible);
  updateSelectionBar();
}

/** Syncs the select-all button label to the given (already-filtered) list. */
function updateSelectAllState(visible) {
  const allVisibleSelected = visible.length > 0 && visible.every((ext) => state.selected.has(ext.id));
  dom.selectAllBtn.textContent = allVisibleSelected ? 'Deselect all' : 'Select all';
  dom.selectAllBtn.dataset.state = allVisibleSelected ? 'all' : (state.selected.size > 0 ? 'some' : 'none');
}

/** Toggles the sticky selection action bar based on the current selection. */
function updateSelectionBar() {
  const count = state.selected.size;
  const anySelected = count > 0;
  dom.selectionBar.classList.toggle('is-hidden', !anySelected);
  dom.selectionBar.classList.toggle('has-selection', anySelected);
  dom.selectionCount.textContent = `${count} selected`;
}

function renderEmptyState(title, hint, action) {
  const actionHtml = action === 'clear'
    ? '<button id="empty-clear-btn" class="btn-outline btn-sm" type="button">Clear search</button>'
    : action === 'refresh'
      ? '<button id="empty-refresh-btn" class="btn-outline btn-sm" type="button">Try again</button>'
      : '';
  return `
    <div class="empty-state">
      <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
      <p>${escapeHtml(title)}</p>
      <p class="empty-hint">${escapeHtml(hint)}</p>
      ${actionHtml}
    </div>`;
}

/**
 * Renders a single extension card with a selection checkbox. Selection drives
 * the bulk "Export Selected" action as well as the individual enable/disable
 * toggle.
 */
/** Formats a user count compactly, e.g. 1_800_000 -> "1.8M". */
function formatUsers(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'K';
  return String(n);
}

/** Formats an epoch timestamp as a compact "Updated" label. */
function formatUpdated(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/**
 * Derives visual badges from Web Store data. Verified comes from the store
 * badge; Popular/New/Featured are transparent heuristics based on the same
 * public signals (users, last update, rating), never invented data.
 */
function getExtensionBadges(item) {
  const badges = [];
  const updatedMs = item.updatedMs ?? state.storeUpdatedMs[item.id] ?? null;
  if (item.verified) {
    badges.push({ kind: 'verified', label: '✓ Verified', title: 'Publisher verified by Google' });
  }
  if (typeof item.users === 'number' && item.users >= 1000000) {
    badges.push({ kind: 'popular', label: 'Popular', title: 'Over 1M users' });
  }
  if (typeof updatedMs === 'number' && Date.now() - updatedMs < 90 * 24 * 3600 * 1000) {
    badges.push({ kind: 'new', label: 'Recent', title: 'Updated in the last 90 days' });
  }
  if (item.verified && typeof item.rating === 'number' && item.rating >= 4.5 &&
      typeof item.numRatings === 'number' && item.numRatings >= 1000) {
    badges.push({ kind: 'featured', label: 'Top rated', title: 'Verified publisher, 4.5★+ with 1,000+ ratings' });
  }
  return badges;
}

/** Renders the badge row used by the richer preview panel. */
function renderBadges(item) {
  const badges = getExtensionBadges(item);
  if (!badges.length) return '';
  return `<div class="badge-row">${badges.map((b) =>
    `<span class="ux-badge ux-badge--${b.kind}" title="${escapeHtml(b.title)}">${escapeHtml(b.label)}</span>`
  ).join('')}</div>`;
}

/**
 * Card badges stay limited to store status. Pricing, developer and other
 * detailed signals belong to the Preview panel only.
 */
function getCardBadges(item) {
  const badges = [];
  if (item.verified) {
    badges.push({ kind: 'verified', label: '✓ Verified', title: 'Publisher verified by Google' });
  }

  const updatedMs = item.updatedMs ?? state.storeUpdatedMs[item.id] ?? null;
  if (typeof updatedMs === 'number' && Date.now() - updatedMs < 90 * 24 * 3600 * 1000) {
    badges.push({ kind: 'new', label: 'Recent', title: 'Updated in the last 90 days' });
  }
  return badges;
}

/** Renders the fixed card badge row. */
function renderCardBadges(item) {
  return getCardBadges(item).map((b) =>
    `<span class="ux-badge ux-badge--${b.kind}" title="${escapeHtml(b.title)}">${escapeHtml(b.label)}</span>`
  ).join('');
}

/** Renders only rating and users — the two fastest comparison metrics. */
function renderCardMetrics(item) {
  const rating = typeof item.rating === 'number'
    ? `⭐ ${item.rating.toFixed(1)}${typeof item.numRatings === 'number' ? ` (${formatUsers(item.numRatings)})` : ''}`
    : '⭐ —';
  const users = typeof item.users === 'number'
    ? `👥 ${formatUsers(item.users)} Users`
    : '👥 —';
  return [
    `<span>${escapeHtml(rating)}</span>`,
    '<span class="metric-sep" aria-hidden="true">•</span>',
    `<span>${escapeHtml(users)}</span>`
  ].join('');
}

/** Renders the Web Store meta line (publisher · rating · users), if any. */
function renderStoreMetaLine(ext) {
  const parts = [];
  if (ext.author) parts.push(`<span class="meta-pub">${escapeHtml(ext.author)}</span>`);
  if (typeof ext.rating === 'number') {
    parts.push(`<span class="rating">★ ${ext.rating.toFixed(1)}${ext.numRatings ? ` (${formatUsers(ext.numRatings)})` : ''}</span>`);
  }
  if (typeof ext.users === 'number' && Number.isFinite(ext.users)) {
    parts.push(`<span class="meta-users">${escapeHtml(formatUsers(ext.users))} users</span>`);
  }
  if (parts.length === 0) return '';
  return `<div class="ext-store" title="${escapeHtml(ext.author || 'Web Store data')}">${parts.join(' · ')}</div>`;
}

/**
 * Lazily loads the detail-page payload for one id (screenshots, permissions,
 * exact updated date). Uses the existing cached GET_STORE_META message so the
 * service-worker message contract stays unchanged.
 */
async function ensureStoreDetail(id) {
  if (!id || state.storeDetails[id] || state.detailPending.has(id)) return;
  state.detailPending.add(id);
  try {
    const res = await sendToBackground({ type: 'GET_STORE_META', ids: [id] });
    const meta = res?.ok ? res.metas?.[id] : null;
    state.storeDetails[id] = meta || { empty: true };
    if (meta) {
      const item = state.storeResults.find((r) => r.id === id);
      if (item) Object.assign(item, meta);
      if (typeof meta.updatedMs === 'number') state.storeUpdatedMs[id] = meta.updatedMs;
    }
    renderInsights();
    updateCardDetail(id);
  } catch {
    state.storeDetails[id] = { empty: true };
  } finally {
    state.detailPending.delete(id);
  }
}

/** Updates a single card in place after its detail payload arrives. */
function updateCardDetail(id) {
  const card = dom.storeResults.querySelector(`.store-card[data-id="${CSS.escape(id)}"]`);
  const item = state.storeResults.find((r) => r.id === id);
  if (!card || !item) return;
  const badges = card.querySelector('.store-card-badges');
  const metrics = card.querySelector('.store-card-metrics');
  if (badges) badges.innerHTML = renderCardBadges(item);
  if (metrics) metrics.innerHTML = renderCardMetrics(item);
}

function renderExtensionCard(ext) {
  const isSelected = state.selected.has(ext.id);
  const initials = (ext.name || '?').slice(0, 2).toUpperCase();

  return `
    <article class="ext-card ${isSelected ? 'is-selected' : ''}" data-id="${escapeHtml(ext.id)}">
      <label class="sel-check" title="Select ${escapeHtml(ext.name)}">
        <input
          type="checkbox"
          data-action="select-exp"
          data-id="${escapeHtml(ext.id)}"
          ${isSelected ? 'checked' : ''}
        >
        <span class="sel-check-box"></span>
      </label>
      <div class="ext-icon">${escapeHtml(initials)}</div>
      <div class="ext-info">
        <div class="ext-name" title="${escapeHtml(ext.name)}">${escapeHtml(ext.name)}</div>
        <div class="ext-sub" title="${escapeHtml(ext.id)}">v${escapeHtml(ext.version)} · ${escapeHtml(shortId(ext.id))}</div>
        ${renderStoreMetaLine(ext)}
      </div>
      <span class="ext-status ${ext.enabled ? 'is-enabled' : 'is-disabled'}">
        ${ext.enabled ? 'ON' : 'OFF'}
      </span>
      <label class="toggle" title="${ext.enabled ? 'Disable extension' : 'Enable extension'}">
        <input
          type="checkbox"
          data-action="toggle-exp"
          data-id="${escapeHtml(ext.id)}"
          ${ext.enabled ? 'checked' : ''}
          ${ext.mayDisable === false ? 'disabled' : ''}
        >
        <span class="toggle-track"><span class="toggle-thumb"></span></span>
      </label>
    </article>`;
}

/** Search filter input. */
dom.searchInput.addEventListener('input', (e) => {
  state.filter = e.target.value;
  dom.searchClearBtn.classList.toggle('is-hidden', !state.filter);
  renderExportGrid();
});

/** Clear the search filter. */
function clearSearch() {
  state.filter = '';
  dom.searchInput.value = '';
  dom.searchClearBtn.classList.add('is-hidden');
  renderExportGrid();
}
dom.searchClearBtn.addEventListener('click', clearSearch);

/** Publisher dropdown filter. */
dom.publisherFilter.addEventListener('change', (e) => {
  state.publisher = e.target.value;
  renderExportGrid();
});

/** Rating sort dropdown. */
dom.ratingSort.addEventListener('change', (e) => {
  state.sort = e.target.value;
  renderExportGrid();
});

/** Reset search + all filters to defaults. */
function resetFilters() {
  state.filter = '';
  state.publisher = '';
  state.sort = '';
  dom.searchInput.value = '';
  dom.searchClearBtn.classList.add('is-hidden');
  dom.publisherFilter.value = '';
  dom.ratingSort.value = '';
  renderExportGrid();
}
dom.filterResetBtn.addEventListener('click', resetFilters);

/** Per-card selection/toggle from any grid (Search or Export). */
function handleGridChange(e) {
  const selectInput = e.target.closest('input[data-action="select-exp"]');
  if (selectInput) {
    if (selectInput.checked) {
      state.selected.add(selectInput.dataset.id);
    } else {
      state.selected.delete(selectInput.dataset.id);
    }
    renderExportGrid();
    return;
  }

  const toggleInput = e.target.closest('input[data-action="toggle-exp"]');
  if (!toggleInput) return;

  const ext = state.extensions.find((x) => x.id === toggleInput.dataset.id);
  if (!ext) return;

  // chrome.management.setEnabled requires a user gesture; the change event
  // qualifies. May show a native confirmation dialog for disabledExtension.
  chrome.management.setEnabled(ext.id, toggleInput.checked).catch((err) => {
    toggleInput.checked = !toggleInput.checked; // rollback toggle on failure
    showCallout(`Could not ${toggleInput.checked ? 'enable' : 'disable'} ${ext.name}`, 'error');
  });
}

dom.exportGrid.addEventListener('change', handleGridChange);

/** Actions rendered inside the empty-state (clear search / try again). */
function handleGridClick(e) {
  if (e.target.closest('#empty-clear-btn')) resetFilters();
  if (e.target.closest('#empty-refresh-btn')) loadExtensions();
}

dom.exportGrid.addEventListener('click', handleGridClick);

/** "Select all / Deselect" for bulk export. */
dom.selectAllBtn.addEventListener('click', () => {
  const filter = state.filter.trim().toLowerCase();
  const visible = state.extensions.filter((ext) =>
    !filter || ext.name.toLowerCase().includes(filter) || ext.id.includes(filter)
  );

  const allSelected = visible.length > 0 && visible.every((ext) => state.selected.has(ext.id));

  if (allSelected) {
    visible.forEach((ext) => state.selected.delete(ext.id));
  } else {
    visible.forEach((ext) => state.selected.add(ext.id));
  }
  renderExportGrid();
});

/** Clear the current selection. */
dom.clearSelectionBtn.addEventListener('click', () => {
  state.selected.clear();
  renderExportGrid();
});

/* --------------------------------------------------------------------------
 * EXPORT — serialize & download backup
 * ------------------------------------------------------------------------ */

/**
 * Enriches a native ExtensionInfo object into a clean, human-readable backup
 * record. Sorted and structured so the resulting JSON file is both easy to
 * read and machine-parsable.
 */
function toBackupRecord(ext) {
  // Pick the largest icon for a nicer document.
  const bestIcon = (ext.icons || []).reduce((acc, icon) =>
    !acc || icon.size > acc.size ? icon : acc, null);

  return {
    // --- identification ---
    name: ext.name || 'Untitled',
    id: ext.id,
    version: ext.version,
    versionName: ext.versionName || null,
    description: ext.description || '',
    shortName: ext.shortName || null,

    // --- state ---
    enabled: ext.enabled,
    disabledReason: ext.disabledReason || null,
    mayDisable: ext.mayDisable,
    mayEnable: ext.mayEnable,
    installType: ext.installType || 'unknown',
    type: ext.type || 'extension',

    // --- where it lives / links ---
    webStoreUrl: `https://chromewebstore.google.com/detail/-/${ext.id}`,
    optionsUrl: ext.optionsUrl || null,
    homepageUrl: ext.homepageUrl || null,
    updateUrl: ext.updateUrl || null,

    // --- capabilities ---
    permissions: (ext.permissions || []).sort(),
    hostPermissions: (ext.hostPermissions || []).sort(),

    // --- presentation ---
    iconUrl: (bestIcon && bestIcon.url) || null,
    iconSize: (bestIcon && bestIcon.size) || null
  };
}

/**
 * Builds the backup JSON blob and saves it via the downloads API.
 *
 * The file is named `yyyy-mm-dd_Extensions_{browser}_{profile}.json` and is
 * pretty-printed (2-space indent) so it reads cleanly by hand while remaining
 * fully machine-parseable. A rich metadata header describes the source browser,
 * profile, and export time.
 *
 * Note: the download is triggered with a standard <a download> + blob URL
 * click inside the button's user gesture. The chrome.downloads.download API
 * has a long-standing Chromium bug that ignores `filename` for data:/blob:
 * URLs, which would save the file under the browser default (e.g.
 * "téléchargement"); the anchor download attribute reliably names the file.
 */
async function exportAll(appliedIds) {
  const isSubset = Array.isArray(appliedIds) && appliedIds.length > 0;
  const ids = isSubset ? new Set(appliedIds) : null;
  const btn = isSubset ? dom.exportSelectedBtn : dom.exportAllBtn;
  btn.disabled = true;
  setSyncStatus('pending');
  try {
    // Enumerate ALL extensions for an authoritative export (or filter to the
    // user's selection below).
    const all = await chrome.management.getAll();
    const selfId = chrome.runtime.id;

    const records = all
      .filter((ext) =>
        ext.id !== selfId &&
        ext.type === 'extension' &&
        (!ids || ids.has(ext.id)))
      .map(toBackupRecord)
      .sort((a, b) => a.name.localeCompare(b.name));

    const enabledCount = records.filter((r) => r.enabled).length;

    const browser = await detectBrowser();
    const profile = await detectProfileLabel();
    const now = new Date();

    // Comprehensive, self-describing document.
    const document_ = {
      schema: {
        name: 'ExtensionSync Backup',
        version: 1,
        description: 'A portable snapshot of installed browser extensions.'
      },
      metadata: {
        exportedAt: now.toISOString(),
        exportedAtLocal: now.toString(),
        browser,
        profile,
        extensionCount: records.length,
        enabledCount,
        disabledCount: records.length - enabledCount
      },
      extensions: records
    };

    // Pretty-print with 2-space indentation for readability.
    const json = JSON.stringify(document_, null, 2);

    // yyyy-mm-dd_Extensions_{browser}_{profile}.json — all path-safe.
    const filename = `${dateStamp(now)}_Extensions_${browser}_${profile}.json`;

    // Trigger the download via a standard <a download> + blob URL click.
    // The chrome.downloads.download API has a long-standing Chromium bug that
    // ignores the `filename` option for data:/blob: URLs (saving as the browser
    // default like "téléchargement"). An anchor download attribute, clicked
    // within this button's user gesture, reliably names the file.
    const blob = new Blob([json], { type: 'application/json' });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);

    showCallout(`Exported ${records.length} extension${records.length === 1 ? '' : 's'}`);
  } catch (error) {
    setSyncStatus('error');
    showCallout('Export failed. See console for details.', 'error');
    console.error('[ExtensionSync] export failed:', error);
  } finally {
    btn.disabled = false;
    setSyncStatus('synced');
  }
}

dom.exportAllBtn.addEventListener('click', () => exportAll());

/** Export only the currently selected extensions. */
dom.exportSelectedBtn.addEventListener('click', () => {
  exportAll([...state.selected]);
});

/* --------------------------------------------------------------------------
 * IMPORT — backup file upload & interactive wizard
 * ------------------------------------------------------------------------ */

/** Handles both drag-drop and the hidden file input. */
function handleImportFile(file) {
  if (!file) return;
  if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
    showCallout('Please select a JSON backup file', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(reader.result);
      const extensions = Array.isArray(parsed?.extensions) ? parsed.extensions : [];

      // Validate each record minimally.
      const valid = extensions.filter(
        (ext) => ext && typeof ext === 'object' && typeof ext.id === 'string'
      );

      if (valid.length === 0) {
        showCallout('No valid extension records found in file', 'error');
        return;
      }

      renderImportDashboard(valid);
    } catch (err) {
      showCallout('Invalid JSON backup file', 'error');
      console.error('[ExtensionSync] import parse error:', err);
    }
  };
  reader.readAsText(file);
}

/* Dropzone click → open file picker. */
dom.dropzone.addEventListener('click', () => dom.importFile.click());

/* Keyboard accessibility: Enter or Space opens the picker. */
dom.dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    dom.importFile.click();
  }
});

/* Drag & drop support. */
['dragenter', 'dragover'].forEach((evt) => {
  dom.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dom.dropzone.classList.add('is-dragover');
  });
});
['dragleave', 'drop'].forEach((evt) => {
  dom.dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dom.dropzone.classList.remove('is-dragover');
  });
});
dom.dropzone.addEventListener('drop', (e) => {
  const file = e.dataTransfer?.files?.[0];
  handleImportFile(file);
});

dom.importFile.addEventListener('change', (e) => {
  handleImportFile(e.target.files?.[0]);
  e.target.value = ''; // reset so re-selecting the same file re-triggers
});

/**
 * Renders the import dashboard (checklist of extensions to install).
 * Requires the "tabs" permission to detect already-installed extensions —
 * we instead check against the current payload and mark matches as
 * "Already installed".
 */
async function renderImportDashboard(extensions) {
  dom.dropzone.classList.add('is-hidden');
  dom.importDashboard.classList.remove('is-hidden');

  let installed = [];
  try {
    // Ask the background worker for the current (reassembled) payload so we
    // can mark extensions that are already installed on this browser.
    const res = await sendToBackground({ type: 'GET_PAYLOAD' });
    if (res?.ok && Array.isArray(res.payload)) {
      installed = res.payload;
    }
  } catch {
    // Background unreachable; degrade to showing every item as needing install.
    installed = [];
  }

  const installedIds = new Set(installed.map((e) => e.id));
  state.importData = extensions;

  dom.importSummary.textContent =
    `${extensions.length} extension${extensions.length === 1 ? '' : 's'} parsed from backup`;

  dom.importList.innerHTML = extensions
    .map((ext, idx) => {
      const already = installedIds.has(ext.id);
      const initials = (ext.name || '?').slice(0, 2).toUpperCase();
      return `
        <label class="import-item is-selected" data-index="${idx}">
          <span class="checkbox">
            <input type="checkbox" data-import-index="${idx}" ${already ? 'disabled' : ''} ${already ? '' : 'checked'}>
            <span class="checkbox-box"></span>
          </span>
          <span class="ext-icon">${escapeHtml(initials)}</span>
          <span class="ext-info">
            <span class="ext-name">${escapeHtml(ext.name || 'Unknown')}</span>
            <span class="ext-sub">v${escapeHtml(ext.version || '?')} · ${escapeHtml(shortId(ext.id))}</span>
          </span>
          ${already ? '<span class="already-installed">Installed</span>' : ''}
        </label>`;
    })
    .join('');

  syncImportSelectionUI();
}

function syncImportSelectionUI() {
  const checkboxes = dom.importList.querySelectorAll('input[data-import-index]');
  let count = 0;
  checkboxes.forEach((cb) => {
    if (cb.checked) count++;
    cb.closest('.import-item').classList.toggle('is-selected', cb.checked && !cb.disabled);
  });
  dom.initializeSyncBtn.disabled = count === 0;
  dom.initializeSyncBtn.textContent = count > 0
    ? `Initialize Sync Launch (${count})`
    : 'No extensions selected';
}

dom.importList.addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-import-index]');
  if (cb) syncImportSelectionUI();
});

dom.clearImportBtn.addEventListener('click', () => {
  dom.importDashboard.classList.add('is-hidden');
  dom.dropzone.classList.remove('is-hidden');
  dom.importList.innerHTML = '';
  state.importData = [];
});

/* --------------------------------------------------------------------------
 * IMPORT — "Initialize Sync Launch" sequential tab opener
 *
 * MV3 forbids silent background installation, so we open the Chrome Web
 * Store pages in new tabs for each checked extension. Sequential creation
 * with a small delay prevents the browser from throttling burst tab opens.
 * ------------------------------------------------------------------------ */

/**
 * Opens the Chrome Web Store install pages for each URL, one at a time, with a
 * small delay to avoid the browser's rapid-open throttle. Shows progress via
 * the provided progress elements.
 *
 * @param {string[]} urls - store page URLs to open
 * @param {object} refs - { progress, progressText, button } DOM references
 * @returns {Promise<number>} number of tabs successfully opened
 */
async function openWebStorePages(urls, refs) {
  const { progress, progressText, button } = refs;
  const total = urls.length;
  if (progress) progress.classList.remove('is-hidden');
  if (button) button.disabled = true;
  setSyncStatus('pending');

  let opened = 0;
  for (let i = 0; i < urls.length; i++) {
    if (progressText) {
      progressText.textContent = `Opening store page… (${i + 1}/${total})`;
    }
    try {
      await chrome.tabs.create({ url: urls[i] });
      opened++;
    } catch (err) {
      console.error('[ExtensionSync] failed to open tab:', err);
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  if (progress) progress.classList.add('is-hidden');
  if (button) button.disabled = false;
  setSyncStatus('synced');
  return opened;
}

async function initializeSyncLaunch() {
  const checkboxes = [...dom.importList.querySelectorAll('input[data-import-index]:checked')];
  if (checkboxes.length === 0) return;

  const urls = [];
  for (const cb of checkboxes) {
    const index = Number(cb.dataset.importIndex);
    const ext = state.importData?.[index];
    if (!ext) continue;
    // Prefer a canonical web store URL if present in the backup; otherwise
    // derive from the ID.
    const url = (ext.webStoreUrl && /^https:\/\//i.test(ext.webStoreUrl))
      ? ext.webStoreUrl
      : `https://chromewebstore.google.com/detail/-/${ext.id}`;
    urls.push(url);
  }
  if (urls.length === 0) return;

  const opened = await openWebStorePages(urls, {
    progress: dom.launchProgress,
    progressText: dom.launchProgressText,
    button: dom.initializeSyncBtn
  });
  showCallout(`Opened ${opened} web store page${opened === 1 ? '' : 's'}`);
}

dom.initializeSyncBtn.addEventListener('click', initializeSyncLaunch);

/* --------------------------------------------------------------------------
 * SYNC & CONFIGURATION
 * ------------------------------------------------------------------------ */

async function loadSettingsView() {
  // Last sync timestamp.
  const { extensionsync_last_sync_at: lastSyncAt = null } =
    await chrome.storage.local.get('extensionsync_last_sync_at');
  dom.lastSyncTime.textContent = formatTime(lastSyncAt);
}

/** Loads Configuration panel values (custom endpoint + store proxy). */
async function loadConfigView() {
  // Custom endpoint URL.
  const res = await sendToBackground({ type: 'GET_CUSTOM_ENDPOINT' });
  if (res?.ok) {
    dom.endpointInput.value = res.endpoint || '';
  }

  // Web Store CORS proxy URL (empty = automatic public relay).
  const sres = await sendToBackground({ type: 'GET_STORE_PROXY' });
  if (sres?.ok) {
    dom.storeProxyInput.value = sres.isDefault ? '' : (sres.proxy || '');
    dom.storeProxyStatus.textContent = sres.isDefault
      ? 'Automatic proxy active — no setup needed on a new PC.'
      : 'Custom proxy active.';
    dom.storeProxyStatus.className = 'endpoint-status is-success';
  }
}

/** "Force Sync" → re-scan and serialize installed extensions. */
dom.forceSyncBtn.addEventListener('click', async () => {
  dom.forceSyncBtn.disabled = true;
  setSyncStatus('pending');
  try {
    const res = await sendToBackground({ type: 'REFRESH_PAYLOAD' });
    setSyncStatus('synced');
    dom.lastSyncTime.textContent = formatTime(Date.now());
    if (res?.ok) {
      const { extensionsync_last_sync_at: ts } =
        await chrome.storage.local.get('extensionsync_last_sync_at');
      dom.lastSyncTime.textContent = formatTime(ts);
    } else {
      setSyncStatus('error');
    }
  } finally {
    dom.forceSyncBtn.disabled = false;
  }
});

/** Save the custom endpoint URL (validated to be HTTPS). */
async function saveEndpoint() {
  const url = dom.endpointInput.value.trim();

  if (url && !/^https:\/\//i.test(url)) {
    dom.endpointStatus.textContent = 'Endpoint must be an HTTPS URL.';
    dom.endpointStatus.className = 'endpoint-status is-error';
    return;
  }

  const res = await sendToBackground({ type: 'SET_CUSTOM_ENDPOINT', url });
  if (res?.ok) {
    dom.endpointStatus.textContent = url
      ? 'Endpoint saved. Payloads will be POSTed on refresh.'
      : 'Endpoint cleared. Custom sync disabled.';
    dom.endpointStatus.className = 'endpoint-status is-success';
  } else {
    dom.endpointStatus.textContent = 'Failed to save endpoint.';
    dom.endpointStatus.className = 'endpoint-status is-error';
  }
}

dom.saveEndpointBtn.addEventListener('click', saveEndpoint);
dom.endpointInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveEndpoint();
});

/**
 * A store proxy must be HTTPS — except localhost/127.0.0.1, which are allowed
 * over plain HTTP (e.g. `node tools/cors-proxy-node.js` during local testing).
 */
function isValidProxyUrl(url) {
  if (/^https:\/\//i.test(url)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(url)) return true;
  return false;
}

/** Save the Web Store metadata proxy URL. HTTPS required except for localhost. */
async function saveStoreProxy() {
  const url = dom.storeProxyInput.value.trim();

  if (url && !isValidProxyUrl(url)) {
    dom.storeProxyStatus.textContent =
      'Proxy must be an HTTPS URL (http://localhost is allowed for local testing).';
    dom.storeProxyStatus.className = 'endpoint-status is-error';
    return;
  }

  const isAuto = !url || url.replace(/\/+$/, '').toLowerCase() === DEFAULT_STORE_PROXY;
  const res = await sendToBackground({ type: 'SET_STORE_PROXY', url: isAuto ? '' : url });
  if (res?.ok) {
    dom.storeProxyStatus.textContent = isAuto
      ? 'Automatic proxy restored. Works on any new PC without setup.'
      : 'Custom proxy saved. Reload extensions to fetch publisher & ratings.';
    dom.storeProxyStatus.className = 'endpoint-status is-success';
    loadExtensions();
  } else {
    dom.storeProxyStatus.textContent = 'Failed to save proxy.';
    dom.storeProxyStatus.className = 'endpoint-status is-error';
  }
}

dom.saveStoreProxyBtn.addEventListener('click', saveStoreProxy);
dom.storeProxyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveStoreProxy();
});

/* --------------------------------------------------------------------------
 * CHROME WEB STORE ONLINE SEARCH
 * ------------------------------------------------------------------------ */

/** Runs an online store search for the given query and renders the results. */
/** Shows shimmer placeholder cards while a store query is in flight. */
function renderStoreSkeletons(count = 6) {
  dom.storeResults.innerHTML = Array.from({ length: count }, () => `
    <div class="store-card-skeleton" aria-hidden="true">
      <div class="skeleton-icon"></div>
      <div class="skeleton-lines">
        <div class="skeleton-line w70"></div>
        <div class="skeleton-line w45"></div>
        <div class="skeleton-line w85"></div>
      </div>
    </div>`).join('');
}

async function runStoreSearch(query, options = {}) {
  const q = (query ?? '').trim();
  const keepContext = options.keepContext === true;
  dom.storeResults.innerHTML = '';
  dom.storeSearchStatus.textContent = '';
  dom.storeSearchStatus.classList.remove('is-error');
  state.storeResults = [];
  state.storeUpdatedMs = {};
  state.storeDetails = {};
  state.detailPending.clear();
  state.previewShots = [];

  // An explicit new search resets filters/selection; a restored search must
  // keep them exactly as they were saved (Open in Tab / page reload).
  if (!keepContext) {
    state.storeSelection.clear();
    state.storeMinUsers = 0;
    state.storeVerified = false;
    state.storeCategory = '';
    state.storeMinRating = 0;
    state.storeSort = '';
    state.previewId = null;
    dom.storeFilterUsers.value = '0';
    dom.storeVerified.checked = false;
    dom.storeFilterCategory.value = '';
    dom.storeFilterRating.value = '0';
    dom.storeSort.value = '';
  }
  updateStoreSelectionUI();
  updateHistoryVisibility();

  if (!q) { updateStoreSelectionUI(); return; }

  dom.storeSearchLoading.classList.remove('is-hidden');
  renderStoreSkeletons();
  try {
    const res = await sendToBackground({ type: 'GET_STORE_SEARCH', query: q });
    dom.storeResults.innerHTML = '';
    if (!res || res.ok === false) throw new Error('search failed');
    dom.storeSearchLoading.classList.add('is-hidden');

    if (res.configured === false) {
      dom.storeSearchStatus.textContent =
        'Store search is disabled. Set a Web Store proxy in Settings → Web Store Proxy.';
      dom.storeSearchStatus.classList.add('is-error');
      return;
    }
    if (res.error) {
      dom.storeSearchStatus.textContent =
        `Store search is temporarily unavailable (${res.error}). Try again in a moment.`;
      dom.storeSearchStatus.classList.add('is-error');
      return;
    }
    if (!res.results.length) {
      dom.storeResults.innerHTML =
        '<div class="store-card-empty">No extensions found on the Chrome Web Store.</div>';
      return;
    }
    state.storeResults = res.results;
    renderStoreResults();
    // Restoring a saved context must not keep bumping the same history entry
    // on every reload; only an explicit search counts as a new usage.
    if (options.recordHistory !== false) addSearchHistory(q);
    saveSearchContext();            // survives Open in Tab / reload

    // Bounded background enrichment for the first few cards: last-updated is
    // only on detail pages. Kept small so the public relay is not hammered.
    const firstIds = res.results.slice(0, 4).map((r) => r.id);
    setTimeout(() => {
      if (!state.storeResults.some((r) => r.id === firstIds[0])) return;
      firstIds.forEach((id) => ensureStoreDetail(id));
    }, 900);
  } catch {
    dom.storeResults.innerHTML = '';
    dom.storeSearchLoading.classList.add('is-hidden');
    dom.storeSearchStatus.textContent =
      'Search failed. Check the Web Store proxy in Settings.';
    dom.storeSearchStatus.classList.add('is-error');
  }
}

/** Returns store results filtered + sorted by the active controls. */
function getFilteredStoreResults() {
  const minUsers = Number(state.storeMinUsers) || 0;
  const minRating = Number(state.storeMinRating) || 0;
  const cat = (state.storeCategory || '').trim();
  const onlyVerified = state.storeVerified === true;

  let out = state.storeResults.filter((r) => {
    if (minUsers > 0 && typeof r.users === 'number' && r.users < minUsers) return false;
    if (minRating > 0 && typeof r.rating === 'number' && r.rating < minRating) return false;
    if (cat && String(r.category || '').toLowerCase() !== cat.toLowerCase()) return false;
    if (onlyVerified && !r.verified) return false;
    return true;
  });

  switch (state.storeSort) {
    case 'rating':
      out = [...out].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1));
      break;
    case 'users':
      out = [...out].sort((a, b) => (b.users ?? -1) - (a.users ?? -1));
      break;
    case 'updated':
      out = [...out].sort((a, b) =>
        (state.storeUpdatedMs[b.id] ?? 0) - (state.storeUpdatedMs[a.id] ?? 0));
      break;
    default:
      break;
  }
  return out;
}

/**
 * Refreshes the full-tab insights rail: always-visible stats plus the preview
 * of the last hovered/selected store result. No-op in the compact popup where
 * the rail does not exist.
 */
/** Renders the small distribution charts in the Overview rail. */
function renderOverviewCharts(all) {
  if (!dom.chartRatings) return;

  const rated = all.filter((r) => typeof r.rating === 'number' && Number.isFinite(r.rating));
  const ratedTotal = rated.length;
  const buckets = [
    { label: '5★', min: 4.5 },
    { label: '4★', min: 3.5 },
    { label: '3★', min: 2.5 },
    { label: '2★', min: 1.5 },
    { label: '1★', min: 0 }
  ].map((b) => ({
    label: b.label,
    count: rated.filter((r) => r.rating >= b.min && r.rating < b.min + 1).length
  }));
  dom.chartRatings.innerHTML = buckets.map((b) => {
    const pct = ratedTotal ? Math.round((b.count / ratedTotal) * 100) : 0;
    const label = `${b.label}: ${b.count} of ${ratedTotal} rated extensions (${pct}%)`;
    return `
    <div class="chart-row chart-row-rating" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">
      <span class="chart-name">${b.label}</span>
      <span class="chart-track"><span class="chart-fill" style="width:${pct}%"></span></span>
      <span class="chart-value" title="${b.count} extensions · ${pct}% of rated results">
        <span class="chart-percent">${pct}%</span><span class="chart-count">${b.count}</span>
      </span>
    </div>`;
  }).join('');

  const verified = all.filter((r) => r.verified).length;
  const other = all.length - verified;
  const pct = all.length ? Math.round((verified / all.length) * 100) : 0;
  const verifiedLabel = `${verified}/${all.length} verified (${pct}%)`;
  dom.chartVerified.title = `${verifiedLabel} · ${other} other`;
  dom.chartVerified.innerHTML =
    `<span class="chart-split-verified" style="width:${pct}%"></span><span class="chart-split-other"></span>`;
  dom.chartVerifiedLabels.innerHTML =
    `<span title="${verifiedLabel}">${verifiedLabel}</span>` +
    `<span title="${other} other publishers">· ${other} other</span>`;

  const categories = new Map();
  for (const r of all) {
    const name = r.category || 'Uncategorized';
    categories.set(name, (categories.get(name) || 0) + 1);
  }
  const top = [...categories.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  dom.chartCategories.innerHTML = top.map(([name, count]) => {
    const catPct = all.length ? Math.round((count / all.length) * 100) : 0;
    const label = `${name} — ${count} of ${all.length} results (${catPct}%)`;
    return `
    <div class="chart-row chart-row-category" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">
      <span class="chart-name chart-cat-label" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
      <span class="chart-track"><span class="chart-fill" style="width:${catPct}%"></span></span>
      <span class="chart-value" title="${count} extensions · ${catPct}% of results">
        <span class="chart-percent">${catPct}%</span><span class="chart-count">${count}</span>
      </span>
    </div>`;
  }).join('');
}

/** Renders permissions and the screenshot gallery inside the preview. */
function renderPreviewExtras(item) {
  const detail = state.storeDetails[item.id] || {};
  const permissions = [...new Set([
    ...(item.permissions || []),
    ...(detail.permissions || []),
    ...(item.optionalPermissions || []),
    ...(detail.optionalPermissions || []),
    ...(item.hostPermissions || []),
    ...(detail.hostPermissions || [])
  ])];

  if (permissions.length) {
    dom.previewPermissions.innerHTML = `<strong>Permissions</strong><div class="permission-list">${
      permissions.map((p) => `<span class="permission-chip">${escapeHtml(p)}</span>`).join('')
    }</div>`;
    dom.previewPermissions.classList.remove('is-hidden');
  } else {
    dom.previewPermissions.classList.add('is-hidden');
  }

  const shots = [...new Set([...(item.screenshots || []), ...(detail.screenshots || [])])].slice(0, 8);
  state.previewShots = shots;
  if (shots.length) {
    dom.previewGallery.innerHTML = shots.map((url, i) => `
      <button type="button" class="shot-thumb" data-shot="${i}" aria-label="Open screenshot ${i + 1}">
        <img src="${escapeHtml(`${url}=s275-w275-h175`)}" alt="Screenshot ${i + 1}" loading="lazy">
      </button>`).join('');
    dom.previewGallery.classList.remove('is-hidden');
    dom.previewGalleryHint.classList.add('is-hidden');
  } else {
    dom.previewGallery.classList.add('is-hidden');
    const pending = state.detailPending.has(item.id) && !state.storeDetails[item.id];
    dom.previewGalleryHint.innerHTML = pending
      ? '<strong>Screenshots</strong>Loading store media…'
      : '<strong>Screenshots</strong>No screenshots available for this extension.';
    dom.previewGalleryHint.classList.remove('is-hidden');
    if (!state.storeDetails[item.id]) ensureStoreDetail(item.id);
  }
}

/* --- Developer Insights --- */

/** Merges search-row data with the lazily loaded detail-page payload. */
function mergedDevInfo(item) {
  const detail = state.storeDetails[item.id] || {};
  const merged = { ...detail, ...item };
  for (const [key, value] of Object.entries(detail)) {
    const current = merged[key];
    if (current === null || current === undefined || current === '' ||
        (Array.isArray(current) && current.length === 0)) {
      merged[key] = value;
    }
  }
  return merged;
}

/** One label/value line; absent values get an explicit, honest state. */
function devRow(label, icon, value, options = {}) {
  const present = value !== null && value !== undefined && value !== '' &&
    !(Array.isArray(value) && value.length === 0);
  let content;
  if (!present) {
    content = 'Not provided by developer';
  } else if (options.email) {
    content = `<a href="mailto:${escapeHtml(value)}">${escapeHtml(value)}</a>`;
  } else if (options.url) {
    content = `<a href="${escapeHtml(value)}" target="_blank" rel="noopener">${escapeHtml(options.text || value)}</a>`;
  } else {
    content = escapeHtml(options.text || String(value));
  }
  return `<div class="dev-row">
    <span class="dev-label"><span class="dev-icon" aria-hidden="true">${icon}</span>${label}</span>
    <span class="dev-value${present ? '' : ' is-missing'}">${content}</span>
  </div>`;
}

/** Builds a group only when at least one of its fields is available. */
function devGroup(title, rows) {
  const visible = rows.filter(Boolean);
  if (!visible.length) return '';
  return `<section class="dev-group"><h4>${title}</h4>${visible.join('')}</section>`;
}

/**
 * Transparent trust score: fixed weights over five public signals only.
 * Missing signals score zero and are reported as unknown — nothing is guessed.
 */
function computeTrust(info) {
  const signals = [
    { key: 'Verified', weight: 25, value: info.verified === true },
    { key: 'Professional', weight: 20, value: info.publisherType === 'professional' },
    { key: 'Website', weight: 20, value: !!info.website || !!info.supportWebsite },
    { key: 'Contact email', weight: 20, value: !!(info.contactEmail || info.supportEmail) },
    { key: 'Privacy policy', weight: 15, value: !!info.privacyUrl }
  ];
  const known = [
    info.verified === true || info.verified === false,
    info.publisherType === 'professional' || info.publisherType === 'non-professional',
    info.website !== undefined,
    info.contactEmail !== undefined || info.supportEmail !== undefined,
    info.privacyUrl !== undefined
  ].filter(Boolean).length;
  const score = signals.reduce((sum, s) => sum + (s.value ? s.weight : 0), 0);
  return { signals, known, score };
}

/** Renders the Developer Insights card inside the preview. */
function renderDevInsights(item) {
  if (!dom.devInsights) return;
  const info = mergedDevInfo(item);
  const trust = computeTrust(info);

  const level = trust.known === 0 ? 'none' : trust.score >= 80 ? 'high' : trust.score >= 50 ? 'medium' : 'low';
  dom.devTrustScore.dataset.level = level;
  dom.devTrustScore.textContent = trust.known === 0 ? '—' : `${trust.score} / 100`;
  dom.devTrustScore.title = trust.known === 0
    ? 'Not enough public data to compute a trust score'
    : `Based on ${trust.known} of 5 public signals. Not an official Google score.`;
  dom.devTrustBreakdown.innerHTML =
    trust.signals.map((s) =>
      `<span class="trust-signal${s.value ? ' is-yes' : ''}" title="${s.weight} points">${s.value ? '✓' : '○'} ${escapeHtml(s.key)}</span>`
    ).join('') +
    `<p class="dev-note">${trust.known === 0
      ? 'No trust signals provided by the developer.'
      : `Score from ${trust.known} of 5 public signals — not an official Google rating.`}</p>`;

  const modelLabels = {
    free: 'Free', freemium: 'Freemium', premium: 'Premium', subscription: 'Paid subscription'
  };
  const model = modelLabels[info.businessModel] || 'Unknown';
  const modelClass = modelLabels[info.businessModel]
    ? (info.businessModel === 'subscription' ? 'subscription' : info.businessModel)
    : 'unknown';

  dom.devIdentity.innerHTML = devGroup('Identity', [
    devRow('Developer', '◆', info.developerName),
    devRow('Company', '▣', info.companyName),
    devRow('Publisher type', '◈', info.publisherType === 'professional' ? 'Professional'
      : info.publisherType === 'non-professional' ? 'Non-professional' : null),
    devRow('Verified', '🛡', info.verified === true ? 'Verified publisher'
      : info.verified === false ? 'Not verified' : null),
    devRow('Country', '📍', info.country),
    devRow('Website', '🌐', info.website, { url: true, text: hostLabel(info.website) })
  ]);

  dom.devContact.innerHTML = devGroup('Contact', [
    devRow('Support email', '✉', info.supportEmail, { email: true }),
    devRow('Contact email', '✉', info.contactEmail, { email: true }),
    devRow('Support website', '🌐', info.supportWebsite, { url: true, text: hostLabel(info.supportWebsite) }),
    devRow('Support URL', '🌐', info.supportUrl, { url: true, text: hostLabel(info.supportUrl) }),
    devRow('Privacy policy', '🛡', info.privacyUrl, { url: true, text: hostLabel(info.privacyUrl) })
  ]);

  dom.devBusiness.innerHTML = devGroup('Business model', [
    `<div class="dev-row"><span class="dev-label">Model</span><span class="dev-value"><span class="dev-badge dev-badge--${modelClass}">${escapeHtml(model)}</span></span></div>`
  ]);

  const updated = formatUpdated(info.updatedMs ?? state.storeUpdatedMs[item.id]);
  dom.devStore.innerHTML = devGroup('Store information', [
    devRow('Version', '◇', info.version),
    devRow('Size', '▤', info.sizeLabel || formatBytes(info.sizeBytes)),
    devRow('Last updated', '◷', updated),
    devRow('Languages', '文', info.languagesCount, { text: info.languagesCount ? String(info.languagesCount) : null }),
    devRow('Category', '▦', info.category),
    devRow('Users', '◉', typeof info.users === 'number' ? formatUsers(info.users) : null),
    devRow('Rating', '★', typeof info.rating === 'number'
      ? `${info.rating.toFixed(1)}${typeof info.numRatings === 'number' ? ` (${formatUsers(info.numRatings)} ratings)` : ''}`
      : null)
  ]);
}

/** Human-readable host for long store/developer URLs. */
function hostLabel(url) {
  if (typeof url !== 'string' || !url) return null;
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url.slice(0, 40);
  }
}

/** Formats a byte count without ever inventing one. */
function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Switches the insights rail between Preview (default) and Statistics. */
function activateInsightsTab(which) {
  const showPreview = which !== 'stats';
  if (dom.insightsPanelPreview) dom.insightsPanelPreview.hidden = !showPreview;
  if (dom.insightsPanelStats) dom.insightsPanelStats.hidden = showPreview;
  if (dom.insightsTabPreview) {
    dom.insightsTabPreview.classList.toggle('is-active', showPreview);
    dom.insightsTabPreview.setAttribute('aria-selected', String(showPreview));
  }
  if (dom.insightsTabStats) {
    dom.insightsTabStats.classList.toggle('is-active', !showPreview);
    dom.insightsTabStats.setAttribute('aria-selected', String(!showPreview));
  }
}

/** Opens one responsive drawer and keeps the other one closed. */
function openDrawer(name) {
  document.body.classList.remove('filters-drawer-open', 'insights-drawer-open');
  document.body.classList.add(`${name}-drawer-open`, 'drawer-open');
  if (dom.drawerBackdrop) dom.drawerBackdrop.classList.remove('is-hidden');
  if (dom.toggleFiltersBtn) dom.toggleFiltersBtn.setAttribute('aria-expanded', String(name === 'filters'));
  if (dom.toggleInsightsBtn) dom.toggleInsightsBtn.setAttribute('aria-expanded', String(name === 'insights'));
}

/** Closes every responsive drawer. */
function closeDrawers() {
  document.body.classList.remove('filters-drawer-open', 'insights-drawer-open', 'drawer-open');
  if (dom.drawerBackdrop) dom.drawerBackdrop.classList.add('is-hidden');
  if (dom.toggleFiltersBtn) dom.toggleFiltersBtn.setAttribute('aria-expanded', 'false');
  if (dom.toggleInsightsBtn) dom.toggleInsightsBtn.setAttribute('aria-expanded', 'false');
}

/** Toggles a drawer by name (`filters` or `insights`). */
function toggleDrawer(name) {
  if (document.body.classList.contains(`${name}-drawer-open`)) closeDrawers();
  else openDrawer(name);
}

function renderInsights() {
  if (!dom.insightCount) return;

  const all = state.storeResults || [];
  const visible = getFilteredStoreResults();
  const verified = all.filter((r) => r.verified).length;
  const ratings = all
    .map((r) => r.rating)
    .filter((n) => typeof n === 'number' && Number.isFinite(n));
  const totalUsers = all.reduce(
    (sum, r) => sum + (typeof r.users === 'number' && Number.isFinite(r.users) ? r.users : 0), 0);

  dom.insightCount.textContent = String(all.length);
  dom.insightCountNote.textContent = `${visible.length} shown`;
  dom.insightCountNote.title = `${visible.length} of ${all.length} results shown`;
  dom.insightVerified.textContent = String(verified);
  dom.insightRating.textContent = ratings.length
    ? (ratings.reduce((sum, n) => sum + n, 0) / ratings.length).toFixed(1)
    : '—';
  dom.insightSelected.textContent = String(state.storeSelection.size);
  if (dom.statSelectedCard) {
    dom.statSelectedCard.classList.toggle('is-muted', state.storeSelection.size === 0);
  }
  dom.insightUsers.textContent = formatUsers(totalUsers) || '0';
  renderOverviewCharts(all);

  const item = all.find((r) => r.id === state.previewId);
  if (!item) {
    dom.previewEmpty.classList.remove('is-hidden');
    dom.previewContent.classList.add('is-hidden');
    return;
  }

  dom.previewEmpty.classList.add('is-hidden');
  dom.previewContent.classList.remove('is-hidden');
  const info = mergedDevInfo(item);
  const developer = info.author || info.developerName || info.companyName;
  dom.previewBadges.innerHTML = renderBadges(item);
  dom.previewName.textContent = item.name || 'Unknown extension';
  dom.previewAuthor.textContent = developer ? `by ${developer}` : 'Unknown publisher';
  dom.previewVerified.textContent = item.verified ? '✓ Verified publisher' : 'Unverified publisher';
  dom.previewCategory.textContent = item.category || 'Uncategorized';
  dom.previewMeta.innerHTML = renderStoreMetaLine(item);
  if (dom.previewVersion) dom.previewVersion.textContent = info.version ? `v${info.version}` : '';
  const updated = formatUpdated(info.updatedMs ?? state.storeUpdatedMs[item.id]);
  dom.previewUpdated.textContent = updated ? `Updated ${updated}` : 'Updated —';
  dom.previewUsers.textContent = typeof item.users === 'number'
    ? `${formatUsers(item.users)} users` : 'Users —';
  dom.previewDesc.textContent = item.description || 'No description available.';
  dom.previewId.textContent = item.id;
  if (dom.previewSelectBtn) {
    const selected = state.storeSelection.has(item.id);
    dom.previewSelectBtn.textContent = selected ? 'Deselect' : 'Select';
    dom.previewSelectBtn.setAttribute('aria-pressed', String(selected));
  }
  renderPreviewExtras(item);
  renderDevInsights(item);

  // Use the store icon when present, otherwise show initials.
  const initials = (item.name || '?').slice(0, 2).toUpperCase();
  if (item.icon) {
    dom.previewIcon.style.backgroundImage = `url("${String(item.icon).replace(/["\\]/g, '')}")`;
    dom.previewInitials.textContent = '';
  } else {
    dom.previewIcon.style.backgroundImage = '';
    dom.previewInitials.textContent = initials;
  }
}

/** Rebuilds the category dropdown options from all search results. */
function rebuildStoreCategoryOptions() {
  const opts = new Set();
  for (const r of state.storeResults) {
    if (r.category) opts.add(r.category);
  }
  const current = dom.storeFilterCategory.value;
  dom.storeFilterCategory.innerHTML = '<option value="">All</option>' +
    [...opts].sort((a, b) => a.localeCompare(b)).map((c) =>
      `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  dom.storeFilterCategory.value = opts.has(current) ? current : '';
}

/** Refreshes meta (which now includes last-updated) for the current results. */
async function fetchSearchUpdated() {
  const ids = state.storeResults.map((r) => r.id);
  if (ids.length === 0) return;
  try {
    const res = await sendToBackground({ type: 'GET_STORE_META', ids });
    if (res?.ok && res.metas) {
      for (const [id, meta] of Object.entries(res.metas)) {
        if (typeof meta.updatedMs === 'number') state.storeUpdatedMs[id] = meta.updatedMs;
      }
    }
  } catch {
    /* updated meta is best-effort */
  }
}

/** Renders online store result cards with a selection checkbox. */
function renderStoreResults() {
  rebuildStoreCategoryOptions();
  dom.storeFilterBar.classList.toggle('is-hidden', state.storeResults.length === 0);

  const results = getFilteredStoreResults();
  if (results.length === 0 && state.storeResults.length > 0) {
    dom.storeResults.innerHTML =
      '<div class="store-card-empty">No extensions match the current filters.</div>';
    updateStoreSelectionUI();
    return;
  }
  dom.storeResults.innerHTML = results.map((r) => {
    const desc = r.description ? escapeHtml(r.description) : 'No description available.';
    const isSel = state.storeSelection.has(r.id);
    const icon = r.icon
      ? `<img class="store-card-icon" src="${escapeHtml(r.icon)}" alt="" loading="lazy">`
      : '<div class="store-card-icon"></div>';
    return `
      <article class="store-card${isSel ? ' is-selected' : ''}" data-id="${escapeHtml(r.id)}" tabindex="0">
        <label class="sel-check" title="Select ${escapeHtml(r.name)}">
          <input type="checkbox" data-action="store-select" data-id="${escapeHtml(r.id)}" ${isSel ? 'checked' : ''}>
          <span class="sel-check-box"></span>
        </label>
        <header class="store-card-header">
          ${icon}
          <h3 class="store-card-name" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</h3>
        </header>
        <div class="store-card-badges">${renderCardBadges(r)}</div>
        <div class="store-card-metrics">${renderCardMetrics(r)}</div>
        <p class="store-card-desc">${desc}</p>
        <footer class="store-card-actions">
          <button class="store-preview-btn" type="button" data-action="preview" data-id="${escapeHtml(r.id)}"
                  title="Preview ${escapeHtml(r.name)}">Preview</button>
          <button class="store-open-btn" type="button" data-action="open-store" data-id="${escapeHtml(r.id)}"
                  title="Open Chrome Web Store" aria-label="Open ${escapeHtml(r.name)} in Chrome Web Store">
            <span aria-hidden="true">↗</span> Open Store
          </button>
        </footer>
      </article>`;
  }).join('');
  updateStoreSelectionUI();
}

/** Returns the canonical Chrome Web Store URL for an extension id. */
function storeUrlForId(id) {
  return id ? `https://chromewebstore.google.com/detail/${id}` : '';
}

/** Opens the store page in an explicit new tab. Never called on card click. */
function openStorePage(id) {
  const url = storeUrlForId(id);
  if (!url) return;
  chrome.tabs.create({ url, active: true }).catch((err) => {
    console.error('[ExtensionSync] failed to open store page:', err);
  });
}

/** Copies the store URL without guessing or rewriting the id. */
async function copyStoreUrl(id) {
  const url = storeUrlForId(id);
  if (!url) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const field = document.createElement('textarea');
      field.value = url;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand('copy');
      field.remove();
      if (!copied) throw new Error('copy unavailable');
    }
    showToast('Chrome Web Store URL copied.');
  } catch {
    showToast('Could not copy the store URL.', 'error');
  }
}

/** Selects (or deselects) a store result and keeps the UI in sync. */
function setStoreSelected(id, checked) {
  if (!id) return;
  if (checked) {
    state.storeSelection.add(id);
    state.previewId = id;
    activateInsightsTab('preview');
    // Card clicks are explicit inspection: load the full detail payload even
    // when the search row already contains screenshots and permissions.
    ensureStoreDetail(id);
  } else {
    state.storeSelection.delete(id);
  }
  updateStoreSelectionUI();
  scheduleContextSave();
}

/**
 * Reflects current store selection state onto the cards and the selection
 * toolbar (count, button state, select-all reflect).
 */
function updateStoreSelectionUI() {
  const filtered = getFilteredStoreResults();
  const total = filtered.length;
  const selectedVisible = filtered.filter((r) => state.storeSelection.has(r.id)).length;
  const count = state.storeSelection.size;
  const hasResults = total > 0;

  dom.storeSelectionBar.classList.toggle('is-hidden', !hasResults || count === 0);
  dom.storeInstallHint.classList.toggle('is-hidden', count === 0);
  dom.actionDock.classList.toggle('is-hidden', count === 0);
  dom.dockCount.textContent = `${count} selected`;
  dom.dockCompareBtn.disabled = count < 2;
  if (dom.compareStoreBtn) {
    dom.compareStoreBtn.disabled = count < 2;
    dom.compareStoreBtn.textContent = count >= 2 ? `Compare (${count})` : 'Compare';
  }

  if (hasResults) {
    dom.storeSelectAll.checked = selectedVisible === total && total > 0;
    dom.storeSelectAll.indeterminate = selectedVisible > 0 && selectedVisible < total;
  } else {
    dom.storeSelectAll.checked = false;
    dom.storeSelectAll.indeterminate = false;
  }

  dom.storeSelectionCount.textContent = `${count} selected`;
  dom.installStoreBtn.disabled = count === 0;
  dom.installStoreBtn.textContent = count > 0
    ? `Install Selected (${count})`
    : 'Install Selected';

  dom.storeResults.querySelectorAll('.store-card').forEach((card) => {
    const id = card.dataset.id;
    card.classList.toggle('is-selected', state.storeSelection.has(id));
  });

  renderInsights();
}

dom.storeResults.addEventListener('click', (e) => {
  // Preview is an explicit inspection action; it never navigates.
  const previewBtn = e.target.closest('[data-action="preview"]');
  if (previewBtn) {
    e.preventDefault();
    e.stopPropagation();
    setStoreSelected(previewBtn.dataset.id, true);
    return;
  }

  // Only the dedicated ↗ button navigates to the Chrome Web Store.
  const openBtn = e.target.closest('[data-action="open-store"]');
  if (openBtn) {
    e.preventDefault();
    e.stopPropagation();
    openStorePage(openBtn.dataset.id);
    return;
  }

  // The checkbox label owns its own change event; do not toggle twice.
  if (e.target.closest('.sel-check')) return;

  const card = e.target.closest('.store-card');
  if (!card) return;
  if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
  setStoreSelected(card.dataset.id, true);
});

// Keyboard activation: Enter inspects the card, Space toggles selection.
dom.storeResults.addEventListener('keydown', (e) => {
  const card = e.target.closest('.store-card');
  if (!card || e.target !== card) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    setStoreSelected(card.dataset.id, true);
  } else if (e.key === ' ') {
    e.preventDefault();
    const cb = card.querySelector('input[data-action="store-select"]');
    if (cb) {
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
});

// Hover / keyboard focus update the full-tab preview without opening a tab.
dom.storeResults.addEventListener('mouseover', (e) => {
  const card = e.target.closest('.store-card');
  if (!card || state.previewId === card.dataset.id) return;
  state.previewId = card.dataset.id;
  renderInsights();
});

dom.storeResults.addEventListener('focusin', (e) => {
  const card = e.target.closest('.store-card');
  if (!card || state.previewId === card.dataset.id) return;
  state.previewId = card.dataset.id;
  renderInsights();
});

dom.storeResults.addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-action="store-select"]');
  if (!cb) return;
  setStoreSelected(cb.dataset.id, cb.checked);
});

dom.storeSelectAll.addEventListener('change', () => {
  const filtered = getFilteredStoreResults();
  const selectAll = dom.storeSelectAll.checked;
  if (selectAll) {
    filtered.forEach((r) => state.storeSelection.add(r.id));
    activateInsightsTab('preview');
  } else {
    state.storeResults.forEach((r) => state.storeSelection.delete(r.id));
  }
  renderStoreResults();
  scheduleContextSave();
});

dom.storeFilterUsers.addEventListener('change', () => {
  state.storeMinUsers = Number(dom.storeFilterUsers.value) || 0;
  renderStoreResults();
  scheduleContextSave();
});

dom.storeVerified.addEventListener('change', () => {
  state.storeVerified = dom.storeVerified.checked;
  renderStoreResults();
  scheduleContextSave();
});

dom.storeFilterCategory.addEventListener('change', () => {
  state.storeCategory = dom.storeFilterCategory.value;
  renderStoreResults();
  scheduleContextSave();
});

dom.storeFilterRating.addEventListener('change', () => {
  state.storeMinRating = Number(dom.storeFilterRating.value) || 0;
  renderStoreResults();
  scheduleContextSave();
});

dom.storeSort.addEventListener('change', async () => {
  state.storeSort = dom.storeSort.value;
  if (state.storeSort === 'updated') {
    // Last-updated lives on each result's detail page; fetch (with caching)
    // before re-sorting so the order is meaningful.
    await fetchSearchUpdated();
  }
  renderStoreResults();
  scheduleContextSave();
});

/* --- Selection utilities: clear, export, compare --- */

/** Clears the store selection and refreshes all dependent UI. */
function clearStoreSelection() {
  if (!state.storeSelection.size) return;
  state.storeSelection.clear();
  renderStoreResults();
  scheduleContextSave();
  showToast('Selection cleared.');
}

/**
 * Exports the selected store extensions as a readable JSON document. Uses a
 * blob URL clicked through an anchor (chrome.downloads.download ignores
 * filenames for blob/data URLs in Chromium).
 */
function exportSelectedStoreResults() {
  const picked = state.storeResults.filter((r) => state.storeSelection.has(r.id));
  if (!picked.length) return;
  const doc = {
    schema: 1,
    metadata: { source: 'chrome-web-store', generated: new Date().toISOString(), count: picked.length },
    extensions: picked.map((r) => ({
      id: r.id,
      name: r.name,
      version: null,
      author: r.author || null,
      verified: !!r.verified,
      rating: r.rating ?? null,
      users: r.users ?? null,
      category: r.category || null,
      webStoreUrl: `https://chromewebstore.google.com/detail/${r.id}`,
      permissions: r.permissions || [],
      optionalPermissions: r.optionalPermissions || [],
      hostPermissions: r.hostPermissions || [],
      screenshots: (r.screenshots || []).slice(0, 8)
    }))
  };
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${dateStamp()}_Extensions_Store_${picked.length}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Exported ${picked.length} extension${picked.length === 1 ? '' : 's'} to Downloads.`);
}

/** Opens the comparison modal for the current selection. */
async function openCompareModal() {
  const picked = state.storeResults.filter((r) => state.storeSelection.has(r.id));
  if (picked.length < 2) return;

  dom.compareSubtitle.textContent =
    `${picked.length} extensions · details from the Chrome Web Store`;
  dom.compareOverlay.classList.remove('is-hidden');

  // Last-updated is only on detail pages; load it for the compared ids so the
  // table is complete. Cache lives in the service worker (24 h TTL).
  await Promise.all(picked.map((r) => ensureStoreDetail(r.id)));
  renderCompareTable();
}

/** Builds the side-by-side comparison table. */
function renderCompareTable() {
  const picked = state.storeResults.filter((r) => state.storeSelection.has(r.id));
  if (picked.length < 2) return;

  dom.compareHead.innerHTML = `<tr><th>Detail</th>${
    picked.map((r) => `<th><span class="compare-name">${
      r.icon ? `<img src="${escapeHtml(r.icon)}" alt="">` : ''
    }${escapeHtml(r.name || r.id)}</span></th>`).join('')}</tr>`;

  const rows = [
    ['Publisher', (r) => `${escapeHtml(r.author || 'Unknown')}${r.verified ? ' ✓' : ''}`],
    ['Rating', (r) => typeof r.rating === 'number' ? `★ ${r.rating.toFixed(1)} (${formatUsers(r.numRatings || 0)} ratings)` : '—'],
    ['Users', (r) => typeof r.users === 'number' ? escapeHtml(formatUsers(r.users)) : '—'],
    ['Category', (r) => escapeHtml(r.category || 'Uncategorized')],
    ['Last update', (r) => escapeHtml(formatUpdated(r.updatedMs ?? state.storeUpdatedMs[r.id]) || '—')],
    ['Permissions', (r) => {
      const perms = [...new Set([...(r.permissions || []), ...(state.storeDetails[r.id]?.permissions || [])])];
      return perms.length ? perms.map((p) => `<span class="permission-chip">${escapeHtml(p)}</span>`).join(' ') : '—';
    }],
    ['Host access', (r) => {
      const hosts = [...new Set([...(r.hostPermissions || []), ...(state.storeDetails[r.id]?.hostPermissions || [])])];
      return hosts.length ? hosts.map((p) => `<span class="permission-chip">${escapeHtml(p)}</span>`).join(' ') : '—';
    }],
    ['Store page', (r) => `<a href="https://chromewebstore.google.com/detail/${r.id}" target="_blank" rel="noopener">Open ↗</a>`]
  ];

  dom.compareBody.innerHTML = rows.map(([label, value]) => `
    <tr><th>${label}</th>${picked.map((r) => `<td>${value(r)}</td>`).join('')}</tr>`).join('');
}

/** Opens a screenshot in the full-viewport lightbox. */
function openLightbox(index) {
  const url = state.previewShots[index];
  if (!url) return;
  dom.lightboxImg.src = url;
  dom.lightboxOverlay.classList.remove('is-hidden');
  dom.lightboxClose.focus();
}

function closeLightbox() {
  dom.lightboxOverlay.classList.add('is-hidden');
  dom.lightboxImg.removeAttribute('src');
}

dom.compareStoreBtn.addEventListener('click', openCompareModal);
dom.dockCompareBtn.addEventListener('click', openCompareModal);

if (dom.previewOpenStoreBtn) {
  dom.previewOpenStoreBtn.addEventListener('click', () => openStorePage(state.previewId));
}
if (dom.previewSelectBtn) {
  dom.previewSelectBtn.addEventListener('click', () => {
    if (!state.previewId) return;
    setStoreSelected(state.previewId, !state.storeSelection.has(state.previewId));
  });
}
if (dom.previewCompareBtn) {
  dom.previewCompareBtn.addEventListener('click', async () => {
    if (!state.previewId) return;
    setStoreSelected(state.previewId, true);
    if (state.storeSelection.size < 2) {
      showToast('Select at least two extensions to compare.', 'error');
      return;
    }
    await openCompareModal();
  });
}
if (dom.previewCopyBtn) {
  dom.previewCopyBtn.addEventListener('click', () => copyStoreUrl(state.previewId));
}
dom.dockExportBtn.addEventListener('click', exportSelectedStoreResults);
dom.dockClearBtn.addEventListener('click', clearStoreSelection);
dom.dockInstallBtn.addEventListener('click', installSelectedStoreResults);
dom.compareCloseBtn.addEventListener('click', () => dom.compareOverlay.classList.add('is-hidden'));
dom.compareOverlay.addEventListener('click', (e) => {
  if (e.target === dom.compareOverlay) dom.compareOverlay.classList.add('is-hidden');
});
dom.lightboxClose.addEventListener('click', closeLightbox);
dom.lightboxOverlay.addEventListener('click', (e) => {
  if (e.target === dom.lightboxOverlay) closeLightbox();
});
dom.previewGallery.addEventListener('click', (e) => {
  const thumb = e.target.closest('.shot-thumb');
  if (thumb) openLightbox(Number(thumb.dataset.shot));
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!dom.lightboxOverlay.classList.contains('is-hidden')) closeLightbox();
  else if (!dom.compareOverlay.classList.contains('is-hidden')) dom.compareOverlay.classList.add('is-hidden');
});

/**
 * "Install Selected" installs the chosen store extensions fully automatically:
 * the selected IDs are POSTed to the local agent (the CORS proxy server on
 * localhost:8123), which closes the browser, batch-installs the matching
 * <id>.crx files as developer-mode extensions, and relaunches the browser.
 *
 * A Chrome extension is sandboxed and cannot run .cmd / node itself, so the
 * local agent (tools/cors-proxy-node.js) does that work. If the agent is not
 * running, the IDs are still exported to Downloads so the user can run
 * tools/install-extensions.cmd manually.
 */
async function installSelectedStoreResults() {
  const ids = [...state.storeSelection];
  if (ids.length === 0) return;

  const agent = await localAgentUrl();
  if (agent) {
    showCallout(`Installing ${ids.length} extensions — your browser will close and reopen…`, 'success');
    dom.installStoreBtn.disabled = true;
    // Give the callout a moment to render before the browser is killed.
    setTimeout(async () => {
      try {
        const res = await fetch(`${agent}/install`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids })
        });
        const data = await res.json().catch(() => null);
        if (res.status === 202) {
          const text = data?.missing
            ? `Installing ${data.present}/${ids.length} — ${data.missing} not found (no .crx in the crx folder, and not installed on this PC).`
            : `Installing ${ids.length} extensions…`;
          console.log(`[ExtensionSync] agent accepted: ${JSON.stringify(data)}`);
          showCallout(text, 'success');
        } else if (res.status === 409) {
          showCallout('An install is already running. Wait for it to finish.', 'error');
        } else {
          showCallout(`Install rejected (${res.status}). See tools/install.log.`, 'error');
        }
      } catch (err) {
        console.warn('[ExtensionSync] agent unreachable, falling back to export:', err);
        await exportInstallIds(ids);
      } finally {
        dom.installStoreBtn.disabled = false;
      }
    }, 600);
    return;
  }

  // No local agent configured/running — fall back to the manual export.
  await exportInstallIds(ids);
}

/** Downloads extensionsync-install.json for tools/install-extensions.cmd. */
async function exportInstallIds(ids) {
  try {
    const json = JSON.stringify({ generated: Date.now(), extensions: ids }, null, 2);
    const dataUrl = `data:application/json;base64,${btoa(unescape(encodeURIComponent(json)))}`;
    await chrome.downloads.download({
      url: dataUrl,
      filename: 'extensionsync-install.json',
      saveAs: false,
      conflictAction: 'overwrite'
    });
    showCallout(`Exported ${ids.length} ID${ids.length === 1 ? '' : 's'} — run tools/install-extensions.cmd to install.`);
  } catch (err) {
    console.error('[ExtensionSync] export failed:', err);
    showCallout('Failed to export IDs.', 'error');
  }
}

/**
 * Resolves the local agent base URL. Prefers the user-configured proxy when
 * it runs on localhost; otherwise falls back to the default local agent on
 * port 8123. Returns null when no local agent is plausible.
 */
async function localAgentUrl() {
  const sres = await sendToBackground({ type: 'GET_STORE_PROXY' });
  const configured = sres?.ok ? sres.proxy : '';
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
        return u.origin;
      }
    } catch {}
  }
  const fallback = 'http://localhost:8123';
  try {
    const probe = await fetch(`${fallback}/cors?`, {
      signal: AbortSignal.timeout(1500)
    });
    return probe.status === 400 ? fallback : null;
  } catch {
    return null;
  }
}

dom.installStoreBtn.addEventListener('click', installSelectedStoreResults);

/* --------------------------------------------------------------------------
 * FULL-TAB VIEWPORT LAYOUT
 *
 * The persistent tab ("Open in tab") is a real 100vw x 100vh workspace. The
 * column count is derived from window.innerWidth after reserving space for the
 * fixed filter rail and the insights rail; icon size follows innerHeight.
 * The compact popup keeps its original fixed layout (no CSS variables set).
 * ------------------------------------------------------------------------ */
let isFullTabView = false;

function updateViewportLayout() {
  if (!isFullTabView) return;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const small = vw < 900;
  const wide = vw >= 2200;

  // Match the CSS rails: narrow inline rails on desktop, drawers below the
  // thresholds. Reserving less side space gives the cards the largest area.
  const filtersWidth = small ? 0 : (vw >= 1600 ? 232 : 216);
  const insightsWidth = vw < 1200 ? 0 : (wide ? 280 : (vw >= 1600 ? 272 : 260));
  const panelPadding = 48;                       // panel padding
  const gaps = vw < 1200 ? 16 : 24;              // between visible rails
  const usable = Math.max(240, vw - panelPadding - filtersWidth - insightsWidth - gaps);
  const minCard = wide ? 240 : (vw >= 1600 ? 230 : (vw >= 1200 ? 210 : 190));
  const columns = small ? 1 : Math.max(1, Math.min(10, Math.floor(usable / minCard)));

  document.documentElement.style.setProperty('--store-cols', String(columns));
  document.documentElement.style.setProperty('--store-icon-size', vh >= 900 ? '104px' : '88px');
  document.documentElement.style.setProperty('--viewport-cols', String(columns));
}

/* --------------------------------------------------------------------------
 * INITIALISATION
 * ------------------------------------------------------------------------ */
document.addEventListener('DOMContentLoaded', () => {
  // When opened as a full tab (not a popup) there is no need for the
  // "Open in tab" button — the view is already persistent. The body class also
  // activates the viewport-sized CSS grid and the responsive column logic.
  isFullTabView = new URLSearchParams(location.search).get('tab') === '1';
  document.body.classList.toggle('is-full-tab', isFullTabView);
  // Preview is the default insights view; developer information stays expanded
  // so extension details never sit below the statistics.
  activateInsightsTab('preview');
  if (dom.devInsights) dom.devInsights.open = true;
  if (dom.insightsTabPreview) {
    dom.insightsTabPreview.addEventListener('click', () => activateInsightsTab('preview'));
  }
  if (dom.insightsTabStats) {
    dom.insightsTabStats.addEventListener('click', () => activateInsightsTab('stats'));
  }

  // Responsive drawer controls (visible at medium/small widths).
  if (dom.toggleFiltersBtn) {
    dom.toggleFiltersBtn.addEventListener('click', () => toggleDrawer('filters'));
  }
  if (dom.toggleInsightsBtn) {
    dom.toggleInsightsBtn.addEventListener('click', () => {
      activateInsightsTab('preview');
      toggleDrawer('insights');
    });
  }
  if (dom.closeFiltersBtn) dom.closeFiltersBtn.addEventListener('click', closeDrawers);
  if (dom.closeInsightsBtn) dom.closeInsightsBtn.addEventListener('click', closeDrawers);
  if (dom.drawerBackdrop) dom.drawerBackdrop.addEventListener('click', closeDrawers);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawers();
  });

  updateViewportLayout();
  window.addEventListener('resize', updateViewportLayout);

  activateTab('search');      // default tab

  if (isFullTabView && dom.btnOpenTab) dom.btnOpenTab.classList.add('is-hidden');

  // Wire the "Open in tab" action: open the full UI in its own tab (keeps
  // search results open while the user browses other tabs), then close the popup.
  if (dom.btnOpenTab) {
    dom.btnOpenTab.addEventListener('click', async () => {
      // Save the live state BEFORE opening the tab: the popup may close as soon
      // as the tab exists, so a debounced write would be lost.
      clearTimeout(contextSaveTimer);
      await saveSearchContext();
      try {
        await sendToBackground({ type: 'OPEN_IN_TAB' });
      } catch (err) {
        console.error('[ExtensionSync] failed to open tab:', err);
        showCallout('Could not open the tab.', 'error');
        return;
      }
      window.close();
    });
  }

  // Wire the online store search.
  dom.storeSearchBtn.addEventListener('click', () => runStoreSearch(dom.storeSearchInput.value));
  dom.storeSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runStoreSearch(dom.storeSearchInput.value);
  });

  // Wire recent searches. They appear when the field is empty or focused;
  // mousedown keeps focus inside the list so a click is never swallowed by blur.
  dom.storeSearchInput.addEventListener('focus', updateHistoryVisibility);
  dom.storeSearchInput.addEventListener('input', updateHistoryVisibility);
  dom.storeSearchInput.addEventListener('blur', () => setTimeout(updateHistoryVisibility, 120));
  if (dom.storeHistory) {
    dom.storeHistory.addEventListener('mousedown', (e) => e.preventDefault());
    dom.storeHistoryList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-history-delete]');
      if (del) {
        deleteHistoryEntry(del.dataset.historyDelete);
        return;
      }
      const term = e.target.closest('[data-history-query]');
      if (!term) return;
      const query = term.dataset.historyQuery;
      dom.storeSearchInput.value = query;
      runStoreSearch(query);
    });
    dom.storeHistoryClear.addEventListener('click', clearSearchHistory);
  }

  // Hydrate persisted UI state, then render the live extension grids.
  loadSearchHistory();
  restoreSearchContext();
  loadExtensions();           // render search & export grids
});
