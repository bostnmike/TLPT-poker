"use strict";

// Numbers are draw positions. + advances the winner, - routes a first loss.
export const graph = [
  ["W1.1", 1, 16],
  ["W1.2", 8, 9],
  ["W1.3", 4, 13],
  ["W1.4", 5, 12],
  ["W1.5", 2, 15],
  ["W1.6", 7, 10],
  ["W1.7", 3, 14],
  ["W1.8", 6, 11],
  ["W2.1", "+W1.1", "+W1.2"],
  ["W2.2", "+W1.3", "+W1.4"],
  ["W2.3", "+W1.5", "+W1.6"],
  ["W2.4", "+W1.7", "+W1.8"],
  ["W3.1", "+W2.1", "+W2.2"],
  ["W3.2", "+W2.3", "+W2.4"],
  ["W4.1", "+W3.1", "+W3.2"],
  ["L1.1", "-W1.1", "-W1.2"],
  ["L1.2", "-W1.3", "-W1.4"],
  ["L1.3", "-W1.5", "-W1.6"],
  ["L1.4", "-W1.7", "-W1.8"],
  ["L2.1", "+L1.1", "-W2.2"],
  ["L2.2", "+L1.2", "-W2.1"],
  ["L2.3", "+L1.3", "-W2.4"],
  ["L2.4", "+L1.4", "-W2.3"],
  ["L3.1", "+L2.1", "+L2.2"],
  ["L3.2", "+L2.3", "+L2.4"],
  ["L4.1", "+L3.1", "-W3.2"],
  ["L4.2", "+L3.2", "-W3.1"],
  ["L5.1", "+L4.1", "+L4.2"],
  ["L6.1", "+L5.1", "-W4.1"],
  ["GF1", "+W4.1", "+L6.1"],
  ["GF2", "+GF1", "-GF1"]
];


// Both the projector and private scorekeeper use the same pairing rules.
export function resolve(results) {
  if (!results || typeof results !== "object" || Array.isArray(results)) throw Error("Invalid results");
  const matches = new Map();
  for (const [id, ...feeds] of graph) {
    if (id === "GF2") {
      const first = matches.get("GF1");
      if (!first.winner || first.winner !== first.players[1]) continue;
    }
    const players = feeds.map(feed => typeof feed === "number" ? feed :
      matches.get(feed.slice(1))[feed.startsWith("+") ? "winner" : "loser"]);
    const games = Object.hasOwn(results, id) ? results[id] : [];
    if (!Array.isArray(games) || games.length > 3 ||
        (Object.hasOwn(results, id) && (!games.length || !players.every(Boolean)))) {
      throw Error("Invalid series for " + id);
    }
    const scores = [0, 0];
    let winner;
    for (const slot of games) {
      const side = players.indexOf(slot);
      if (winner || side < 0) throw Error("Invalid game for " + id);
      if (++scores[side] === 2) winner = slot;
    }
    const loser = winner && players.find(p => p !== winner);
    matches.set(id, {id, feeds, players, games, scores, winner, loser, ready: !winner && players.every(Boolean)});
  }
  if (Object.keys(results).some(id => !matches.has(id))) throw Error("Unexpected match");
  return matches;
}

export function validateDraw(names) {
  if (!Array.isArray(names) || names.length !== 16 ||
      names.some(name => typeof name !== "string" || !name.trim() || name.trim() !== name ||
        name.length > 50 || /[\u0000-\u001f\u007f<>]/u.test(name)) ||
      new Set(names.map(name => name.normalize("NFKC").toLowerCase())).size !== 16) {
    throw Error("A draw needs 16 unique display names");
  }
}

export const format = "hu16-bo3-v1";

function showBracket() {
  const board = document.getElementById("hu-board");
  const status = document.getElementById("hu-status");
  const groups = ["Coffee Grinders", "Felt Whisperers", "River Rats", "Norm’s Nits"];
  const el = (tag, cls, label) => {
    const node = document.createElement(tag);
    node.className = cls;
    if (label !== undefined) node.textContent = label;
    return node;
  };
  const jump = (target, label, title) => {
    const a = el("a", "hu-link", label);
    a.href = "#" + target;
    a.setAttribute("aria-label", title);
    return a;
  };
  const all = document.getElementById("hu-all");
  function syncAll() {
    const open = !board.querySelector("details:not([open])");
    all.textContent = open ? "Collapse all" : "Expand all";
    all.setAttribute("aria-expanded", String(open));
  }
  all.addEventListener("click", () => {
    const expand = !!board.querySelector("details:not([open])");
    board.querySelectorAll("details").forEach(part => { part.open = expand; });
    syncAll();
  });
  function reveal(hash) {
    const target = document.getElementById(hash.slice(1));
    if (!target || !board.contains(target)) return;
    const part = target.closest("details");
    if (part) part.open = true;
    if (target.classList.contains("hu-column")) {
      target.querySelector(".hu-match").scrollIntoView({block: "center", inline: "start"});
    } else {
      target.scrollIntoView({block: target === part ? "start" : "center", inline: "center"});
    }
  }
  document.getElementById("bracket").addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.hash !== location.hash) history.pushState(null, "", link.hash);
    reveal(link.hash);
    const target = document.getElementById(link.hash.slice(1));
    (target?.querySelector("summary") || target)?.focus({preventScroll: true});
  });
  window.addEventListener("hashchange", () => reveal(location.hash));
  function draw(names, results) {
    const matches = resolve(results);
    const first = matches.get("GF1");
    const deciding = matches.get("GF2") || first;
    function tile(id) {
      const card = el("article", "hu-match");
      card.id = "match-" + id;
      card.tabIndex = -1;
      card.setAttribute("aria-label", "Match " + id);
      const head = el("div", "hu-line");
      head.append(el("b", "hu-id", id));
      card.append(head);
      const match = matches.get(id);
      if (!match) {
        head.append(el("span", "", "Reset"));
        card.append(el("p", "hu-conditional", first.winner ? "No reset needed" :
          "Only if the challenger wins GF1. Start fresh at 0–0."));
        return card;
      }
      const {feeds, players, scores, winner, games} = match;
      if (id.startsWith("G")) {
        head.append(el("span", "", winner ? "Final" : names && match.ready ? "Game " + (games.length + 1) : "Waiting"));
      } else {
        for (const sign of ["+", "-"]) {
          const destination = graph.find(([,a,b]) => a === sign + id || b === sign + id);
          if (!destination) continue;
          const target = destination[0];
          head.append(jump("match-" + target, (sign === "+" ? "→ " : "↓ ") + target,
            (sign === "+" ? "Winner goes to " : "First loss goes to ") + target));
        }
      }
      players.forEach((slot, index) => {
        const feed = feeds[index];
        const won = winner && slot === winner;
        const row = el("div", "hu-player" + (won ? " hu-won" : winner ? " hu-lost" : ""));
        const label = slot ? names?.[slot - 1] || "Draw " + slot :
          (feed[0] === "+" ? "Winner of " : "Loser of ") + feed.slice(1);
        row.append(el("span", "hu-seat", slot || "·"), el("span", "hu-name", label));
        if (won) row.append(el("span", "hu-check", "✓"));
        const score = el("strong", "hu-score", scores[index]);
        score.setAttribute("aria-label", scores[index] + " games won" + (won ? ", match winner" : ""));
        row.append(score);
        card.append(row);
      });
      return card;
    }
    // All rounds share a vertical axis. A two-to-one round connects at
    // the midpoint between its two feeders. Crossed drops use the ↓ links.
    const expanded = new Map([...board.querySelectorAll("details")].map(d => [d.id, d.open]));
    board.replaceChildren();
    function tree(id, title, rounds) {
      const part = el("details", "hu-section");
      part.id = id;
      part.open = expanded.get(id) ?? true;
      const header = el("summary", "hu-heading");
      header.append(el("h2", "", title), el("span", "hu-count", rounds.reduce((n, [, ids]) => n + ids.length, 0) + " matches"));
      const track = el("div", "hu-track");
      track.tabIndex = 0;
      track.setAttribute("role", "region");
      track.setAttribute("aria-label", title + " rounds");
      const grid = el("div", "hu-grid");
      const nav = el("nav", "hu-round-links");
      nav.setAttribute("aria-label", title + " round shortcuts");
      rounds.forEach(([label, ids], col) => {
        const column = el("div", "hu-column");
        column.id = id + "-round-" + (col + 1);
        column.tabIndex = -1;
        nav.append(jump(column.id, label, title + ", " + label));
        const slots = el("div", "hu-slots");
        const paired = rounds[col + 1]?.[1].length === ids.length / 2;
        ids.forEach((matchId, row) => {
          const slot = el("div", "hu-slot");
          if (paired) slot.classList.add(row % 2 ? "hu-bottom" : "hu-top");
          const card = tile(matchId);
          if (id === "opening" && col < 2) {
            const group = col === 0 ? Math.floor(row / 2) : row;
            slot.classList.add("hu-group-" + group);
            if (col === 0 && row % 2 === 0) slot.append(el("h4", "hu-group", groups[group]));
          }
          slot.append(card);
          slots.append(slot);
        });
        column.append(el("h3", "", label), slots);
        grid.append(column);
      });
      track.append(grid);
      part.append(header, nav, track);
      part.addEventListener("toggle", syncAll);
      board.append(part);
    }
    const round = (prefix, count) => Array.from({length: count}, (_, i) => prefix + "." + (i + 1));
    tree("opening", "Winners’ bracket", [
      ["Round of 16", round("W1", 8)], ["Group finals", round("W2", 4)],
      ["Semifinals", round("W3", 2)], ["Winners’ final", ["W4.1"]]
    ]);
    tree("one-loss", "One-loss bracket", [4,4,2,2,1,1].map((count,i) =>
      [i === 5 ? "One-loss final" : "Round " + (i + 1), round("L" + (i + 1), count)]));
    tree("finals", "Championship", [["Grand final", ["GF1"]], ["Reset final", ["GF2"]]]);
    syncAll();
    reveal(location.hash);
    if (names) {
      const all = [...matches.values()];
      status.textContent = deciding.winner ? "Champion · " + names[deciding.winner-1] :
        all.filter(m => m.winner).length + " matches complete · " + all.reduce((n,m) => n + m.games.length, 0) + " games played";
    }
  }
  draw(null, {});
  fetch("https://tlpt-heads-up.tlpt-bostnmike.workers.dev/public", {
    cache:"no-store", credentials:"omit", referrerPolicy:"no-referrer",
    redirect:"error", signal:AbortSignal.timeout(10000)
  }).then(response => {
    if (!response.ok) throw Error("Unavailable");
    return response.json();
  }).then(data => {
    if (data.draw === null && data.revision === 0 && !Object.keys(data.results).length) return;
    if (data.format !== format) throw Error("Unknown format");
    validateDraw(data.draw);
    draw(data.draw, data.results);
  }).catch(() => { status.textContent = "Results unavailable. Showing draw positions only."; });
}

if (typeof document !== "undefined") showBracket();
