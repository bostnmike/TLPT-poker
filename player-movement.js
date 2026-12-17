const DATA_URL = "data/generated/site-data.json";
const EVENT_HISTORY_URL = "data/generated/event-history.json";

let players = [];

const KNOWN_PLAYER_ALIASES = {
  "buffalomike": ["mike-g", "mikeg", "buffalo mike"],
  "ai-dave": ["a.i. dave", "ai dave", "aidave"],
  "nasa-al": ["nasa al", "nasaal"],
  "li-fo": ["lifo", "li fo"],
  "providencemike": ["providence mike"],
  "bostnmike": ["bostn mike", "bostnmike"],
  "the-architect": ["architect", "the architect", "billy b"],
  "wild-bill": ["wild bill"],
  "pittsburghbill": ["pittsburgh bill"],
  "phattedcalf": ["phatted calf"]
};

/* =========================================
   🔐 NORMALIZATION + MATCHING
========================================= */

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&amp;/g, "and")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function playerKeys(player) {
  const keys = [
    player.name,
    player.slug,
    ...(player.aliases || [])
  ];

  const aliasList = KNOWN_PLAYER_ALIASES[player.slug] || [];
  aliasList.forEach(alias => keys.push(alias));

  return [...new Set(keys.map(normalize).filter(Boolean))];
}

function rowKeys(row) {
  return [
    row && row.name,
    row && row.player,
    row && row.slug
  ].map(normalize).filter(Boolean);
}

function isSamePlayer(player, rawName, rawSlug) {
  const pKeys = playerKeys(player);
  const rKeys = [rawName, rawSlug].map(normalize).filter(Boolean);
  return rKeys.some(key => pKeys.includes(key));
}

function isSamePlayerRow(player, row) {
  const pKeys = playerKeys(player);
  const rKeys = rowKeys(row);
  return rKeys.some(key => pKeys.includes(key));
}

/* =========================================
   🚀 INIT
========================================= */

async function init() {
  try {
    const res = await fetch(DATA_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`Failed to load ${DATA_URL} (${res.status})`);
    const data = await res.json();

    players = data.players || [];

    const historyRes = await fetch(EVENT_HISTORY_URL, { cache: "no-store" });
    if (!historyRes.ok) {
      throw new Error(`Failed to load event history (${historyRes.status})`);
    }

    const historyData = await historyRes.json();
    const eventData = Array.isArray(historyData?.events) ? historyData.events : [];

    if (!eventData.length || Number(historyData?.eventCount) !== eventData.length) {
      throw new Error("Event history bundle is empty or incomplete");
    }

    eventData.sort((a, b) =>
      new Date(a.date || a.eventId) - new Date(b.date || b.eventId)
    );

    if (window.TLPTStats) await window.TLPTStats.init();
    const render = () => {
      const ids = window.TLPTStats?.eventIds();
      const selected = ids ? eventData.filter(event => ids.has(event.eventId)) : eventData;
      const snapshot = buildRankingSnapshots(players, selected);
      bindControls(snapshot.current, snapshot.previous, snapshot.comparisonEventId);
    };
    window.addEventListener('tlpt:stat-scope-change', render);
    render();

  } catch (err) {
    console.error("Player Form init failed:", err);

    const grid = document.getElementById("pm-player-grid");
    if (grid) {
      grid.innerHTML = `
        <div class="pm-error" role="alert">
          <strong>The Heater Meter couldn’t load the latest results.</strong>
          <span>Check your connection and try again.</span>
          <div class="hero-actions">
            <button class="btn active" type="button" data-player-movement-retry>Try Again</button>
          </div>
        </div>
      `;
      grid.querySelector("[data-player-movement-retry]")?.addEventListener("click", () => {
        window.location.reload();
      });
    }
  }
}

/* =========================================
   🧠 EVENT MODEL
========================================= */

function getEventModel(event) {
  const rows = Array.isArray(event.players) ? event.players : [];
  const actions = Array.isArray(event.actions) ? event.actions : [];

  const winners =
    Array.isArray(event.winners) && event.winners.length
      ? event.winners.map((w, index) => ({
          name: w.name || w.player,
          slug: w.slug,
          rank: toNumber(w.rank, index + 1)
        }))
      : actions
          .filter(a => a.type === "payout")
          .map((a, index) => ({
            name: a.player || a.name,
            slug: a.slug,
            rank: toNumber(a.rank, index + 1)
          }));

  const summaryEntries = toNumber(event.summary && event.summary.entries, 0);
  const summaryBuyIns = toNumber(event.summary && event.summary.buyIns, 0);
  const summaryRebuys = toNumber(event.summary && event.summary.rebuys, 0);

  const rowEntries = rows.reduce(
    (sum, row) => sum + toNumber(row.entries, 0),
    0
  );

  const actionEntries = actions.filter(
    action => action.type === "buyin" || action.type === "rebuy"
  ).length;

  const totalEntries =
    summaryEntries ||
    (summaryBuyIns + summaryRebuys) ||
    rowEntries ||
    actionEntries ||
    rows.filter(row =>
      toNumber(row.entries, 0) > 0 ||
      toNumber(row.buyIns, 0) > 0 ||
      toNumber(row.rebuys, 0) > 0
    ).length;

  const participantRows = rows.filter(row =>
    toNumber(row.entries, 0) > 0 ||
    toNumber(row.buyIns, 0) > 0 ||
    toNumber(row.rebuys, 0) > 0
  );

  const finishByKey = new Map();
  const usedPositions = new Set();

  function addFinishForRow(row, finishPosition, source) {
    if (!row || !finishPosition || !totalEntries) return;

    const cleanFinish = Math.max(
      1,
      Math.min(totalEntries, toNumber(finishPosition, 0))
    );

    const finish = {
      finishPosition: cleanFinish,
      totalEntries,
      finishPct: cleanFinish / totalEntries,
      finishLabel: `${cleanFinish}/${totalEntries}`,
      source
    };

    rowKeys(row).forEach(key => {
      finishByKey.set(key, finish);
    });

    usedPositions.add(cleanFinish);
  }

  winners.forEach((winner, index) => {
    const winnerRank = toNumber(winner.rank, index + 1);

    const row = participantRows.find(r =>
      isSamePlayer(
        { name: winner.name, slug: winner.slug, aliases: [] },
        r.name,
        r.slug
      )
    );

    if (row) {
      addFinishForRow(row, winnerRank, "winner");
    }
  });

  const bustouts = actions.filter(action =>
    action.type === "bustout" || action.type === "bustout_uncredited"
  );

  bustouts.forEach((action, index) => {
    const row = participantRows.find(r =>
      isSamePlayer(
        { name: action.player, slug: action.slug, aliases: [] },
        r.name,
        r.slug
      )
    );

    if (!row) return;

    const alreadyWinner = winners.some(winner =>
      isSamePlayer(
        { name: winner.name, slug: winner.slug, aliases: [] },
        row.name,
        row.slug
      )
    );

    if (alreadyWinner) return;

    const finishPosition = totalEntries - index;

    const existing = rowKeys(row)
      .map(key => finishByKey.get(key))
      .find(Boolean);

    if (!existing || finishPosition < existing.finishPosition) {
      addFinishForRow(row, finishPosition, "bustout");
    }
  });

  participantRows.forEach(row => {
    const alreadyHasFinish = rowKeys(row).some(key => finishByKey.has(key));
    if (alreadyHasFinish) return;

    const openPositions = [];
    for (let pos = totalEntries; pos >= 1; pos--) {
      if (!usedPositions.has(pos)) openPositions.push(pos);
    }

    const fallbackPosition = openPositions.length ? openPositions[0] : totalEntries;

    console.warn("Missing finish action; assigned fallback finish:", {
      event: event.eventId || event.date || event.title,
      player: row.name,
      finish: `${fallbackPosition}/${totalEntries}`
    });

    addFinishForRow(row, fallbackPosition, "fallback");
  });

  return {
    event,
    rows: participantRows,
    totalEntries,
    finishByKey
  };
}

function getRowForPlayer(model, player) {
  return model.rows.find(row => isSamePlayerRow(player, row)) || null;
}

function getFinishForPlayer(model, player) {
  const keys = playerKeys(player);

  for (const key of keys) {
    if (model.finishByKey.has(key)) {
      return model.finishByKey.get(key);
    }
  }

  return null;
}

/* =========================================
   🧮 FORM SCORING
========================================= */

function scoreEvent(finishPct, row) {
  let score = 0;

  if (finishPct <= 0.15) score += 100;
  else if (finishPct <= 0.35) score += 70;
  else if (finishPct <= 0.55) score += 40;
  else if (finishPct <= 0.75) score += 10;
  else if (finishPct <= 0.90) score -= 15;
  else score -= 35;

  const hits = toNumber(row && row.hits, 0);
  const rebuys = toNumber(row && row.rebuys, 0);
  const bubbles = toNumber(row && row.bubbles, 0);

  score += hits * 10;
  score -= rebuys * 15;

  if (bubbles > 0) score += 20;
  if (rebuys === 0) score += 10;

  return score;
}

/* =========================================
   🏷️ CARD BADGES
========================================= */

function getEventBadges(finishPct, row) {
  const badges = [];

  const bubbles = toNumber(row && row.bubbles, 0);

  if (finishPct <= 0.15) {
    badges.push({ icon: "🏆", label: "Elite" });
  } else if (finishPct <= 0.35) {
    badges.push({ icon: "🎯", label: "Deep" });
  }

  if (bubbles > 0) {
    badges.push({ icon: "💣", label: "Bubble" });
  }

  if (finishPct > 0.90) {
    badges.push({ icon: "🥶", label: "Very Early" });
  } else if (finishPct > 0.75) {
    badges.push({ icon: "❄️", label: "Early" });
  }

  return badges;
}

function buildPlayerBadges(recentEvents) {
  const badgeMap = new Map();

  recentEvents.forEach(event => {
    (event.badges || []).forEach(badge => {
      if (!badgeMap.has(badge.label)) {
        badgeMap.set(badge.label, badge);
      }
    });
  });

  const strongRecentRuns = recentEvents
    .slice(-3)
    .filter(event => event.finishPct <= 0.35)
    .length;

  if (strongRecentRuns >= 2) {
    badgeMap.set("Streak", { icon: "🔥", label: "Streak" });
  }

  return Array.from(badgeMap.values());
}

/* =========================================
   🧠 ANALYTICS
========================================= */

function buildAnalytics(players, events) {
  const eventModels = events
    .map(getEventModel)
    .filter(model => model.totalEntries > 1);

  return players.map(player => {
    const playerEvents = [];

    eventModels.forEach(model => {
      const row = getRowForPlayer(model, player);
      if (!row) return;

      const finish = getFinishForPlayer(model, player);
      if (!finish) return;

      const score = scoreEvent(finish.finishPct, row);

      playerEvents.push({
        eventId: model.event.eventId || model.event.date || "",
        date: model.event.date || model.event.eventId || "",
        title: model.event.title || "",
        score,
        finishPct: finish.finishPct,
        finishPosition: finish.finishPosition,
        totalEntries: finish.totalEntries,
        finishLabel: finish.finishLabel,
        source: finish.source,
        cash: toNumber(row.timesPlaced, 0) > 0,
        badges: getEventBadges(finish.finishPct, row)
      });
    });

    if (playerEvents.length < 4) return null;

    const recent = playerEvents.slice(-6);

    const trend = recent.map(event => 1 - event.finishPct);
    const scores = recent.map(event => event.score);
    const formScore = weightedAverage(scores);
    const formVolatility = weightedStdDev(scores);
    let cashStreak = 0;
    for (let i = playerEvents.length - 1; i >= 0 && playerEvents[i].cash; i--) {
      cashStreak++;
    }

    const avgFinishPosition =
      recent.reduce((sum, event) => sum + event.finishPosition, 0) / recent.length;

    const avgFieldSize =
      recent.reduce((sum, event) => sum + event.totalEntries, 0) / recent.length;

    const best = recent.reduce(
      (bestEvent, event) =>
        !bestEvent || event.finishPct < bestEvent.finishPct
          ? event
          : bestEvent,
      null
    );

    return {
      ...player,
      eventsPlayedForForm: playerEvents.length,
      recentEvents: recent,
      trend,
      scores,
      finishes: recent.map(event => event.finishLabel),
      badges: buildPlayerBadges(recent),
      avgFinishPosition,
      avgFieldSize,
      avgFinishDisplay: `${avgFinishPosition.toFixed(1)} / ${avgFieldSize.toFixed(1)}`,
      bestFinish: best ? best.finishLabel : "--",
      momentum: calcMomentum(trend),
      volatility: calcStdDev(trend),
      formScore,
      formVolatility,
      cashStreak,
      // A five-point bonus per consecutive tournament cash, capped at the
      // six-appearance window. Bounty-only returns never count as cashes.
      heatScore: Number((formScore + 5 * Math.min(cashStreak, 6)).toFixed(2)),
      consistentScore: Number((formScore - formVolatility).toFixed(2))
    };
  }).filter(Boolean);
}

function buildRankingSnapshots(players, events) {
  const ordered = [...events].sort((a, b) =>
    String(a.summary?.endTimeIso || a.date || a.eventId).localeCompare(
      String(b.summary?.endTimeIso || b.date || b.eventId))
  );
  return {
    current: buildAnalytics(players, ordered),
    previous: buildAnalytics(players, ordered.slice(0, -1)),
    comparisonEventId: ordered.at(-1)?.eventId || ""
  };
}

/* =========================================
   📈 MATH HELPERS
========================================= */

function calcMomentum(arr) {
  if (!arr || !arr.length) return 0;
  if (arr.length < 2) return 0;

  let total = 0;
  let weightTotal = 0;

  for (let i = 1; i < arr.length; i++) {
    const weight = i + 1;
    total += (arr[i] - arr[i - 1]) * weight;
    weightTotal += weight;
  }

  return weightTotal ? Number((total / weightTotal).toFixed(2)) : 0;
}

function calcStdDev(arr) {
  if (!arr || arr.length < 2) return 0;

  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance =
    arr.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / arr.length;

  return Number(Math.sqrt(variance).toFixed(2));
}

function weightedAverage(values) {
  if (!values || !values.length) return 0;

  let total = 0;
  let weightTotal = 0;

  values.forEach((value, index) => {
    const weight = index + 1;
    total += value * weight;
    weightTotal += weight;
  });

  return weightTotal ? Number((total / weightTotal).toFixed(2)) : 0;
}

function weightedStdDev(values) {
  if (!values || values.length < 2) return 0;
  const weights = values.map((_, index) => index + 1);
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const mean = values.reduce((sum, value, index) => sum + value * weights[index], 0) / weightTotal;
  const variance = values.reduce((sum, value, index) =>
    sum + (value - mean) ** 2 * weights[index], 0) / weightTotal;
  return Number(Math.sqrt(variance).toFixed(2));
}

/* =========================================
   🎯 RANKING
========================================= */

function sortPlayersByMode(players, mode) {
  const sorted = [...players];

  if (mode === "momentum") {
    sorted.sort((a, b) =>
      (b.heatScore - a.heatScore) ||
      (b.formScore - a.formScore) ||
      (a.avgFinishPosition - b.avgFinishPosition) ||
      a.name.localeCompare(b.name)
    );
  }

  if (mode === "cold") {
    sorted.sort((a, b) =>
      (a.heatScore - b.heatScore) ||
      (a.formScore - b.formScore) ||
      (b.avgFinishPosition - a.avgFinishPosition) ||
      a.name.localeCompare(b.name)
    );
  }

  if (mode === "consistent") {
    sorted.sort((a, b) =>
      (b.consistentScore - a.consistentScore) ||
      (a.avgFinishPosition - b.avgFinishPosition) ||
      a.name.localeCompare(b.name)
    );
  }

  if (mode === "volatile") {
    sorted.sort((a, b) =>
      (b.volatility - a.volatility) ||
      (Math.abs(b.momentum) - Math.abs(a.momentum)) ||
      a.name.localeCompare(b.name)
    );
  }

  return sorted;
}

function applyRanking(players, mode, previousPlayers = [], comparisonEventId = "") {
  const sorted = sortPlayersByMode(players, mode);
  const baseline = new Map(sortPlayersByMode(previousPlayers, mode)
    .map((player, index) => [player.slug, index + 1]));
  return sorted.map((player, index) => {
    const previousRank = baseline.get(player.slug) ?? null;
    return { ...player, rank: index + 1, previousRank,
      rankChange: previousRank === null ? null : previousRank - (index + 1),
      isNew: previousRank === null && baseline.size > 0, mode, comparisonEventId };
  });
}

/* =========================================
   🎛 CONTROLS
========================================= */

function bindControls(players, previousPlayers = [], comparisonEventId = "") {
  const buttons = document.querySelectorAll(".pm-btn");
  const selectedMode = document.querySelector('.pm-btn.active')?.dataset.sort || 'momentum';
  const modes = {
    momentum: ['🔥', 'Biggest Heater'],
    cold: ['❄️', 'Coldest Deck'],
    consistent: ['🟢', 'Steadiest Grinder'],
    volatile: ['🎢', 'Chaos Engine']
  };

  const setActiveButton = activeButton => {
    buttons.forEach(button => {
      const isActive = button === activeButton;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
  };

  const update = mode => {
    const ranked = applyRanking(players, mode, previousPlayers, comparisonEventId);
    const featured = featuredActivePlayers(ranked);
    const [emoji, label] = modes[mode];
    const title = document.getElementById("pm-top-title");
    if (title) {
      const count = featured.length;
      title.textContent = emoji + " " + (count ? count + " " : "") + label + (count === 1 ? "" : "s");
    }

    renderTopMovers(featured);
    renderAllPlayers(ranked);
    drawAllSparklines();
  };

  buttons.forEach(button => {
    button.onclick = () => {
      setActiveButton(button);

      update(button.dataset.sort);
    };
  });

  const hotButton = document.querySelector(`.pm-btn[data-sort="${selectedMode}"]`);
  if (hotButton) {
    setActiveButton(hotButton);
  }

  update(selectedMode);
}

/* =========================================
   🎴 CARD RENDERING
========================================= */

function rankArrowMarkup(player) {
  const comparison = `Compared with this view before the latest matching event (${player.comparisonEventId || "unavailable"})`;
  const attributes = `title="${escapeHtml(comparison)}"`;
  if (player.previousRank === null || player.previousRank === undefined) {
    const label = player.isNew ? "New" : "—";
    return `<span class="pm-rank-badge pm-rank-flat" title="${player.isNew ? "Newly qualified in this view" : "No previous qualifying ranking"}">${label}</span>`;
  }
  if (player.rankChange > 0) {
    return `<span class="pm-rank-badge pm-rank-up" ${attributes} aria-label="Up ${player.rankChange} places. ${escapeHtml(comparison)}"><span class="pm-rank-arrow">↑</span><span class="pm-rank-number">${player.rankChange}</span></span>`;
  }

  if (player.rankChange < 0) {
    return `<span class="pm-rank-badge pm-rank-down" ${attributes} aria-label="Down ${Math.abs(player.rankChange)} places. ${escapeHtml(comparison)}"><span class="pm-rank-arrow">↓</span><span class="pm-rank-number">${Math.abs(player.rankChange)}</span></span>`;
  }

  return `<span class="pm-rank-badge pm-rank-flat" ${attributes} aria-label="Unchanged. ${escapeHtml(comparison)}"><span class="pm-rank-arrow">→</span><span class="pm-rank-number">0</span></span>`;
}

function createCard(player, options = {}) {
  const imageLoading = options.imageLoading === "eager" ? "eager" : "lazy";
  const metric = player.mode === "consistent" ? ["Steady Score", player.consistentScore]
    : player.mode === "volatile" ? ["Finish Swings", player.volatility * 100]
    : ["Heat Score", player.heatScore];
  const finishHistory = player.finishes
    .map(finish => escapeHtml(finish))
    .join(" | ");

  const badgeHtml = (player.badges || [])
    .map(badge => `
      <span class="pm-card-badge" title="${escapeHtml(badge.label)}">
        ${escapeHtml(badge.icon)}
      </span>
    `)
    .join("");

  return `
    <div class="pm-player-card">
      <div class="pm-player-header">
        <img
          class="pm-avatar"
          src="${escapeHtml(player.image || "images/players/default.jpg")}"
          alt=""
          aria-hidden="true"
          loading="${imageLoading}"
          decoding="async"
          width="52"
          height="52"
          data-image-error-action="fallback-source"
          data-image-fallback-src="images/players/default.jpg"
        />
        <div class="pm-player-heading">
          <strong>${escapeHtml(player.name)}</strong>
          <div class="pm-player-subhead">#${player.rank} · ${player.recentEvents.length} recent / ${player.eventsPlayedForForm} matching appearances</div>
        </div>
      </div>

      <canvas
        class="pm-sparkline"
        data-trend="${player.trend.join(",")}"
        aria-hidden="true"
      ></canvas>

      <div class="pm-card-metrics">
        <div class="pm-metric-list">
          <div class="pm-metric-row">
            <span class="pm-metric-label">${metric[0]}</span>
            <span class="pm-metric-value">${toNumber(metric[1]).toFixed(2)}${player.mode === "volatile" ? "%" : ""}</span>
          </div>
          <div class="pm-metric-row">
            <span class="pm-metric-label">Avg Finish</span>
            <span class="pm-metric-value">${escapeHtml(player.avgFinishDisplay)}</span>
          </div>
          <div class="pm-metric-row">
            <span class="pm-metric-label">Best Finish</span>
            <span class="pm-metric-value">${escapeHtml(player.bestFinish)}</span>
          </div>
        </div>

        <div class="pm-rank-change-wrap">
          ${rankArrowMarkup(player)}
        </div>
      </div>

      <div class="pm-stats pm-finish-history">
        <span class="pm-finish-history-label">Recent Finishes:</span>
        <span class="pm-finish-history-values">${finishHistory}</span>
      </div>

      <div class="pm-stats">Current tournament cash streak: ${player.cashStreak}</div>

      <div class="pm-card-badges">
        ${badgeHtml}
      </div>
    </div>
  `;
}
/* =========================================
   📉 SPARKLINES
========================================= */

function drawAllSparklines() {
  document.querySelectorAll(".pm-sparkline").forEach(canvas => {
    let data = String(canvas.dataset.trend || "")
      .split(",")
      .map(Number)
      .filter(Number.isFinite);

    if (data.length === 0) {
      data = [0.5, 0.5];
    }

    if (data.length === 1) {
      data = [data[0], data[0]];
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = 120;
    canvas.height = 40;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const max = Math.max(...data);
    const min = Math.min(...data);
    const flat = max === min;
    const range = flat ? 1 : max - min;

    ctx.strokeStyle = "#ffd54a";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(255, 213, 74, 0.35)";
    ctx.shadowBlur = 6;
    ctx.beginPath();

    data.forEach((value, index) => {
      const x = (index / (data.length - 1)) * canvas.width;
      const y = flat
        ? canvas.height / 2
        : canvas.height - ((value - min) / range) * canvas.height;

      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    ctx.stroke();
    
    ctx.shadowBlur = 0;
  });
}

/* =========================================
   🧱 RENDER TARGETS
========================================= */

// Select after ranking so the featured cards retain the full board's ranks and arrows.
function featuredActivePlayers(ranked) {
  return ranked.filter(player => !window.TLPTRoster.isAlumni(player)).slice(0, 5);
}

function renderTopMovers(players) {
  const el = document.getElementById("pm-top-movers");
  if (!el) return;
  if (!players.length) {
    el.innerHTML = '<p class="muted">No active players qualify. Heater Meter requires four matching appearances per player. Change the filters or Reset to All.</p>';
    return;
  }

  el.innerHTML = players.map(player => createCard(player, { imageLoading: "eager" })).join("");
}

function renderAllPlayers(players) {
  const el = document.getElementById("pm-player-grid");
  if (!el) return;
  if (!players.length) {
    el.innerHTML = '<p class="muted">No players qualify in this view yet.</p>';
    return;
  }

  el.innerHTML = window.TLPTRoster.sections(players,
    player => createCard(player, { imageLoading: "lazy" }), { ranked: true });

  drawAllSparklines();
}

init();
