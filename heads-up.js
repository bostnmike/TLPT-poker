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

// Never infer a player from a draw position, first name or partial match.
export function portraitLookup(roster) {
  const paths = new Map();
  const key = name => name.normalize("NFKC").trim().toLowerCase();
  for (const {name, image} of roster) {
    if (typeof name !== "string") continue;
    const id = key(name);
    const valid = typeof image === "string" && /^images\/players\/[\w-]+\.(?:jpe?g|png|webp)$/i.test(image);
    paths.set(id, !paths.has(id) && valid ? image : null);
  }
  return name => paths.get(key(name)) || null;
}

function portrait(name, path) {
  const avatar = document.createElement("span");
  avatar.className = "hu-avatar";
  avatar.setAttribute("aria-hidden", "true");
  const initials = name.split(" ").filter(Boolean).map(part => part[0]).join("").slice(0,2).toUpperCase();
  avatar.textContent = initials;
  if (path) {
    const image = document.createElement("img");
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => { avatar.textContent = initials; }, {once:true});
    image.src = path;
    avatar.replaceChildren(image);
  }
  return avatar;
}

function createBracket(rowHeight) {
  const board = document.getElementById("hu-board");
  const status = document.getElementById("hu-status");
  const groups = ["Coffee Grinders", "Felt Whisperers", "River Rats", "Norm’s Nits"];
  const lossGroups = ["Caaahhd Room Casualties", "Cougar's Compliments, You Suck", "DeckMate Conspiracy Theorists", "Samosa Bandits"];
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
  let relayout;
  const all = document.getElementById("hu-all");
  function syncAll() {
    const open = !board.querySelector("details:not([open])");
    all.textContent = open ? "Collapse all" : "Expand all";
    all.setAttribute("aria-expanded", String(open));
  }
  all.addEventListener("click", () => {
    const expand = !!board.querySelector("details:not([open])");
    board.querySelectorAll("details").forEach(part => { part.open = expand; });
    relayout();
    if (!expand) board.scrollLeft = 0;
  });
  function reveal(hash) {
    const round = /^#(opening|one-loss|finals)-round-([1-6])$/.exec(hash);
    const id = round ? "match-" + (round[1] === "finals" ? "GF" + round[2] :
      (round[1] === "opening" ? "W" : "L") + round[2] + ".1") : hash.slice(1);
    const target = document.getElementById(id);
    if (!target || !board.contains(target)) return;
    const part = target.closest("details");
    if (!part.open) {
      part.open = true;
      relayout();
    }
    const focus = target === part ? part.firstElementChild : target;
    focus.scrollIntoView({block: target === part ? "start" : "center", inline: target === part ? "start" : "center"});
    focus.focus({preventScroll:true});
  }
  function follow(hash) {
    if (hash !== location.hash) history.pushState(null, "", hash);
    reveal(hash);
  }
  document.getElementById("hu-round").addEventListener("change", event => {
    if (event.target.value) follow("#" + event.target.value);
    event.target.selectedIndex = 0;
  });
  document.getElementById("bracket").addEventListener("click", event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    follow(link.hash);
  });
  window.addEventListener("hashchange", () => reveal(location.hash));
  function draw(names, results, lookup = () => null, seeds) {
    const scale = names ? rowHeight / 24 : 1;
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
        head.append(el("span", "", "Reset final"));
        card.append(el("p", "hu-conditional", first.winner ? "No reset needed" :
          "Only if the challenger wins GF1. Start fresh at 0–0."));
        return card;
      }
      const {feeds, players, scores, winner, games} = match;
      if (id.startsWith("G")) {
        head.append(el("span", "", id === "GF1" ? "Grand final" : "Reset final"));
        if (names && match.ready) card.setAttribute("aria-label", id + ", game " + (games.length + 1));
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
        const label = slot ? names?.[slot - 1] || (seeds ? "Open seat" : "Draw " + slot) :
          (feed[0] === "+" ? "Winner of " : "Loser of ") + feed.slice(1);
        const entry = el("span", "hu-name", label);
        entry.title = label;
        // Allow a long handle to wrap at a word boundary without changing its text.
        if (slot && names && !label.includes(" ") && label.length > 9) {
          const words = label.split(/(?<=[a-z])(?=[A-Z])/);
          entry.replaceChildren(words[0]);
          for (const word of words.slice(1)) entry.append(document.createElement("wbr"), word);
        }
        if (slot && !names && feeds.every(Number.isInteger)) row.append(el("span", "hu-seat", slot));
        if (slot && seeds) {
          const seed = el("span", "hu-seed", seeds[slot-1]);
          seed.title = "Seed " + seed.textContent;
          row.append(seed);
        }
        if (slot && names && names[slot-1]) row.append(portrait(label, lookup(label)));
        row.append(entry);
        if (won) row.append(el("span", "hu-check", "✓"));
        const score = el("strong", "hu-score", scores[index]);
        score.setAttribute("aria-label", scores[index] + " games won" + (won ? ", match winner" : ""));
        row.append(score);
        card.append(row);
      });
      return card;
    }
    const expanded = new Map([...board.querySelectorAll("details")].map(d => [d.id, d.open]));
    const sheet = el("div", "hu-sheet");
    sheet.style.setProperty("--hu-row", 24 * scale + "px");
    sheet.classList.toggle("hu-populated", !!names);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("preserveAspectRatio", "none");
    sheet.append(svg);
    const cards = new Map();
    function part(id, label, prefix) {
      const section = el("details", "hu-section");
      section.id = id;
      section.open = expanded.get(id) ?? true;
      const header = el("summary", "hu-heading", label);
      section.append(header);
      for (const [matchId] of graph) {
        if (!matchId.startsWith(prefix)) continue;
        const card = tile(matchId);
        cards.set(matchId, card);
        section.append(card);
      }
      sheet.append(section);
      section.addEventListener("toggle", layout);
      return section;
    }
    const upper = part("opening", "Winners’ bracket", "W");
    const lower = part("one-loss", "One-loss bracket", "L");
    const finals = part("finals", "Championship", "GF");
    const groupLabels = groups.map((name, i) => {
      const title = el("h3", "hu-group hu-group-" + i, name);
      cards.get("W1." + (2 * i + 1)).before(title);
      return title;
    });
    const lossLabels = lossGroups.map((name, i) => {
      const title = el("h3", "hu-loss-title", name);
      const match = cards.get("L1." + (i + 1));
      title.id = match.id + "-title";
      match.setAttribute("aria-describedby", title.id);
      match.before(title);
      return title;
    });
    const champion = el("p", "hu-champion", deciding.winner ? "🏆 " + names[deciding.winner-1] :
      matches.has("GF2") ? "Reset underway" : "Winner of GF1 or the reset");
    finals.append(champion);
    const headings = (parent, labels) => labels.map(label => {
      const title = el("span", "hu-round", label);
      parent.append(title);
      return title;
    });
    const wLabels = headings(upper, ["Round of 16", "Group finals", "Semifinals", "Winners’ final"]);
    const lLabels = headings(lower, ["Round 1", "Round 2", "Round 3", "Round 4", "Round 5", "One-loss final"]);

    // Each match spans 108 units on a 1000-unit horizontal grid. Vertical
    // positions are in CSS pixels, with each score row centered 12px off-axis.
    const x = col => 14 + col * 123;
    function position(node, col, top) {
      node.style.left = x(col) / 10 + "%";
      node.style.top = top * scale + "px";
    }
    function layout() {
      const pos = new Map();
      const place = (id,col,y) => {
        position(cards.get(id),col,y-24);
        pos.set(id,{x:x(col),y});
      };
      const mid = (a,b) => (pos.get(a).y + pos.get(b).y) / 2;
      const split = upper.open ? 766 : 52;
      // Reserve three lines for the longest one-loss heading. The two
      // score rows grow on an active sheet but the headings stay the same size.
      const lossStart = split + 76 + 100 / scale;
      const lossGap = 52 + 82 / scale;
      const end = lower.open ? lossStart + 3 * lossGap + 42 : split + 52;
      position(upper.firstElementChild,0,6);
      position(lower.firstElementChild,0,split+6);
      if (upper.open) {
        wLabels.forEach((e,i)=>position(e,i,53));
        for (let i=0;i<8;i++) place("W1."+(i+1),0,143+i*71+Math.floor(i/2)*32);
        groupLabels.forEach((e,i)=>position(e,0,pos.get("W1."+(2*i+1)).y-68));
        for (let i=0;i<4;i++) place("W2."+(i+1),1,mid("W1."+(2*i+1),"W1."+(2*i+2)));
        for (let i=0;i<2;i++) place("W3."+(i+1),2,mid("W2."+(2*i+1),"W2."+(2*i+2)));
        place("W4.1",3,mid("W3.1","W3.2"));
      }
      if (lower.open) {
        lLabels.forEach((e,i)=>position(e,i,split+54));
        for (let i=0;i<4;i++) {
          const y = lossStart + i * lossGap;
          position(lossLabels[i], 0, y - 24 - 76 / scale);
          place("L1."+(i+1),0,y);
          place("L2."+(i+1),1,y);
        }
        for (let i=0;i<2;i++) {
          const y=mid("L2."+(2*i+1),"L2."+(2*i+2));
          place("L3."+(i+1),2,y);
          place("L4."+(i+1),3,y);
        }
        place("L5.1",4,mid("L4.1","L4.2"));
        place("L6.1",5,pos.get("L5.1").y);
      }
      const standalone = !upper.open && !lower.open;
      const col = standalone ? 0 : 6;
      const y = standalone ? end+148 : upper.open && lower.open ? mid("W4.1","L6.1") :
        upper.open ? pos.get("W4.1").y : pos.get("L6.1").y;
      position(finals.firstElementChild,col,y-138);
      if (finals.open) {
        position(champion,col,y-90);
        place("GF1",col,y);
        place("GF2",col+1,y+112);
      }
      const height = end + (standalone ? finals.open ? 320 : 64 : 0);
      sheet.classList.toggle("hu-compact",standalone);
      sheet.style.height = height*scale+"px";
      svg.setAttribute("viewBox","0 0 1000 "+height);
      svg.replaceChildren();
      for (const [id,...feeds] of graph) {
        feeds.forEach((feed,side)=>{
          // Crossed first losses are links. Only advancing sides get rails.
          if (typeof feed!=="string" || (feed.startsWith("-") && id!=="GF2")) return;
          const from=feed.slice(1), a=pos.get(from), b=pos.get(id);
          if (!a || !b) return;
          const line=document.createElementNS(svg.namespaceURI,"path");
          line.dataset.from=from;
          line.dataset.to=id;
          line.setAttribute("d", "M"+(a.x+108)+" "+a.y+" H"+(b.x-7.5)+" V"+(b.y+(side?12:-12))+" H"+b.x);
          if (id==="GF2") line.setAttribute("stroke-dasharray","5 4");
          svg.append(line);
        });
      }
      syncAll();
    }
    relayout = layout;
    board.replaceChildren(sheet);
    layout();
    if (!expanded.size || !board.dataset.drawn) reveal(location.hash);
    if (names) board.dataset.drawn = "true";
    if (names) {
      const all = [...matches.values()];
      status.textContent = deciding.winner ? "Champion · " + names[deciding.winner-1] :
        all.filter(m => m.winner).length + " matches complete · " + all.reduce((n,m) => n + m.games.length, 0) + " games played";
    }
  }
  return draw;
}

export function projectedField({field,draw,results}) {
  const {slots,order} = field;
  if (!Array.isArray(slots) || slots.length !== 21 || !Array.isArray(order) ||
      order.length !== 16 || new Set(order).size !== 16 ||
      order.some(n => !Number.isInteger(n) || n < 1 || n > 16)) throw Error("Invalid positions");
  const players = slots.filter(Boolean);
  if (new Set(players.map(p => p.slug)).size !== players.length ||
      slots.some((p,i) => p !== null && (p.seed !== i+1 || !p.slug || typeof p.name !== "string" || !p.name.trim())))
    throw Error("Invalid field");
  const names = order.map(seed => slots[seed-1]?.name || null);
  if (draw) {
    validateDraw(draw);
    if (draw.some((name,i) => name !== names[i])) throw Error("Draw mismatch");
  } else if (Object.keys(results).length || field.locked) throw Error("Missing draw");
  return {names, lookup:portraitLookup(players), alternates:slots.slice(16)};
}

function showBracket() {
  const draw = createBracket(36);
  const status = document.getElementById("hu-status");
  const sync = document.getElementById("hu-sync");
  const outside = document.getElementById("hu-alternates");
  const board = document.getElementById("hu-board");
  let busy = false, version, last;
  draw(null, {});
  function render(data, names, lookup, alternates) {
    const left = board.scrollLeft;
    const hadNames = board.dataset.drawn;
    const focus = document.activeElement;
    const match = focus.closest(".hu-match,details")?.id;
    draw(names, data.results, lookup, data.field?.order);
    if (hadNames) board.scrollLeft = left;
    if (match && !focus.isConnected) {
      const container = document.getElementById(match);
      const link = [...container.querySelectorAll("a,summary")].find(n => n.href === focus.href);
      (link || container).focus({preventScroll:true});
    }
    outside.hidden = !alternates;
    if (!alternates) return;
    outside.classList.toggle("hu-unfilled", !alternates.some(Boolean));
    outside.querySelector("ol").replaceChildren(...alternates.map((player,i) => {
      const li = document.createElement("li");
      const number = document.createElement("b");
      number.textContent = "#" + (17 + i);
      li.append(number);
      if (player) li.append(portrait(player.name, lookup(player.name)));
      li.append(player?.name || "Open");
      return li;
    }));
    if (!data.field.locked) {
      status.textContent = (data.field.review ? "Field under review" : data.draw ? "Draw confirmed" : "Projected field") +
        " · " + names.filter(Boolean).length + " of 16 · Results through " + data.field.through;
    }
  }
  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch("https://tlpt-heads-up.tlpt-bostnmike.workers.dev/public", {
        cache:"no-store", credentials:"omit", referrerPolicy:"no-referrer",
        redirect:"error", signal:AbortSignal.timeout(10000)
      });
      if (!response.ok) throw Error("Unavailable");
      const data = await response.json();
      const key = [data.edition,data.revision].join("/");
      if (key !== version) {
        if (data.draw === null && data.revision === 0 && !Object.keys(data.results).length) {
          render(data, null);
          status.textContent = "Waiting for the draw";
        } else if (data.format !== format) throw Error("Unknown format");
        else if (data.field) {
          const {names,lookup,alternates} = projectedField(data);
          render(data, names, lookup, alternates);
        } else {
          validateDraw(data.draw);
          let lookup;
          try {
            const metadata = await fetch("data/player-metadata.json", {
              credentials:"omit", referrerPolicy:"no-referrer", signal:AbortSignal.timeout(3500)
            });
            if (metadata.ok) lookup = portraitLookup((await metadata.json()).players);
          } catch { /* Scores work without portraits. */ }
          render(data, data.draw, lookup);
        }
        version = key;
      }
      sync.hidden = !data.stale;
      sync.textContent = data.stale ? "League update delayed. Showing the last saved field." : "";
      if (!data.stale) last = new Date().toLocaleTimeString();
    } catch {
      sync.hidden = false;
      sync.textContent = last ? "Updates paused. Last checked at " + last : "Waiting for a connection. Retrying automatically.";
    } finally { busy = false; }
  }
  refresh();
  setInterval(refresh, 8000);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("focus", refresh);
}

if (typeof document !== "undefined") showBracket();
