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
  const groups = ["Coffee Grinders", "Donkey Derby", "River Rats", "Rebuy Refugees"];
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
    function section(id, heading, hint) {
      const part = el("section", "hu-section");
      part.id = id;
      const title = el("div", "hu-heading");
      title.append(el("h2", "", heading), jump("bracket", "↑ Top", "Back to bracket navigation"));
      const grid = el("div", "hu-grid");
      part.append(title, el("p", "", hint), grid);
      board.append(part);
      return grid;
    }
    const column = (title, ids) => {
      const cell = el("div", "hu-column");
      cell.append(el("h3", "", title), ...ids.map(tile));
      return cell;
    };
    board.replaceChildren();
    const opening = section("opening", "Opening draw", "Each group sends one unbeaten player to the semifinals.");
    groups.forEach((name, i) => opening.append(column(name, ["W1." + (2*i+1), "W1." + (2*i+2), "W2." + (i+1)])));
    const finals = section("finals", "Championship", "The challenger needs two match wins against the unbeaten finalist.");
    ["Semifinal 1", "Semifinal 2", "Winners final", "Grand final", "Reset final"].forEach((title, i) =>
      finals.append(column(title, [["W3.1", "W3.2", "W4.1", "GF1", "GF2"][i]])));
    const lower = section("one-loss", "One-loss bracket", "Win to stay in. The winner of L6.1 faces the unbeaten finalist in GF1.");
    [4,4,2,2,1,1].forEach((count, i) => lower.append(column(i === 5 ? "One-loss final" : "Round " + (i+1),
      Array.from({length:count}, (_, j) => "L" + (i+1) + "." + (j+1)))));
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
