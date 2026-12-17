#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "marchand.html"), "utf8");
const vaultHtml = fs.readFileSync(path.join(root, "marchand-vault", "index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "marchand.css"), "utf8");
const script = fs.readFileSync(path.join(root, "marchand.js"), "utf8");
const vaultScript = fs.readFileSync(path.join(root, "marchand-vault.js"), "utf8");
const labelsScript = fs.readFileSync(path.join(root, "marchand-labels.js"), "utf8");
const labelsContext = { window: {} };
vm.runInNewContext(labelsScript, labelsContext);
const labels = labelsContext.window.MarchandLabels;
assert.equal(labels.collectionWing("Goals & Games"), "Goals");
assert.equal(labels.collectionWing("Road to History"), "Road to History");
assert.equal(labels.puckType("Warm-Up Used Puck"), "Warm-Up Puck");
assert.equal(labels.puckType("warm-up puck"), "Warm-Up Puck");
assert.equal(labels.goalie({ goalType: "ENG & GWG", goalieScoredAgainst: "Empty net (no goaltender)" }), "—");
assert.equal(labels.goalie({ goalType: "ESG", goalieScoredAgainst: "Steve Mason" }), "Steve Mason");
for (const [code, expected] of Object.entries({ ESG: "⚖️ Even-Strength Goal", PPG: "⚡ Power-Play Goal", SHG: "🛡️ Short-Handed Goal", GWG: "✅ Game-Winning Goal", OT: "⏱️ Overtime Goal", PS: "🏒 Penalty-Shot Goal", ENG: "🥅 Empty-Net Goal" })) {
  assert.equal(labels.goalType(code, false), expected);
  assert.equal(labels.goalType(code), `${expected} (${code})`);
}
assert.equal(labels.goalType("OTGWG"), "⏱️ Overtime Goal (OT) & ✅ Game-Winning Goal (GWG)");
assert.equal(labels.goalType("PPG & GWG"), "⚡ Power-Play Goal (PPG) & ✅ Game-Winning Goal (GWG)");
assert.equal(labels.goalType("Unknown"), "Unknown");
const trio = ["BM63", "PB37", "DP88"];
for (const scorer of trio) {
  const others = trio.filter((code) => code !== scorer);
  for (const assists of [others, [...others].reverse()]) {
    assert.equal(labels.perfectionLine({ sourceSheet: "Goals & Games", category: "Assist", scorerCode: scorer, primaryAssist: assists[0], secondaryAssist: assists[1] }), "🤌🏻 Perfection Line");
  }
}
assert.equal(labels.perfectionLine({ sourceSheet: "Goals & Games", category: "Assist", notes: "Primary assist on DP88 goal", primaryAssist: "PB37", secondaryAssist: "BM63" }), "🤌🏻 Perfection Line");
assert.equal(labels.perfectionLine({ sourceSheet: "Goals & Games", primaryAssist: "PB37", secondaryAssist: "PB37" }), "");
assert.equal(labels.perfectionLine({ sourceSheet: "Milestones", playerCodes: trio }), "");
for (const page of [html, vaultHtml]) assert.ok(page.indexOf("marchand-labels.js") < page.lastIndexOf("</script>"), "shared labels must load before page code");
const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
const canadaCrest = fs.readFileSync(path.join(root, "images", "site", "hockey-canada-crest.png"));
const swedenCrest = fs.readFileSync(path.join(root, "images", "site", "team-sweden-three-crowns.png"));
const heroBoston = fs.readFileSync(path.join(root, "images", "site", "marchand-hero-boston.jpg"));
const heroFlorida = fs.readFileSync(path.join(root, "images", "site", "marchand-hero-florida.png"));
const heroCanada = fs.readFileSync(path.join(root, "images", "site", "marchand-hero-canada-cropped.png"));
const headshotBoston = fs.readFileSync(path.join(root, "images", "site", "brad-marchand-headshot-boston.jpg"));
const headshotCanada = fs.readFileSync(path.join(root, "images", "site", "brad-marchand-headshot-canada.jpg"));
const payload = JSON.parse(fs.readFileSync(path.join(root, "data", "marchand-pucks.json"), "utf8"));
const decoder = JSON.parse(fs.readFileSync(path.join(root, "data", "marchand-players.json"), "utf8"));
assert.deepEqual(payload.records.filter(labels.perfectionLine).map((r) => r.inventoryId), [6, 51, 71, 74]);

assert.equal(payload.meta.records, 174, "collection total must match the authoritative populated rows");
assert.equal(payload.meta.goalsAndGames, 77, "goals and games count drifted");
assert.equal(payload.meta.milestones, 43, "milestone count drifted");
assert.equal(payload.meta.roadToHistory, 10, "Road to History count drifted");
assert.equal(payload.meta.roadToRepeat, 27, "Road to Repeat count drifted");
assert.equal(payload.meta.videos, 172, "video count drifted");
const footerMarkup = html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] || "";
const summaryMarkup = html.match(/<section class="marchand-stat-wing"[\s\S]*?<\/section>/)?.[0] || "";
assert.equal((summaryMarkup.match(/data-collection-filter=/g) || []).length, 7, "All seven collection buttons must remain available");
assert.doesNotMatch(summaryMarkup, /<small>|→/, "Collection buttons must omit the bottom captions and arrows");
assert.match(css, /grid-template-columns:repeat\(7,minmax\(132px,1fr\)\)/, "Collection buttons must stay in one row without shrinking their type");
assert.match(footerMarkup, /class="marchand-puck-key"/, "Puck key must sit in the collection footer");
assert.equal((html.match(/aria-label="Puck symbol key"/g) || []).length, 1, "Puck key must appear only once");
assert.ok(html.indexOf('id="collection-table-shell"') < html.indexOf('aria-label="Puck symbol key"'), "Artifacts must precede the Puck key");
assert.match(footerMarkup, /<details class="marchand-goal-type-key" open>/, "Goal Type Key must start expanded in the footer");
assert.equal((html.match(/id="goal-type-key-items"/g) || []).length, 1, "Goal Type Key must appear only once");
assert.ok(html.indexOf('id="collection-table-shell"') < html.indexOf('id="goal-type-key-items"'), "Artifacts must precede the Goal Type Key");
assert.equal(payload.records.length, payload.meta.records, "metadata and record count differ");
assert.equal(new Set(payload.records.map((record) => record.key)).size, payload.records.length, "record keys must be unique");
assert.equal(payload.records.filter((record) => ["nhl", "youtube"].includes(record.videoProvider) && record.videoId).length, payload.meta.videos, "video total differs from records");

const scoringArtifacts = payload.records.filter((record) => {
  if (record.sourceSheet === "Goals & Games") return true;
  if (record.inventoryId === 507) return false;
  return /goal|gwg|assist|point|20\+|multi-goal/i.test(record.description || "") || record.puckType === "Goal Scored Puck";
});
assert.ok(scoringArtifacts.length > payload.meta.goalsAndGames, "scoring-event audit must include milestone and record-run pucks");
assert.deepEqual(scoringArtifacts.filter((record) => !record.videoUrl).map(record => record.inventoryId), [76,77], "Only the two incoming pucks lack supplied videos; never invent a link");
assert.deepEqual([...new Set(payload.records.map((record) => record.puckType))].sort(), ["Game Used Puck", "Goal Scored Puck", "Warm-Up Puck", "Warm-Up Used Puck"], "puck types must use the normalized Goal Scored Puck label");
assert.equal(payload.records.some((record) => record.sourceData?.some((field) => field.label === "Puck Type" && field.value === "Goal Scored")), false, "source records still contain the retired Goal Scored label");

for (const record of payload.records) {
  assert.ok(record.key, "every record needs a key");
  assert.ok(Number.isFinite(record.inventoryId), `${record.key} needs a numeric inventory ID`);
  assert.ok(record.team, `${record.key} needs a team`);
  assert.ok(record.category, `${record.key} needs a category`);
  assert.ok(record.opponent, `${record.key} needs an opponent`);
  assert.ok(record.arena, `${record.key} needs an arena`);
  if (record.inventoryId !== 708) assert.match(record.date, /^\d{4}-\d{2}-\d{2}$/, `${record.key} needs a sortable ISO date`);
  const schema = JSON.parse(fs.readFileSync(path.join(root, "docs/marchand-database-schema-20261020.json"), "utf8"));
  assert.deepEqual(record.sourceData?.map((field) => field.label), schema.record_tables[record.sourceSheet].headers, `${record.key} must expose every named-table source column`);
  const sourceFields = Object.fromEntries(record.sourceData.map((field) => [field.label, field.value]));
  assert.ok(sourceFields.Opponent, `${record.key} must expose its opponent in the complete record`);
  assert.ok(sourceFields.Arena, `${record.key} must expose its arena in the complete record`);
  if (record.sourceSheet === "Goals & Games" && record.category !== "Game-Used Puck") {
    assert.ok(sourceFields["Goalie Scored Against"], `${record.key} must expose the goalie scored against`);
    assert.equal(record.goalieScoredAgainst, sourceFields["Goalie Scored Against"], `${record.key} goalie field drifted from the canonical record`);
  }
  if (!record.videoUrl) continue;
  assert.ok(["youtube", "nhl", "article"].includes(record.videoProvider), `${record.key} has an unsupported video provider`);
  if (record.videoProvider !== "article") assert.ok(record.videoId, `${record.key} is missing its embed video ID`);
  assert.match(record.videoUrl, /^https:\/\/(?:www\.)?(?:youtube\.com|nhl\.com)\//, `${record.key} has an unexpected video host`);
}

const roadToHistory = payload.records.filter((record) => record.sourceSheet === "Road to History");
assert.deepEqual(
  roadToHistory.map((record) => record.inventoryId),
  [500, 501, 502, 503, 504, 505, 506, 507, 508, 509],
  "Road to History source records must follow the newly approved canonical numeric order",
);
const expectedRoadDetails = new Map([
  [501, [75, "58-12-5", 121]],
  [502, [76, "59-12-5", 123]],
  [503, [77, "60-12-5", 125]],
  [509, [77, "60-12-5", 125]],
  [504, [78, "61-12-5", 127]],
  [505, [79, "62-12-5", 129]],
  [506, [80, "63-12-5", 131]],
  [507, [81, "64-12-5", 133]],
  [508, [82, "65-12-5", 135]],
  [500, [78, "61-12-5", 127]],
]);
for (const record of roadToHistory) {
  const [game, seasonRecord, points] = expectedRoadDetails.get(record.inventoryId) || [];
  assert.equal(record.game, game, `${record.key} game number drifted`);
  assert.equal(record.seasonRecord, seasonRecord, `${record.key} season record drifted`);
  assert.equal(record.points, points, `${record.key} points drifted`);
  const sourceFields = Object.fromEntries(record.sourceData.map((field) => [field.label, field.value]));
  assert.equal(sourceFields.OTL, "5", `${record.key} must preserve overtime losses in the canonical record`);
}
assert.equal(roadToHistory.find((record) => record.inventoryId === 503)?.puckType, "Warm-Up Used Puck", "Game 77 warm-up puck is missing");
assert.equal(roadToHistory.find((record) => record.inventoryId === 509)?.puckType, "Game Used Puck", "Game 77 game-used puck is missing");
assert.equal(roadToHistory.find((record) => record.inventoryId === 501)?.score, "Columbus 1 @ Boston 2 - OT", "Game 75 score must include overtime");

assert.equal(decoder.meta.profileCount, 57, "player profile count drifted");
assert.equal(decoder.meta.codeCount, 59, "player code decoder count drifted");
assert.ok(Object.values(decoder.players).every((player) => player.name && player.headshot && player.nhlProfileUrl), "every decoded player needs a name, official headshot, and profile");
assert.deepEqual(decoder.players.BM63.headshotsByEra, {
  boston: "images/site/brad-marchand-headshot-boston.jpg",
  florida: decoder.players.BM63.headshot,
  canada: "images/site/brad-marchand-headshot-canada.jpg",
}, "Brad Marchand must use the correct portrait for each collection era");
assert.equal(headshotBoston.subarray(0, 3).toString("hex"), "ffd8ff", "Boston Marchand portrait must be a JPEG asset");
assert.equal(headshotCanada.subarray(0, 3).toString("hex"), "ffd8ff", "Team Canada Marchand portrait must be a JPEG asset");
const usedPlayerCodes = new Set(payload.records.flatMap((record) => record.playerCodes || []));
const missingCodes = [...usedPlayerCodes].filter((code) => !decoder.players[code]);
assert.deepEqual(missingCodes, [], "every player code used by the workbook must be decoded");

const row58 = payload.records.find((record) => record.sourceSheet === "Goals & Games" && record.sourceRow === 58);
const row60 = payload.records.find((record) => record.sourceSheet === "Goals & Games" && record.sourceRow === 60);
const exhibit334 = payload.records.find((record) => record.inventoryId === 334);
const exhibit335 = payload.records.find((record) => record.inventoryId === 335);
const exhibit1 = payload.records.find((record) => record.inventoryId === 1);
const exhibit42 = payload.records.find((record) => record.inventoryId === 42);
const exhibit316 = payload.records.find((record) => record.inventoryId === 316);
const addedOwnedGoals = payload.records.filter((record) => record.sourceSheet === "Goals & Games" && [57,59,72,73,74,75].includes(record.inventoryId));
assert.equal(row58.inventoryId,57);assert.equal(row58.authenticationSerial,"MGA21933");
assert.equal(payload.records.find(r => r.inventoryId === 313).videoId, "6363508247112", "313 retains the transferred native hyperlink target");
assert.equal(row60.inventoryId,59);assert.equal(row60.authenticationSerial,"G009264");
assert.equal(payload.records.find(r => r.inventoryId === 300).videoId, "6383495592112", "300 retains the same verified return-to-Boston goal video");
assert.equal(exhibit334?.videoId, "SdPYYLtnm5E", "Exhibit 334 must use the ESPN broadcast of the TD Garden tribute");
assert.equal(exhibit335?.date, "2025-11-13", "Exhibit 335 must preserve its corrected 2025 date for chronological sorting");
assert.equal(exhibit335?.team, "Florida Panthers", "The 1,000-point milestone belongs to Florida");
assert.equal(exhibit335?.sourceData.find((field) => field.label === "Marchand Team")?.value, "Florida Panthers");
for (const [team, count] of [["Boston Bruins", 123], ["Florida Panthers", 50], ["Canada", 1]]) {
  assert.equal(payload.records.filter((record) => record.team === team).length, count, `${team} audited total`);
}
assert.equal(exhibit1?.careerStat, 127, "Exhibit 1 must remain career goal #127");
assert.equal(exhibit1?.goalType, "ESG", "Career goal #127 was even strength, not a penalty shot");
assert.equal(exhibit1?.sourceData.find((field) => field.label === "Goal Type")?.value, "ESG", "Exhibit 1 source Goal Type must be ESG");
assert.equal(exhibit42?.goalType, "PPG", "Exhibit 42 must be identified as a power-play goal");
assert.equal(exhibit316?.puckType, "Game Used Puck", "Exhibit 316 must remain a game-used milestone puck");
assert.equal(exhibit316?.goalType, "", "Exhibit 316 must not inherit the goal-type detail from exhibit 42");
assert.equal(exhibit316?.sourceData.find((field) => field.label === "Notes")?.value, "", "Exhibit 316 canonical notes must remain milestone-only");
assert.deepEqual(
  addedOwnedGoals.map((record) => [record.inventoryId, record.careerStat, record.date]),
  [
    [57, 246, "2019-02-09"],
    [59, 133, "2016-01-19"],
    [72, 160, "2016-11-29"],
    [73, 234, "2018-12-09"],
    [74, 238, "2018-12-22"],
    [75, 277, "2019-11-21"],
  ],
  "the seven newly cataloged owned goals must remain tied to their canonical rows",
);
assert.ok(addedOwnedGoals.every((record) => record.videoProvider === "youtube" && record.videoId), "every newly cataloged goal needs its verified video");
assert.equal(payload.records.some((record) => record.careerStat === 366), false, "Career Goal #366 must remain excluded until the puck is owned");

for (const id of [
  "collection-search",
  "team-filter",
  "sheet-filter",
  "category-filter",
  "arena-filter",
  "puck-filter",
  "collection-table-shell",
  "collection-body",
  "artifact-dialog",
  "artifact-video",
  "artifact-video-dialog",
  "artifact-video-only",
  "artifact-video-only-source",
  "artifact-personnel-grid",
  "artifact-source-grid",
  "artifact-dialog-crest",
  "artifact-media-grid",
  "artifact-puck-photo",
  "artifact-puck-image",
  "artifact-puck-placeholder",
  "artifact-puck-photo-id",
]) {
  assert.match(html, new RegExp(`id=["']${id}["']`), `marchand.html is missing #${id}`);
}

assert.match(html, /<meta name="robots" content="noindex,nofollow,noarchive">/, "hidden page must stay out of search indexes");
assert.match(vaultHtml, /<meta name="robots" content="noindex,nofollow,noarchive">/, "hidden vault page must stay out of search indexes");
assert.match(html, /property="og:site_name" content="Marchand Puck Vault"/, "social preview must use the museum identity");
assert.match(html, /property="og:title" content="Brad Marchand Puck Vault"/, "social preview needs a dedicated Marchand title");
assert.match(html, /property="og:image" content="https:\/\/tlpt\.org\/images\/site\/marchand-puck-vault-social-v2\.jpg"/, "Facebook must use the dedicated Marchand preview image");
assert.match(html, /property="og:image:width" content="1200"/, "social image width metadata drifted");
assert.match(html, /property="og:image:height" content="630"/, "social image height metadata drifted");
assert.match(html, /name="twitter:card" content="summary_large_image"/, "social preview must use the large image card");
assert.doesNotMatch(html, /chip-T-500\.png|TLPT 500 tournament poker chip/, "Marchand social metadata must not use TLPT poker artwork");
assert.match(html, /marchand\.css\?v=[a-f0-9]{16}/, "Marchand stylesheet cache key drifted");
assert.equal(html.match(/marchand\.js\?v=([a-f0-9]{16})/)?.[1], createHash("sha256").update(script).digest("hex").slice(0,16), "Marchand script cache key must match the actual delivered bytes");
assert.match(vaultHtml, /marchand\.css\?v=[a-f0-9]{16}/, "vault stylesheet cache key drifted");
assert.match(vaultHtml, /marchand-vault\.js\?v=[a-f0-9]{16}/, "vault script cache key drifted");
assert.match(html, /id="artifact-coa-full-size"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*hidden/, "full-size COA link must start hidden and open safely in a new tab");
assert.doesNotMatch(html, /Names behind the codes/i, "removed deep-dive label returned");
assert.doesNotMatch(sitemap, /marchand\.html/, "hidden page must not appear in the sitemap");
assert.doesNotMatch(sitemap, /marchand-vault/, "hidden vault page must not appear in the sitemap");
assert.doesNotMatch(html, /<header class="site-header">/, "the standalone museum must not include the TLPT masthead");
assert.doesNotMatch(vaultHtml, /<header class="site-header">/, "the standalone vault exhibit must not include the TLPT masthead");
assert.doesNotMatch(html.match(/<nav class="nav">[\s\S]*?<\/nav>/)?.[0] || "", /marchand\.html/, "hidden page must not link to itself from public navigation");
assert.doesNotMatch(html, /id="insights-title"/, "Inside the Vault analytics must not delay the collection registry");
assert.match(html, /href="marchand-vault\/"/, "collection page must link to the dedicated Inside the Vault exhibit");
assert.match(vaultHtml, /href="\.\.\/marchand\.html"/, "Inside the Vault exhibit must link back to the collection");
for (const id of ["vault-insights", "vault-result-count", "vault-breakdown", "vault-breakdown-body", "vault-search", "vault-sort"]) {
  assert.match(vaultHtml, new RegExp(`id=["']${id}["']`), `vault exhibit is missing #${id}`);
}
assert.equal((vaultHtml.match(/class="marchand-vault-collage-panel /g) || []).length, 3, "Inside the Vault must feature all three Marchand uniform portraits");
for (const asset of ["marchand-hero-boston.jpg", "marchand-hero-florida.png", "marchand-hero-canada-cropped.png"]) {
  assert.ok(vaultHtml.includes(`../images/site/${asset}`), `${asset} is not wired into the vault collage`);
}

assert.match(css, /\.marchand-page\[data-era="boston"\]/, "Boston museum theme is missing");
assert.match(css, /\.marchand-page\[data-era="florida"\]/, "Florida museum theme is missing");
assert.match(css, /\.marchand-page\[data-era="canada"\]/, "Canada museum theme is missing");
assert.match(css, /content:"BOSTON"/, "Boston theme identity is missing");
assert.match(css, /content:"FLORIDA"/, "Florida theme identity is missing");
assert.match(css, /data-era="florida"[\s\S]*site-page-hero-title::first-line[\s\S]*color:#041e42/, "Florida title must use Panthers navy");
assert.match(css, /data-era="florida"\]\{[\s\S]*--gold:#ffffff;[\s\S]*--museum-accent:#c8102e;[\s\S]*--museum-page-top:#a30725;/, "Florida theme must use a red backdrop with high-contrast white links");
assert.match(css, /linear-gradient\(180deg,#a30725 0%,#680016 48%,#21040b 100%\)/, "Florida page backdrop must be Panthers red");
assert.match(css, /linear-gradient\(126deg,#a80a29 0%,#790017 58%,#31050e 100%\)/, "Florida hero must use the red museum treatment");
assert.match(css, /data-era="florida"[\s\S]*marchand-era-button\.is-active[\s\S]*color:#fff;/, "Florida team controls need high-contrast active text");
assert.doesNotMatch(css, /d4af37|212,175,55/i, "Florida surfaces must not retain the old gold accent");
assert.match(css, /content:"CANADA"/, "Canada theme identity is missing");
assert.match(css, /data-era="canada"[\s\S]*site-page-hero-title::first-line[\s\S]*color:#d80621/, "Canada title must use red");
assert.match(css, /linear-gradient\(180deg,#6f0011/, "Canada theme must use the red-and-white museum treatment");
assert.match(css, /--museum-hero-diagonal-start:66%;\s*--museum-hero-diagonal-end:72%;/, "all hero themes must use Canada's six-point diagonal accent width");
assert.equal((css.match(/var\(--museum-hero-diagonal-start\).*?var\(--museum-hero-diagonal-end\)/g) || []).length, 3, "all three team themes must share the hero diagonal width");
assert.match(html, /assets\.nhle\.com\/logos\/nhl\/svg\/BOS_light\.svg/, "Boston team mark is missing");
assert.match(html, /assets\.nhle\.com\/logos\/nhl\/svg\/FLA_light\.svg/, "Florida team mark is missing");
assert.equal((html.match(/images\/site\/hockey-canada-crest\.png/g) || []).length, 2, "both Canada filter controls must use the transparent PNG crest");
assert.match(script, /TEAM_CANADA_CREST = "images\/site\/hockey-canada-crest\.png"/, "Canada deep dives must use the transparent PNG crest");
assert.equal(canadaCrest.subarray(1, 4).toString("ascii"), "PNG", "Hockey Canada crest must be a PNG asset");
assert.equal(canadaCrest[25], 6, "Hockey Canada PNG must include an alpha channel");
assert.match(script, /SWEDEN_CREST = "images\/site\/team-sweden-three-crowns\.png"/, "Sweden must use the collector-supplied three-crown mark");
assert.equal(swedenCrest.subarray(1, 4).toString("ascii"), "PNG", "Sweden crest must be a PNG asset");
assert.doesNotMatch(script, /Sweden%20national%20ice%20hockey%20team%20badge/, "retired remote Sweden badge must not remain");
assert.equal(heroBoston.subarray(0, 3).toString("hex"), "ffd8ff", "Boston hero portrait must be a JPEG asset");
assert.equal(heroFlorida.subarray(1, 4).toString("ascii"), "PNG", "Florida hero portrait must be a PNG asset");
assert.equal(heroCanada.subarray(1, 4).toString("ascii"), "PNG", "cropped Canada hero portrait must be a PNG asset");
for (const asset of ["marchand-hero-boston.jpg", "marchand-hero-florida.png", "marchand-hero-canada-cropped.png"]) {
  assert.match(html, new RegExp(`images/site/${asset.replace(".", "\\.")}`), `${asset} is not wired into the hero montage`);
}
assert.equal((html.match(/class="marchand-era-portrait /g) || []).length, 3, "the opening hero must contain all three uniform portraits");
for (const credit of html.matchAll(/class="marchand-era-portrait[^>]*data-credit="([^"]+)"/g)) {
  assert.equal(credit[1], "Collector supplied", "replacement hero portraits need accurate source credits");
}
assert.match(css, /data-era="boston"\] \.marchand-era-portrait-boston/, "Boston filtering must expand the Bruins portrait");
assert.match(css, /data-era="florida"\] \.marchand-era-portrait-florida/, "Florida filtering must expand the Panthers portrait");
assert.match(css, /data-era="all"\] \.marchand-era-portrait-florida img\{object-position:60% 44%\}/, "Florida montage portrait must center Marchand's face");
assert.match(css, /data-era="canada"\] \.marchand-era-portrait-canada/, "Canada filtering must expand the Team Canada portrait");
assert.match(css, /\.marchand-photo-montage\{[\s\S]*left:70px;/, "the portrait montage must reserve a left rail for the team crests");
assert.match(css, /\.marchand-crest-stack\{[\s\S]*left:0;[\s\S]*grid-template-columns:1fr;/, "header crests must sit vertically to the left of the portraits");
assert.doesNotMatch(html + script, /Hockey_Canada\.svg/, "the white-backed Canada SVG must not remain in the page");
assert.doesNotMatch(css, /marchand-(?:team-crest-canada|dialog\[data-team="canada"\] \.marchand-dialog-crest)\{background:#fff\}/, "Canada crests must not have white tile backgrounds");
assert.equal((html.match(/class="marchand-team-crest[^\"]*"[^>]*data-era-button=/g) || []).length, 3, "all three header crests must be team-filter buttons");
assert.match(html, /aria-label="Show the Boston Bruins collection"/, "Boston crest needs an accessible filter label");
assert.match(html, /aria-label="Show the Florida Panthers collection"/, "Florida crest needs an accessible filter label");
assert.match(html, /aria-label="Show the Team Canada collection"/, "Canada crest needs an accessible filter label");
assert.match(script, /youtube-nocookie\.com\/embed/, "privacy-enhanced YouTube player is missing");
assert.match(script, /players\.brightcove\.net\/6415718365001/, "official NHL Brightcove player is missing");
assert.match(script, /data\/marchand-pucks\.json/, "collection data source is missing");
assert.match(script, /data\/marchand-players\.json/, "player decoder source is missing");
assert.match(script, /decodedNames\(record\)/, "decoded player names must participate in search");
assert.match(script, /JSON\.stringify\(record\), displayDate\(record\.date\)/, "displayed dates must participate in search");
assert.match(script, /sortKey: "date",\s*sortDirection: "asc"/, "the collection must load in oldest-to-newest chronological order");
assert.match(script, /player\.headshot/, "assist headshots are not rendered");
assert.match(script, /playerHeadshot\(player, code, record\)/, "player portraits must be selected from the artifact's team era");
assert.match(script, /player\.headshotsByEra\?\.\[teamEra\(record\?\.team\)\]/, "Brad's era-specific headshot mapping is not wired into the page");
assert.match(script, /record\.sourceSheet === "Goals & Games"[\s\S]*personnel\.push\(\["BM63"/, "goal and assist deep dives must include Brad's era-specific portrait");
assert.match(script, /card\.dataset\.era = teamEra\(record\?\.team\)/, "deep-dive player cards must expose their team era for portrait treatment");
assert.match(script, /chip\.dataset\.era = teamEra\(record\?\.team\)/, "archive player chips must expose their team era for portrait treatment");
assert.match(labelsScript, /const categories = Object\.freeze/, "expanded category names are missing");
for (const label of ["4 Nations Faceoff", "Assist", "Milestone", "Playoff Goal", "Road to History", "Regular-Season Goal", "Regular-Season Point"]) {
  assert.ok(labelsScript.includes(`"${label}"`) || labelsScript.includes(`${label}:`), `${label} category label is missing`);
}
for (const arena of new Set(payload.records.map((record) => record.arena))) {
  assert.ok(script.includes(`"${arena}"`), `${arena} is missing a city/region mapping`);
}
assert.match(script, /assets\.nhle\.com\/logos\/nhl\/svg\/\$\{code\}_light\.svg/, "opponent NHL logos are not wired into the hall");
assert.match(script, /marchand-player-chip/, "compact player headshot chips are not wired into the hall");
assert.match(html, /data-sort="inventoryId">ID#/, "Artifact Hall must begin with ID#");
assert.match(html, /data-sort="location">City \/ Region/, "Artifact Hall city/region column is missing");
assert.match(html, /Players Involved/, "Artifact Hall players column is missing");
assert.doesNotMatch(html.match(/<table class="marchand-table">[\s\S]*?<\/table>/)?.[0] || "", /data-sort="team"|data-sort="category">Artifact/, "retired Team or Artifact columns remain in the hall");
assert.match(script, /renderPuckPhoto\(record\)/, "puck photo slot is not wired into artifact deep dives");
assert.match(script, /record\.imageUrl/, "future puck image URLs are not supported");
assert.match(script, /deepDive\.addEventListener\("click", \(\) => openArtifact\(record\)\)/, "puck-shaped Deep Dive control must open the existing artifact view");
assert.match(script, /watch\.addEventListener\("click", \(\) => openVideo\(record\)\)/, "Watch control must open the standalone video player");
assert.match(script, /watch\.disabled = !embedUrl\(record\)/, "records without film must disable the Watch control");
assert.match(script, /aria-hidden="true">🎥<\/span>/, "Watch controls must use the video camera icon");
assert.doesNotMatch(script, /Watch video and explore/, "Watch and Deep Dive actions must remain separate");
assert.match(vaultScript, /button\.setAttribute\("aria-expanded"/, "vault groups must expose whether their puck details are expanded");
assert.match(vaultScript, /const records = filteredRecords\(\)/, "vault statistics must recalculate from the active exhibit lens");
assert.match(vaultScript, /function isMarchandGoal\(record\)/, "goalie rankings must distinguish Marchand goals from assists");
assert.match(vaultScript, /record\.goalieScoredAgainst !== "Empty net \(no goaltender\)"/, "goalie rankings must exclude empty-net goals");
assert.doesNotMatch(vaultScript, /\.slice\(0,\s*(?:5|8)\)/, "complete database breakdowns must not truncate results");
assert.doesNotMatch(html, /Film archive|id="stat-videos"/i, "Redundant Film Archive entry must stay removed");
assert.doesNotMatch(script, /getElementById\("stat-videos"\)/, "Removed Film Archive counter must not be accessed");
assert.match(script, /Boston Bruins Collection · Exhibit 63/, "team-specific museum copy is missing");
assert.match(css, /\.marchand-puck-placeholder/, "puck photo placeholder styling is missing");
assert.match(css, /\.marchand-deep-dive-button\{[\s\S]*border-radius:50%/, "Deep Dive control must use the circular puck treatment");
assert.match(css, /\.marchand-opponent-logo\{[\s\S]*border-radius:50%;[\s\S]*#f3f0e7/, "opponent logos need an off-white circular backing");
assert.match(css, /\.marchand-opponent-logo\{[\s\S]*width:52px;[\s\S]*height:52px;/, "opponent logo circles need the same visual diameter as the Deep Dive puck");
assert.match(css, /\.marchand-opponent-logo-sweden\{[\s\S]*background:#ffd500;/, "Sweden's three crowns need their Swedish-yellow circular field");
assert.match(script, /code === "SWE"[\s\S]*marchand-opponent-logo-sweden/, "Sweden opponent rows need the dedicated crest treatment");
assert.match(css, /\.marchand-team-crest-boston img\{transform:scale\(1\.82\)/, "Boston header mark must match Canada's apparent size");
assert.match(css, /\.marchand-team-crest-florida img\{transform:scale\(2\.08\)/, "Florida header mark must match Canada's apparent size");
assert.match(css, /\.marchand-dialog-crest\{[\s\S]*overflow:hidden;/, "deep-dive crest frame must contain every team mark");
assert.match(css, /\.marchand-dialog-crest \.marchand-crest-boston img\{transform:scale\(1\.44\)\}/, "Boston deep-dive crest must match Canada's apparent size without clipping");
assert.match(css, /\.marchand-dialog-crest \.marchand-crest-florida img\{transform:scale\(1\.68\)\}/, "Florida deep-dive crest must match Canada's apparent size without clipping");
assert.match(css, /\.marchand-person-card\[data-player="BM63"\]\[data-era="canada"\] \.marchand-person-portrait img\{position:absolute;inset:0;transform:scale\(2\.4\);transform-origin:50% 0\}/, "Canada deep-dive portrait needs a tighter head-and-shoulders crop with hair clearance");
assert.match(css, /\.marchand-era-button\[data-era-button="boston"\] > img,[\s\S]*data-vault-era-button="boston"[\s\S]*transform:scale\(1\.82\)/, "Boston team button marks must match Canada's apparent size across both exhibits");
assert.match(css, /\.marchand-era-button\[data-era-button="florida"\] > img,[\s\S]*data-vault-era-button="florida"[\s\S]*transform:scale\(2\.08\)/, "Florida team button marks must match Canada's apparent size across both exhibits");
assert.match(css, /\.marchand-dialog-crest \.marchand-crest-boston,[\s\S]*\.marchand-dialog-crest \.marchand-crest-florida\{overflow:hidden\}/, "deep-dive crests must stay inside their museum frame");
assert.match(css, /\.marchand-vault-page-header\{[\s\S]*grid-template-columns:minmax\(0,1\.35fr\) minmax\(360px,\.85fr\)/, "Inside the Vault header must reserve a museum panel for the collage");
assert.match(css, /\.marchand-vault-collage\{[\s\S]*min-height:250px;/, "Inside the Vault collage needs a substantial exhibit footprint");
assert.match(script, /crest\.className = `marchand-crest marchand-crest-\$\{era\}/, "deep-dive team crests need era-specific sizing hooks");
assert.match(script, /function addOpponentFact\(record\)/, "deep dives need a dedicated opponent identity fact");
assert.match(script, /crest\.classList\.add\("marchand-opponent-logo-compact"\)/, "deep-dive opponent facts need a compact crest");
assert.match(script, /addOpponentFact\(record\)/, "every deep dive must render the opponent crest and name");
assert.match(css, /\.marchand-watch-button\{[\s\S]*width:44px;[\s\S]*border-radius:50%/, "Watch controls must use the circular icon treatment");
assert.match(css, /\.marchand-watch-dialog/, "standalone video dialog styling is missing");

const exhibit46 = payload.records.find((record) => record.inventoryId === 46);
assert.equal(exhibit46?.goalType, "PS", "Exhibit #46 must be flagged as a penalty shot");
assert.equal(exhibit46?.sourceData.find((field) => field.label === "Goal Type")?.value, "PS", "Exhibit #46 source Goal Type must be PS");
assert.equal(payload.records.filter((record) => record.sourceSheet === "Goals & Games" && record.goalieScoredAgainst).length, 77, "scoring records retain researched goalies; commemorative artifact 342 has no attributed scoring play");
assert.equal(payload.records.find(record => record.inventoryId === 342).category, "Milestone");
assert.equal(payload.records.find(record => record.inventoryId === 342).careerStat, null);
assert.deepEqual(payload.records.filter(record => !record.videoUrl).map(r => r.inventoryId), [76,77], "Only the two incoming records have no supplied video; their official event links remain in source notes");
assert.equal(payload.records.find(r => r.inventoryId === 713).videoId, "6387090130112", "Use the playable official recap, not the withdrawn NHL clip");
assert.equal(payload.records.find(r => r.inventoryId === 705).videoId, "6336358911112", "HFC puck uses the February 10 rescheduled game recap");
assert.match(payload.records.find(r => r.inventoryId === 705).videoLabel, /February 10, 2022/);
assert.equal(payload.records.find(r => r.inventoryId === 500).sourceSheet, "Road to History");
assert.equal(payload.records.find(r => r.inventoryId === 61).date, "2018-01-23", "Vacant ID 61 now belongs to the incoming New Jersey goal, not artifact 330");
assert.equal(payload.records.find(r => r.inventoryId === 713).date, "2025-12-30");
assert.equal(payload.records.find(r => r.inventoryId === 713).sourceSheet, "Warm-Up Pucks");
assert.equal(payload.records.find(r => r.inventoryId === 50).seasonStat, 4);
assert.match(payload.records.find(r => r.inventoryId === 50).notes, /Double Goal/);
assert.match(payload.records.find(r => r.inventoryId === 74).notes, /Signed by all three/);
assert.match(css, /\.marchand-page\[data-hfc="true"\]/);
assert.equal(payload.records.find(r => r.inventoryId === 708).date, "2013-10-30");
assert.equal(payload.records.find(r => r.inventoryId === 707).videoId, "6383485603112");
assert.match(script, /artifact-hfc-logo/);
assert.ok(html.indexOf('id="artifact-hfc-logo"') > html.indexOf('id="artifact-video-source"'), "HFC logo belongs in the media grid, not the subtitle");
assert.ok(html.indexOf('id="artifact-hfc-logo"') < html.indexOf('id="artifact-game-stats"'), "HFC logo must remain beside the story and above the stats");
assert.match(html, /id="artifact-video-panel" class="marchand-video-column"/);
assert.match(css, /\.marchand-hfc-logo\{[^}]*width:144px;[^}]*margin:0/);
assert.match(css, /\.marchand-hfc-logo\{grid-column:1;grid-row:2;justify-self:end;align-self:end\}/, "HFC logo must sit left of the video, bottom aligned");
assert.match(css, /\.marchand-video-column\{grid-column:2;grid-row:1 \/ 3;align-self:end\}/);
assert.doesNotMatch(html, /id="video-filter"|Film available/, "redundant film toggle must stay removed");
assert.equal(payload.records.filter((record) => record.goalieScoredAgainst === "Empty net (no goaltender)").length, 7, "empty-net goalie accounting drifted");
assert.match(script, /createGoalieCard\(record\)/, "deep dives must feature the researched goalie in the personnel gallery");
assert.match(script, /addFact\("Game number", record\.game\)/, "Road to History deep dives must feature the game number");
assert.match(script, /addFact\("Season record", record\.seasonRecord\)/, "Road to History deep dives must feature the complete season record");
assert.match(script, /addFact\("Season points", record\.points\)/, "Road to History deep dives must feature season points");

console.log(`PASS: Marchand museum and Inside the Vault exhibit — ${payload.meta.records} artifacts, ${payload.meta.videos} videos, ${decoder.meta.codeCount} player codes, three team themes.`);
await import("./test-marchand-filters.mjs");
await import("./test-marchand-vault.mjs");

// Reused gap IDs identify the two incoming purchases, with no inherited evidence.
for (const [id, date, career, season, period, time, goalie, primary, secondary] of [
  [31, "2022-01-10", 334, 15, "1", "19:14", "Zach Fucale", "MG48", "DP88"],
  [61, "2018-01-23", 213, 21, "2", "19:27", "Cory Schneider", "DP88", ""],
]) {
  const record = payload.records.find((entry) => entry.inventoryId === id);
  assert.deepEqual([record.date, record.careerStat, record.seasonStat, record.period, record.time, record.goalieScoredAgainst, record.primaryAssist, record.secondaryAssist], [date, career, season, period, time, goalie, primary, secondary]);
  assert.equal(record.receiptStatus, "Received — photographed");
  assert.equal(record.photoStatus, "Owner-approved photographs");
  assert.equal(record.imageUrl, undefined);
  assert.equal(record.authenticationSerial, id === 31 ? "MGA37970" : "MGA11235");
  assert.ok(record.sourceData.find(field => field.label === "Front Image Filename").value);
  assert.ok(JSON.parse(fs.readFileSync(path.join(root, "data/marchand-photos.json"))).artifacts[id].length >= 4);
}
assert.equal(payload.records.find((record) => record.inventoryId === 31).videoId, "6335868297112");
assert.equal(payload.records.find((record) => record.inventoryId === 61).videoProvider, "youtube");
assert.equal(payload.records.find((record) => record.inventoryId === 61).videoId, "IXYF_qxmurI");
const retained330 = payload.records.find((record) => record.inventoryId === 330);
assert.equal(retained330.key, "milestone-330");
assert.equal(retained330.date, "2025-04-10");
assert.equal(retained330.puckType, "Game Used Puck");

assert.equal(payload.records.find(record=>record.inventoryId===49).videoId,"6335822476112");
