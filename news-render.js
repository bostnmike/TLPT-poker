let playerAvatarLookup = new Map();
const NEWS_STORY_BATCH_SIZE = 6;
const NEWS_ARCHIVE_BATCH_SIZE = 6;
let newsWeeksCache = [];
let newsVisibleStoryCount = NEWS_STORY_BATCH_SIZE;
let newsVisibleArchiveCount = NEWS_ARCHIVE_BATCH_SIZE;
let newsFeedContainer = null;

function normalizePlayerLookupKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function buildPlayerAvatarLookup(metadata) {
  const lookup = new Map();
  const players = Array.isArray(metadata?.players) ? metadata.players : [];

  players.forEach((player) => {
    const image = String(player?.image || '').trim();
    if (!image) return;

    const keys = [
      player?.slug,
      player?.name,
      ...(Array.isArray(player?.aliases) ? player.aliases : [])
    ];

    keys.forEach((value) => {
      const key = normalizePlayerLookupKey(value);
      if (key) lookup.set(key, image);
    });
  });

  return lookup;
}

async function loadPlayerAvatarLookup() {
  try {
    const response = await fetch('data/player-metadata.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Failed to load player-metadata.json (${response.status})`);
    }

    playerAvatarLookup = buildPlayerAvatarLookup(await response.json());
  } catch (error) {
    playerAvatarLookup = new Map();
    console.warn('Player avatar metadata unavailable; using story fallbacks.', error);
  }
}

function resolvePlayerAvatar(avatar) {
  const candidates = [avatar?.slug, avatar?.alt];

  for (const candidate of candidates) {
    const key = normalizePlayerLookupKey(candidate);
    const image = key ? playerAvatarLookup.get(key) : '';

    if (image) return image;
  }

  return String(avatar?.src || '');
}

async function renderNewsPage() {
  const pageTitle = document.getElementById('news-page-title');
  const titleAvatar = document.getElementById('news-title-avatar');
  const pageKicker = document.getElementById('news-page-kicker');
  const authorStrip = document.getElementById('news-author-strip');
  const summaryGrid = document.getElementById('news-summary-grid');
  const statbarShell = document.getElementById('news-statbar-shell');
  const introNote = document.getElementById('news-intro-note');
  const blogFeed = document.getElementById('news-blog-feed');
  const archiveList = document.getElementById('news-archive-list');

  if (!blogFeed) return;

  try {
    const [response] = await Promise.all([
      fetch('news-data.json', { cache: 'no-store' }),
      loadPlayerAvatarLookup()
    ]);
    if (!response.ok) {
      throw new Error(`Failed to load news-data.json (${response.status})`);
    }

    const data = await response.json();

    renderPageMeta(data.page, pageTitle, pageKicker, introNote);
    renderAuthor(data.author, authorStrip, titleAvatar);

    const weeks = Array.isArray(data.weeks) ? data.weeks : [];
    if (!weeks.length) {
      renderEmptyState(summaryGrid, statbarShell, blogFeed, archiveList);
      return;
    }

    const latestWeek = weeks[0];
    newsWeeksCache = weeks;
    newsFeedContainer = blogFeed;

    const requestedStoryId = decodeURIComponent(window.location.hash.replace(/^#/, ''));
    const requestedStoryIndex = requestedStoryId
      ? weeks.findIndex((week) => String(week?.id || '') === requestedStoryId)
      : -1;
    newsVisibleStoryCount = requestedStoryIndex >= 0
      ? Math.max(NEWS_STORY_BATCH_SIZE, requestedStoryIndex + 1)
      : NEWS_STORY_BATCH_SIZE;
    newsVisibleArchiveCount = requestedStoryIndex >= 0
      ? Math.max(NEWS_ARCHIVE_BATCH_SIZE, requestedStoryIndex + 1)
      : NEWS_ARCHIVE_BATCH_SIZE;

    renderSummaryCards(latestWeek.summaryCards || [], summaryGrid);
    renderStatPills(latestWeek.statPills || [], statbarShell);
    renderWeeks(weeks, blogFeed);
    renderArchiveList(weeks, archiveList);
    openNewsStoryFromHash();
    window.addEventListener('hashchange', openNewsStoryFromHash);
    initFloatingArchiveRail();
    
  } catch (error) {
    console.error('Error rendering news page:', error);
    renderErrorState(blogFeed, summaryGrid, statbarShell, archiveList);
  }
}

function renderPageMeta(page, pageTitle, pageKicker, introNote) {
  const safePage = page || {};

  if (pageTitle) pageTitle.textContent = safePage.title || 'Felt Whispers';
  if (pageKicker) pageKicker.textContent = safePage.kicker || '';
  if (introNote) {
    introNote.innerHTML = safePage.introNote ? `<p>${escapeHtml(safePage.introNote)}</p>` : '';
  }
}

function renderAuthor(author, container, titleAvatar) {
  const safeAuthor = author || {};
  const name = safeAuthor.name || 'BostnMike';

  if (titleAvatar) {
    titleAvatar.innerHTML = renderAvatar({
      src: safeAuthor.avatar || '',
      alt: name,
      fallback: safeAuthor.fallback || getInitials(name)
    }, {
      intrinsicSize: 68,
      loading: 'eager',
      fetchPriority: 'high'
    });
  }

  if (!container) return;
  container.innerHTML = `
    <div class="news-author-strip">
      <div class="news-author-copy">
        <div class="news-author-title-stack">
          <p class="news-author-kicker">${escapeHtml(safeAuthor.role || 'Weekly Columnist')}</p>
          <p class="news-author-name">By ${escapeHtml(name)}</p>
        </div>
        <p class="news-author-blurb">${escapeHtml(safeAuthor.blurb || '')}</p>
      </div>
    </div>
  `;
}

function renderSummaryCards(cards, container) {
  if (!container) return;

  if (!Array.isArray(cards) || !cards.length) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = cards.map(renderSummaryCard).join('');
}

function renderSummaryCard(card) {
  const tone = escapeHtml(card?.tone || 'blue');
  const label = escapeHtml(card?.label || '');
  const player = escapeHtml(card?.player || '');
  const value = escapeHtml(card?.value || '');
  const copy = escapeHtml(card?.copy || '');
  const valueHtml = value ? `<div class="news-summary-value">${value}</div>` : '';

  const hasMulti = Array.isArray(card?.avatars) && card.avatars.length;
  const singleAvatar = {
    src: card?.avatar || '',
    slug: card?.playerSlug || card?.slug || '',
    alt: card?.player || '',
    fallback: card?.fallback || getInitials(card?.player || '')
  };
  const hasSingle = !!resolvePlayerAvatar(singleAvatar);

  let headHtml = '';

  if (hasMulti) {
    headHtml = `
      <div class="news-summary-head news-summary-head-multi">
        <div class="news-summary-avatar-row">
          ${card.avatars.map((avatar) => renderAvatar(avatar, { intrinsicSize: 38 })).join('')}
        </div>
        <div class="news-summary-head-copy">
          <div class="news-summary-player">${player}</div>
          ${valueHtml}
        </div>
      </div>
    `;
  } else if (hasSingle) {
    headHtml = `
      <div class="news-summary-head">
        ${renderAvatar({
          src: singleAvatar.src,
          slug: singleAvatar.slug,
          alt: singleAvatar.alt,
          fallback: singleAvatar.fallback
        }, { intrinsicSize: 46 })}
        <div class="news-summary-head-copy">
          <div class="news-summary-player">${player}</div>
          ${valueHtml}
        </div>
      </div>
    `;
  } else {
    headHtml = `
      <div class="news-summary-head-copy">
        <div class="news-summary-player">${player}</div>
        ${valueHtml}
      </div>
    `;
  }

  return `
    <article class="news-summary-card news-summary-card-${tone}">
      <div class="news-summary-label">${label}</div>
      ${headHtml}
      <p class="news-summary-copy">${copy}</p>
    </article>
  `;
}

function renderStatPills(pills, container) {
  if (!container) return;

  if (!Array.isArray(pills) || !pills.length) {
    container.innerHTML = '';
    container.className = '';
    return;
  }

  container.className = 'news-statbar-shell';

  container.innerHTML = `
    <div class="news-statbar-grid">
      ${pills
        .map(
          (pill) => `
            <div class="news-stat-pill">
              <div class="news-stat-pill-top">
                <span class="news-stat-pill-icon">${escapeHtml(pill?.icon || '')}</span>
                <span>${escapeHtml(pill?.label || '')}</span>
              </div>
              <strong>${escapeHtml(pill?.value || '')}</strong>
            </div>
          `
        )
        .join('')}
    </div>
  `;
}
function renderWeeks(weeks, container) {
  const explicitFeaturedIndex = weeks.findIndex((week) => week?.featured === true);
  const featuredIndex = explicitFeaturedIndex >= 0 ? explicitFeaturedIndex : 0;
  const visibleWeeks = weeks.slice(0, newsVisibleStoryCount);
  const remaining = Math.max(weeks.length - visibleWeeks.length, 0);

  container.innerHTML = visibleWeeks
    .map((week, index) => renderWeek(week, index, index === featuredIndex))
    .join('') + (remaining ? `
      <div class="news-progressive-controls">
        <button class="btn" type="button" data-news-load-more>
          ${remaining > NEWS_STORY_BATCH_SIZE ? `Show ${NEWS_STORY_BATCH_SIZE} Older Stories` : `Show ${remaining} Older Stor${remaining === 1 ? 'y' : 'ies'}`}
        </button>
      </div>
    ` : '');

  container.querySelector('[data-news-load-more]')?.addEventListener('click', () => {
    newsVisibleStoryCount += NEWS_STORY_BATCH_SIZE;
    renderWeeks(weeks, container);
  });
}

function renderWeek(week, index, isFeatured) {
  const id = escapeHtml(week?.id || `week-${index}`);
  const date = escapeHtml(week?.date || '');
  const rawTitle = week?.title || week?.eventName || 'Event';
  const title = escapeHtml(String(rawTitle).replace(/^FW:\s*/i, ''));
  const dek = escapeHtml(week?.dek || '');
  const bodyHtml = renderWeekBody(week);
  const storyBody = isFeatured
    ? `<div class="news-post-body">${bodyHtml}</div>`
    : `
      <details class="news-post-details"${index < 5 ? ' open' : ''}>
        <summary>
          <span>Read the full story</span>
          <span class="news-post-details-hint">Open the file</span>
        </summary>
        <div class="news-post-body">${bodyHtml}</div>
      </details>
    `;

  return `
    <article id="${id}" class="news-post-card${isFeatured ? ' news-post-featured' : ''}">
      <div class="news-post-meta">
        <div class="news-post-dateline">Date Line: ${date}</div>
      </div>

      <h3 class="news-post-title">${title}</h3>
      <p class="news-post-dek">${dek}</p>

      ${storyBody}
    </article>
  `;
}

function openNewsStoryFromHash() {
  const id = decodeURIComponent(window.location.hash.replace(/^#/, ''));
  if (!id) return;

  const requestedIndex = newsWeeksCache.findIndex((week) => String(week?.id || '') === id);
  if (requestedIndex >= newsVisibleStoryCount && newsFeedContainer) {
    newsVisibleStoryCount = requestedIndex + 1;
    renderWeeks(newsWeeksCache, newsFeedContainer);
  }

  const story = document.getElementById(id);
  const details = story?.querySelector('.news-post-details');
  if (details) details.open = true;
  story?.scrollIntoView({ block: 'start' });
}

function renderWeekBody(week) {
  // One layout for featured and archived stories. See FELT-WHISPERS-WRITING-GUIDE.md.
  return `
    ${renderMainStory(week)}
    ${renderGameSpotlight(week)}
    ${renderNumbersThatMatter(week)}
    ${renderRoastSection(week)}
  `;
}

function renderMainStory(week) {
  const html = typeof week?.mainStoryHtml === 'string' ? week.mainStoryHtml : '';
  if (!html) return '';

  return `
    <section class="news-story-section">
      <h4>📖 Here's the story...</h4>
      ${html}
    </section>
  `;
}

// Keep list text escaped. Only paired bold markers produce markup.
function renderNewsListItem(text) {
  return escapeHtml(text).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
}

function renderGameSpotlight(week) {
  const spotlight = week?.spotlight;
  if (!spotlight) return '';

  const hasMulti = Array.isArray(spotlight?.avatars) && spotlight.avatars.length;
  const spotlightCount = hasMulti ? spotlight.avatars.length : (spotlight?.avatar ? 1 : 0);
  const kicker = escapeHtml(spotlightCount >= 2 ? 'Featured Actors' : 'Featured Actor');
  const player = escapeHtml(spotlight?.player || '');
  const pills = Array.isArray(spotlight?.pills) ? spotlight.pills : [];
  const isThreeAvatarSpotlight = hasMulti && spotlight.avatars.length === 3;

  const avatarBlock = hasMulti
    ? `
      <div class="news-receipt-avatar-row${isThreeAvatarSpotlight ? ' news-receipt-avatar-row-three' : ''}">
        ${spotlight.avatars.map((avatar) => renderAvatar(avatar, { intrinsicSize: 42 })).join('')}
      </div>
    `
    : `
      <div class="news-receipt-avatar-row">
        <span class="player-avatar-wrap">
          <img
            class="player-avatar table"
            src="${escapeHtml(resolvePlayerAvatar({
              src: spotlight?.avatar || '',
              slug: spotlight?.playerSlug || spotlight?.slug || '',
              alt: spotlight?.player || ''
            }))}"
            alt="${player}"
            loading="lazy"
            decoding="async"
            fetchpriority="auto"
            width="42"
            height="42"
            data-image-error-action="show-next"
          />
          <span class="player-avatar-fallback table" hidden>
            ${escapeHtml(spotlight?.fallback || getInitials(spotlight?.player || ''))}
          </span>
        </span>
      </div>
    `;

  return `
    <section class="news-story-section">
      <h4>🔦 Game Spotlight</h4>
      <div class="news-receipt-panel">
        <div class="news-receipt-lead">
          <div class="news-receipt-top news-receipt-top-split">
            <div class="news-receipt-copy">
              <div class="news-receipt-kicker">${kicker}</div>
              <div class="news-receipt-name">${player}</div>
            </div>
            ${avatarBlock}
          </div>
        </div>

        ${pills.some(pill => String(pill).includes('**'))
          ? `<ul>${pills.map(pill => `<li>${renderNewsListItem(pill)}</li>`).join('')}</ul>`
          : `<div class="news-receipt-pills">
          ${pills.map((pill) => `<span class="news-receipt-pill">${escapeHtml(pill)}</span>`).join('')}
        </div>`}
      </div>
    </section>
  `;
}

function renderRoastSection(week) {
  const html = typeof week?.roastHtml === 'string' ? week.roastHtml : '';
  if (!html) return '';

  return `
    <section class="news-story-section">
      <h4>🎙️ Host Roast</h4>
      <div class="news-pull-quote news-pull-quote-self-roast">
        <div class="news-pull-quote-row">
          <span class="player-avatar-wrap">
            <img
              class="player-avatar table"
              src="images/players/bostnmike.jpg"
              alt="BostnMike"
              loading="lazy"
              decoding="async"
              fetchpriority="auto"
              width="44"
              height="44"
              data-image-error-action="show-next"
            />
            <span class="player-avatar-fallback table" hidden>BM</span>
          </span>
          ${html}
        </div>
      </div>
    </section>
  `;
}

function renderNumbersThatMatter(week) {
  const items = Array.isArray(week?.numbersThatMatter) ? week.numbersThatMatter : [];
  if (!items.length) return '';

  return `
    <section class="news-story-section">
      <h4>🔢 By the Numbers</h4>
      <ul>
        ${items.map((item) => `<li>${renderNewsListItem(item)}</li>`).join('')}
      </ul>
    </section>
  `;
}

function renderArchiveList(weeks, container) {
  if (!container) return;

  const explicitFeaturedIndex = weeks.findIndex((week) => week?.featured === true);
  const featuredIndex = explicitFeaturedIndex >= 0 ? explicitFeaturedIndex : 0;

  const useProgressiveArchive = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 1100px)').matches;
  const visibleWeeks = useProgressiveArchive
    ? weeks.slice(0, newsVisibleArchiveCount)
    : weeks;
  const remaining = Math.max(weeks.length - visibleWeeks.length, 0);

  container.innerHTML = visibleWeeks
    .map((week, index) => {
      const activeClass = index === featuredIndex ? ' is-active' : '';
      return `
        <a class="news-archive-link${activeClass}" href="#${escapeHtml(week?.id || '')}">
          ${escapeHtml(week?.date || '')}
        </a>
      `;
    })
    .join('') + (remaining ? `
      <button class="btn news-archive-more" type="button" data-news-archive-more>
        ${remaining > NEWS_ARCHIVE_BATCH_SIZE ? `Show ${NEWS_ARCHIVE_BATCH_SIZE} More Dates` : `Show ${remaining} More Date${remaining === 1 ? '' : 's'}`}
      </button>
    ` : '');

  container.querySelector?.('[data-news-archive-more]')?.addEventListener('click', () => {
    newsVisibleArchiveCount += NEWS_ARCHIVE_BATCH_SIZE;
    renderArchiveList(weeks, container);
  });
}

function renderAvatar(avatar, options = {}) {
  const src = escapeHtml(resolvePlayerAvatar(avatar));
  const alt = escapeHtml(avatar?.alt || '');
  const fallback = escapeHtml(avatar?.fallback || getInitials(avatar?.alt || ''));
  const numericSize = Number(options.intrinsicSize);
  const intrinsicSize = Number.isFinite(numericSize) && numericSize > 0
    ? Math.round(numericSize)
    : 44;
  const loading = options.loading === 'eager' ? 'eager' : 'lazy';
  const fetchPriority = options.fetchPriority === 'high' ? 'high' : 'auto';

  return `
    <span class="player-avatar-wrap">
      <img
        class="player-avatar table"
        src="${src}"
        alt="${alt}"
        loading="${loading}"
        decoding="async"
        fetchpriority="${fetchPriority}"
        width="${intrinsicSize}"
        height="${intrinsicSize}"
        data-image-error-action="show-next"
      />
      <span class="player-avatar-fallback table" hidden>${fallback}</span>
    </span>
  `;
}

function getInitials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmptyState(summaryGrid, statbarShell, blogFeed, archiveList) {
  if (summaryGrid) summaryGrid.innerHTML = '';
  if (statbarShell) statbarShell.innerHTML = '';

  if (blogFeed) {
    blogFeed.innerHTML = `
      <article class="news-post-card news-post-featured">
        <div class="news-post-meta">
          <div class="news-post-dateline">No entries yet</div>
        </div>
        <h3 class="news-post-title">No News Yet</h3>
        <p class="news-post-dek">Add your first week object to news-data.json.</p>
      </article>
    `;
  }

  if (archiveList) archiveList.innerHTML = '';
}

function renderErrorState(blogFeed, summaryGrid, statbarShell, archiveList) {
  if (summaryGrid) summaryGrid.innerHTML = '';
  if (statbarShell) statbarShell.innerHTML = '';
  if (archiveList) archiveList.innerHTML = '';

  if (blogFeed) {
    blogFeed.innerHTML = `
      <article class="news-post-card news-post-featured">
        <div class="news-post-meta">
          <div class="news-post-dateline">Load error</div>
        </div>
        <h3 class="news-post-title">Could not load the archive</h3>
        <p class="news-post-dek">The latest stories couldn’t be loaded. Check your connection and try again.</p>
        <div class="hero-actions">
          <button class="btn active" type="button" data-news-retry>Try Again</button>
        </div>
      </article>
    `;
    blogFeed.querySelector('[data-news-retry]')?.addEventListener('click', () => {
      window.location.reload();
    });
  }
}

function initFloatingArchiveRail() {
  const layout = document.querySelector('.news-layout');
  const sidebar = document.querySelector('.news-sidebar');
  const shell = sidebar?.querySelector('.news-module-side');

  if (!layout || !sidebar || !shell) return;

  const topOffset = 110;
  let naturalTop = 0;
  let ticking = false;

  function clearPinnedState() {
    shell.classList.remove('news-archive-fixed', 'news-archive-bottom');
    shell.style.width = '';
    shell.style.left = '';
    shell.style.top = '';
    sidebar.style.height = '';
  }

  function measureNaturalTop() {
    clearPinnedState();
    naturalTop = window.scrollY + sidebar.getBoundingClientRect().top;
  }

  function applyPinnedState() {
    if (window.innerWidth <= 1100) {
      clearPinnedState();
      return;
    }

    const layoutRect = layout.getBoundingClientRect();
    const sidebarRect = sidebar.getBoundingClientRect();
    const shellHeight = shell.offsetHeight;
    const layoutTop = window.scrollY + layoutRect.top;
    const layoutBottom = layoutTop + layout.offsetHeight;
    const stickyLine = window.scrollY + topOffset;

    sidebar.style.height = `${layout.offsetHeight}px`;

    if (stickyLine <= naturalTop) {
      clearPinnedState();
      sidebar.style.height = `${layout.offsetHeight}px`;
      return;
    }

    if (stickyLine + shellHeight >= layoutBottom) {
      shell.classList.remove('news-archive-fixed');
      shell.classList.add('news-archive-bottom');
      shell.style.width = `${sidebarRect.width}px`;
      shell.style.left = '0';
      shell.style.top = `${Math.max(layout.offsetHeight - shellHeight, 0)}px`;
      return;
    }

    shell.classList.remove('news-archive-bottom');
    shell.classList.add('news-archive-fixed');
    shell.style.width = `${sidebarRect.width}px`;
    shell.style.left = `${sidebarRect.left}px`;
    shell.style.top = `${topOffset}px`;
  }

  function requestUpdate() {
    if (ticking) return;
    ticking = true;

    window.requestAnimationFrame(() => {
      applyPinnedState();
      ticking = false;
    });
  }

  measureNaturalTop();
  applyPinnedState();

  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('resize', () => {
    measureNaturalTop();
    applyPinnedState();
  });
}

document.addEventListener('DOMContentLoaded', renderNewsPage);
