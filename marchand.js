(() => {
  "use strict";

  // Preserve historical source values while resolving active evidence links on R2.
  function canonicalMediaUrl(value) {
    const url = String(value || "");
    const legacy = "https://bostnmike.github.io/marchand-puck-images/";
    return url.startsWith(legacy + "images/pucks/")
      ? "https://media.tlpt.org/" + url.slice(legacy.length)
      : url;
  }

  const state = {
    records: [],
    filtered: [],
    meta: null,
    players: {},
    goalies: {},
    photos: {},
    gamePhotos: { assets: {}, artifacts: {} },
    stories: {},
    gameStats: {},
    activeArtifactKey: null,
    videoOnly: false,
    sortKey: "date",
    sortDirection: "asc",
  };
  const TEAM_CANADA_CREST = "images/site/hockey-canada-crest.png";
  const SWEDEN_CREST = "images/site/team-sweden-three-crowns.png";
  const { category: categoryLabel, goalType: goalTypeLabel, recordGoalType, statLabel, recordTitle, perfectionLine, collectionWing, puckType: puckTypeLabel, goalie: goalieLabel } = window.MarchandLabels;
  const OPPONENT_CODES = Object.freeze({
    "Anaheim Ducks": "ANA",
    "Arizona Coyotes": "ARI",
    "Boston Bruins": "BOS",
    "Buffalo Sabres": "BUF",
    "Calgary Flames": "CGY",
    "Carolina Hurricanes": "CAR",
    "Chicago Blackhawks": "CHI",
    "Colorado Avalanche": "COL",
    "Columbus Blue Jackets": "CBJ",
    "Dallas Stars": "DAL",
    "Detroit Red Wings": "DET",
    "Edmonton Oilers": "EDM",
    "Florida Panthers": "FLA",
    "Los Angeles Kings": "LAK",
    "Minnesota Wild": "MIN",
    "Montreal Canadiens": "MTL",
    "Nashville Predators": "NSH",
    "New Jersey Devils": "NJD",
    "New York Islanders": "NYI",
    "New York Rangers": "NYR",
    "Ottawa Senators": "OTT",
    "Philadelphia Flyers": "PHI",
    "Pittsburgh Penguins": "PIT",
    "San Jose Sharks": "SJS",
    "Seattle Kraken": "SEA",
    "St. Louis Blues": "STL",
    Sweden: "SWE",
    "Tampa Bay Lightning": "TBL",
    "Toronto Maple Leafs": "TOR",
    "Utah Hockey Club": "UTA",
    "Vancouver Canucks": "VAN",
    "Vegas Golden Knights": "VGK",
    "Washington Capitals": "WSH",
    "Winnipeg Jets": "WPG",
  });
  const ARENA_LOCATIONS = Object.freeze({
    "Amalie Arena": "Tampa, Florida",
    "Amerant Bank Arena": "Sunrise, Florida",
    "American Airlines Center": "Dallas, Texas",
    "Ball Arena": "Denver, Colorado",
    "Barclays Center": "Brooklyn, New York",
    "Bell Centre": "Montréal, Quebec, Canada",
    "Benchmark Int’l Arena": "Tampa, Florida",
    "Bridgestone Arena": "Nashville, Tennessee",
    "Canada Life Centre": "Winnipeg, Manitoba, Canada",
    "Canadian Tire Centre": "Ottawa, Ontario, Canada",
    "Capital One Arena": "Washington, District of Columbia",
    "Climate Pledge Arena": "Seattle, Washington",
    "Crypto.com Arena": "Los Angeles, California",
    "Delta Center": "Salt Lake City, Utah",
    "Enterprise Center": "St. Louis, Missouri",
    "FLA Live Arena": "Sunrise, Florida",
    "Gila River Arena": "Glendale, Arizona",
    "Grand Casino Arena": "St. Paul, Minnesota",
    "Honda Center": "Anaheim, California",
    "KeyBank Center": "Buffalo, New York",
    "Lenovo Center": "Raleigh, North Carolina",
    "Little Caesars Arena": "Detroit, Michigan",
    "Madison Square Garden": "New York, New York",
    "Nationwide Arena": "Columbus, Ohio",
    "PNC Arena": "Raleigh, North Carolina",
    "PPG Paints Arena": "Pittsburgh, Pennsylvania",
    "CONSOL Energy Center": "Pittsburgh, Pennsylvania",
    "Prudential Center": "Newark, New Jersey",
    "Rogers Arena": "Vancouver, British Columbia, Canada",
    "Rogers Place": "Edmonton, Alberta, Canada",
    "SAP Center": "San Jose, California",
    "Scotiabank Arena": "Toronto, Ontario, Canada",
    "Scotiabank Saddledome": "Calgary, Alberta, Canada",
    "T-Mobile Arena": "Las Vegas, Nevada",
    "TD Garden": "Boston, Massachusetts",
    "Joe Louis Arena": "Detroit, Michigan",
    "Unverified": "Location Unverified",
    "UBS Arena": "Elmont, New York",
    "United Center": "Chicago, Illinois",
    "Wells Fargo Center": "Philadelphia, Pennsylvania",
  });

  const elements = {
    body: document.body,
    search: document.getElementById("collection-search"),
    team: document.getElementById("team-filter"),
    sheet: document.getElementById("sheet-filter"),
    category: document.getElementById("category-filter"),
    arena: document.getElementById("arena-filter"),
    puck: document.getElementById("puck-filter"),
    clear: document.getElementById("clear-filters"),
    status: document.getElementById("collection-state"),
    tableShell: document.getElementById("collection-table-shell"),
    tableBody: document.getElementById("collection-body"),
    empty: document.getElementById("empty-state"),
    resultCount: document.getElementById("result-count"),
    themeKicker: document.getElementById("marchand-theme-kicker"),
    vaultLink: document.getElementById("vault-insights-link"),
    historyStory: document.getElementById("road-to-history-story"),
    repeatStory: document.getElementById("road-to-repeat-story"),
    archiveTitle: document.getElementById("archive-title"),
    dialog: document.getElementById("artifact-dialog"),
    dialogClose: document.getElementById("artifact-dialog-close"),
    dialogCrest: document.getElementById("artifact-dialog-crest"),
    dialogNumber: document.getElementById("artifact-dialog-number"),
    dialogTeam: document.getElementById("artifact-dialog-team"),
    dialogTitle: document.getElementById("artifact-dialog-title"),
    dialogSubtitle: document.getElementById("artifact-dialog-subtitle"),
    dialogFacts: document.getElementById("artifact-dialog-facts"),
    dialogNotes: document.getElementById("artifact-dialog-notes"),
    personnel: document.getElementById("artifact-personnel"),
    personnelTitle: document.getElementById("artifact-personnel-title"),
    personnelGrid: document.getElementById("artifact-personnel-grid"),
    provenance: document.getElementById("artifact-provenance"),
    sourceGrid: document.getElementById("artifact-source-grid"),
    mediaGrid: document.getElementById("artifact-media-grid"),
    storyTitle: document.getElementById("artifact-story-title"),
    storyCopy: document.getElementById("artifact-story-copy"),
    storySources: document.getElementById("artifact-story-sources"),
    storyReferences: document.getElementById("artifact-story-references"),
    puckImage: document.getElementById("artifact-puck-image"),
    puckViews: document.getElementById("artifact-puck-views"),
    puckCaption: document.getElementById("artifact-puck-caption"),
    gamePhotoCredit: document.getElementById("artifact-game-photo-credit"),
    previousPuck: document.getElementById("artifact-previous"),
    nextPuck: document.getElementById("artifact-next"),
    navigationPosition: document.getElementById("artifact-navigation-position"),
    puckPlaceholder: document.getElementById("artifact-puck-placeholder"),
    puckPhotoId: document.getElementById("artifact-puck-photo-id"),
    videoPanel: document.getElementById("artifact-video-panel"),
    videoFrame: document.getElementById("artifact-video"),
    videoSource: document.getElementById("artifact-video-source"),
    watchDialog: document.getElementById("artifact-video-dialog"),
    watchDialogClose: document.getElementById("artifact-video-dialog-close"),
    watchDialogTitle: document.getElementById("artifact-video-dialog-title"),
    watchDialogSubtitle: document.getElementById("artifact-video-dialog-subtitle"),
    watchFrame: document.getElementById("artifact-video-only"),
    watchSource: document.getElementById("artifact-video-only-source"),
  };

  const normalize = (value) => String(value ?? "").trim();
  const lower = (value) => normalize(value).toLocaleLowerCase();
  const arenaLocation = (arena) => ARENA_LOCATIONS[arena] || "Location not recorded";

  function puckPresentation(record) {
    const type = puckTypeLabel(record.puckType) || "Not recorded";
    if (["Assist", "RS Point"].includes(record.category)) {
      return { emoji: "🍎", label: `Assist · ${type}` };
    }
    if (type === "Goal Scored Puck") return { emoji: "🍪", label: type };
    if (["Game Used Puck", "Warm-Up Puck"].includes(type)) return { emoji: "🏒", label: type };
    return { emoji: "", label: type };
  }

  function puckLabel(record) {
    const { emoji, label } = puckPresentation(record);
    return `${emoji} ${label}`.trim();
  }

  function teamEra(team) {
    const value = lower(team);
    if (value.includes("boston")) return "boston";
    if (value.includes("florida")) return "florida";
    if (value.includes("canada")) return "canada";
    return "all";
  }

  function recordSubtitle(record) {
    const details = [collectionWing(record.sourceSheet)];
    if (record.seasonStat) details.push(`Season #${record.seasonStat}`);
    if (recordGoalType(record)) details.push(recordGoalType(record));
    if (record.homeRoad) details.push(record.homeRoad);
    return details.join(" · ");
  }

  function displayDate(value) {
    if (!value) return "Not recorded";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  }

  function dateValue(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : Number.NEGATIVE_INFINITY;
  }

  function setOptions(select, records, key, placeholder, displayValue = (value) => value) {
    const values = [...new Set(records.map((record) => normalize(record[key])).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
    const fragment = document.createDocumentFragment();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = placeholder;
    fragment.append(all);
    for (const value of values) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = displayValue(value);
      fragment.append(option);
    }
    select.replaceChildren(fragment);
  }

  function setEra(era, updateTeamFilter = true) {
    elements.body.dataset.era = era;
    const kickerByEra = {
      all: "The Private Collection · Exhibit 63",
      boston: "Boston Bruins Collection · Exhibit 63",
      florida: "Florida Panthers Collection · Exhibit 63",
      canada: "Team Canada Collection · Exhibit 63",
    };
    elements.themeKicker.textContent = kickerByEra[era] || kickerByEra.all;
    if (elements.vaultLink) {
      elements.vaultLink.href = era === "all" ? "marchand-vault/" : `marchand-vault/?team=${era}`;
    }
    for (const button of document.querySelectorAll("[data-era-button]")) {
      const active = button.dataset.eraButton === era;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    if (updateTeamFilter) {
      const teamByEra = { all: "", boston: "Boston Bruins", florida: "Florida Panthers", canada: "Canada" };
      elements.team.value = teamByEra[era] || "";
    }
  }

  function updateHero(payload) {
    const sourceCounts = Object.fromEntries(countBy(payload.records, (record) => record.sourceSheet));
    const totals = {
      all: payload.records.length,
      boston: payload.records.filter((record) => teamEra(record.team) === "boston").length,
      florida: payload.records.filter((record) => teamEra(record.team) === "florida").length,
      canada: payload.records.filter((record) => teamEra(record.team) === "canada").length,
    };
    document.getElementById("stat-records").textContent = payload.records.length;
    document.getElementById("stat-goals").textContent = sourceCounts["Goals & Games"] || 0;
    document.getElementById("stat-milestones").textContent = sourceCounts.Milestones || 0;
    document.getElementById("stat-history").textContent = sourceCounts["Road to History"] || 0;
    document.getElementById("stat-repeat").textContent = sourceCounts["Road to Repeat"] || 0;
    document.getElementById("stat-hfc").textContent = payload.records.filter(record => record.hockeyFightsCancer).length;
    document.getElementById("stat-warmups").textContent = sourceCounts["Warm-Up Pucks"] || 0;
    for (const [era, count] of Object.entries(totals)) {
      document.getElementById(`era-count-${era}`).textContent = count;
    }
  }

  function countBy(records, valueFor) {
    const counts = new Map();
    for (const record of records) {
      const value = valueFor(record);
      if (!value) continue;
      counts.set(value, (counts.get(value) || 0) + 1);
    }
    return [...counts.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
  }

  function decodedNames(record) {
    return (record.playerCodes || []).map((code) => {
      const player = state.players[code];
      return player ? `${code} ${player.name}` : code;
    });
  }

  function searchableText(record) {
    const source = (record.sourceData || []).flatMap((field) => [field.label, field.value, field.url]);
    return lower([JSON.stringify(record), displayDate(record.date), perfectionLine(record), categoryLabel(record.category), arenaLocation(record.arena), ...source, ...decodedNames(record)].join(" "));
  }

  function filteredRecords() {
    const query = lower(elements.search.value);
    return state.records.filter((record) => {
      if (state.videoOnly && !embedUrl(record)) return false;
      if (elements.team.value && record.team !== elements.team.value) return false;
      if (elements.sheet.value === "Hockey Fights Cancer" ? !record.hockeyFightsCancer : elements.sheet.value && record.sourceSheet !== elements.sheet.value) return false;
      if (elements.category.value === "Perfection Line") {
        if (!perfectionLine(record)) return false;
      } else if (elements.category.value && record.category !== elements.category.value) return false;
      if (elements.arena.value && record.arena !== elements.arena.value) return false;
      if (elements.puck.value && puckTypeLabel(record.puckType) !== elements.puck.value) return false;
      return !query || searchableText(record).includes(query);
    });
  }

  function sortedRecords(records) {
    const direction = state.sortDirection === "asc" ? 1 : -1;
    return [...records].sort((left, right) => {
      let leftValue = left[state.sortKey];
      let rightValue = right[state.sortKey];
      if (state.sortKey === "location") {
        leftValue = arenaLocation(left.arena);
        rightValue = arenaLocation(right.arena);
      }
      if (state.sortKey === "date") {
        if (!left.date || !right.date) return !left.date && !right.date ? left.inventoryId - right.inventoryId : !left.date ? 1 : -1;
        leftValue = dateValue(leftValue);
        rightValue = dateValue(rightValue);
      }
      if (state.sortKey === "inventoryId") {
        leftValue = Number(leftValue);
        rightValue = Number(rightValue);
      }
      if (typeof leftValue === "number" && typeof rightValue === "number") return (leftValue - rightValue) * direction;
      return normalize(leftValue).localeCompare(normalize(rightValue), undefined, { numeric: true, sensitivity: "base" }) * direction;
    });
  }

  function cell(text, className = "") {
    const td = document.createElement("td");
    td.textContent = text || "—";
    if (className) td.className = className;
    return td;
  }

  function opponentLogo(record) {
    const code = OPPONENT_CODES[record.opponent] || "NHL";
    const logo = document.createElement("span");
    logo.className = "marchand-opponent-logo";
    if (code === "SWE") logo.classList.add("marchand-opponent-logo-sweden");
    const fallback = document.createElement("span");
    fallback.textContent = code;
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("load", () => { fallback.hidden = true; }, { once: true });
    image.addEventListener("error", () => { image.remove(); }, { once: true });
    image.src = code === "SWE" ? SWEDEN_CREST : `https://assets.nhle.com/logos/nhl/svg/${code}_light.svg`;
    logo.append(image, fallback);
    return logo;
  }

  function opponentCell(record) {
    const td = document.createElement("td");
    const opponent = document.createElement("span");
    opponent.className = "marchand-opponent";
    const name = document.createElement("strong");
    name.textContent = record.opponent || "Not recorded";
    opponent.append(opponentLogo(record), name);
    td.append(opponent);
    return td;
  }

  function tablePlayerCodes(record) {
    const codes = [...(record.playerCodes || [])];
    if (record.sourceSheet === "Goals & Games" && !codes.includes("BM63")) codes.unshift("BM63");
    return [...new Set(codes)];
  }

  function playerHeadshot(player, code, record) {
    if (!player) return "";
    if (code !== "BM63") return player.headshot || "";
    return player.headshotsByEra?.[teamEra(record?.team)] || player.headshot || "";
  }

  function playerChip(code, record) {
    const player = state.players[code];
    const headshot = playerHeadshot(player, code, record);
    const chip = document.createElement("span");
    chip.className = "marchand-player-chip";
    chip.dataset.player = code;
    chip.dataset.era = teamEra(record?.team);
    chip.title = player?.name || code;
    chip.setAttribute("aria-label", player ? `${code}, ${player.name}` : code);
    const portrait = document.createElement("span");
    portrait.className = "marchand-player-chip-portrait";
    const fallback = document.createElement("span");
    fallback.textContent = code.slice(0, 2).toUpperCase();
    portrait.append(fallback);
    if (headshot) {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("load", () => { fallback.hidden = true; }, { once: true });
      image.addEventListener("error", () => { image.remove(); }, { once: true });
      image.src = headshot;
      portrait.append(image);
    }
    const label = document.createElement("strong");
    label.textContent = code;
    chip.append(portrait, label);
    return chip;
  }

  function playersCell(record) {
    const td = document.createElement("td");
    td.className = "marchand-players-cell";
    const codes = tablePlayerCodes(record);
    if (!codes.length) {
      const teamArtifact = document.createElement("span");
      teamArtifact.className = "marchand-team-artifact";
      teamArtifact.textContent = "Team artifact";
      td.append(teamArtifact);
      return td;
    }
    const roster = document.createElement("span");
    roster.className = "marchand-player-roster";
    roster.append(...codes.map((code) => playerChip(code, record)));
    td.append(roster);
    if (perfectionLine(record)) {
      const badge = document.createElement("span");
      badge.className = "marchand-line-badge";
      badge.textContent = perfectionLine(record);
      td.append(badge);
    }
    return td;
  }

  function artifactPhotos(record) {
    const registeredPhotos = state.photos[record.inventoryId];
    const physical = record.imageDisplay === false ? [] : Array.isArray(registeredPhotos)
      ? registeredPhotos.filter((photo) => normalize(photo.url) && normalize(photo.label))
      : normalize(record.imageUrl) ? [{ label: "Front", url: record.imageUrl }] : [];
    const mapping = state.gamePhotos.artifacts?.[record.key];
    const gamePhoto = mapping?.displaySelected !== false && mapping?.inventoryId === record.inventoryId ? state.gamePhotos.assets?.[mapping.assetId] : null;
    const photos = gamePhoto?.role === "game_reference" && normalize(gamePhoto.url)
      ? [...physical, { ...gamePhoto, artifactDate: mapping.artifactDate, photoDate: mapping.photoDate }]
      : physical;
    // Only the apex host redirects these two historical photo paths to R2.
    // Keep the registered paths intact and resolve copies for www visitors.
    if (globalThis.location?.hostname !== "www.tlpt.org") return photos;
    const mediaUrl = path => path?.startsWith("images/pucks/") || path?.startsWith("images/marchand-games/")
      ? "https://media.tlpt.org/" + path : path;
    return photos.map(photo => ({
      ...photo, url: mediaUrl(photo.url), thumbnailUrl: mediaUrl(photo.thumbnailUrl)
    }));
  }

  function renderRows(records) {
    const fragment = document.createDocumentFragment();
    for (const record of records) {
      const row = document.createElement("tr");
      row.dataset.team = teamEra(record.team);

      row.append(cell(String(record.inventoryId), "marchand-id"));

      const deepDiveCell = document.createElement("td");
      deepDiveCell.className = "marchand-deep-dive-cell";
      const deepDive = document.createElement("button");
      deepDive.type = "button";
      deepDive.className = "marchand-deep-dive-button";
      deepDive.setAttribute("aria-label", `Deep dive into artifact ${record.inventoryId}`);
      deepDive.title = `Deep Dive · Artifact ${record.inventoryId}`;
      deepDive.innerHTML = "<span>Deep</span><span>Dive</span>";
      const frontPhoto = artifactPhotos(record).find((photo) => normalize(photo.label).toLowerCase() === "front");
      if (frontPhoto) {
        const portrait = document.createElement("img");
        portrait.alt = "";
        portrait.loading = "lazy";
        portrait.addEventListener("load", () => {
          portrait.hidden = false;
          deepDive.classList.toggle("has-puck-photo", true);
        });
        portrait.addEventListener("error", () => {
          portrait.hidden = true;
          deepDive.classList.toggle("has-puck-photo", false);
        });
        portrait.src = normalize(frontPhoto.thumbnailUrl) || frontPhoto.url;
        orientPuckPhoto(portrait, frontPhoto);
        deepDive.append(portrait);
      }
      deepDive.addEventListener("click", () => openArtifact(record));
      deepDiveCell.append(deepDive);
      row.append(deepDiveCell);

      row.append(cell(displayDate(record.date), "marchand-date"));
      row.append(opponentCell(record));
      row.append(cell(record.arena, record.arena ? "" : "marchand-muted"));
      row.append(cell(arenaLocation(record.arena), "marchand-location"));
      row.append(playersCell(record));

      const puckCell = document.createElement("td");
      puckCell.className = "marchand-puck-cell";
      const puckPill = document.createElement("span");
      const presentation = puckPresentation(record);
      puckPill.className = "marchand-puck-symbol";
      puckPill.textContent = presentation.emoji || "—";
      puckPill.setAttribute("role", "img");
      puckPill.setAttribute("aria-label", presentation.label);
      puckPill.title = presentation.label;
      puckCell.append(puckPill);
      row.append(puckCell);

      const watchCell = document.createElement("td");
      watchCell.className = "marchand-watch-cell";
      const watch = document.createElement("button");
      watch.type = "button";
      watch.className = "marchand-watch-button";
      watch.disabled = !embedUrl(record);
      watch.setAttribute("aria-label", embedUrl(record) ? `Watch video for artifact ${record.inventoryId}` : `No film available for artifact ${record.inventoryId}`);
      watch.innerHTML = embedUrl(record)
        ? '<span aria-hidden="true">🎥</span><span class="visually-hidden">Watch</span>'
        : '<span aria-hidden="true">—</span><span class="visually-hidden">No film</span>';
      if (embedUrl(record)) watch.addEventListener("click", () => openVideo(record));
      watchCell.append(watch);
      row.append(watchCell);
      fragment.append(row);
    }
    elements.tableBody.replaceChildren(fragment);
  }

  function updateSortLabels() {
    for (const button of document.querySelectorAll("[data-sort]")) {
      const active = button.dataset.sort === state.sortKey;
      button.querySelector("span").textContent = active ? (state.sortDirection === "asc" ? "↑" : "↓") : "↕";
      const th = button.closest("th");
      if (active) th.setAttribute("aria-sort", state.sortDirection === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    }
  }

  function render() {
    elements.body.dataset.hfc = String(elements.sheet.value === "Hockey Fights Cancer");
    state.filtered = sortedRecords(filteredRecords());
    const count = state.filtered.length;
    elements.resultCount.textContent = count;
    elements.status.textContent = `${count} of ${state.records.length} artifacts on display.`;
    elements.status.className = "visually-hidden";
    elements.tableShell.hidden = count === 0;
    elements.empty.hidden = count !== 0;
    renderRows(state.filtered);
    updateSortLabels();
    elements.historyStory.hidden = elements.sheet.value !== "Road to History" && elements.category.value !== "Road to History";
    elements.repeatStory.hidden = elements.sheet.value !== "Road to Repeat" && elements.category.value !== "Road to Repeat";
    updateStatFilters();
  }

  function resetFilterValues() {
    state.videoOnly = false;
    elements.search.value = "";
    elements.team.value = "";
    elements.sheet.value = "";
    elements.category.value = "";
    elements.arena.value = "";
    elements.puck.value = "";
    setEra("all", false);
  }

  function clearFilters() {
    resetFilterValues();
    render();
  }

  function updateStatFilters() {
    const hasOtherFilters = Boolean(elements.search.value || elements.team.value || elements.category.value || elements.arena.value || elements.puck.value);
    for (const button of document.querySelectorAll("[data-collection-filter]")) {
      const filter = button.dataset.collectionFilter;
      const active = filter === "all"
        ? !hasOtherFilters && !elements.sheet.value && !state.videoOnly
        : filter === "video" ? state.videoOnly : elements.sheet.value === filter;
      button.setAttribute("aria-pressed", String(active));
    }
  }

  function selectStatFilter(filter) {
    resetFilterValues();
    state.videoOnly = filter === "video";
    if (filter !== "all" && filter !== "video") elements.sheet.value = filter;
    if (filter === "Road to History") {
      setEra("boston");
      state.sortKey = "date";
      state.sortDirection = "asc";
    }
    if (filter === "Road to Repeat") {
      setEra("florida");
      state.sortKey = "date";
      state.sortDirection = "asc";
    }
    render();
    elements.archiveTitle.focus({ preventScroll: true });
    elements.archiveTitle.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  function embedUrl(record) {
    if (record.videoProvider === "youtube") return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(record.videoId)}?rel=0`;
    if (record.videoProvider === "nhl") return `https://players.brightcove.net/6415718365001/default_default/index.html?videoId=${encodeURIComponent(record.videoId)}&autoplay=false&muted=false&applicationId=nhl`;
    return "";
  }

  function sourceVideoUrl(record) {
    // NHL's numeric/legacy landing pages can be blank or 404 while the video
    // remains available. Open the official NHL-hosted player for source playback.
    return record.videoProvider === "nhl" ? embedUrl(record) : record.videoUrl;
  }

  function createCrest(era, className = "") {
    const crest = document.createElement("span");
    crest.className = `marchand-crest marchand-crest-${era} ${className}`.trim();
    if (era === "canada") {
      const image = document.createElement("img");
      image.src = TEAM_CANADA_CREST;
      image.alt = "Hockey Canada crest";
      crest.append(image);
      return crest;
    }
    const team = era === "florida" ? { code: "FLA", name: "Florida Panthers" } : { code: "BOS", name: "Boston Bruins" };
    const image = document.createElement("img");
    image.src = `https://assets.nhle.com/logos/nhl/svg/${team.code}_light.svg`;
    image.alt = `${team.name} logo`;
    crest.append(image);
    return crest;
  }

  function addFact(label, value) {
    if (value == null || normalize(value) === "") return;
    const fact = document.createElement("div");
    fact.className = "marchand-fact";
    const factLabel = document.createElement("span");
    factLabel.textContent = label;
    const factValue = document.createElement("strong");
    factValue.textContent = String(value);
    fact.append(factLabel, factValue);
    elements.dialogFacts.append(fact);
  }

  function opponentIdentity(record) {
    const identity = document.createElement("div");
    identity.className = "marchand-opponent-fact-value";
    const crest = opponentLogo(record);
    crest.classList.add("marchand-opponent-logo-compact");
    const name = document.createElement("strong");
    name.textContent = record.opponent;
    identity.append(crest, name);
    return identity;
  }

  function addOpponentFact(record) {
    if (!record.opponent) return;
    const fact = document.createElement("div");
    fact.className = "marchand-fact marchand-fact-opponent";
    const factLabel = document.createElement("span");
    factLabel.textContent = "Opponent";
    const factValue = opponentIdentity(record);
    fact.append(factLabel, factValue);
    elements.dialogFacts.append(fact);
  }

  function createGoalieCard(record) {
    const name = record.goalieScoredAgainst;
    if (!name || name === "Empty net (no goaltender)") return null;
    const player = state.goalies[name];
    const card = document.createElement("article");
    card.className = "marchand-person-card";
    card.dataset.role = "goalie";
    const portrait = document.createElement("span");
    portrait.className = "marchand-person-portrait";
    const initials = () => { portrait.textContent = name.split(/[ -]/).map((part) => part[0]).slice(0, 2).join(""); };
    if (player?.headshot) {
      const img = document.createElement("img");
      img.src = player.headshot;
      img.alt = `${name} Headshot`;
      img.loading = "lazy";
      img.addEventListener("error", initials, { once: true });
      portrait.append(img);
    } else initials();
    const copy = document.createElement("span");
    copy.className = "marchand-person-copy";
    const label = document.createElement("small");
    label.textContent = "Goalie Scored Against";
    const title = document.createElement("strong");
    title.textContent = name;
    const detail = document.createElement("span");
    detail.textContent = `${record.opponent} · G`;
    copy.append(label, title, detail);
    card.append(portrait, copy);
    return card;
  }

  function createPersonnelCard(code, role, record) {
    const player = state.players[code];
    const headshot = playerHeadshot(player, code, record);
    const card = document.createElement("article");
    card.className = "marchand-person-card";
    card.dataset.player = code;
    card.dataset.era = teamEra(record?.team);
    const portrait = document.createElement("span");
    portrait.className = "marchand-person-portrait";
    if (headshot) {
      const image = document.createElement("img");
      image.src = headshot;
      image.alt = `${player.name} headshot`;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        image.remove();
        portrait.textContent = code.slice(0, 2).toUpperCase();
      }, { once: true });
      portrait.append(image);
    } else {
      portrait.textContent = code === "Unassisted" ? "—" : code.slice(0, 2).toUpperCase();
    }
    const copy = document.createElement("span");
    copy.className = "marchand-person-copy";
    const roleLabel = document.createElement("small");
    roleLabel.textContent = role;
    const name = document.createElement("strong");
    name.textContent = player?.name || code;
    const detail = document.createElement("span");
    detail.textContent = player ? `${code} · #${player.sourceNumber}${player.position ? ` · ${player.position}` : ""}` : "Recorded in source workbook";
    copy.append(roleLabel, name, detail);
    card.append(portrait, copy);
    return card;
  }

  function renderPersonnel(record) {
    const personnel = [];
    if (record.category === "Game-Used Puck") personnel.push(["BM63", "Collection Subject"]);
    const nonGoalPoint = ["Assist", "RS Point"].includes(record.category);
    if (record.recordedScorer || record.scorerCode || (record.sourceSheet === "Goals & Games" && record.category !== "Game-Used Puck")) {
      const normalizedScorer = record.recordedScorer && (Object.keys(state.players).find((code) => state.players[code].name === record.recordedScorer) || record.recordedScorer);
      const scorer = record.scorerCode || normalizedScorer || (nonGoalPoint ? record.notes?.match(/\bon ([A-Za-z]{1,3}\d{1,2}) goal\b/i)?.[1] : "BM63");
      if (scorer) personnel.push([scorer, "Goal Scorer"]);
      else personnel.push(["BM63", "Collection Subject"]);
    }
    if (record.primaryAssist) personnel.push([record.primaryAssist, "Primary Assist"]);
    if (record.secondaryAssist) personnel.push([record.secondaryAssist, "Secondary Assist"]);
    if (!personnel.length) {
      for (const code of record.playerCodes || []) personnel.push([code, code === "BM63" ? "Collection subject" : "Player in this record"]);
    }
    const seen = new Set();
    const unique = personnel.filter(([code]) => {
      if (code === "Unassisted" || seen.has(code)) return false;
      seen.add(code);
      return true;
    });
    const cards = unique.map(([code, role]) => createPersonnelCard(code, role, record));
    if (record.sourceSheet === "Goals & Games" || record.scorerCode || record.recordedScorer) {
      const goalie = createGoalieCard(record);
      if (goalie) cards.push(goalie);
    }
    elements.personnel.hidden = cards.length === 0;
    elements.personnelTitle.textContent = "Players Involved";
    elements.personnelGrid.replaceChildren(...cards);
  }

  function renderAuthentication(record) {
    const panel = document.getElementById("artifact-authentication");
    const links = document.getElementById("artifact-authentication-links");
    const instructions = document.getElementById("artifact-authentication-instructions");
    links.replaceChildren();
    instructions.textContent = record.authenticationLookupInstructions || "";
    const entries = [
      [record.authenticationIssuer, record.authenticationSerial, record.authenticationRecordUrl],
      [record.authenticationAlternateIssuer, record.authenticationAlternateSerial, record.authenticationAlternateRecordUrl],
    ];
    for (const [issuer, serial, url] of entries) {
      if (!/^https?:\/\//i.test(url || "")) continue;
      const row = document.createElement("div");
      row.className = "marchand-authentication-record";
      const identity = document.createElement("strong");
      identity.textContent = [issuer || "Authentication hologram", serial].filter(Boolean).join(" · ");
      const link = document.createElement("a");
      link.href = canonicalMediaUrl(url);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Look Up Authentication Record";
      row.append(identity, link);
      if (serial) {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.textContent = "Copy Hologram Number";
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(String(serial));
            copy.textContent = "Hologram Number Copied";
          } catch {
            copy.textContent = `Select and copy ${serial}`;
          }
        });
        row.append(copy);
      }
      links.append(row);
    }
    panel.hidden = links.children.length === 0;
  }

  function renderSourceRecord(record) {
    elements.provenance.textContent = `${collectionWing(record.sourceSheet)} · Artifact No. ${record.inventoryId}`;
    const fragment = document.createDocumentFragment();
    for (const field of record.sourceData || []) {
      if (/image|filename|authentication evidence|workflow|intake date|last updated/i.test(field.label)) continue;
      const sourceValue = String(field.value ?? "").trim();
      if ((!sourceValue || /^[-–—]+$/.test(sourceValue)) && !String(field.url ?? "").trim()) continue;
      const item = document.createElement("div");
      item.className = "marchand-source-field";
      const label = document.createElement("span");
      label.textContent = field.label === "Score" ? "Final Result" : field.label;
      let value;
      const playerField = /assist|goalie|player|scorer/i.test(field.label);
      if (field.label === "Opponent") {
        value = opponentIdentity({ ...record, opponent: sourceValue });
      } else if (field.url && !playerField) {
        value = document.createElement("a");
        value.href = field.url === record.videoUrl ? sourceVideoUrl(record) : canonicalMediaUrl(field.url);
        value.target = "_blank";
        value.rel = "noopener noreferrer";
        value.textContent = /Authentication Record URL$/.test(field.label) ? "Look Up Authentication Record" : `${field.value || "Open video"} ↗`;
      } else {
        value = document.createElement("strong");
        const player = state.players[field.value];
        const shown = field.label === "Date"
          ? displayDate(field.value)
          : (field.label === "Category" ? categoryLabel(field.value) : puckTypeLabel(field.value));
        if (field.label === "Puck Type") value.textContent = puckLabel(record);
        else if (field.label === "Goalie Scored Against") value.textContent = goalieLabel(record) || "—";
        else if (field.label === "Goal Type") value.textContent = goalTypeLabel(field.value) || "—";
        else if (field.label === "Notes" && record.publicNotes !== undefined) value.textContent = record.publicNotes;
        else if (field.label === "Authentication Notes" && record.publicAuthenticationNotes !== undefined) value.textContent = record.publicAuthenticationNotes;
        else if (field.label === "Category" && ["Assist", "RS Point"].includes(record.category)) value.textContent = `🍎 ${shown}`;
        else value.textContent = player && /assist/i.test(field.label) ? `${field.value} — ${player.name}` : shown ?? "—";
      }
      item.append(label, value);
      fragment.append(item);
    }
    elements.sourceGrid.replaceChildren(fragment);
  }

  function showPuckPlaceholder(record) {
    renderGamePhotoCredit(null);
    elements.puckImage.classList.toggle("is-game-reference", false);
    elements.puckCaption.classList.toggle("is-game-reference", false);
    document.getElementById("artifact-coa-full-size").hidden = true;
    elements.puckImage.hidden = true;
    elements.puckImage.removeAttribute("src");
    elements.puckImage.alt = "";
    elements.puckPlaceholder.hidden = false;
    elements.puckPhotoId.textContent = `Artifact No. ${record.inventoryId}`;
    elements.puckCaption.textContent = `Artifact No. ${record.inventoryId}`;
  }

  function renderGamePhotoCredit(photo) {
    const container = elements.gamePhotoCredit;
    container.replaceChildren();
    container.hidden = photo?.role !== "game_reference";
    if (container.hidden) return;
    const credit = document.createElement("span");
    credit.textContent = photo.credit || "Source credit";
    const source = document.createElement("a");
    source.textContent = "Source ↗";
    source.href = photo.sourceUrl;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    container.append(credit, source);
    if (photo.licenseUrl) {
      const license = document.createElement("a");
      license.textContent = photo.license;
      license.href = photo.licenseUrl;
      license.target = "_blank";
      license.rel = "noopener noreferrer";
      container.append(license);
    }
  }

  function renderPuckPhoto(record) {
    elements.puckImage.onerror = null;
    elements.puckViews.replaceChildren();
    elements.puckViews.hidden = true;
    const photos = artifactPhotos(record);
    if (!photos.length) {
      showPuckPlaceholder(record);
      return;
    }
    const buttons = [];
    const selectPhoto = (photo, index) => {
      const certificateLink = document.getElementById("artifact-coa-full-size");
      const isCertificate = /^COA(?: \d+)?$/.test(photo.label);
      certificateLink.hidden = !isCertificate;
      if (isCertificate) certificateLink.href = photo.url;
      else certificateLink.removeAttribute("href");
      elements.puckPhotoId.textContent = `Artifact No. ${record.inventoryId}`;
      elements.puckPlaceholder.hidden = true;
      elements.puckImage.hidden = false;
      const isGameReference = photo.role === "game_reference";
      elements.puckImage.classList.toggle("is-game-reference", isGameReference);
      elements.puckCaption.classList.toggle("is-game-reference", isGameReference);
      elements.puckImage.alt = isGameReference
        ? `Artifact ${record.inventoryId} — game reference — ${photo.caption}`
        : `Artifact ${record.inventoryId} — ${puckTypeLabel(record.puckType)} — ${photo.label}`;
      const photoDate = isGameReference ? ` · ${displayDate(photo.photoDate)}` : "";
      const rescheduled = isGameReference && photo.photoDate !== photo.artifactDate
        ? ` Rescheduled game; original collection date ${displayDate(photo.artifactDate)}.` : "";

      elements.puckCaption.textContent = `Artifact No. ${record.inventoryId} · ${photo.label} · ${index + 1} of ${photos.length}${photoDate}${photo.caption ? ` — ${photo.caption}` : ""}${rescheduled}`;
      renderGamePhotoCredit(photo);
      for (const [buttonIndex, button] of buttons.entries()) button.setAttribute("aria-pressed", String(buttonIndex === index));
      elements.puckImage.onerror = () => {
        showPuckPlaceholder(record);
        elements.puckCaption.textContent = `${photo.label} photo unavailable. Please try another view.`;
      };
      elements.puckImage.src = photo.url;
      orientPuckPhoto(elements.puckImage, photo);
    };
    for (const [index, photo] of photos.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", `Show ${photo.label.toLowerCase()} photo of artifact ${record.inventoryId}`);
      button.setAttribute("aria-controls", "artifact-puck-image");
      if (photo.role === "game_reference") button.className = "marchand-game-reference-view";
      const thumbnail = document.createElement("img");
      thumbnail.src = photo.thumbnailUrl || photo.url;
      orientPuckPhoto(thumbnail, photo);
      thumbnail.alt = "";
      thumbnail.loading = "lazy";
      const label = document.createElement("span");
      label.textContent = photo.label;
      button.append(thumbnail, label);
      button.addEventListener("click", () => {
        selectPhoto(photo, index);
        if (photo.role === "game_reference") elements.puckImage.scrollIntoView({ block: "nearest", behavior: "auto" });
      });
      buttons.push(button);
      elements.puckViews.append(button);
    }
    const hasPhysicalPuckPhoto = photos.some((photo) => photo.role !== "game_reference");
    elements.puckViews.hidden = photos.length < 2 && hasPhysicalPuckPhoto;
    if (hasPhysicalPuckPhoto) selectPhoto(photos[0], 0);
    else {
      showPuckPlaceholder(record);
      for (const button of buttons) button.setAttribute("aria-pressed", "false");
    }
  }

  function orientPuckPhoto(image, photo) {
    const angle = Number.isFinite(photo.rotation) ? photo.rotation : 0;
    image.style.transform = angle ? `rotate(${angle}deg)` : "";
  }

  function closeArtifact() {
    elements.videoFrame.removeAttribute("src");
    if (elements.dialog.open) elements.dialog.close();
  }

  function updatePuckNavigation(record) {
    const index = state.filtered.findIndex((entry) => entry.key === record.key);
    renderPuckNavigationButton(elements.previousPuck, index > 0 ? state.filtered[index - 1] : null, -1);
    renderPuckNavigationButton(elements.nextPuck, index >= 0 ? state.filtered[index + 1] : null, 1);
    elements.navigationPosition.textContent = index < 0
      ? "This puck is outside the current filters."
      : `Puck ${index + 1} of ${state.filtered.length} in this view`;
  }

  function renderPuckNavigationButton(button, destination, direction) {
    const label = direction < 0 ? "Previous Puck" : "Next Puck";
    button.disabled = !destination;
    button.title = destination ? `${label} · Artifact ${destination.inventoryId} · ${destination.description}` : `No ${label.toLowerCase()} in this view`;
    button.setAttribute("aria-label", destination ? `${label}: Artifact ${destination.inventoryId}` : label);
    const icon = document.createElement("span");
    icon.className = "marchand-nav-puck";
    icon.setAttribute("aria-hidden", "true");
    const arrow = document.createElement("span");
    arrow.className = "marchand-nav-arrow";
    arrow.textContent = direction < 0 ? "←" : "→";
    const front = destination && artifactPhotos(destination).find(photo => normalize(photo.label).toLowerCase() === "front");
    if (front) {
      const image = document.createElement("img");
      image.alt = "";
      image.hidden = true;
      image.addEventListener("load", () => {
        image.hidden = false;
        icon.classList.toggle("has-puck-photo", true);
      });
      image.addEventListener("error", () => {
        image.hidden = true;
        icon.classList.toggle("has-puck-photo", false);
      });
      image.src = normalize(front.thumbnailUrl) || front.url;
      orientPuckPhoto(image, front);
      icon.append(image);
    }
    icon.append(arrow);
    const caption = document.createElement("span");
    caption.textContent = label;
    button.replaceChildren(icon, caption);
  }

  function navigatePuck(direction) {
    const index = state.filtered.findIndex((record) => record.key === state.activeArtifactKey);
    const record = index < 0 ? null : state.filtered[index + direction];
    if (!record) return;
    openArtifact(record);
    const pressed = direction < 0 ? elements.previousPuck : elements.nextPuck;
    if (pressed.disabled) (direction < 0 ? elements.nextPuck : elements.previousPuck).focus();
  }

  function closeVideo() {
    elements.watchFrame.removeAttribute("src");
    if (elements.watchDialog.open) elements.watchDialog.close();
  }

  function openVideo(record) {
    const playerUrl = embedUrl(record);
    if (!playerUrl) return;
    elements.watchDialog.dataset.team = teamEra(record.team);
    elements.watchDialog.dataset.hfc = String(Boolean(record.hockeyFightsCancer));
    elements.watchDialogTitle.textContent = recordTitle(record);
    elements.watchDialogSubtitle.textContent = [displayDate(record.date), record.team, record.opponent, record.arena].filter(Boolean).join(" · ");
    elements.watchFrame.src = playerUrl;
    elements.watchFrame.title = `${recordTitle(record)} video`;
    elements.watchSource.href = sourceVideoUrl(record);
    elements.watchSource.target = "_blank";
    elements.watchSource.rel = "noopener noreferrer";
    if (typeof elements.watchDialog.showModal === "function") elements.watchDialog.showModal();
    else elements.watchDialog.setAttribute("open", "");
  }

  function renderGameStory(record) {
    const story = state.stories[record.key];
    renderGameStats(story?.gameId);
    elements.storyTitle.textContent = story?.title || "Game story coming soon";
    elements.storyCopy.replaceChildren();
    elements.storySources.replaceChildren();
    for (const copy of story?.paragraphs || ["The verified artifact details are listed below. A researched game narrative has not yet been added for this puck."]) {
      const paragraph = document.createElement("p");
      paragraph.textContent = copy;
      elements.storyCopy.append(paragraph);
    }
    for (const source of story?.sources || []) {
      const approvedArtifactEvidence = record.inventoryId === 50 && [
        "https://media.tlpt.org/images/pucks/50/coa.webp",
        "https://www.espn.com/nhl/game/_/gameId/310502015/bruins-flyers"
      ].includes(source.url);
      const approvedRescheduleSource = record.inventoryId === 705 && source.url === "https://www.boston.com/things-to-do/events/bruins-bringing-the-fight-to-cancer-and-the-carolina-hurricanes/";
      const approvedBloodyNoseReport = record.inventoryId === 31 && source.url === "https://www.sportsnet.ca/nhl/article/marchand-bloodied-scores-twice-bruins-win-capitals/";
      if (!approvedArtifactEvidence && !approvedRescheduleSource && !approvedBloodyNoseReport && !/^https:\/\/(?:[a-z0-9-]+\.)*nhle?\.com\//i.test(source.url)) continue;
      const link = document.createElement("a");
      link.href = source.url;
      link.textContent = source.label;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      elements.storySources.append(link);
    }
    elements.storyReferences.hidden = !elements.storySources.children.length;
    elements.storyReferences.open = false;
  }

  function renderGameStats(gameId) {
    const section = document.getElementById("artifact-game-stats");
    const rows = document.getElementById("artifact-game-stats-rows");
    const status = document.getElementById("artifact-game-stats-status");
    const source = document.getElementById("artifact-game-stats-source");
    const game = state.gameStats[gameId];
    rows.replaceChildren();
    section.hidden = !game;
    status.textContent = !game ? "Game stats unavailable." : game.status === "Did Not Play" ? "Did Not Play" : "Full-game totals · Brad Marchand";
    source.hidden = !game?.sources?.length;
    if (game?.sources?.length) source.href = game.sources.at(-1).url;
    if (!game || game.status === "Did Not Play") return;
    const groups = [
      [["Goals", "goals"], ["Assists", "assists"], ["Points", "points"], ["Shots", "shots"]],
      [["Total TOI", "totalToi"], ["Even Strength", "evenStrengthToi"], ["Power Play", "powerPlayToi"], ["Short-Handed", "shortHandedToi"]],
      [["Shifts", "shifts"], ["+/−", "plusMinus"], ["Hits", "hits"], ["Blocks", "blockedShots"], ["PIM", "penaltyMinutes"]],
    ];
    if (game.extraStats) groups.push(
      [["Average shift", "average_shift"], ["Shot attempts", "total_shot_attempts"], ["Attempts blocked", "shot_attempts_blocked"], ["Missed shots", "missed_shots"]],
      [["Shooting %", "shooting_percentage"], ["Giveaways", "giveaways"], ["Takeaways", "takeaways"], ["Penalties", "penalties"]],
      [["Faceoff wins", "faceoffs_won"], ["Faceoff losses", "faceoffs_lost"], ["Faceoff attempts", "faceoff_attempts"], ["Faceoff win %", "faceoff_percentage"]],
      [["EV goals", "even_strength_goals"], ["PP goals", "powerPlayGoals"], ["SH goals", "shorthanded_goals"]],
      [["EV assists", "even_strength_assists"], ["PP assists", "power_play_assists"], ["SH assists", "shorthanded_assists"]]
    );
    const allStats = { ...game.stats, ...game.extraStats };
    for (const group of groups) {
      const list = document.createElement("dl");
      list.className = "marchand-boxscore-row";
      for (const [label, key] of group) {
        const cell = document.createElement("div");
        const term = document.createElement("dt");
        const value = document.createElement("dd");
        term.textContent = label;
        const stat = allStats[key];
        value.textContent = stat == null ? "—" : key === "plusMinus" && stat > 0 ? `+${stat}` : String(stat).replace(/^0(?=\d:)/, "");
        if (stat == null) value.setAttribute("aria-label", "Unavailable");
        cell.append(term, value);
        list.append(cell);
      }
      rows.append(list);
    }
  }

  function openArtifact(record) {
    state.activeArtifactKey = record.key;
    updatePuckNavigation(record);
    const era = teamEra(record.team);
    elements.dialog.dataset.team = era;
    elements.dialog.dataset.hfc = String(Boolean(record.hockeyFightsCancer));
    elements.dialogCrest.replaceChildren(createCrest(era));
    elements.dialogNumber.textContent = `Artifact No. ${record.inventoryId}`;
    elements.dialogTeam.textContent = record.team || "Collection";
    elements.dialogTitle.textContent = recordTitle(record);
    elements.dialogSubtitle.textContent = [displayDate(record.date), record.arena, record.opponent].filter(Boolean).join(" · ");
    document.getElementById("artifact-hfc-logo").hidden = !record.hockeyFightsCancer;
    elements.dialogFacts.replaceChildren();
    renderPuckPhoto(record);
    renderGameStory(record);

    addFact("Collection wing", collectionWing(record.sourceSheet));
    addFact("Team", record.team);
    addFact("Category", `${["Assist", "RS Point"].includes(record.category) ? "🍎 " : ""}${categoryLabel(record.category)}`);
    addFact("Puck type", puckLabel(record));
    addFact("Date", displayDate(record.date));
    addFact("Arena", record.arena);
    addFact("City / region", arenaLocation(record.arena));
    addOpponentFact(record);
    addFact("Home / road", record.homeRoad);
    addFact(statLabel("Career", record.careerStatBasis), record.careerStat == null ? "" : `#${record.careerStat}`);
    addFact(statLabel("Season", record.seasonStatBasis), record.seasonStat == null ? "" : `#${record.seasonStat}`);
    addFact("Game number", record.game);
    addFact("Playoff round", record.playoffRound);
    addFact("Series after game", record.seriesRecord);
    addFact("Playoff record", record.playoffRecord);
    addFact("Season record", record.seasonRecord);
    addFact("Season points", record.points);
    addFact("Period", record.period);
    addFact("Time", record.time);
    addFact("Goal Type", recordGoalType(record));
    addFact("Line Combination", perfectionLine(record));
    addFact("Goalie Scored Against", goalieLabel(record));
    addFact("Final Result", record.score);
    addFact("Authentication", record.authenticationType === "Not Yet Documented" ? "" : record.authenticationType);

    renderAuthentication(record);
    renderPersonnel(record);
    renderSourceRecord(record);

    const collectionNotes = record.publicNotes ?? record.notes;
    elements.dialogNotes.hidden = !collectionNotes;
    elements.dialogNotes.textContent = collectionNotes
      ? `${record.sourceSheet === "Road to History" ? "Road to History detail" : "Collection note"}: ${collectionNotes}`
      : "";

    const playerUrl = embedUrl(record);
    elements.videoPanel.hidden = !playerUrl;
    elements.mediaGrid.classList.toggle("has-no-video", !playerUrl);
    if (playerUrl) {
      elements.videoFrame.src = playerUrl;
      elements.videoSource.href = sourceVideoUrl(record);
      elements.videoSource.target = "_blank";
      elements.videoSource.rel = "noopener noreferrer";
      elements.videoFrame.title = `${recordTitle(record)} video`;
    } else {
      elements.videoFrame.removeAttribute("src");
      elements.videoSource.removeAttribute("href");
    }

    if (!elements.dialog.open) {
      if (typeof elements.dialog.showModal === "function") elements.dialog.showModal();
      else elements.dialog.setAttribute("open", "");
      elements.dialogTitle.focus({ preventScroll: true });
    }
  }

  function showError() {
    elements.tableShell.hidden = true;
    elements.empty.hidden = true;
    elements.status.className = "marchand-loading marchand-error";
    const title = document.createElement("p");
    title.textContent = "The vault could not be opened.";
    const detail = document.createElement("small");
    detail.textContent = "Check your connection and try again.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Try again";
    retry.addEventListener("click", loadCollection, { once: true });
    elements.status.replaceChildren(title, detail, retry);
  }

  function validatePayload(payload) {
    return Boolean(payload?.meta && Array.isArray(payload.records)
      && payload.records.length === payload.meta.records
      && payload.records.every((record) => record.key && Number.isFinite(record.inventoryId) && Array.isArray(record.sourceData)));
  }

  function resolveArtifact(requestedKey) {
    // Active IDs win when an owner reuses a formerly vacant inventory number.
    const current = state.records.find((record) => record.key === requestedKey);
    if (current) return current;
    const aliases = { "goal-76": "goal-57", "goal-77": "goal-59", "milestone-343": "milestone-300", "history-510": "history-500", "hfc-717": "hfc-709", "goal-49": "milestone-342" };
    return state.records.find((record) => record.key === aliases[requestedKey]);
  }

  async function loadCollection() {
    elements.status.className = "marchand-loading";
    elements.status.innerHTML = '<span class="marchand-loader-puck" aria-hidden="true">63</span><p>Opening the vault…</p>';
    try {
      const [collectionResponse, playersResponse] = await Promise.all([
        fetch("data/marchand-pucks.json", { cache: "no-store" }),
        fetch("data/marchand-players.json", { cache: "no-store" }),
      ]);
      if (!collectionResponse.ok || !playersResponse.ok) throw new Error("Museum data request failed");
      const [payload, decoder] = await Promise.all([collectionResponse.json(), playersResponse.json()]);
      if (!validatePayload(payload) || !decoder?.players) throw new Error("Museum payload is invalid");
      state.records = payload.records;
      state.meta = payload.meta;
      state.players = decoder.players;
      state.photos = await fetch("data/marchand-photos.json", { cache: "no-store" })
        .then((result) => result.ok ? result.json() : {}).then((data) => data.artifacts || {}).catch(() => ({}));
      state.gamePhotos = await fetch("data/marchand-game-photos.json", { cache: "no-store" })
        .then((result) => result.ok ? result.json() : {}).then((data) => ({ assets: data.assets || {}, artifacts: data.artifacts || {} })).catch(() => ({ assets: {}, artifacts: {} }));
      state.goalies = await fetch("data/marchand-goalies.json", { cache: "no-store" })
        .then((result) => result.ok ? result.json() : {}).then((data) => data.goalies || {}).catch(() => ({}));
      state.stories = await fetch("data/marchand-stories.json", { cache: "no-store" })
        .then((result) => result.ok ? result.json() : {}).then((data) => data.artifacts || {}).catch(() => ({}));
      state.gameStats = await fetch("data/marchand-game-stats.json", { cache: "no-store" })
        .then((result) => result.ok ? result.json() : {}).then((data) => data.games || {}).catch(() => ({}));
      window.MarchandLabels.renderKey(document.getElementById("goal-type-key-items"));
      setOptions(elements.team, state.records, "team", "All teams");
      setOptions(elements.sheet, state.records, "sourceSheet", "All collection wings", collectionWing);
      setOptions(elements.category, [...state.records, { category: "Perfection Line" }], "category", "All categories", categoryLabel);
      setOptions(elements.arena, state.records, "arena", "All arenas");
      setOptions(elements.puck, state.records.map(record => ({ ...record, puckType: puckTypeLabel(record.puckType) })), "puckType", "All puck types", puckTypeLabel);
      updateHero(payload);
      const requestedEra = new URLSearchParams(window.location.search).get("team");
      if (["boston", "florida", "canada"].includes(requestedEra)) setEra(requestedEra);
      render();
      const requestedArtifact = new URLSearchParams(window.location.search).get("artifact");
      const linkedRecord = resolveArtifact(requestedArtifact);
      if (linkedRecord) openArtifact(linkedRecord);
    } catch (error) {
      console.error("Could not load Marchand collection:", error);
      showError();
    }
  }

  for (const control of [elements.team, elements.sheet, elements.category, elements.arena, elements.puck]) {
    control.addEventListener("change", () => {
      if (control === elements.team) setEra(teamEra(elements.team.value), false);
      render();
    });
  }
  elements.search.addEventListener("input", render);
  elements.clear.addEventListener("click", clearFilters);
  document.querySelector("[data-empty-reset]").addEventListener("click", clearFilters);

  for (const button of document.querySelectorAll("[data-collection-filter]")) {
    button.addEventListener("click", () => selectStatFilter(button.dataset.collectionFilter));
  }

  for (const button of document.querySelectorAll("[data-era-button]")) {
    button.addEventListener("click", () => {
      setEra(button.dataset.eraButton);
      render();
    });
  }

  for (const button of document.querySelectorAll("[data-sort]")) {
    button.addEventListener("click", () => {
      if (state.sortKey === button.dataset.sort) state.sortDirection = state.sortDirection === "asc" ? "desc" : "asc";
      else {
        state.sortKey = button.dataset.sort;
        state.sortDirection = button.dataset.sort === "date" ? "desc" : "asc";
      }
      render();
    });
  }

  elements.dialogClose.addEventListener("click", closeArtifact);
  elements.previousPuck.addEventListener("click", () => navigatePuck(-1));
  elements.nextPuck.addEventListener("click", () => navigatePuck(1));
  elements.dialog.addEventListener("close", () => elements.videoFrame.removeAttribute("src"));
  elements.dialog.addEventListener("click", (event) => {
    if (event.target !== elements.dialog) return;
    const bounds = elements.dialog.getBoundingClientRect();
    const inside = event.clientX >= bounds.left && event.clientX <= bounds.right
      && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    if (!inside) closeArtifact();
  });
  elements.watchDialogClose.addEventListener("click", closeVideo);
  elements.watchDialog.addEventListener("close", () => elements.watchFrame.removeAttribute("src"));
  elements.watchDialog.addEventListener("click", (event) => {
    if (event.target !== elements.watchDialog) return;
    const bounds = elements.watchDialog.getBoundingClientRect();
    const inside = event.clientX >= bounds.left && event.clientX <= bounds.right
      && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    if (!inside) closeVideo();
  });

  loadCollection();
})();
