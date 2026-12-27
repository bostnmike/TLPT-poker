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
    const winner = results[id];
    if (Object.hasOwn(results, id) && (!players.every(Boolean) || !players.includes(winner))) {
      throw Error("Invalid winner for " + id);
    }
    const loser = winner && players.find(p => p !== winner);
    matches.set(id, {id, feeds, players, winner, loser, ready: !winner && players.every(Boolean)});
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

function showBracket() {
  const $ = id => document.getElementById("hu-" + id);
  const board = $("board");
  const controls = $("rounds");
  const views = document.querySelectorAll(".hu-views button");
  const narrow = matchMedia("(max-width: 959px)");
  const titles = {
    W: ["Opening draw", "Quarterfinals", "Semifinals", "Winners final"],
    L: ["Round 1", "Round 2", "Round 3", "Round 4", "Round 5", "One-loss final"],
    G: ["Grand final", "Reset final"]
  };
  const guide = {
    W: "Winners advance to the right. Each first loss leads to the match marked ↓.",
    L: "Win to stay in the tournament. A loss here means elimination.",
    G: "If the one-loss finalist wins the grand final, a reset decides the title."
  };
  let view = "W", round = 0, names = [], matches = resolve({});
  const make = (tag, cls, text) => {
    const element = document.createElement(tag);
    element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const destination = feed => graph.find(([, a, b]) => a === feed || b === feed)?.[0];
  const key = id => id.split(".")[0];
  const change = (next, index) => {
    view = next;
    round = index;
    render();
  };
  function jump(id, label, description) {
    const button = make("button", "hu-route", label);
    button.type = "button";
    button.setAttribute("aria-label", description + " " + id);
    button.onclick = () => {
      change(id[0], Number(key(id).slice(-1)) - 1);
      const target = document.getElementById("hu-match-" + id);
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"center",inline:"nearest"});
    };
    return button;
  }
  function tile(match) {
    const {id, feeds, players, winner} = match;
    const card = make("article", "hu-match");
    card.id = "hu-match-" + id;
    card.tabIndex = -1;
    card.setAttribute("aria-label", "Match " + id);
    const line = make("div", "hu-line");
    line.append(make("b", "hu-id", id));
    if (id.startsWith("G")) {
      line.append(make("span", "", winner ? "Final" : names.length && match.ready ? "Ready" : "Waiting"));
    } else {
      const win = destination("+" + id);
      const drop = destination("-" + id);
      line.append(jump(win, "→ " + win, "Winner goes to"));
      if (drop) line.append(jump(drop, "↓ " + drop, "First loss goes to"));
    }
    card.append(line);
    players.forEach((slot, index) => {
      const feed = feeds[index];
      const won = winner && winner === slot;
      const row = make("div", "hu-player" + (won ? " hu-won" : winner ? " hu-lost" : ""));
      const placeholder = slot ? "Draw " + slot : (feed[0] === "+" ? "Winner of " : "Loser of ") + feed.slice(1);
      row.append(make("span", "hu-seat", slot || "·"), make("span", "", names[slot - 1] || placeholder));
      if (won) row.append(make("strong", "", "Won"));
      card.append(row);
    });
    return card;
  }
  function render() {
    views.forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.view === view)));
    $("guide").textContent = view === "W" && narrow.matches ?
      "Tap → for the winner’s next match or ↓ for the first loss." : guide[view];
    const columns = titles[view].map((title, i) => {
      const prefix = (view === "G" ? "GF" : view) + (i + 1);
      return {title, prefix, games: [...matches.values()].filter(m => key(m.id) === prefix)};
    });
    board.className = "hu-grid hu-" + view;
    controls.replaceChildren();
    board.replaceChildren();
    columns.forEach(({title, prefix, games}, index) => {
      const button = make("button", "", prefix);
      button.type = "button";
      button.setAttribute("aria-pressed", String(index === round));
      button.setAttribute("aria-label", prefix + " · " + title);
      button.onclick = () => { change(view, index); controls.children[index].focus(); };
      controls.append(button);
      if (narrow.matches && round !== index && view !== "G") return;
      const column = make("section", "hu-column");
      const heading = make("h3", "");
      heading.append(make("span", "", prefix), document.createTextNode(title));
      const list = make("div", "hu-games");
      games.forEach(m => {
        const cell = make("div", "hu-cell");
        cell.append(tile(m));
        list.append(cell);
      });
      if (!games.length) list.append(make("p", "hu-conditional", matches.get("GF1").winner ?
        "No reset needed. The unbeaten finalist won." : "Only played if the one-loss finalist wins GF1."));
      column.append(heading, list);
      board.append(column);
    });
    controls.hidden = view === "G" || !narrow.matches;
    if (view === "G") {
      const final = matches.get("GF2") || matches.get("GF1");
      board.append(make("h3", "hu-champion", final.winner ?
        "Champion · " + names[final.winner - 1] : "Champion yet to be decided"));
    }
  }
  views.forEach(btn => { btn.onclick = () => change(btn.dataset.view, 0); });
  narrow.addEventListener("change", render);
  render();
  // The public endpoint returns only draw positions, approved display names and results.
  fetch("https://tlpt-heads-up.tlpt-bostnmike.workers.dev/public", {
    cache:"no-store", credentials:"omit", referrerPolicy:"no-referrer",
    redirect:"error", signal:AbortSignal.timeout(10000)
  })
    .then(response => {
      if (!response.ok) throw Error("Unavailable");
      return response.json();
    }).then(data => {
      if (data.draw === null && data.revision === 0) return;
      validateDraw(data.draw);
      matches = resolve(data.results);
      names = data.draw;
      const count = Object.keys(data.results).length;
      const final = matches.get("GF2") || matches.get("GF1");
      $("status").textContent = final.winner ? "Champion · " + names[final.winner - 1] :
        count + (count === 1 ? " match complete" : " matches complete") + " · 16 players";
      render();
    }).catch(() => { $("status").textContent = "Results unavailable. Showing draw positions only."; });
}

if (typeof document !== "undefined") showBracket();
