"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const PAGE_SIZE = 24;
  const DATA_URL = "data/voice-of-god.json?v=8c62d6db24b556ab";
  const INTROS_URL = "data/voice-of-god-intros.json?v=1acab7be23f191b3";
  const collections = document.querySelector("#vog-collections");
  const PLAYER_DATA_URL = "data/player-metadata.json?v=20260907-1";
  const CORRECTIONS_URL = "data/voice-of-god-corrections.json?v=e94eb1090bc56127";

  const audio = document.querySelector("#vog-audio");
  const currentTitle = document.querySelector("#vog-now-playing-title");
  const currentId = document.querySelector("#vog-current-id");
  const currentVictims = document.querySelector("#vog-current-victims");
  const currentTranscript = document.querySelector("#vog-current-transcript");
  const currentTags = document.querySelector("#vog-current-tags");
  const searchInput = document.querySelector("#vog-search");
  const playerFilter = document.querySelector("#vog-player-filter");
  const categoryFilter = document.querySelector("#vog-category-filter");
  const sortSelect = document.querySelector("#vog-sort");
  const filterForm = document.querySelector("#vog-filters");
  const resultCount = document.querySelector("#vog-result-count");
  const clipGrid = document.querySelector("#vog-clip-grid");
  const emptyState = document.querySelector("#vog-empty");
  const loadMore = document.querySelector("#vog-load-more");
  const status = document.querySelector("#vog-status");
  const previousButton = document.querySelector("#vog-previous");
  const nextButton = document.querySelector("#vog-next");
  const randomButton = document.querySelector("#vog-random");

  if (
    !collections || !audio || !currentTitle || !currentId || !currentVictims || !currentTranscript || !currentTags ||
    !searchInput || !playerFilter || !categoryFilter || !sortSelect || !filterForm ||
    !resultCount || !clipGrid || !emptyState || !loadMore || !status ||
    !previousButton || !nextButton || !randomButton
  ) {
    return;
  }

  let allClips = [];
  let collectionClips = [];
  let filteredClips = [];
  let visibleCount = PAGE_SIZE;
  let currentClipId = "";
  let playerProfiles = new Map();

  const escapeHtml = value => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const categoryLabel = category => ({
    "league-wide": "League-wide", intro: "Event intro", roast: "Roast",
  }[category]);
  const clipNumber = clip => clip.introNumber ? `Intro ${clip.introNumber}` : `#${clip.id}`;
  const specialPlayerLabels = new Map([
    ["deckmate", "DeckMate"],
    ["nasa-al", "NASA Al"],
  ]);

  const playerLabel = slug => specialPlayerLabels.get(slug) || playerProfiles.get(slug)?.name || slug
    .split("-")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  const formatDuration = seconds => {
    const rounded = Math.max(0, Math.round(Number(seconds) || 0));
    const minutes = Math.floor(rounded / 60);
    return `${minutes}:${String(rounded % 60).padStart(2, "0")}`;
  };

  // Let listeners search for the spoken wording as well as the display copy.
  const spokenForms = new Map([
    ["BostnMike", "Boston Mike"], ["ProvidenceMike", "Providence Mike"], ["A.I. Dave", "AI Dave"],
    ["2007", "two thousand seven"], ["52 cards", "fifty-two cards"], ["0%", "zero percent"],
    ["10,000", "ten thousand"], ["100,000", "a hundred thousand"], ["8 hours", "eight hours"],
    ["30 seconds", "thirty seconds"], ["10 seconds", "ten seconds"], ["20 years", "twenty years"],
  ]);
  const spokenIntro = text => text.replace(/[“”]/g, "").replace(
    /\b(?:BostnMike|ProvidenceMike|A\.I\. Dave|\d+(?:,\d{3})*(?:%| (?:cards|seconds|hours|years))?)(?!\w)/g,
    term => spokenForms.get(term) || term
  );

  const searchableText = clip => [
    clip.id,
    clip.transcript,
    clip.introNumber ? spokenIntro(clip.transcript) : "",
    clip.title,
    clip.speaker,
    clipNumber(clip),
    ...(clip.keywords || []),
    ...(clip.aliasesDetected || []),
    ...(clip.canonicalPlayersMentioned || []).map(playerLabel),
  ].join(" ").toLowerCase();

  const matchesQuery = (clip, query) => {
    if (!query) return true;
    const haystack = searchableText(clip);
    if (/^[a-z0-9]+$/.test(query) && query.length <= 4) {
      return (haystack.match(/[a-z0-9]+/g) || []).includes(query);
    }
    return haystack.includes(query);
  };

  const renderCurrentTags = clip => {
    const players = (clip.canonicalPlayersMentioned || []).map(slug => (
      `<span class="vog-tag">${escapeHtml(playerLabel(slug))}</span>`
    ));
    players.push(`<span class="vog-tag vog-tag-category">${escapeHtml(categoryLabel(clip.category))}</span>`);
    currentTags.innerHTML = players.join("");
  };

  const initialsFor = name => name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join("");

  const renderCurrentVictims = clip => {
    const slugs = clip.canonicalPlayersMentioned || [];
    if (!slugs.length) {
      currentVictims.innerHTML = '<span class="vog-victim vog-victim-league">♠ Entire League</span>';
      return;
    }

    currentVictims.innerHTML = slugs.map(slug => {
      if (slug === "deckmate") {
        return '<span class="vog-victim vog-victim-league vog-victim-deckmate"><span aria-hidden="true">♣</span> DeckMate</span>';
      }
      const profile = playerProfiles.get(slug) || {};
      const name = profile.name || playerLabel(slug);
      const image = profile.image || `images/players/${slug}.jpg`;
      return `
        <span class="vog-victim">
          <span class="vog-victim-portrait">
            <img class="vog-victim-image" src="${escapeHtml(image)}" alt="${escapeHtml(name)}" loading="eager" decoding="async" data-image-error-action="replace-with-next">
            <span class="vog-victim-fallback" hidden aria-hidden="true">${escapeHtml(initialsFor(name))}</span>
          </span>
          <span class="vog-victim-name">${escapeHtml(name)}</span>
        </span>
      `;
    }).join("");
  };

  const selectClip = (clip, play = false) => {
    if (!clip) return;
    currentClipId = clip.id;
    currentTitle.textContent = clip.title || ((clip.canonicalPlayersMentioned || []).length
      ? (clip.canonicalPlayersMentioned || []).map(playerLabel).join(" + ")
      : "League-wide bulletin");
    currentId.textContent = clipNumber(clip);
    currentTranscript.classList.toggle("is-intro", Boolean(clip.introNumber));
    currentTranscript.textContent = clip.transcript;
    renderCurrentVictims(clip);
    renderCurrentTags(clip);

    const sourceUrl = new URL(clip.file, document.baseURI);
    if (clip.audioVersion) sourceUrl.searchParams.set("v", clip.audioVersion);
    const requestedSource = sourceUrl.href;
    if (audio.src !== requestedSource) {
      audio.src = requestedSource;
      audio.load();
    }

    document.querySelectorAll(".vog-clip-card.is-current").forEach(card => {
      card.classList.remove("is-current");
      card.removeAttribute("aria-current");
    });
    const currentCard = clipGrid.querySelector(`[data-clip-id="${CSS.escape(clip.id)}"]`);
    if (currentCard) {
      currentCard.classList.add("is-current");
      currentCard.setAttribute("aria-current", "true");
    }

    if (play) {
      audio.play().catch(() => {
        if (currentClipId !== clip.id) return;
        status.textContent = `${clipNumber(clip)} is ready. Press play to hear it.`;
      });
    }
  };

  const renderCards = () => {
    const visibleClips = filteredClips.slice(0, visibleCount);
    clipGrid.innerHTML = visibleClips.map(clip => {
      const names = (clip.canonicalPlayersMentioned || []).map(playerLabel);
      const audience = clip.title || (names.length ? names.join(", ") : "Entire league");
      const currentClass = clip.id === currentClipId ? " is-current" : "";
      const currentAttribute = clip.id === currentClipId ? ' aria-current="true"' : "";
      return `
        <button type="button" class="vog-clip-card${currentClass}" data-clip-id="${escapeHtml(clip.id)}"${currentAttribute} aria-label="Play ${escapeHtml(clipNumber(clip))}: ${escapeHtml(audience)}">
          <span class="vog-card-header">
            <span class="vog-card-id">${escapeHtml(clipNumber(clip))}</span>
            <span class="vog-card-play" aria-hidden="true">▶</span>
          </span>
          <span class="vog-card-transcript">${escapeHtml(clip.transcript)}</span>
          <span class="vog-card-footer">
            <span class="vog-card-players">${escapeHtml(audience)}</span>
            <span class="vog-card-duration">${formatDuration(clip.duration)}</span>
          </span>
        </button>
      `;
    }).join("");

    const total = filteredClips.length;
    const showing = Math.min(visibleCount, total);
    resultCount.textContent = total === allClips.length
      ? `${total.toLocaleString()} transmissions`
      : `${total.toLocaleString()} of ${allClips.length.toLocaleString()} transmissions`;
    emptyState.hidden = total !== 0;
    loadMore.hidden = showing >= total;
    loadMore.textContent = `Deal me more (${Math.min(PAGE_SIZE, total - showing)} next)`;
    status.textContent = total
      ? `Showing ${showing.toLocaleString()} of ${total.toLocaleString()} matching clips.`
      : "No clips match the current filters.";
  };

  const applyFilters = () => {
    const query = searchInput.value.trim().toLowerCase().replace(/^#/, "");
    const player = playerFilter.value;
    const category = categoryFilter.value;

    filteredClips = collectionClips.filter(clip => {
      if (player && !(clip.canonicalPlayersMentioned || []).includes(player)) return false;
      if (category && clip.category !== category) return false;
      return matchesQuery(clip, query);
    });

    switch (sortSelect.value) {
      case "id-desc":
        filteredClips.sort((a, b) => b.order - a.order);
        break;
      case "shortest":
        filteredClips.sort((a, b) => a.duration - b.duration || a.order - b.order);
        break;
      case "longest":
        filteredClips.sort((a, b) => b.duration - a.duration || a.order - b.order);
        break;
      default:
        filteredClips.sort((a, b) => a.order - b.order);
    }

    visibleCount = PAGE_SIZE;
    const empty = filteredClips.length === 0;
    previousButton.disabled = nextButton.disabled = randomButton.disabled = empty;
    if (empty) {
      currentClipId = "";
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      currentTitle.textContent = "No matching sounds";
      currentTranscript.textContent = "Clear the filters or try another search.";
      currentTranscript.classList.remove("is-intro");
      currentId.textContent = "—";
      currentTags.replaceChildren();
      currentVictims.replaceChildren();
    } else if (!filteredClips.some(clip => clip.id === currentClipId)) {
      selectClip(filteredClips[0]);
    }
    renderCards();
  };

  const adjacentClip = direction => {
    const pool = filteredClips;
    if (!pool.length) return null;
    const currentIndex = pool.findIndex(clip => clip.id === currentClipId);
    const safeIndex = currentIndex < 0 ? 0 : currentIndex;
    return pool[(safeIndex + direction + pool.length) % pool.length];
  };

  const playAdjacent = direction => {
    const clip = adjacentClip(direction);
    if (clip) selectClip(clip, true);
  };

  try {
    const [archiveResponse, playerResponse, correctionsResponse, introsResponse] = await Promise.all([
      fetch(DATA_URL, { cache: "no-store" }),
      fetch(PLAYER_DATA_URL, { cache: "no-store" }),
      fetch(CORRECTIONS_URL, { cache: "no-store" }),
      fetch(INTROS_URL, { cache: "no-store" }),
    ]);
    if (!archiveResponse.ok || !playerResponse.ok || !introsResponse.ok) {
      throw new Error("Archive data could not be loaded.");
    }

    const [archive, playerData, corrections, intros] = await Promise.all([
      archiveResponse.json(),
      playerResponse.json(),
      correctionsResponse.ok ? correctionsResponse.json() : Promise.resolve({}),
      introsResponse.json(),
    ]);
    playerProfiles = new Map(
      (playerData.players || []).map(player => [player.slug, player])
    );
    allClips = (archive.clips || [])
      .filter(clip => clip && clip.id && clip.file && clip.transcript)
      .map(clip => {
        const correction = corrections?.[clip.id];
        return correction?.transcript ? { ...clip, transcript: correction.transcript } : clip;
      });
    allClips = allClips.concat(intros.map((clip, index) => ({
      ...clip, category: "intro", introNumber: String(index + 1).padStart(2, "0"),
    }))).map((clip, order) => ({ ...clip, order }));
    if (allClips.length !== 1050 || intros.length !== 50 || new Set(allClips.map(clip => clip.id)).size !== allClips.length) {
      throw new Error("Incomplete sound collection.");
    }
    collections.disabled = false;
    collections.addEventListener("change", changeCollection);
    changeCollection();
    if (filteredClips.length) selectClip(filteredClips[Math.floor(Math.random() * filteredClips.length)]);
  } catch (error) {
    console.error(error);
    currentTitle.textContent = "The booth has gone quiet";
    currentTranscript.textContent = "The archive could not be loaded. Please refresh and try again.";
    resultCount.textContent = "Archive unavailable";
    status.textContent = "The Voice of God archive is temporarily unavailable.";
    collections.disabled = true;
    previousButton.disabled = nextButton.disabled = randomButton.disabled = true;
    filterForm.querySelectorAll("input, select, button").forEach(control => {
      control.disabled = true;
    });
    return;
  }

  function changeCollection() {
    const group = collections.querySelector("input:checked").value;
    collectionClips = allClips.filter(clip =>
      group === "all" || (group === "intros") === Boolean(clip.introNumber)
    );
    categoryFilter.disabled = group === "intros";
    categoryFilter.querySelector('[value="intro"]').disabled = group === "roasts";
    categoryFilter.value = group === "intros" ? "intro" : "";
    const selectedPlayer = playerFilter.value;
    playerFilter.replaceChildren(playerFilter.options[0]);

    const playerCounts = new Map();
    collectionClips.forEach(clip => {
      (clip.canonicalPlayersMentioned || []).forEach(slug => {
        playerCounts.set(slug, (playerCounts.get(slug) || 0) + 1);
      });
    });
    const filterPlayers = [...playerCounts]
      .sort((a, b) => playerLabel(a[0]).localeCompare(playerLabel(b[0])))
      .map(([slug, count]) => ({ ...playerProfiles.get(slug), slug, count }));
    playerFilter.insertAdjacentHTML("beforeend", window.TLPTRoster.options(filterPlayers, player =>
      `<option value="${escapeHtml(player.slug)}">${escapeHtml(playerLabel(player.slug))} (${player.count})</option>`));

    if (playerCounts.has(selectedPlayer)) playerFilter.value = selectedPlayer;
    applyFilters();
  }

  searchInput.addEventListener("input", applyFilters);
  playerFilter.addEventListener("change", applyFilters);
  categoryFilter.addEventListener("change", applyFilters);
  sortSelect.addEventListener("change", applyFilters);
  filterForm.addEventListener("reset", () => {
    window.setTimeout(changeCollection, 0);
  });

  clipGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-clip-id]");
    if (!card) return;
    const clip = filteredClips.find(item => item.id === card.dataset.clipId);
    if (clip) selectClip(clip, true);
  });

  loadMore.addEventListener("click", () => {
    visibleCount += PAGE_SIZE;
    renderCards();
  });

  previousButton.addEventListener("click", () => playAdjacent(-1));
  nextButton.addEventListener("click", () => playAdjacent(1));
  audio.addEventListener("ended", () => playAdjacent(1));
  randomButton.addEventListener("click", () => {
    const pool = filteredClips;
    if (!pool.length) return;
    const alternatives = pool.filter(clip => clip.id !== currentClipId);
    const choices = alternatives.length ? alternatives : pool;
    selectClip(choices[Math.floor(Math.random() * choices.length)], true);
  });
});
