#!/usr/bin/env python3
"""Fail fast on structural mistakes in the static TLPT site.

This audit intentionally does not calculate poker statistics. It protects the
HTML/CSS/asset contract around the existing, separately validated data model.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree
from site_components import asset_reference


ROOT = Path(__file__).resolve().parents[1]
EXPECTED_ROBOTS_LINES = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /NewReports/",
    "Disallow: /data/",
    "Disallow: /scripts/",
    "Disallow: /knockout-events-full.json",
    "Disallow: /knockout-name-map-full.json",
    "Disallow: /knockouts.json",
    "Disallow: /news-data.json",
    "",
    "Sitemap: https://tlpt.org/sitemap.xml",
]
SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9"
EXPECTED_SITEMAP_URLS = [
    "https://tlpt.org/",
    "https://tlpt.org/champions.html",
    "https://tlpt.org/dashboard.html",
    "https://tlpt.org/ecosystem.html",
    "https://tlpt.org/form-lab.html",
    "https://tlpt.org/gallery.html",
    "https://tlpt.org/heads-up.html",
    "https://tlpt.org/knockouts.html",
    "https://tlpt.org/media.html",
    "https://tlpt.org/news.html",
    "https://tlpt.org/player-movement.html",
    "https://tlpt.org/players.html",
    "https://tlpt.org/rebuy-hard.html",
    "https://tlpt.org/rsvp-app.html",
    "https://tlpt.org/rules.html",
    "https://tlpt.org/structures.html",
    "https://tlpt.org/schedule.html",
    "https://tlpt.org/standings.html",
    "https://tlpt.org/streaks.html",
    "https://tlpt.org/through-history.html",
    "https://tlpt.org/trophy-room.html",
    "https://tlpt.org/voice-of-god.html",
]
EXPECTED_PAGES = {
    "ecosystem.html",
    "rsvp-app.html",
    "rebuy-hard.html",
    "through-history.html",
    "404.html",
    "champions.html",
    "dashboard.html",
    "form-lab.html",
    "gallery.html",
    "index.html",
    "knockouts.html",
    "marchand.html",
    "media.html",
    "news.html",
    "player-movement.html",
    "player.html",
    "players.html",
    "register.html",
    "rules.html",
    "structures.html",
    "heads-up.html",
    "schedule.html",
    "standings.html",
    "streaks.html",
    "trophy-room.html",
    "voice-of-god.html",
}
EXTERNAL_SCHEMES = {"data", "http", "https", "mailto", "tel"}
STYLE_FOUNDATION_SELECTORS = {
    "[hidden]",
    ".page-title-row",
    ".skip-link",
    ".site-page-hero",
    ".site-page-hero-chip",
    ".site-page-hero-copy",
    ".site-page-hero-description",
    ".site-page-hero-kicker",
    ".site-page-hero-lower",
    ".site-page-hero-title",
    ".site-footer",
    ".site-page-title",
    ".site-page-title-long",
    "body",
    "html",
}
RSVP_DESKTOP_AVATAR_SELECTORS = {
    ".event-rsvp-avatar-row .player-avatar.table",
    ".event-rsvp-avatar-row .player-avatar-fallback.table",
}
RSVP_DESKTOP_AVATAR_SIZE = "96px"
RSVP_MOBILE_AVATAR_SIZE = "64px"
RSVP_VISUAL_GROUP_SELECTORS = {
    "#home-events-list .event-rsvp-block",
    "#schedule-list .event-rsvp-block",
}
RSVP_VISUAL_GROUP_SHIFT = "-18px"
RSVP_DESKTOP_SEAT_POSITIONS = {
    1: (2, "50%", "87%"),
    2: (3, "30%", "84%"),
    3: (4, "14%", "61%"),
    4: (5, "21%", "27%"),
    5: (6, "40%", "13%"),
    6: (7, "60%", "13%"),
    7: (8, "79%", "27%"),
    8: (9, "86%", "61%"),
    9: (10, "70%", "84%"),
}
ACCESSIBLE_CONTROL_FOCUS_SELECTORS = {
    ".dashboard-metric-selector:focus-within",
    "[data-standings-sort]:focus-visible",
    "#format-btn-40k:focus-visible",
    "#format-btn-500k:focus-visible",
    "#crew-view-tier:focus-visible",
    "#crew-view-archetype:focus-visible",
    ".archetype-mode-btn:focus-visible",
    ".archetype-filter-pill:focus-visible",
    ".pm-btn:focus-visible",
}
ACCESSIBLE_SWITCH_FOCUS_SELECTORS = {
    ".format-switch input:focus-visible + .format-switch-track",
    ".crew-view-switch input:focus-visible + .crew-view-switch-track",
    ".archetype-mode-switch input:focus-visible + .archetype-mode-switch-track",
}
TABLE_SCROLL_FOCUS_SELECTORS = {
    ".standings-table-shell .table-wrap:focus-visible",
    ".blind-table-scroll:focus-visible",
}
EXPECTED_FOOTER_TEXT = (
    "TLPT is a BostnMike Production... and all that, that entails. "
    "Site data fueled by The Tournament Director"
)
EXPECTED_FOOTER_URL = "https://thetournamentdirector.net/"
# Read menu labels/order from the single authored manifest. The HTML parser
# independently verifies every page's rendered links, classes and aria-current.
NAVIGATION_ITEMS = json.loads((ROOT / "templates/site/navigation.json").read_text())
EXPECTED_NAV_LABELS = [
    link["label"] for item in NAVIGATION_ITEMS
    for link in [item, *item.get("children", [])]
]
EXPECTED_SHELL_REVISION_MARKERS = {
    "dashboard.html": "20260825-3g3",
    "streaks.html": "20260825-3g3",
}
EXPECTED_NAV_ACTIVE_LABELS = {}
for page_name in EXPECTED_PAGES:
    labels = []
    for item in NAVIGATION_ITEMS:
        children = [child["label"] for child in item.get("children", [])
                    if urlsplit(child["href"]).path == page_name]
        if children or urlsplit(item["href"]).path == page_name:
            labels.extend([item["label"], *children])
    EXPECTED_NAV_ACTIVE_LABELS[page_name] = labels
EXPECTED_NAV_CURRENT_LABEL = {
    page: labels[-1] if labels else ""
    for page, labels in EXPECTED_NAV_ACTIVE_LABELS.items()
}
EXPECTED_PAGE_TITLES = {
    "ecosystem.html": "Behind the Cards | TLPT Poker League",
    "rsvp-app.html": "RSVP App | TLPT.org",
    "rebuy-hard.html": "’Twas the Night Before Re-Buy Hard | TLPT.org",
    "through-history.html": "20 Years of TLPT | TLPT.org",
    "404.html": "This Hand Went Missing | TLPT.org",
    "champions.html": "Hall of In-FAM[E]-Y | TLPT.org",
    "dashboard.html": "The Dashboard | TLPT.org",
    "form-lab.html": "The Form Lab | TLPT.org",
    "gallery.html": "The Art Gallery | TLPT.org",
    "index.html": "Twin Lakes Poker Tour | TLPT.org",
    "knockouts.html": "Knockout Central | TLPT.org",
    "marchand.html": "Marchand Puck Vault | TLPT.org",
    "media.html": "The Film Room | TLPT.org",
    "news.html": "Felt Whispers | TLPT.org",
    "player-movement.html": "The Heater Meter | TLPT.org",
    "player.html": "Player Profile | TLPT.org",
    "players.html": "Meet the Crew | TLPT.org",
    "register.html": "Register | TLPT.org",
    "rules.html": "House Rules | TLPT.org",
    "structures.html": "Blind Structures | TLPT.org",
    "heads-up.html": "Heads-Up Championship | TLPT.org",
    "schedule.html": "Next @ the Caahhd Room | TLPT.org",
    "standings.html": "The Standings | TLPT.org",
    "streaks.html": "The Streak Tracker | TLPT.org",
    "trophy-room.html": "The Trophy Room | TLPT.org",
    "voice-of-god.html": "The Voice of God | TLPT.org",
}
UNIFIED_TITLE_PAGES = {
    "ecosystem.html": "Behind the Cards",
    "rsvp-app.html": "RSVP App",
    "rebuy-hard.html": "’Twas the Night Before Re-Buy Hard",
    "through-history.html": "Celebrating 20 Years of TLPT",
    "404.html": "This Hand Went Missing",
    "dashboard.html": "The Dashboard",
    "form-lab.html": "The Form Lab",
    "gallery.html": "The Art Gallery",
    "index.html": "Twin Lakes Poker Tour",
    "knockouts.html": "Knockout Central",
    "marchand.html": "Marchand Puck Vault",
    "media.html": "The Film Room",
    "news.html": "Felt Whispers",
    "player-movement.html": "The Heater Meter",
    "players.html": "Meet the Crew",
    "register.html": "Register",
    "rules.html": "House Rules",
    "structures.html": "Blind Structures",
    "heads-up.html": "Heads-Up Championship",
    "schedule.html": "Next @ the Caahhd Room",
    "standings.html": "The Standings",
    "streaks.html": "The Streak Tracker",
    "voice-of-god.html": "The Voice of God",
}
TROPHY_INSPIRED_HERO_PAGES = {
    "ecosystem.html",
    "rsvp-app.html",
    "rebuy-hard.html",
    "through-history.html",
    "404.html",
    "dashboard.html",
    "form-lab.html",
    "gallery.html",
    "index.html",
    "knockouts.html",
    "media.html",
    "player-movement.html",
    "players.html",
    "register.html",
    "rules.html",
    "structures.html",
    "heads-up.html",
    "schedule.html",
    "standings.html",
    "streaks.html",
    "voice-of-god.html",
}
EXPECTED_META_DESCRIPTIONS = {
    "ecosystem.html": "Explore how TLPT member registration, avatars, RSVPs, payments, official results and league stories stay connected.",
    "rsvp-app.html": "Install the TLPT RSVP app on your phone with our quick video, QR code, and simple iPhone and Android instructions.",
    "rebuy-hard.html": "Read the complete TLPT Re-Buy Hard poem, explore the room and custom chips, and download the illustrated one-page poem.",
    "through-history.html": "Celebrate 20 years of the Twin Lakes Poker Tour with a royal flush, Greg Raymer at the table and the stories behind the league’s chips, artwork and rink designs.",
    "404.html": "The requested TLPT Poker League page could not be found. Return home or view the upcoming schedule.",
    "champions.html": "Explore TLPT Poker League champions, honors, streaks, milestones, and the Hall of In-FAM[E]-Y.",
    "dashboard.html": "Explore TLPT Poker League standings, player performance, rankings, trends, and league-wide metrics.",
    "form-lab.html": "Track recent TLPT Poker League player form, momentum, and performance across the latest events.",
    "gallery.html": "Browse photos and memories from TLPT Poker League events in The Gallery.",
    "index.html": "Follow the TLPT Poker League schedule, players, standings, statistics, honors, and latest league stories.",
    "knockouts.html": "Explore TLPT Poker League knockout totals, hit leaders, event eliminations, and head-to-head damage.",
    "marchand.html": "Explore the private Brad Marchand puck collection, career milestones, and goal videos in an interactive digital museum.",
    "media.html": "Watch TLPT Poker League films, highlights, and featured videos in the Film Room.",
    "news.html": "Read Felt Whispers for TLPT Poker League event recaps, game spotlights, By the Numbers, and host roasts.",
    "player-movement.html": "Follow TLPT Poker League player movement, recent rating changes, risers, fallers, and momentum.",
    "player.html": "View a TLPT Poker League player profile, Ultimate Player Card, statistics, honors, and card collection.",
    "players.html": "Meet the TLPT Poker League crew and compare tiered Ultimate Player Cards, ratings, and play styles.",
    "register.html": "Complete the private TLPT Poker League player-registration and avatar-intake form.",
    "rules.html": "Review the TLPT Poker League house rules, betting procedures, table etiquette, and floor rulings.",
    "structures.html": "Compare TLPT Poker League blind structures, level lengths, rebuy windows, chip sets, and projected payouts.",
    "heads-up.html": "Follow the 16-player TLPT Heads-Up Championship from the opening draw through the one-loss bracket and championship reset.",
    "schedule.html": "View upcoming TLPT Poker League events, formats, dates, and RSVP information.",
    "standings.html": "Sort and compare TLPT Poker League standings, profits, results, entries, and performance statistics.",
    "streaks.html": "Track TLPT Poker League cashing, appearance, and performance streaks.",
    "trophy-room.html": "Browse collectible TLPT Poker League special-edition player cards and career achievements in the Trophy Room.",
    "voice-of-god.html": "Hear the Voice of God call out the TLPT Poker League with hundreds of searchable player roasts and table announcements.",
}
SITE_ORIGIN = "https://tlpt.org"
EXPECTED_CANONICAL_URLS = {
    "ecosystem.html": f"{SITE_ORIGIN}/ecosystem.html",
    "rsvp-app.html": f"{SITE_ORIGIN}/rsvp-app.html",
    "rebuy-hard.html": f"{SITE_ORIGIN}/rebuy-hard.html",
    "through-history.html": f"{SITE_ORIGIN}/through-history.html",
    "champions.html": f"{SITE_ORIGIN}/champions.html",
    "dashboard.html": f"{SITE_ORIGIN}/dashboard.html",
    "form-lab.html": f"{SITE_ORIGIN}/form-lab.html",
    "gallery.html": f"{SITE_ORIGIN}/gallery.html",
    "index.html": f"{SITE_ORIGIN}/",
    "knockouts.html": f"{SITE_ORIGIN}/knockouts.html",
    "marchand.html": f"{SITE_ORIGIN}/marchand.html",
    "media.html": f"{SITE_ORIGIN}/media.html",
    "news.html": f"{SITE_ORIGIN}/news.html",
    "player-movement.html": f"{SITE_ORIGIN}/player-movement.html",
    "players.html": f"{SITE_ORIGIN}/players.html",
    "rules.html": f"{SITE_ORIGIN}/rules.html",
    "structures.html": f"{SITE_ORIGIN}/structures.html",
    "heads-up.html": f"{SITE_ORIGIN}/heads-up.html",
    "schedule.html": f"{SITE_ORIGIN}/schedule.html",
    "standings.html": f"{SITE_ORIGIN}/standings.html",
    "streaks.html": f"{SITE_ORIGIN}/streaks.html",
    "trophy-room.html": f"{SITE_ORIGIN}/trophy-room.html",
    "voice-of-god.html": f"{SITE_ORIGIN}/voice-of-god.html",
}
EXPECTED_SOCIAL_IMAGES = {
    "ecosystem.html": f"{SITE_ORIGIN}/images/site/chip-T-100.png",
    "rsvp-app.html": f"{SITE_ORIGIN}/images/site/chip-T-1000.png",
    "rebuy-hard.html": f"{SITE_ORIGIN}/images/rebuy-hard/the-felt.jpg",
    "through-history.html": f"{SITE_ORIGIN}/images/rebuy-hard/the-felt.jpg",
    "champions.html": f"{SITE_ORIGIN}/images/site/chip-T-25000.png",
    "dashboard.html": f"{SITE_ORIGIN}/images/site/chip-T-10000.png",
    "form-lab.html": f"{SITE_ORIGIN}/images/site/chip-T-500.png",
    "gallery.html": f"{SITE_ORIGIN}/images/site/chip-T-5000.png",
    "index.html": f"{SITE_ORIGIN}/images/site/chip-T-100.png",
    "knockouts.html": f"{SITE_ORIGIN}/images/site/chip-T-25000.png",
    "marchand.html": f"{SITE_ORIGIN}/images/site/marchand-puck-vault-social-v2.jpg",
    "media.html": f"{SITE_ORIGIN}/images/site/chip-T-500.png",
    "news.html": f"{SITE_ORIGIN}/images/site/chip-T-1000.png",
    "player-movement.html": f"{SITE_ORIGIN}/images/site/chip-T-1000.png",
    "player.html": f"{SITE_ORIGIN}/images/site/chip-T-1000.png",
    "players.html": f"{SITE_ORIGIN}/images/site/chip-T-25000.png",
    "rules.html": f"{SITE_ORIGIN}/images/site/chip-T-25.png",
    "structures.html": f"{SITE_ORIGIN}/images/site/chip-T-100000.png",
    "heads-up.html": f"{SITE_ORIGIN}/images/site/chip-T-100000.png",
    "schedule.html": f"{SITE_ORIGIN}/images/site/chip-T-100000.png",
    "standings.html": f"{SITE_ORIGIN}/images/site/chip-T-5000.png",
    "streaks.html": f"{SITE_ORIGIN}/images/site/chip-T-1000.png",
    "trophy-room.html": f"{SITE_ORIGIN}/images/site/chip-T-25000.png",
    "voice-of-god.html": f"{SITE_ORIGIN}/images/site/chip-T-250000.png",
}
EXPECTED_SOCIAL_IMAGE_ALT = {
    "ecosystem.html": "TLPT 100 tournament poker chip",
    "rsvp-app.html": "TLPT 1,000 tournament poker chip",
    "rebuy-hard.html": "Bruins hockey poker felt in the TLPT card room",
    "through-history.html": "Bruins hockey poker felt in the TLPT card room",
    "champions.html": "TLPT 25,000 tournament poker chip",
    "dashboard.html": "TLPT 10,000 tournament poker chip",
    "form-lab.html": "TLPT 500 tournament poker chip",
    "gallery.html": "TLPT 5,000 tournament poker chip",
    "index.html": "TLPT 100 tournament poker chip",
    "knockouts.html": "TLPT 25,000 tournament poker chip",
    "marchand.html": "Brad Marchand in Boston Bruins, Florida Panthers, and Team Canada uniforms beside the Marchand Puck Vault title",
    "media.html": "TLPT 500 tournament poker chip",
    "news.html": "TLPT 1,000 tournament poker chip",
    "player-movement.html": "TLPT 1,000 tournament poker chip",
    "player.html": "TLPT 1,000 tournament poker chip",
    "players.html": "TLPT 25,000 tournament poker chip",
    "rules.html": "TLPT 25 tournament poker chip",
    "structures.html": "TLPT 100,000 tournament poker chip",
    "heads-up.html": "TLPT 100,000 tournament poker chip",
    "schedule.html": "TLPT 100,000 tournament poker chip",
    "standings.html": "TLPT 5,000 tournament poker chip",
    "streaks.html": "TLPT 1,000 tournament poker chip",
    "trophy-room.html": "TLPT 25,000 tournament poker chip",
    "voice-of-god.html": "TLPT 250,000 tournament poker chip",
}
EXPECTED_BREADCRUMB_LABELS = {
    "ecosystem.html": "Behind the Cards",
    "rsvp-app.html": "RSVP App",
    "rebuy-hard.html": "Re-Buy Hard",
    "through-history.html": "20 Years of TLPT",
    "champions.html": "Hall of Fame",
    "dashboard.html": "Dashboard",
    "form-lab.html": "Form Lab",
    "gallery.html": "Art Gallery",
    "knockouts.html": "Knockout Central",
    "media.html": "Film Room",
    "news.html": "Felt Whispers",
    "player-movement.html": "Heater Meter",
    "players.html": "TLPT Crew",
    "rules.html": "House Rules",
    "structures.html": "Blind Structures",
    "heads-up.html": "Heads-Up",
    "schedule.html": "The Schedule",
    "standings.html": "Standings",
    "streaks.html": "Streak Tracker",
    "trophy-room.html": "Trophy Room",
    "voice-of-god.html": "Voice of God",
}
EXPECTED_VIEWPORT = "width=device-width, initial-scale=1.0"
EXPECTED_SKIP_LINK_HREF = "#main-content"
EXPECTED_SKIP_LINK_TEXT = "Skip to main content"
EXPECTED_SHARED_STYLESHEET = asset_reference("style.css")
EXPECTED_ISOLATED_MARCHAND_SHARED_STYLESHEET = "style.css?v=20261011-7"
EXPECTED_FORM_LAB_STYLESHEET = asset_reference("form-lab.css")
EXPECTED_FORM_LAB_SCRIPT = asset_reference("form-lab.js")
EXPECTED_GALLERY_STYLESHEET = asset_reference("gallery.css")
EXPECTED_GALLERY_SCRIPT = asset_reference("gallery.js")
EXPECTED_VOICE_OF_GOD_STYLESHEET = asset_reference("voice-of-god.css")
EXPECTED_VOICE_OF_GOD_SCRIPT = asset_reference("voice-of-god.js")
EXPECTED_KNOCKOUTS_SCRIPT = asset_reference("knockouts.js")
EXPECTED_KNOCKOUTS_STYLESHEET = asset_reference("knockouts.css")
EXPECTED_NEWS_SCRIPT = asset_reference("news-render.js")
EXPECTED_APP_SCRIPT_REFERENCE = asset_reference("app.js")
EXPECTED_SITE_QUALITY_TEST_COMMANDS = [
    "bash scripts/run-quality-gates.sh",
]
EXPECTED_WORKFLOW_ACTIONS = {
    "build-gallery-manifest.yml": [
        "actions/checkout@v7",
        "actions/setup-node@v7",
    ],
    "site-quality.yml": [
        "actions/checkout@v7",
        "actions/setup-python@v7",
        "actions/setup-node@v7",
    ],
    "tlpt-update.yml": [
        "actions/checkout@v7",
        "actions/setup-python@v7",
        "actions/setup-node@v7",
        "actions/checkout@v7",
        "actions/setup-node@v7",
        "actions/setup-python@v7",
    ],
    "rotate-shared-css-cache.yml": [
        "actions/checkout@v7",
        "actions/setup-python@v7",
        "actions/setup-node@v7",
    ],
}
EXPECTED_WORKFLOW_NODE_VERSIONS = {
    "build-gallery-manifest.yml": ["24"],
    "site-quality.yml": ["22"],
    "tlpt-update.yml": ["22", "22"],
    "rotate-shared-css-cache.yml": ["22"],
}
EXPECTED_PLAYER_STYLESHEET = asset_reference("player.css")
EXPECTED_PLAYER_KNOCKOUTS_SCRIPT = asset_reference("player-knockouts.js")
EXPECTED_PLAYER_MOVEMENT_SCRIPT = asset_reference("player-movement.js")
EXPECTED_STREAKS_SCRIPT = asset_reference("streaks.js")
EXPECTED_TROPHY_ROOM_SCRIPT = asset_reference("trophy-room.js")
INTERACTIVE_CONTROL_RADIUS_CONTRACTS = {
    "style.css": (
        (frozenset({".home-jump-pill", ".home-module-cta"}), "var(--control-radius)"),
        (frozenset({".home-guide-pill"}), "var(--control-radius)"),
        (frozenset({".home-event-dot"}), "var(--control-radius)"),
        (frozenset({".archetype-filter-pill"}), "var(--control-radius)"),
        (frozenset({".player-page-link"}), "var(--control-radius)"),
    ),
    "home-snapshot.css": (
        (frozenset({"#home-snapshot .home-featured-profile-link"}), "var(--control-radius)"),
    ),
    "knockouts.css": (
        (frozenset({".knockouts-view-switch"}), "var(--control-radius)"),
        (frozenset({".knockouts-view-button"}), "var(--control-inner-radius)"),
    ),
    "player-movement.css": (
        (frozenset({".pm-page .pm-btn"}), "var(--control-radius)"),
    ),
    "player.css": (
        (frozenset({".player-page .tlpt-card-view-switch"}), "var(--control-radius)"),
        (frozenset({".player-page .tlpt-card-view-switch button"}), "var(--control-inner-radius)"),
        (frozenset({".player-page .tlpt-card-compare-open"}), "var(--control-radius)"),
        (frozenset({".player-page .tlpt-card-compare-period"}), "var(--control-radius)"),
        (frozenset({".player-page .tlpt-card-compare-period button"}), "var(--control-inner-radius)"),
        (frozenset({".player-page .tlpt-compare-profile-link"}), "var(--control-radius)"),
    ),
    "trophy-room.css": (
        (frozenset({".trophy-room-page .trophy-filter-family button"}), "var(--control-radius)"),
    ),
}
INDEPENDENT_LOADER_RECOVERY_CONTRACTS = {
    "player-movement.js": (
        ('role="alert"', "Heater Meter failure state must be announced"),
        (
            "The Heater Meter couldn’t load the latest results.",
            "Heater Meter failure state must use visitor-facing copy",
        ),
        (
            "data-player-movement-retry",
            "Heater Meter failure state must provide a retry control",
        ),
        (
            "window.location.reload();",
            "Heater Meter retry control must reload the current page",
        ),
    ),
    "form-lab.js": (
        ('role="alert"', "Form Lab failure state must be announced"),
        (
            "The latest event data is unavailable. Check your connection and try again.",
            "Form Lab failure state must use visitor-facing copy",
        ),
        (
            "data-form-lab-retry",
            "Form Lab failure state must provide a retry control",
        ),
        (
            "window.location.reload();",
            "Form Lab retry control must reload the current page",
        ),
    ),
    "streaks.js": (
        ('role="alert"', "Streak Tracker failure state must be announced"),
        (
            "The Streak Tracker couldn’t load the latest results.",
            "Streak Tracker failure state must use visitor-facing copy",
        ),
        (
            "data-streaks-retry",
            "Streak Tracker failure state must provide a retry control",
        ),
        (
            "window.location.reload();",
            "Streak Tracker retry control must reload the current page",
        ),
    ),
    "knockouts.js": (
        ('role="alert"', "Knockout Central failure state must be announced"),
        (
            "The latest knockout results couldn’t be loaded. Check your connection and try again.",
            "Knockout Central failure state must use visitor-facing copy",
        ),
        (
            "data-knockouts-retry",
            "Knockout Central failure state must provide a retry control",
        ),
        (
            "window.location.reload();",
            "Knockout Central retry control must reload the current page",
        ),
    ),
    "trophy-room.js": (
        (
            "The Trophy Room vault would not open.",
            "Trophy Room failure state must remain visitor-facing",
        ),
        (
            "Please refresh after the latest site-data update finishes.",
            "Trophy Room failure state must retain its recovery guidance",
        ),
    ),
    "news-render.js": (
        (
            "The latest stories couldn’t be loaded. Check your connection and try again.",
            "News failure state must use visitor-facing copy",
        ),
        (
            "data-news-retry",
            "News failure state must provide a retry control",
        ),
        (
            "window.location.reload();",
            "News retry control must reload the current page",
        ),
    ),
    "gallery.js": (
        ('setAttribute("role", "alert")', "Gallery failure state must be announced"),
        (
            "The Gallery couldn’t load the poster collection.",
            "Gallery failure state must use visitor-facing copy",
        ),
        (
            "data-gallery-retry",
            "Gallery failure state must provide a retry control",
        ),
        (
            "window.location.reload();",
            "Gallery retry control must reload the current page",
        ),
    ),
}
INDEPENDENT_LOADER_TECHNICAL_COPY = {
    "player-movement.js": (
        "Check the browser console for details.",
    ),
    "form-lab.js": (
        'error && error.message ? error.message : "Check the console for details."',
    ),
    "knockouts.js": (
        "showKnockoutsError(String(err.message || err));",
    ),
    "news-render.js": (
        "Check news-data.json for valid JSON and the new event-based schema.",
    ),
}
EXPECTED_ICON_LINKS = [
    ("icon", asset_reference("images/site/favicon-32.png"), "image/png", "32x32"),
    ("icon", asset_reference("images/site/favicon-16.png"), "image/png", "16x16"),
    ("apple-touch-icon", "images/site/apple-touch-icon.png", "", "180x180"),
]


def expected_structured_data(page_name: str) -> dict[str, object] | None:
    if page_name == "index.html":
        return {
            "@context": "https://schema.org",
            "@graph": [
                {
                    "@type": "SportsOrganization",
                    "@id": f"{SITE_ORIGIN}/#organization",
                    "name": "TLPT Poker League",
                    "alternateName": "TLPT",
                    "url": f"{SITE_ORIGIN}/",
                    "description": EXPECTED_META_DESCRIPTIONS["index.html"],
                    "sport": "Poker",
                    "slogan": "The League. The Players. The Tilt.",
                },
                {
                    "@type": "WebSite",
                    "@id": f"{SITE_ORIGIN}/#website",
                    "url": f"{SITE_ORIGIN}/",
                    "name": "TLPT Poker League",
                    "alternateName": "TLPT",
                    "publisher": {"@id": f"{SITE_ORIGIN}/#organization"},
                },
            ],
        }

    breadcrumb_label = EXPECTED_BREADCRUMB_LABELS.get(page_name)
    if not breadcrumb_label:
        return None
    return {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": 1,
                "name": "Home",
                "item": f"{SITE_ORIGIN}/",
            },
            {
                "@type": "ListItem",
                "position": 2,
                "name": breadcrumb_label,
            },
        ],
    }
SHARED_SHELL_SCRIPT = "site-shell.js"
GLOBAL_SHARED_ASSETS = (
    "style.css",
    "site-tail.css",
    "ux-convergence.css",
    SHARED_SHELL_SCRIPT,
)
EXPECTED_SITE_TAIL_REFERENCE = asset_reference("site-tail.css")
EXPECTED_UX_CONVERGENCE_REFERENCE = asset_reference("ux-convergence.css")
SHARED_APP_SCRIPT = "app.js"
EXPECTED_APP_SCRIPT_PAGES = {
    "champions.html",
    "dashboard.html",
    "index.html",
    "player.html",
    "players.html",
    "structures.html",
    "schedule.html",
    "standings.html",
}
EXPECTED_PRESSED_BUTTON_GROUPS = {
    "standings.html": (
        "data-standings-sort",
        {
            "totalWinnings", "profit", "timesPlaced", "bubbles",
            "hits", "buyIns", "rebuys", "entries",
        },
        "totalWinnings",
    ),
    "structures.html": (
        "id",
        {"format-btn-40k", "format-btn-500k", "format-btn-sunday", "format-btn-heads-up", "format-btn-two-table"},
        "format-btn-40k",
    ),
    "players.html": (
        "id",
        {"crew-view-tier", "crew-view-archetype"},
        "crew-view-tier",
    ),
    "player-movement.html": (
        "data-sort",
        {"momentum", "cold", "consistent", "volatile"},
        "momentum",
    ),
}
EXPECTED_CONTROL_GROUPS = {
    "dashboard.html": ("dashboard-button-groups", "Dashboard metric"),
    "standings.html": ("standings-buttons", "Standings metric"),
    "structures.html": ("format-toggle", "Tournament structure"),
    "players.html": ("crew-view-toolbar", "Crew view"),
    "player-movement.html": ("pm-button-row", "Heater Meter view"),
}
EXPECTED_CONTROLLED_RESULTS = {
    "dashboard.html": "dashboard-current-stat dashboard-formula-display dashboard-grid",
    "standings.html": "standings-race-strip standings-table",
    "structures.html": "format-content",
    "players.html": "players-visual players-grid",
    "player-movement.html": "pm-top-movers pm-player-grid",
}
EXPECTED_SWITCH_INPUT_LABELS = {}  # Crew grouping now uses two directly selectable buttons.
EXPECTED_LIVE_STATUSES = {
    "dashboard.html": "dashboard-current-stat",
    "player-movement.html": "pm-top-title",
}
JAVASCRIPT_INLINE_HANDLER = re.compile(
    r"\bon[a-z]+\s*=\s*(['\"])",
    flags=re.IGNORECASE,
)
JAVASCRIPT_HIDDEN_STYLE = re.compile(
    r"style\s*=\s*(['\"])\s*display\s*:\s*none\s*;?\s*\1",
    flags=re.IGNORECASE,
)
JAVASCRIPT_IMAGE_ERROR_ACTION = re.compile(
    r'data-image-error-action="([a-z-]+)"',
    flags=re.IGNORECASE,
)
EXPECTED_IMAGE_ERROR_ACTIONS = {
    "candidate-list",
    "fallback-source",
    "mark-parent",
    "replace-with-next",
    "show-next",
}
def is_local_reference(value: str) -> bool:
    value = value.strip()
    if not value or value.startswith("#") or value.startswith("//"):
        return False
    return urlsplit(value).scheme.lower() not in EXTERNAL_SCHEMES


def local_path(source: Path, value: str) -> Path:
    path = urlsplit(value).path
    if path.startswith("/"):
        return ROOT / path.lstrip("/")
    return source.parent / path


class PageAuditParser(HTMLParser):
    def __init__(self, page: Path) -> None:
        super().__init__(convert_charrefs=True)
        self.page = page
        self.errors: list[str] = []
        self.start_counts: Counter[str] = Counter()
        self.end_counts: Counter[str] = Counter()
        self.heading_counts: Counter[str] = Counter()
        self.ids: list[str] = []
        self.head_depth = 0
        self.html_lang = ""
        self.charsets: list[str] = []
        self.viewports: list[str] = []
        self.descriptions: list[str] = []
        self.meta_names: dict[str, list[str]] = defaultdict(list)
        self.meta_properties: dict[str, list[str]] = defaultdict(list)
        self.title_depth = 0
        self.title_text: list[str] = []
        self.icon_links: list[tuple[str, str, str, str]] = []
        self.canonical_links: list[str] = []
        self.structured_data_blocks: list[list[str]] = []
        self.open_structured_data: list[str] | None = None
        self.nav_depth = 0
        self.nav_links: list[str] = []
        self.nav_link_records: list[dict[str, object]] = []
        self.open_nav_link: dict[str, object] | None = None
        self.stylesheets: list[str] = []
        self.stylesheet_references: list[str] = []
        self.scripts: list[str] = []
        self.script_references: list[str] = []
        self.html_classes: set[str] = set()
        self.body_classes: set[str] = set()
        self.class_counts: Counter[str] = Counter()
        self.site_footer_depth = 0
        self.site_footer_count = 0
        self.site_footer_inner_count = 0
        self.site_footer_links: list[dict[str, str]] = []
        self.site_footer_text: list[str] = []
        self.site_page_title_count = 0
        self.site_page_title_tag = ""
        self.site_page_title_depth = 0
        self.site_page_title_text: list[str] = []
        self.main_content_count = 0
        self.skip_link_records: list[dict[str, object]] = []
        self.open_skip_link: dict[str, object] | None = None
        self.button_records: list[dict[str, object]] = []
        self.element_records: list[dict[str, object]] = []
        self.gallery_lightbox_attrs: dict[str, str] | None = None
        self.gallery_lightbox_dialog_attrs: list[dict[str, str]] = []
        self.gallery_lightbox_backdrop_attrs: dict[str, str] | None = None

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attrs = {key.lower(): (value or "") for key, value in attrs_list}
        self.start_counts[tag] += 1
        if tag == "head":
            self.head_depth += 1
        if re.fullmatch(r"h[1-6]", tag):
            self.heading_counts[tag] += 1

        if "id" in attrs:
            self.ids.append(attrs["id"])

        if tag == "meta":
            if "charset" in attrs:
                self.charsets.append(attrs["charset"])
            meta_name = attrs.get("name", "").lower()
            meta_property = attrs.get("property", "").lower()
            if meta_name:
                self.meta_names[meta_name].append(attrs.get("content", "").strip())
            if meta_property:
                self.meta_properties[meta_property].append(
                    attrs.get("content", "").strip()
                )
            if meta_name == "viewport":
                self.viewports.append(attrs.get("content", ""))
            elif meta_name == "description":
                self.descriptions.append(attrs.get("content", "").strip())

        if tag == "title":
            self.title_depth += 1

        classes = set(attrs.get("class", "").split())
        self.element_records.append({"tag": tag, "attrs": attrs, "classes": classes})
        self.class_counts.update(classes)
        if tag == "main" and attrs.get("id") == "main-content":
            self.main_content_count += 1
        if tag == "div" and attrs.get("id") == "gallery-lightbox":
            self.gallery_lightbox_attrs = attrs
        if tag == "div" and "gallery-lightbox-dialog" in classes:
            self.gallery_lightbox_dialog_attrs.append(attrs)
        if tag == "div" and attrs.get("id") == "gallery-lightbox-backdrop":
            self.gallery_lightbox_backdrop_attrs = attrs
        if tag == "a" and "skip-link" in classes:
            self.open_skip_link = {
                "href": attrs.get("href", ""),
                "text": [],
            }
            self.skip_link_records.append(self.open_skip_link)
        if "site-page-title" in classes:
            self.site_page_title_count += 1
            self.site_page_title_tag = tag
            self.site_page_title_depth += 1
            if tag not in {"h1", "h2"}:
                self.errors.append("site-page-title must be applied to an h1 or h2")
        if tag == "html":
            self.html_classes = classes
            self.html_lang = attrs.get("lang", "")
        elif tag == "body":
            self.body_classes = classes

        if tag == "link":
            rel = attrs.get("rel", "").lower()
            if rel == "canonical":
                self.canonical_links.append(attrs.get("href", "").strip())
            if rel in {"icon", "apple-touch-icon"}:
                self.icon_links.append(
                    (
                        rel,
                        attrs.get("href", ""),
                        attrs.get("type", ""),
                        attrs.get("sizes", ""),
                    )
                )

        if tag == "footer" and "site-footer" in classes:
            self.site_footer_depth += 1
            self.site_footer_count += 1
        elif self.site_footer_depth and tag == "footer":
            self.site_footer_depth += 1

        if self.site_footer_depth:
            if tag == "div" and "site-footer-inner" in classes:
                self.site_footer_inner_count += 1
            if tag == "a":
                self.site_footer_links.append(attrs)

        if tag == "nav" and "nav" in classes:
            self.nav_depth += 1
        elif self.nav_depth and tag == "nav":
            self.nav_depth += 1

        if self.nav_depth and tag == "a" and attrs.get("href"):
            self.nav_links.append(urlsplit(attrs["href"]).path.lstrip("/"))
            self.open_nav_link = {
                "href": attrs["href"],
                "classes": classes,
                "aria_current": attrs.get("aria-current", "").lower(),
                "text": [],
            }
            self.nav_link_records.append(self.open_nav_link)

        if tag == "button":
            self.button_records.append({"attrs": attrs, "classes": classes})
            if not attrs.get("type"):
                self.errors.append("button is missing an explicit type attribute")

        if tag == "a" and attrs.get("target", "").lower() == "_blank":
            rel_tokens = set(attrs.get("rel", "").lower().split())
            if "noopener" not in rel_tokens:
                self.errors.append(f'_blank link is missing rel="noopener": {attrs.get("href", "")})')

        if tag == "style":
            self.errors.append("inline <style> block found; move it to a page stylesheet")

        if tag == "script" and not attrs.get("src"):
            if attrs.get("type", "").lower() == "application/ld+json":
                if not self.head_depth:
                    self.errors.append("JSON-LD structured data must be inside <head>")
                if self.open_structured_data is not None:
                    self.errors.append("nested JSON-LD script block found")
                self.open_structured_data = []
                self.structured_data_blocks.append(self.open_structured_data)
            elif (self.page.name == "ecosystem.html"
                  and attrs.get("type", "").lower() == "application/json"
                  and attrs.get("id") == "ecosystem-data"):
                # Inert explanatory content, validated by test-ecosystem.mjs.
                pass
            else:
                self.errors.append("inline <script> block found; move it to a JavaScript file")

        if "style" in attrs:
            self.errors.append("inline style attribute found; move presentation to CSS or use semantic state")

        inline_handlers = sorted(
            attr_name for attr_name in attrs if re.fullmatch(r"on[a-z]+", attr_name)
        )
        for attr_name in inline_handlers:
            self.errors.append(
                f"inline {attr_name} handler found; move behavior to a JavaScript module"
            )

        if (
            tag == "img"
            and attrs.get("src", "").startswith("images/site/chip-T-")
            and "register-progress-chip-image" not in classes
        ):
            if "data-hide-on-error" not in attrs:
                self.errors.append(
                    "static title-chip image is missing data-hide-on-error"
                )
            if "alt" not in attrs or attrs.get("alt") != "":
                self.errors.append(
                    "static title-chip image must use empty alternative text"
                )
            if attrs.get("aria-hidden", "").lower() != "true":
                self.errors.append(
                    "static title-chip image must be hidden from assistive technology"
                )
            for attribute, value in (
                ("loading", "eager"),
                ("decoding", "async"),
                ("fetchpriority", "auto"),
                ("width", "112"),
                ("height", "112"),
            ):
                if attrs.get(attribute, "").lower() != value:
                    self.errors.append(
                        f"static title-chip image must use {attribute}={value}"
                    )

        for attr_name in ("href", "src"):
            value = attrs.get(attr_name)
            if not value or not is_local_reference(value):
                continue
            target = local_path(self.page, value)
            if not target.exists():
                self.errors.append(f"missing local {attr_name} target: {value}")

        if tag == "link" and "stylesheet" in attrs.get("rel", "").lower().split():
            href = attrs.get("href", "")
            if is_local_reference(href):
                self.stylesheets.append(urlsplit(href).path.lstrip("/"))
                self.stylesheet_references.append(href)
            if is_local_reference(href) and not urlsplit(href).query.startswith("v="):
                self.errors.append(f"local stylesheet lacks a cache version: {href}")

        if tag == "script":
            src = attrs.get("src", "")
            if src and is_local_reference(src):
                self.scripts.append(urlsplit(src).path.lstrip("/"))
                self.script_references.append(src)
            if is_local_reference(src) and not urlsplit(src).query.startswith("v="):
                self.errors.append(f"local script lacks a cache version: {src}")

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        self.end_counts[tag] += 1
        if tag == "nav" and self.nav_depth:
            self.nav_depth -= 1
        if tag == "a" and self.open_nav_link is not None:
            self.open_nav_link = None
        if tag == "a" and self.open_skip_link is not None:
            self.open_skip_link = None
        if tag == "title" and self.title_depth:
            self.title_depth -= 1
        if tag == "footer" and self.site_footer_depth:
            self.site_footer_depth -= 1
        if tag == "script" and self.open_structured_data is not None:
            self.open_structured_data = None
        if tag == "head" and self.head_depth:
            self.head_depth -= 1
        if (
            self.site_page_title_depth
            and tag == self.site_page_title_tag
        ):
            self.site_page_title_depth -= 1

    def handle_data(self, data: str) -> None:
        if self.open_structured_data is not None:
            self.open_structured_data.append(data)
        if self.title_depth:
            self.title_text.append(data)
        if self.open_nav_link is not None:
            text_parts = self.open_nav_link["text"]
            assert isinstance(text_parts, list)
            text_parts.append(data)
        if self.open_skip_link is not None:
            text_parts = self.open_skip_link["text"]
            assert isinstance(text_parts, list)
            text_parts.append(data)
        if self.site_footer_depth:
            self.site_footer_text.append(data)
        if self.site_page_title_depth:
            self.site_page_title_text.append(data)


def css_without_comments_or_strings(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL)
    return re.sub(r"(['\"])(?:\\.|(?!\1).)*\1", '""', text, flags=re.DOTALL)


def normalize_css_fragment(value: str) -> str:
    value = re.sub(r"/\*.*?\*/", " ", value, flags=re.DOTALL)
    return re.sub(r"\s+", " ", value).strip()


def matching_css_brace(text: str, opening: int) -> int:
    depth = 1
    quote: str | None = None
    escaped = False
    in_comment = False
    index = opening + 1

    while index < len(text):
        char = text[index]
        following = text[index + 1] if index + 1 < len(text) else ""
        if in_comment:
            if char == "*" and following == "/":
                in_comment = False
                index += 2
                continue
        elif quote:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = None
        elif char == "/" and following == "*":
            in_comment = True
            index += 2
            continue
        elif char in "'\"":
            quote = char
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                return index
        index += 1

    raise ValueError(f"unclosed CSS block at character {opening}")


def css_rule_blocks(text: str) -> list[tuple[tuple[str, ...], str, str, int]]:
    blocks: list[tuple[tuple[str, ...], str, str, int]] = []

    def parse_range(start: int, end: int, context: tuple[str, ...]) -> None:
        cursor = start
        while cursor < end:
            while cursor < end and text[cursor].isspace():
                cursor += 1
            if text.startswith("/*", cursor):
                close_comment = text.find("*/", cursor + 2, end)
                cursor = end if close_comment < 0 else close_comment + 2
                continue
            if cursor >= end:
                break

            header_start = cursor
            quote: str | None = None
            escaped = False
            in_comment = False
            delimiter = ""
            while cursor < end:
                char = text[cursor]
                following = text[cursor + 1] if cursor + 1 < end else ""
                if in_comment:
                    if char == "*" and following == "/":
                        in_comment = False
                        cursor += 2
                        continue
                elif quote:
                    if escaped:
                        escaped = False
                    elif char == "\\":
                        escaped = True
                    elif char == quote:
                        quote = None
                elif char == "/" and following == "*":
                    in_comment = True
                    cursor += 2
                    continue
                elif char in "'\"":
                    quote = char
                elif char in "{;}":
                    delimiter = char
                    break
                cursor += 1

            if not delimiter:
                break
            header = normalize_css_fragment(text[header_start:cursor])
            if delimiter == ";":
                cursor += 1
                continue

            close = matching_css_brace(text, cursor)
            body_start = cursor + 1
            if header.startswith(("@media", "@supports", "@container", "@layer")):
                parse_range(body_start, close, (*context, header))
            elif not header.startswith("@"):
                blocks.append(
                    (
                        context,
                        header,
                        normalize_css_fragment(text[body_start:close]),
                        text.count("\n", 0, header_start) + 1,
                    )
                )
            cursor = close + 1

    parse_range(0, len(text), ())
    return blocks


def exact_duplicate_css_blocks(text: str) -> list[str]:
    grouped: dict[tuple[tuple[str, ...], str, str], list[int]] = defaultdict(list)
    for context, selector, body, line in css_rule_blocks(text):
        grouped[(context, selector, body)].append(line)

    errors: list[str] = []
    for (context, selector, _body), lines in grouped.items():
        if len(lines) < 2:
            continue
        location = " > ".join(context) or "root"
        line_list = ", ".join(str(line) for line in lines)
        errors.append(
            f"exact duplicate CSS block at lines {line_list} ({location}): {selector}"
        )
    return sorted(errors)


def audit_css(path: Path) -> list[str]:
    errors: list[str] = []
    text = path.read_text(encoding="utf-8")
    stripped = css_without_comments_or_strings(text)

    if stripped.count("{") != stripped.count("}"):
        errors.append(
            f"unbalanced braces: {stripped.count('{')} opening, {stripped.count('}')} closing"
        )
    if ":contains(" in text:
        errors.append("unsupported :contains() selector found")

    try:
        errors.extend(exact_duplicate_css_blocks(text))
    except ValueError as exc:
        errors.append(str(exc))

    for match in re.finditer(r"url\(\s*(['\"]?)(.*?)\1\s*\)", text, flags=re.IGNORECASE):
        value = match.group(2).strip()
        if not value or value.startswith(("#", "data:", "var(")) or not is_local_reference(value):
            continue
        if not local_path(path, value).exists():
            errors.append(f"missing local url() target: {value}")

    return errors


def audit_javascript(path: Path) -> list[str]:
    """Reject executable or presentational HTML embedded in JS templates."""

    errors: list[str] = []
    text = path.read_text(encoding="utf-8")

    def function_source(name: str) -> str:
        match = re.search(
            rf"^function\s+{re.escape(name)}\([^\n]*\)\s*\{{.*?"
            r"(?=^function\s+|\Z)",
            text,
            flags=re.DOTALL | re.MULTILINE,
        )
        return match.group(0) if match else ""

    for line_number, line in enumerate(text.splitlines(), start=1):
        if JAVASCRIPT_INLINE_HANDLER.search(line):
            errors.append(
                f"line {line_number}: generated inline event handler found; "
                "use site-shell.js or addEventListener"
            )
        if JAVASCRIPT_HIDDEN_STYLE.search(line):
            errors.append(
                f"line {line_number}: generated display:none style found; "
                "use the hidden attribute"
            )
        for match in JAVASCRIPT_IMAGE_ERROR_ACTION.finditer(line):
            action = match.group(1).lower()
            if action not in EXPECTED_IMAGE_ERROR_ACTIONS:
                errors.append(
                    f"line {line_number}: unknown data-image-error-action: {action}"
                )

    recovery_contract = INDEPENDENT_LOADER_RECOVERY_CONTRACTS.get(path.name, ())
    for fragment, message in recovery_contract:
        if fragment not in text:
            errors.append(message)

    for fragment in INDEPENDENT_LOADER_TECHNICAL_COPY.get(path.name, ()):
        if fragment in text:
            errors.append(
                f"{path.name} failure state exposes implementation details to visitors"
            )

    if path.name == "player-movement.js":
        if 'const EVENT_HISTORY_URL = "data/generated/event-history.json";' not in text:
            errors.append(
                "Player Movement must use the consolidated event-history payload"
            )
        if "data/parsed/events/" in text or "Date.now()" in text:
            errors.append(
                "Player Movement must not bypass the cacheable event-history bundle"
            )

        fetch_lines = [
            line.strip()
            for line in text.splitlines()
            if re.search(r"\bfetch\s*\(", line)
        ]
        if len(fetch_lines) != 2:
            errors.append(
                "Player Movement must contain exactly two JSON fetch operations"
            )
        for expected_fetch in ('fetch(DATA_URL, { cache: "no-store" })', 'fetch(EVENT_HISTORY_URL, { cache: "no-store" })'):
            if expected_fetch not in text:
                errors.append(
                    f"Player Movement data loader is missing `{expected_fetch}`"
                )
        controls_source = function_source("bindControls")
        if 'setAttribute("aria-pressed"' not in controls_source:
            errors.append(
                "Heater Meter controls must synchronize visual and aria-pressed state"
            )
        card_source = function_source("createCard")
        if not re.search(
            r'<img\s+class="pm-avatar".*?alt="".*?aria-hidden="true"',
            card_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Heater Meter player portraits must be decorative beside the visible player name"
            )
        if not re.search(
            r'<canvas\s+class="pm-sparkline".*?aria-hidden="true"',
            card_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Heater Meter sparkline canvas must be hidden when the same trend data is written out"
            )
        for fragment, message in (
            (
                'const imageLoading = options.imageLoading === "eager" ? "eager" : "lazy";',
                "Heater Meter cards must default portraits to lazy loading",
            ),
            (
                'loading="${imageLoading}"',
                "Heater Meter portraits must publish their selected loading priority",
            ),
            (
                'decoding="async"',
                "Heater Meter portraits must decode asynchronously",
            ),
            (
                'width="52"',
                "Heater Meter portraits must publish an intrinsic width",
            ),
            (
                'height="52"',
                "Heater Meter portraits must publish an intrinsic height",
            ),
        ):
            if fragment not in card_source:
                errors.append(message)
        top_movers_source = function_source("renderTopMovers")
        if 'player => createCard(player, { imageLoading: "eager" })' not in top_movers_source:
            errors.append(
                "Heater Meter visible top movers must keep eager portrait loading"
            )
        all_players_source = function_source("renderAllPlayers")
        if 'player => createCard(player, { imageLoading: "lazy" })' not in all_players_source:
            errors.append(
                "Heater Meter full-board portraits must use lazy loading"
            )

    if path.name in {"knockouts.js", "player-knockouts.js"}:
        avatar_class = (
            "knockouts-avatar" if path.name == "knockouts.js" else "knockout-avatar"
        )
        avatar_contract = re.search(
            rf'<img\s+class="{avatar_class} \$\{{sizeClass\}}".*?'
            r'loading="lazy".*?decoding="async".*?'
            r'width="\$\{intrinsicSize\}".*?height="\$\{intrinsicSize\}"',
            text,
            flags=re.DOTALL,
        )
        if not avatar_contract:
            errors.append(
                "Knockout portraits must use lazy loading, asynchronous decoding, "
                "and matched intrinsic dimensions"
            )
        if "const intrinsicSize = avatarIntrinsicSize(sizeClass);" not in text:
            errors.append(
                "Knockout portraits must derive intrinsic size from their visual size class"
            )
        if path.name == "knockouts.js":
            for fragment in (
                'if (sizeClass === "knockouts-avatar-lg") return 68;',
                'if (sizeClass === "knockouts-avatar-sm") return 40;',
                "return 72;",
            ):
                if fragment not in text:
                    errors.append(
                        "Knockout Central portrait dimensions differ from its CSS contract"
                    )
                    break
        elif 'return sizeClass === "knockout-avatar-lg" ? 108 : 42;' not in text:
            errors.append(
                "Player knockout portrait dimensions differ from the large/small CSS contract"
            )

    if path.name == "app.js":
        load_failure_source = function_source("renderSiteLoadFailure")
        for fragment, message in (
            (
                'document.getElementById("site-load-error")',
                "Shared data-load recovery must prevent duplicate failure panels",
            ),
            (
                'document.getElementById("main-content")',
                "Shared data-load recovery must target the primary page content",
            ),
            (
                'failurePanel.setAttribute("role", "alert");',
                "Shared data-load recovery must announce its failure state",
            ),
            (
                'failurePanel.setAttribute("aria-labelledby", "site-load-error-title");',
                "Shared data-load recovery must expose an accessible name",
            ),
            (
                'type="button" data-site-load-retry',
                "Shared data-load recovery must provide an explicit retry button",
            ),
            (
                'href="/index.html">Return Home</a>',
                "Shared data-load recovery must provide a root-safe Home link",
            ),
            (
                'window.location.reload();',
                "Shared data-load recovery retry must reload the current page",
            ),
            (
                "mainContent.prepend(failurePanel);",
                "Shared data-load recovery must lead the primary page content",
            ),
        ):
            if fragment not in load_failure_source:
                errors.append(message)
        if not re.search(
            r'\.catch\(error => \{\s*'
            r'console\.error\("TLPT site load failed:", error\);\s*'
            r'renderSiteLoadFailure\(\);\s*\}\);',
            text,
        ):
            errors.append(
                "Shared app startup failures must log diagnostics and render recovery UI"
            )

        dashboard_selector_source = function_source("syncDashboardSelector")
        for fragment, message in (
            (
                "DASHBOARD_METRICS_BY_CATEGORY[category]",
                "Dashboard selector must derive its metrics from the active category",
            ),
            (
                "metricSelect.replaceChildren(...metrics.map(metric =>",
                "Dashboard selector must replace the metric menu when categories change",
            ),
            (
                'metricSelect.setAttribute("aria-label", `${categoryLabel} metric`);',
                "Dashboard selector must publish the active category in its accessible name",
            ),
        ):
            if fragment not in dashboard_selector_source:
                errors.append(message)

        dashboard_sorting_source = function_source("initSorting")
        if not re.search(
            r'dashboardMetricSelect\?\.addEventListener\("change",\s*\(\)\s*=>\s*\{\s*'
            r'renderDashboard\(dashboardMetricSelect\.value\s*\|\|\s*DEFAULT_DASHBOARD_SORT\);',
            dashboard_sorting_source,
        ):
            errors.append("Dashboard metric select must rerender the board when changed")

        dashboard_metric_filter_source = function_source("dashboardPlayersForMetric")
        for fragment, message in (
            (
                "Number(player?.entries ?? 0) >= 2",
                "Unfiltered raw results must preserve the two-entry threshold",
            ),
            (
                "career.filter(p => p.buyIns >= 3)",
                "All Dashboard rankings require three distinct career tournaments",
            ),
            (
                "Number.isFinite(metricValue)",
                "Dashboard metric filtering must reject missing or non-numeric values",
            ),
            (
                "(includeZero || metricValue !== 0)",
                "Dashboard must retain recorded financial zeroes",
            ),
        ):
            if fragment not in dashboard_metric_filter_source:
                errors.append(message)

        dashboard_render_source = function_source("renderDashboard")
        if "qualified.has(player.slug) && appearances > 0" not in dashboard_metric_filter_source:
            errors.append("Dashboard must check both career and matching participation")
        if "dashboardPlayersForMetric(scopedPlayers, sortKey," not in dashboard_render_source or "scopedPlayers.filter(" in dashboard_render_source:
            errors.append("Dashboard must share financial participation rules across career and filtered views")
        if 'bountyParticipants.has(player.slug)' not in dashboard_metric_filter_source or 'window.TLPTStats?.selectedEvents()' not in dashboard_render_source:
            errors.append("Bounty financial eligibility must require a matching bounty-game appearance")

        metadata_source = function_source("updatePlayerProfileMetadata")
        for fragment, message in (
            (
                'const canonicalUrl = new URL("/player.html", TLPT_SITE_ORIGIN);',
                "Player Profile metadata must build its canonical from the production origin",
            ),
            (
                'canonicalUrl.searchParams.set("name", player.name);',
                "Player Profile canonical URL must preserve the resolved player identity",
            ),
            (
                'const title = `${playerName} | TLPT.org`;',
                "Player Profile document title must use the shared TLPT.org suffix",
            ),
            (
                "player.image || PLAYER_PROFILE_FALLBACK_IMAGE",
                "Player Profile social image must prefer the resolved player portrait",
            ),
            (
                "upsertCanonicalLink(canonicalUrl.href);",
                "Player Profile metadata must publish its query-aware canonical URL",
            ),
            (
                'upsertPageMetadata("property", "og:url", canonicalUrl.href);',
                "Player Profile Open Graph URL must match its canonical URL",
            ),
            (
                'upsertPageMetadata("name", "twitter:image", imageUrl);',
                "Player Profile social metadata must publish its resolved portrait",
            ),
            (
                "document.title = title;",
                "Player Profile document title must identify the resolved player",
            ),
        ):
            if fragment not in metadata_source:
                errors.append(message)
        profile_source = function_source("renderPlayerProfile")
        if "updatePlayerProfileMetadata(player);" not in profile_source:
            errors.append(
                "Player Profile render must synchronize query-aware head metadata"
            )

        size_source = function_source("playerAvatarIntrinsicSize")
        for fragment in (
            "const numericSize = Number(requestedSize);",
            "return Math.round(numericSize);",
            "return PLAYER_AVATAR_INTRINSIC_SIZES[size] || 44;",
        ):
            if fragment not in size_source:
                errors.append(
                    "Shared player portraits must resolve an approved intrinsic size"
                )
                break
        for fragment in (
            "small: 44",
            "medium: 44",
            "table: 44",
            "standings: 44",
            "crew: 128",
            "dashboard: 82",
            "honors: 76",
            "hall: 114",
            "profile: 340",
        ):
            if fragment not in text:
                errors.append(
                    "Shared player portrait size mapping differs from the visual contract"
                )
                break
        image_source = function_source("playerImageMarkup")
        for fragment, message in (
            (
                "const intrinsicSize = playerAvatarIntrinsicSize(size, options.intrinsicSize);",
                "Shared player portraits must resolve their intrinsic dimensions",
            ),
            (
                'const loading = options.loading === "eager" ? "eager" : "lazy";',
                "Shared player portraits must default to lazy loading",
            ),
            (
                'const fetchPriority = options.fetchPriority === "high" ? "high" : "auto";',
                "Shared player portraits must default to automatic fetch priority",
            ),
            ('loading="${loading}"', "Shared player portraits must publish loading priority"),
            ('decoding="async"', "Shared player portraits must decode asynchronously"),
            (
                'fetchpriority="${fetchPriority}"',
                "Shared player portraits must publish fetch priority",
            ),
            ('width="${intrinsicSize}"', "Shared player portraits must publish intrinsic width"),
            ('height="${intrinsicSize}"', "Shared player portraits must publish intrinsic height"),
        ):
            if fragment not in image_source:
                errors.append(message)
        rsvp_table_source = function_source("eventRsvpTableMarkup")
        if 'playerImageMarkup(player, "table", { intrinsicSize: 96 })' not in rsvp_table_source:
            errors.append(
                "RSVP seats must retain their 96-pixel desktop portrait reservation"
            )
        event_slot_source = function_source("getEventSlot")
        for fragment, message in (
            (
                'EVENT_SLOT_ORDER.includes(explicitSlot)',
                "Event rendering must recognize all stable schedule slots",
            ),
            (
                'if (/mtt|multi-table/.test(eventIdentity)) return "mtt";',
                "Event rendering must recognize the MTT slot fallback",
            ),
        ):
            if fragment not in event_slot_source:
                errors.append(message)
        event_table_count_source = function_source("getEventTableCount")
        for fragment, message in (
            (
                'return getEventSlot(event) === "mtt" ? 2 : 1;',
                "RSVP table mode must keep single-table days separate from MTT",
            ),
        ):
            if fragment not in event_table_count_source:
                errors.append(message)
        rsvp_source = function_source("eventRsvpAvatarMarkup")
        for fragment, message in (
            (
                "const tableCount = getEventTableCount(event);",
                "RSVP rendering must use the fixed event-slot table count",
            ),
            (
                'class="event-rsvp-tables event-rsvp-tables-two"',
                "Two-table RSVP rendering must expose its layout hook",
            ),
            (
                "const seatingTables = getEventSeatingTables(event, data, maxSeats);",
                "RSVP preview must use stable configured distribution with balanced fallback",
            ),
            (
                "eventRsvpTableMarkup(seatingTables[0] || [], maxSeats)",
                "One-table RSVP rendering must preserve the existing table path",
            ),
        ):
            if fragment not in rsvp_source:
                errors.append(message)
        current_events_source = function_source("getCurrentEvents")
        for fragment, message in (
            (
                "slot: getEventSlot(event)",
                "Current events must retain their stable schedule slot",
            ),
            (
                "EVENT_SLOT_ORDER.indexOf(a.slot) - EVENT_SLOT_ORDER.indexOf(b.slot)",
                "Current events must retain stable slot ordering for date ties",
            ),
        ):
            if fragment not in current_events_source:
                errors.append(message)
        home_events_source = function_source("renderHomePage")
        if "getHomeEvents(data)" not in home_events_source:
            errors.append("Home schedule selector must expose every open event slot")
        schedule_source = function_source("renderSchedule")
        if "const events = getCurrentEvents(data);" not in schedule_source:
            errors.append("Schedule page must render every live event without a three-event cap")
        if "Tournament Director software assigns official seats" not in rsvp_source:
            errors.append(
                "Two-table RSVP previews must identify Tournament Director as the official seating source"
            )
        for fragment in (
            "buildEventSeatingPrintMarkup",
            "data-print-seating",
            "Print Seating Sheet",
            "is-printing-seating",
            "event-seat-number",
        ):
            if fragment in text:
                errors.append(
                    "Schedule must not publish provisional seat assignments or a printable seating sheet"
                )
                break
        rotator_source = function_source("buildHomeRotatorDotsMarkup")
        for fragment, message in (
            (
                'data-home-event-slot="${eventSlot}"',
                "Home event selectors must publish the stable event slot",
            ),
            (
                '>${dayLabel}</button>',
                "Home event selectors must show Friday, Saturday, and Next MTT labels",
            ),
        ):
            if fragment not in rotator_source:
                errors.append(message)
        rsvp_button_source = function_source("buildEventRsvpButtonMarkup")
        if 'Invite Coming Soon</span>' not in rsvp_button_source:
            errors.append("Events without an invite must render a disabled coming-soon control")
        comparison_source = function_source("playerCardComparisonCardMarkup")
        if 'playerImageMarkup(player, "profile", { intrinsicSize: 142 })' not in comparison_source:
            errors.append(
                "Player comparison cards must retain their 142-pixel portrait reservation"
            )
        profile_card_source = function_source("playerCardMarkup")
        if not re.search(
            r'playerImageMarkup\(player,\s*"profile",\s*\{\s*'
            r'intrinsicSize:\s*210,\s*loading:\s*"eager",\s*'
            r'fetchPriority:\s*"high"\s*\}\)',
            profile_card_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Primary Player Profile portrait must be eager, high-priority, and 210 pixels"
            )
        if 'playerImageMarkup(player, "profile", { intrinsicSize: 88 })' not in text:
            errors.append(
                "Collectible cards must retain their 88-pixel portrait reservation"
            )
        if text.count('fetchPriority: "high"') != 1:
            errors.append(
                "Only the primary Player Profile portrait may request high fetch priority"
            )
        decorative_image_contracts = (
            (
                "featured and Crew card crests",
                r'<img\s+class="crew-ultimate-chip"[^>]*loading="lazy"[^>]*'
                r'decoding="async"[^>]*fetchpriority="auto"[^>]*width="38"[^>]*'
                r'height="38"[^>]*/?>',
                2,
            ),
            (
                "Player comparison crest",
                r'<img\s+class="tlpt-compare-crest"[^>]*loading="lazy"[^>]*'
                r'decoding="async"[^>]*fetchpriority="auto"[^>]*width="46"[^>]*'
                r'height="46"[^>]*/?>',
                1,
            ),
            (
                "primary Player Card crest",
                r'<img\s+class="tlpt-card-crest"[^>]*loading="eager"[^>]*'
                r'decoding="async"[^>]*fetchpriority="auto"[^>]*width="56"[^>]*'
                r'height="56"[^>]*/?>',
                1,
            ),
            (
                "collectible card crest",
                r'<span\s+class="tlpt-card-collectible-head">.*?'
                r'<img[^>]*loading="lazy"[^>]*decoding="async"[^>]*'
                r'fetchpriority="auto"[^>]*width="28"[^>]*height="28"[^>]*/?>',
                1,
            ),
            (
                "Hall laurel images",
                r'<img\s+class="hall-laurel-image[^>]*loading="lazy"[^>]*'
                r'decoding="async"[^>]*fetchpriority="auto"[^>]*width="632"[^>]*'
                r'height="1024"[^>]*/?>',
                2,
            ),
            (
                "Hall prop images",
                r'<img\s+class="hall-plaque-prop[^>]*loading="lazy"[^>]*'
                r'decoding="async"[^>]*fetchpriority="auto"[^>]*width="512"[^>]*'
                r'height="512"[^>]*/?>',
                2,
            ),
            (
                "Rules chip images",
                r'<img\s+class="rules-chip-image"[^>]*loading="lazy"[^>]*'
                r'decoding="async"[^>]*fetchpriority="auto"[^>]*width="76"[^>]*'
                r'height="76"[^>]*>',
                1,
            ),
        )
        for label, pattern, expected_count in decorative_image_contracts:
            if len(re.findall(pattern, text, flags=re.DOTALL)) != expected_count:
                errors.append(
                    f"{label} differ from the decorative image-delivery contract"
                )
        reduced_motion_source = function_source("prefersReducedMotion")
        if (
            'window.matchMedia("(prefers-reduced-motion: reduce)").matches'
            not in reduced_motion_source
        ):
            errors.append(
                "Shared app motion helper must read the reduced-motion preference"
            )
        count_up_source = function_source("animateCountUp")
        if not re.search(
            r"if\s*\(prefersReducedMotion\(\)\)\s*\{\s*"
            r"el\.textContent\s*=\s*meta\.raw;\s*return;\s*\}",
            count_up_source,
        ):
            errors.append(
                "Animated counters must render their final value immediately for reduced motion"
            )
        typing_source = function_source("typeTextIntoElement")
        if not re.search(
            r"if\s*\(prefersReducedMotion\(\)\)\s*\{\s*"
            r"element\.textContent\s*=\s*text;.*?"
            r"element\.classList\.add\(\"is-typing-done\"\);\s*return;\s*\}",
            typing_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Commissioner copy must bypass typing animation for reduced motion"
            )
        if text.count("if (prefersReducedMotion())") != 3:
            errors.append(
                "Shared app must protect counters, typing, and report rotation from motion"
            )
        for function_name, label in (
            ("setActiveSortButton", "Dashboard and Standings sort controls"),
            ("setActiveFormatButton", "Rules format controls"),
            ("renderPlayers", "Crew view controls"),
        ):
            source = function_source(function_name)
            if 'setAttribute("aria-pressed"' not in source:
                errors.append(
                    f"{label} must synchronize visual and aria-pressed state"
                )
        archetype_source = function_source("archetypeFilterMarkup")
        if archetype_source.count('aria-pressed="${') < 4:
            errors.append(
                "Crew archetype mode and filter controls must expose selected state"
            )
        for group_markup, label in (
            (
                '<div class="archetype-mode-toggle" role="group" '
                'aria-label="Archetype mode">',
                "Crew archetype mode controls",
            ),
            (
                '<div class="archetype-filter-row" role="group" '
                'aria-label="Archetype filter">',
                "Crew archetype filter controls",
            ),
        ):
            if group_markup not in archetype_source:
                errors.append(f"{label} must expose a named group")
        if not re.search(
            r'id="archetype-mode-switch-input".*?'
            r'aria-label="Secondary archetypes"',
            archetype_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Crew archetype mode switch must expose its own accessible name"
            )
        if archetype_source.count(
            'aria-controls="players-visual players-grid"'
        ) != 5:
            errors.append(
                "Crew archetype controls must identify both controlled result regions"
            )
        standings_headline_source = function_source("ensureStandingsHeadline")
        for attribute, value in (
            ("role", "status"),
            ("aria-live", "polite"),
            ("aria-atomic", "true"),
        ):
            if f'headline.setAttribute("{attribute}", "{value}")' not in standings_headline_source:
                errors.append(
                    f"Standings status headline must use {attribute}={value}"
                )
        standings_source = function_source("renderStandings")
        for fragment, message in (
            ('<td role="rowheader">', "Standings player cells must be row headers"),
            (
                'header.setAttribute("aria-sort", "descending")',
                "Standings must expose the active descending sort column",
            ),
            (
                'header.removeAttribute("aria-sort")',
                "Standings must clear inactive sort-column state",
            ),
        ):
            if fragment not in standings_source:
                errors.append(message)
        if 'role="link"' in standings_source or 'tabindex="0"' in standings_source:
            errors.append(
                "Standings rows must preserve table-row semantics instead of impersonating links"
            )
        blind_table_source = function_source("buildRulesBlindTable")
        if blind_table_source.count('scope="col"') != 7:
            errors.append(
                "Rules blind table must expose five required scoped headers and "
                "the optional Effective BB and typical-player headers"
            )
        for fragment, message in (
            ('<td role="rowheader">${row.level}</td>', "Rules levels must be row headers"),
            ('<th scope="col">Duration</th>', "Rules blind table must expose round duration"),
            (
                'class="blind-table-scroll" role="region"',
                "Rules blind table must use a named scroll region",
            ),
            (
                'aria-label="Scrollable ${escapeHtmlAttr(tableLabel)}" tabindex="0"',
                "Rules blind table scroll region must be named and keyboard focusable",
            ),
            (
                'class="blind-table" aria-label="${escapeHtmlAttr(tableLabel)}"',
                "Rules blind table must expose an accessible name",
            ),
            (
                '<th scope="col">Typical Remaining Players</th>',
                "Rules blind table must support the typical-player projection column",
            ),
            (
                '<td>${row.remaining}</td>',
                "Rules blind table must render typical-player projections by level",
            ),
            (
                'const payoutPlaces = Number(format?.payoutPlaces ?? 0);',
                "Rules blind table must read each format's payout threshold",
            ),
            (
                'typicalRemaining <= payoutPlaces',
                "Rules blind table must mark projected payout levels",
            ),
            (
                '" blind-row-payout"',
                "Rules blind table must assign its payout-row class",
            ),
        ):
            if fragment not in blind_table_source:
                errors.append(message)
        rules_css = (ROOT / "rules.css").read_text(encoding="utf-8")
        for token in (
            ".blind-table tr.blind-row-payout td{",
            "rgba(34,197,94,.24)",
            ".timer-pill-payouts{",
            "flex:1 1 100%;",
            ".rules-money-callout{",
            "grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);",
            ".rules-money-section + .rules-money-section{",
            ".rules-money-bounty .rules-money-icon,",
            ".rules-bounty-icon{",
            "filter:none;",
            "@media (max-width:760px){",
        ):
            if token not in rules_css:
                errors.append(
                    f"rules.css: payout styling missing: {token}"
                )
        for token in (
            ".dealer-button-icon::before,",
            ".dealer-button-icon::after{",
            ".dealer-button-number{",
            "font-size:1.2rem;",
            "linear-gradient(#111317,#111317) center / 100% 3px no-repeat,",
            "linear-gradient(#111317,#111317) center / 3px 100% no-repeat,",
            "transparent calc(50% - 1.5px),",
            "#111317 calc(50% - 1.5px) calc(50% + 1.5px),",
            "border:3px solid #e3b341;",
            "--retired-b-shape:polygon(",
            "8.1% 82.2%,",
            "8.1% 17.9%,",
            "100% 16.1%,",
            "100% 40.4%,",
            "88% 50%,",
            "100% 59.6%,",
            "100% 84%,",
            "transform:translate(calc(-50% + 2px),-50%);",
            "z-index:1;",
            "z-index:2;",
            "z-index:3;",
            "width:34px;",
            "height:40px;",
            "background:#101216;",
            "width:30px;",
            "height:36px;",
            "background:#e3b341;",
            "clip-path:var(--retired-b-shape);",
        ):
            if token not in rules_css:
                errors.append(
                    f"rules.css: retired-number badge styling missing: {token}"
                )
        if "inset 0 0 0 5px #101216," in rules_css:
            errors.append(
                "rules.css: retired-number badges must not restore the inner black circle"
            )
        for token in (
            "outline:1px solid #0b0d10;",
            "inset 0 0 0 2px #101216,",
            "inset 0 0 0 4px rgba(227,179,65,.92),",
        ):
            if token in rules_css:
                errors.append(
                    f"rules.css: retired-number badges must use one gold circle without {token}"
                )
        rules_html = (ROOT / "rules.html").read_text(encoding="utf-8")
        if re.findall(r'class="dealer-button-number">(\d+)</span>', rules_html) != [str(n) for n in range(1, 38)]:
            errors.append(
                "rules.html: all 37 rule badges must retain their order and existing badge design"
            )
        show_format_source = function_source("showFormat")
        if (
            'format.assumption ? `<p class="format-description"><strong>'
            '${format.assumption}</strong></p>` : ""'
            not in show_format_source
        ):
            errors.append("Rules formats must display their assumptions above the table")
        expected_single_table_remaining = {
            1: "8",
            2: "8",
            3: "8",
            4: "8",
            5: "8",
            6: "8",
            7: "8",
            8: "8",
            9: "7",
            10: "6",
            11: "5",
            12: "4",
            13: "3",
            14: "2",
            15: "2",
            16: "2",
            17: "2",
        }
        rules_formats_marker = "const RULES_FORMATS = {"
        rules_formats_source = (
            text.split(rules_formats_marker, 1)[1]
            if rules_formats_marker in text
            else ""
        )
        for format_key, next_format_key, expected_level_count in (
            ("40k", "500k", 17),
            ("500k", "two-table", 16),
        ):
            format_match = re.search(
                rf'"{re.escape(format_key)}":\s*\{{(?P<body>.*?)'
                rf'\n\s*\}},\n\s*"{re.escape(next_format_key)}":',
                rules_formats_source,
                flags=re.DOTALL,
            )
            if not format_match:
                errors.append(f"Shared app must define the {format_key} rules format")
                continue
            format_source = format_match.group("body")
            for fragment, message in (
                (
                    'assumption: "Assumptions: 8 starting players and 4 rebuys.",',
                    f"{format_key} must state its player and rebuy assumptions",
                ),
                (
                    'showTypicalRemainingPlayers: true,',
                    f"{format_key} must display typical remaining players",
                ),
                (
                    'Typical remaining players is a planning estimate; '
                    'actual attrition varies.',
                    f"{format_key} must identify the attrition column as an estimate",
                ),
                (
                    'payoutPlaces: 3,',
                    f"{format_key} must pay the top three places",
                ),
                (
                    'payoutLabel: "$360 • 1st $180 (50%) • 2nd $110 (30%) '
                    '• 3rd $70 (20%)",',
                    f"{format_key} must display the approved $360 projected payouts",
                ),
            ):
                if fragment not in format_source:
                    errors.append(message)
            remaining_by_level = {
                int(match.group("level")): match.group("remaining")
                for match in re.finditer(
                    r'\{ type: "level", level: "(?P<level>\d+)", [^\n]*?'
                    r'remaining: "(?P<remaining>[^"]+)" \}',
                    format_source,
                )
            }
            if len(remaining_by_level) != expected_level_count:
                errors.append(
                    f"Every {format_key} level must define typical remaining players"
                )
                continue
            for level in range(1, expected_level_count + 1):
                expected_remaining = expected_single_table_remaining[level]
                if remaining_by_level[level] != expected_remaining:
                    errors.append(
                        f"{format_key} Level {level} typical-player estimate must be "
                        f"{expected_remaining}"
                    )
        two_table_match = re.search(
            r'"two-table":\s*\{(?P<body>.*?)\n\s*\}\n\};',
            text,
            flags=re.DOTALL,
        )
        if not two_table_match:
            errors.append("Shared app must define the Two-Table 50K Deep Stack structure")
        else:
            two_table_source = two_table_match.group("body")
            if two_table_source.count('{ type: "level"') != 21:
                errors.append("Two-Table 50K Deep Stack must retain all 21 blind rounds")
            if two_table_source.count('{ type: "break"') != 3:
                errors.append("Two-Table 50K Deep Stack must retain all three scheduled breaks")
            if two_table_source.count('note: "20-MINUTE BREAK — Chip up"') != 2:
                errors.append("Two-Table 50K Deep Stack must retain two 20-minute breaks")
            two_table_levels = {
                int(match.group("level")): {
                    "bb": int(match.group("bb").replace(",", "")),
                    "eff": match.group("eff"),
                    "remaining": match.group("remaining"),
                    "duration": match.group("duration") or "25 min",
                }
                for match in re.finditer(
                    r'\{ type: "level", level: "(?P<level>\d+)", '
                    r'sb: "[\d,]+", bb: "(?P<bb>[\d,]+)", '
                    r'ante: "[\d,]+", eff: "(?P<eff>[^"]+)", '
                    r'remaining: "(?P<remaining>[^"]+)"'
                    r'(?:, duration: "(?P<duration>[^"]+)")? \}',
                    two_table_source,
                )
            }
            if len(two_table_levels) != 21:
                errors.append(
                    "Every Two-Table 50K Deep Stack level must define Effective BB and "
                    "typical-player states"
                )
            else:
                for level in range(1, 12):
                    expected_effective_bb = (
                        f'{50_000 // two_table_levels[level]["bb"]} BB'
                    )
                    if two_table_levels[level]["eff"] != expected_effective_bb:
                        errors.append(
                            "Two-Table 50K Deep Stack Level "
                            f"{level} Effective BB must be {expected_effective_bb}"
                        )
                for level in range(12, 22):
                    if two_table_levels[level]["eff"] != "Rebuys Closed":
                        errors.append(
                            "Two-Table 50K Deep Stack must show Rebuys Closed from "
                            f"Level 12 onward (Level {level} differs)"
                        )
                expected_remaining_players = {
                    1: "18 (2 × 9)",
                    2: "18 (2 × 9)",
                    3: "18 (2 × 9)",
                    4: "18 (2 × 9)",
                    5: "18 (2 × 9)",
                    6: "17",
                    7: "17",
                    8: "16",
                    9: "15",
                    10: "14",
                    11: "12",
                    12: "11",
                    13: "10",
                    14: "9 — MERGE",
                    15: "7",
                    16: "6",
                    17: "5",
                    18: "3",
                    19: "2",
                    20: "2",
                    21: "2",
                }
                for level, expected_remaining in expected_remaining_players.items():
                    if two_table_levels[level]["remaining"] != expected_remaining:
                        errors.append(
                            "Two-Table 50K Deep Stack Level "
                            f"{level} typical-player estimate must be "
                            f"{expected_remaining}"
                        )
                for level in range(1, 21):
                    if two_table_levels[level]["duration"] != "25 min":
                        errors.append(
                            f"Two-Table 50K Deep Stack Level {level} must remain 25 minutes"
                        )
                if two_table_levels[21]["duration"] != "60 min":
                    errors.append(
                        "Two-Table 50K Deep Stack Level 21 must remain 60 minutes"
                    )
            for fragment, message in (
                (
                    'title: "Two-Table 50K Deep Stack",',
                    "Two-table format must retain its approved display name",
                ),
                (
                    'levelMinutes: 25,',
                    "Two-Table 50K Deep Stack rounds must default to 25 minutes",
                ),
                (
                    'levelLengthLabel: "25 min",',
                    "Two-Table 50K Deep Stack header must show its standard 25-minute levels",
                ),
                (
                    'breakMinutes: 20,',
                    "Two-Table 50K Deep Stack breaks must remain 20 minutes",
                ),
                (
                    'runtimeLabel: "9 hrs 20 min",',
                    "Two-Table 50K Deep Stack projection must exclude contingency Levels 20–21",
                ),
                (
                    'durationMinutes: 45, note: "45-MINUTE DINNER BREAK — Chip up"',
                    "Two-Table 50K Deep Stack second break must remain the 45-minute Dinner Break",
                ),
                (
                    'note: "20-MINUTE BREAK — Chip up"',
                    "Two-Table 50K Deep Stack must retain its untimed 20-minute breaks",
                ),
                (
                    'assumption: "Assumptions: 18 starting players, 8 rebuys, '
                    'and a $1,040 prize pool.",',
                    "Two-Table 50K Deep Stack must state its field, rebuy, and prize-pool assumptions",
                ),
                (
                    'payoutPlaces: 6,',
                    "Two-Table 50K Deep Stack must pay the top six places",
                ),
                (
                    'projectedPool: "$1,040",',
                    "Two-Table 50K Deep Stack must display its projected prize-pool value",
                ),
                (
                    'payoutLabel: "1st $380 • 2nd $240 • 3rd $160 '
                    '• 4th $120 • 5th $100 • 6th $40",',
                    "Two-Table 50K Deep Stack must display its approved payout schedule",
                ),
                (
                    'combinePayoutAndBounty: true,',
                    "Two-Table 50K Deep Stack must combine its payout and bounty details",
                ),
                (
                    'showTypicalRemainingPlayers: true,',
                    "Two-Table 50K Deep Stack must display typical remaining players",
                ),
                (
                    'chips: RULES_TWO_TABLE_CHIPS,',
                    "Two-Table 50K Deep Stack must use its dedicated 50K chip set",
                ),
                (
                    'title: "$10 Bounty — Optional on Rebuys"',
                    "Two-Table 50K Deep Stack must display optional rebuy bounties",
                ),
                (
                    'First entry: $50 ($40 prize pool + $10 bounty). Rebuys: $50 with a bounty or $40 without. '
                    'Only opted-in entries can collect bounties.',
                    "Two-Table 50K Deep Stack must keep the bounty separate from the $40 entry",
                ),
                (
                    'Late entry, rebuys and reloads close after Level 11 (25 BB); closed beginning Level 12.',
                    "Two-Table 50K Deep Stack must preserve the 25-BB rebuy floor",
                ),
                (
                    'Typical remaining players is a planning estimate; merge to '
                    'one table as soon as nine players remain.',
                    "Two-Table 50K Deep Stack must explain its attrition estimate and merge",
                ),
                (
                    'level: "11", sb: "1,000", '
                    'bb: "2,000", ante: "1,000"',
                    "Two-Table 50K Deep Stack Round 11 must retain its approved blinds",
                ),
                (
                    'level: "16", sb: "8,000", bb: "16,000", '
                    'ante: "8,000", eff: "Rebuys Closed", remaining: "6"',
                    "Two-Table 50K Deep Stack Level 16 differs from the approved structure",
                ),
                (
                    'level: "17", sb: "10,000", bb: "20,000", '
                    'ante: "10,000", eff: "Rebuys Closed", remaining: "5"',
                    "Two-Table 50K Deep Stack Level 17 differs from the approved structure",
                ),
                (
                    'level: "18", sb: "15,000", bb: "30,000", '
                    'ante: "15,000", eff: "Rebuys Closed", remaining: "3"',
                    "Two-Table 50K Deep Stack Level 18 differs from the approved structure",
                ),
                (
                    'level: "19", sb: "20,000", bb: "40,000", '
                    'ante: "20,000", eff: "Rebuys Closed", remaining: "2"',
                    "Two-Table 50K Deep Stack Level 19 differs from the approved structure",
                ),
                (
                    'level: "20", sb: "40,000", bb: "80,000", '
                    'ante: "40,000", eff: "Rebuys Closed", remaining: "2"',
                    "Two-Table 50K Deep Stack Level 20 differs from the approved structure",
                ),
                (
                    'level: "21", sb: "50,000", bb: "100,000", '
                    'ante: "50,000", eff: "Rebuys Closed", remaining: "2", '
                    'duration: "60 min"',
                    "Two-Table 50K Deep Stack Level 21 differs from the approved structure",
                ),
            ):
                if fragment not in two_table_source:
                    errors.append(message)
            if (
                "A two-table structure for 18 players, using a 50K starting stack "
                "and a relaxed Small Blind Ante schedule."
                in two_table_source
            ):
                errors.append(
                    "Two-Table 50K Deep Stack must not repeat its structure summary"
                )
            advisory_cutoff = "Around 6:40 PM with a 1 PM start and the posted breaks, but the level cutoff governs."
            if advisory_cutoff not in two_table_source:
                errors.append("MTT cutoff estimate must be explicitly subordinate to the level cutoff")
            if re.search(r"\b\d{1,2}:\d{2}\b", two_table_source.replace(advisory_cutoff, "")):
                errors.append(
                    "Two-Table 50K Deep Stack must not hardcode times beyond its qualified cutoff estimate"
                )
        friday_chip_count_match = re.search(
            r'const RULES_40K_CHIP_COUNTS = Object\.freeze\(\{'
            r'(?P<body>.*?)\n\}\);',
            text,
            flags=re.DOTALL,
        )
        expected_friday_chip_counts = {
            "T-25": 16,
            "T-100": 16,
            "T-500": 16,
            "T-1000": 15,
            "T-5000": 3,
            "T-10000": 0,
            "T-25000": 0,
        }
        if not friday_chip_count_match:
            errors.append("Shared app must define the Friday 40K chip counts")
        else:
            chip_count_source = friday_chip_count_match.group("body")
            for label, count in expected_friday_chip_counts.items():
                if f'"{label}": {count}' not in chip_count_source:
                    errors.append(
                        f"Friday 40K {label} starting count must remain {count}"
                    )
            if sum(
                int(label.removeprefix("T-")) * count
                for label, count in expected_friday_chip_counts.items()
            ) != 40_000:
                errors.append("Friday 40K chip counts must total 40,000")
        two_table_chip_count_match = re.search(
            r'const RULES_TWO_TABLE_CHIP_COUNTS = Object\.freeze\(\{'
            r'(?P<body>.*?)\n\}\);',
            text,
            flags=re.DOTALL,
        )
        expected_two_table_chip_counts = {
            "T-25": 16,
            "T-100": 16,
            "T-500": 16,
            "T-1000": 15,
            "T-5000": 5,
            "T-10000": 0,
            "T-25000": 0,
        }
        if not two_table_chip_count_match:
            errors.append("Shared app must define the Two-Table 50K Deep Stack chip counts")
        else:
            chip_count_source = two_table_chip_count_match.group("body")
            for label, count in expected_two_table_chip_counts.items():
                if f'"{label}": {count}' not in chip_count_source:
                    errors.append(
                        f"Two-Table 50K Deep Stack {label} starting count must remain {count}"
                    )
            if sum(
                int(label.removeprefix("T-")) * count
                for label, count in expected_two_table_chip_counts.items()
            ) != 50_000:
                errors.append("Two-Table 50K Deep Stack chip counts must total 50,000")
        two_table_chip_list_match = re.search(
            r'const RULES_TWO_TABLE_CHIPS = Object\.freeze\(\['
            r'(?P<body>.*?)\n\]\);',
            text,
            flags=re.DOTALL,
        )
        if (
            not two_table_chip_list_match
            or two_table_chip_list_match.group("body").count('{ label: "T-') != 7
        ):
            errors.append("Two-Table 50K Deep Stack must display exactly seven chip denominations")
        rules_callout_source = function_source("buildRulesFormatCallout")
        for fragment, message in (
            (
                'class="rules-bounty-callout" role="note"',
                "Rules standalone bounty details must retain an accessible fallback",
            ),
            (
                'class="rules-money-callout" role="note"',
                "Rules combined money details must render as one accessible note",
            ),
            (
                'format.combinePayoutAndBounty && format.payoutLabel && format.projectedPool',
                "Rules money callout must be driven by the selected format",
            ),
            (
                '<h3>Projected Prize Pool: ${escapeHtmlAttr(format.projectedPool)}</h3>',
                "Rules combined money callout must put the pool value in its heading",
            ),
            (
                '<div class="rules-money-icon" aria-hidden="true">💵</div>',
                "Rules combined prize-pool details must use the money emoji",
            ),
            (
                '<div class="rules-money-icon" aria-hidden="true">🏷️</div>',
                "Rules combined bounty details must use the shared bounty ticket emoji",
            ),
            (
                '<div class="rules-bounty-icon" aria-hidden="true">🏷️</div>',
                "Rules standalone bounty details must use the shared bounty ticket emoji",
            ),
            (
                'escapeHtmlAttr(format.projectedPool)',
                "Rules projected prize-pool value must be escaped before entering markup",
            ),
            (
                'escapeHtmlAttr(format.payoutLabel)',
                "Rules combined payout copy must be escaped before entering markup",
            ),
            (
                'escapeHtmlAttr(format.bounty.text)',
                "Rules bounty copy must be escaped before entering markup",
            ),
        ):
            if fragment not in rules_callout_source:
                errors.append(message)
        if '${buildRulesFormatCallout(format)}' not in function_source("showFormat"):
            errors.append("Rules formats must render their format-specific callout")
        timer_rail_source = function_source("buildRulesTimerRail")
        for fragment, message in (
            (
                'const payoutLabel = format?.payoutLabel',
                "Rules timer rail must support detailed payout schedules",
            ),
            (
                '`Top ${Number(format.payoutPlaces)}`',
                "Rules payout pill must retain its paid-place fallback",
            ),
            (
                'escapeHtmlAttr(payoutLabel)',
                "Rules payout copy must be escaped before entering markup",
            ),
            (
                'timer-pill-payouts',
                "Rules timer rail must style detailed payouts for responsive wrapping",
            ),
            (
                'const showPayoutInRail = payoutLabel && !format?.combinePayoutAndBounty;',
                "Rules timer rail must suppress payouts included in the combined money callout",
            ),
            (
                '<strong>💵 Projected Prize Pool:</strong>',
                "Rules payout pill must lead the Projected Prize Pool heading with the money emoji",
            ),
        ):
            if fragment not in timer_rail_source:
                errors.append(message)
        player_profile_source = function_source("renderPlayerProfile")
        for fragment, message in (
            (
                'data-stat-formula="${escapeHtmlAttr(formula)}"',
                "Player Profile stat formulas must be escaped before entering markup",
            ),
            (
                'role="group"',
                "Player Profile focusable stat cards must expose group semantics",
            ),
            (
                'aria-label="${escapeHtmlAttr(accessibleLabel)}"',
                "Player Profile stat cards must announce the value and calculation",
            ),
            (
                "Mouse over or focus an archetype or stat to reveal the calculation.",
                "Player Profile stat help must identify both pointer and keyboard access",
            ),
        ):
            if fragment not in player_profile_source:
                errors.append(message)

    if path.name == "form-lab.js":
        for fragment, message in (
            (
                "enhanceFormLabSelects();",
                "Form Lab must enhance native selects with anchored menus",
            ),
            (
                'trigger.setAttribute("aria-haspopup", "listbox");',
                "Form Lab custom select triggers must expose listbox semantics",
            ),
            (
                "window.TLPTSelectOverlay?.place(trigger, menu, { maxHeight:320 });",
                "Form Lab custom select menus must stay within the viewport",
            ),
            (
                'select.dispatchEvent(new Event("change", { bubbles: true }));',
                "Form Lab custom selects must preserve native change behavior",
            ),
            (
                "const pointHitRadius = getFormLabPointHitRadius(svg, width);",
                "Form Lab chart points must scale their hit area to the viewport",
            ),
            (
                'r="${pointHitRadius}"',
                "Form Lab chart points must use the responsive hit radius",
            ),
            (
                "const minimumScreenRadius = 22;",
                "Form Lab chart points must preserve a 44-pixel interaction target",
            ),
        ):
            if fragment not in text:
                errors.append(message)
        avatar_source = function_source("playerAvatarMarkup")
        if not re.search(
            r'<img\s+class="fl-player-avatar".*?loading="lazy".*?'
            r'decoding="async".*?width="54".*?height="54"',
            avatar_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Form Lab portraits must use lazy loading, asynchronous decoding, "
                "and 54-pixel intrinsic dimensions"
            )
        point_contract = re.search(
            r'<g\s+class="fl-point".*?tabindex="0".*?role="button".*?'
            r'aria-pressed="\$\{selected \? "true" : "false"\}".*?'
            r'aria-label="\$\{escapeAttr\(pointLabel\)\}"',
            text,
            flags=re.DOTALL,
        )
        if not point_contract:
            errors.append(
                "Form Lab chart points must expose button role, keyboard focus, "
                "accessible name, and selected state"
            )
        event_card_contract = re.search(
            r'<button\s+class="fl-event-card.*?aria-pressed="\$\{'
            r'row\.id === FL_STATE\.selectedEventId \? "true" : "false"'
            r'\}"',
            text,
            flags=re.DOTALL,
        )
        if not event_card_contract:
            errors.append(
                "Form Lab event-list buttons must expose their selected state"
            )

    if path.name == "streaks.js":
        avatar_source = function_source("renderAvatar")
        if not re.search(
            r'<img\s+class="player-avatar table".*?loading="lazy".*?'
            r'decoding="async".*?width="46".*?height="46"',
            avatar_source,
            flags=re.DOTALL,
        ):
            errors.append(
                "Streak Tracker portraits must use lazy loading, asynchronous decoding, "
                "and 46-pixel intrinsic dimensions"
            )

    if path.name == "trophy-room.js":
        trophy_avatar_contract = re.search(
            r"function\s+avatarMarkup\(card\).*?<img.*?loading=\"lazy\".*?"
            r"decoding=\"async\".*?width=\"128\".*?height=\"128\"",
            text,
            flags=re.DOTALL,
        )
        if not trophy_avatar_contract:
            errors.append(
                "Trophy Room portraits must use lazy loading, asynchronous decoding, "
                "and 128-pixel intrinsic dimensions"
            )
        trophy_crest_contract = re.search(
            r'<img\s+src="images/site/chip-T-1000\.png"[^>]*'
            r'loading="lazy"[^>]*decoding="async"[^>]*fetchpriority="auto"[^>]*'
            r'width="38"[^>]*height="38"[^>]*/?>',
            text,
            flags=re.DOTALL,
        )
        if not trophy_crest_contract:
            errors.append(
                "Trophy Room card crests must remain lazy, asynchronous, automatic-priority, "
                "and 38 pixels"
            )

    if path.name == "gallery.js":
        if 'collection: isoDate > todayIso ? "Coming Soon" : "In the Vault"' not in text:
            errors.append(
                "Gallery poster plaques must say Coming Soon for future events and In the Vault for archived events"
            )
        focus_source = function_source("focusGalleryLightbox")
        if "getGalleryLightboxFocusable" not in focus_source or ".focus(" not in focus_source:
            errors.append(
                "Gallery lightbox must move focus into the modal when opened"
            )
        trap_source = function_source("trapGalleryLightboxFocus")
        if (
            'event.key !== "Tab"' not in trap_source
            or "event.preventDefault()" not in trap_source
            or trap_source.count(".focus(") < 3
        ):
            errors.append(
                "Gallery lightbox must contain forward and reverse Tab focus"
            )
        open_source = function_source("openLightbox")
        if (
            "galleryLightboxReturnFocus" not in open_source
            or "focusGalleryLightbox" not in open_source
        ):
            errors.append(
                "Gallery lightbox must remember its trigger and focus the modal"
            )
        close_source = function_source("closeLightbox")
        if (
            "galleryLightboxReturnFocus = null" not in close_source
            or "returnFocus.focus(" not in close_source
        ):
            errors.append(
                "Gallery lightbox must restore focus to its trigger when closed"
            )
        poster_source = function_source("createPosterCard")
        if "openLightbox(poster, button)" not in poster_source:
            errors.append(
                "Gallery poster controls must pass their focus origin to the lightbox"
            )
        for fragment, message in (
            (
                'const loading = isLeadPoster ? "eager" : "lazy";',
                "Gallery must load its lead poster eagerly and defer archive posters",
            ),
            (
                'loading="${loading}"',
                "Gallery posters must publish their selected loading priority",
            ),
            (
                'decoding="async"',
                "Gallery posters must decode asynchronously",
            ),
            (
                'fetchpriority="${isLeadPoster ? "high" : "auto"}"',
                "Gallery must prioritize only its lead poster",
            ),
            (
                'width="1024"',
                "Gallery posters must publish their intrinsic width",
            ),
            (
                'height="1536"',
                "Gallery posters must publish their intrinsic height",
            ),
        ):
            if fragment not in poster_source:
                errors.append(message)
        year_source = function_source("createYearGroup")
        if "createPosterCard(poster, poster.src === leadPosterSource)" not in year_source:
            errors.append(
                "Gallery year groups must identify the single lead poster"
            )
        if (
            'const leadPosterSource = matchingPosters[0]?.src || "";' not in text
            or "createYearGroup(year, posters, leadPosterSource)" not in text
        ):
            errors.append(
                "Gallery rendering must pass the first matching poster as its lead image"
            )
        winner_source = function_source("buildGalleryWinnerBadgesMarkup")
        for fragment in (
            "const intrinsicAvatarSize = winners.length === 1 ? 46 : 34;",
            'width="${intrinsicAvatarSize}"',
            'height="${intrinsicAvatarSize}"',
        ):
            if fragment not in winner_source:
                errors.append(
                    "Gallery winner avatars must publish dimensions matching their badge layout"
                )
                break
        if "trapGalleryLightboxFocus(e, lightbox)" not in text:
            errors.append(
                "Gallery lightbox keydown handling must invoke the focus trap"
            )

    return errors


def audit_site_quality_workflow() -> list[str]:
    errors: list[str] = []
    workflow_path = ROOT / ".github" / "workflows" / "site-quality.yml"
    if not workflow_path.is_file():
        return ["site-quality workflow: missing required quality gate"]

    workflow_text = workflow_path.read_text(encoding="utf-8")
    command_positions: list[int] = []
    for command in EXPECTED_SITE_QUALITY_TEST_COMMANDS:
        command_line = f"run: {command}"
        if workflow_text.count(command_line) != 1:
            errors.append(
                "site-quality workflow: expected exactly one test command: "
                + command
            )
            continue
        command_positions.append(workflow_text.index(command_line))

        script_rel = command.removeprefix("node ").removeprefix("bash ")
        script_path = ROOT / script_rel
        if not script_path.is_file():
            errors.append(
                "site-quality workflow: test command targets a missing script: "
                + command
            )

    if len(command_positions) == len(EXPECTED_SITE_QUALITY_TEST_COMMANDS):
        if command_positions != sorted(command_positions):
            errors.append(
                "site-quality workflow: shared behavior tests differ from the approved order"
            )

    return errors


def audit_workflow_runtimes() -> list[str]:
    errors: list[str] = []
    workflows_root = ROOT / ".github" / "workflows"

    for workflow_name, expected_actions in EXPECTED_WORKFLOW_ACTIONS.items():
        workflow_path = workflows_root / workflow_name
        if not workflow_path.is_file():
            errors.append(f"workflow runtimes: missing required workflow: {workflow_name}")
            continue

        workflow_text = workflow_path.read_text(encoding="utf-8")
        actual_actions = re.findall(
            r"uses:\s*(actions/(?:checkout|setup-node|setup-python)@v\d+)",
            workflow_text,
        )
        if actual_actions != expected_actions:
            errors.append(
                f"workflow runtimes: {workflow_name}: expected action sequence "
                + ", ".join(expected_actions)
                + "; found "
                + (", ".join(actual_actions) or "none")
            )

        actual_node_versions = re.findall(
            r'^\s*node-version:\s*["\']?([^"\'\s]+)',
            workflow_text,
            flags=re.MULTILINE,
        )
        expected_node_versions = EXPECTED_WORKFLOW_NODE_VERSIONS[workflow_name]
        if actual_node_versions != expected_node_versions:
            errors.append(
                f"workflow runtimes: {workflow_name}: expected Node version sequence "
                + ", ".join(expected_node_versions)
                + "; found "
                + (", ".join(actual_node_versions) or "none")
            )

    return errors


def audit_search_discovery() -> list[str]:
    errors: list[str] = []

    robots_path = ROOT / "robots.txt"
    if not robots_path.exists():
        errors.append("robots.txt: missing search-crawler policy")
    else:
        robots_lines = robots_path.read_text(encoding="utf-8").splitlines()
        if robots_lines != EXPECTED_ROBOTS_LINES:
            errors.append(
                "robots.txt: crawler rules or sitemap declaration differ from the approved contract"
            )

    sitemap_path = ROOT / "sitemap.xml"
    if not sitemap_path.exists():
        errors.append("sitemap.xml: missing stable-page discovery inventory")
        return errors

    try:
        sitemap_root = ElementTree.parse(sitemap_path).getroot()
    except ElementTree.ParseError as exc:
        errors.append(f"sitemap.xml: invalid XML: {exc}")
        return errors

    expected_root_tag = f"{{{SITEMAP_NAMESPACE}}}urlset"
    if sitemap_root.tag != expected_root_tag:
        errors.append("sitemap.xml: urlset namespace differs from the sitemap protocol")
        return errors

    sitemap_urls: list[str] = []
    url_tag = f"{{{SITEMAP_NAMESPACE}}}url"
    loc_tag = f"{{{SITEMAP_NAMESPACE}}}loc"
    for entry in list(sitemap_root):
        if entry.tag != url_tag:
            errors.append("sitemap.xml: urlset contains an unsupported child element")
            continue
        children = list(entry)
        if len(children) != 1 or children[0].tag != loc_tag:
            errors.append("sitemap.xml: every URL entry must contain exactly one loc element")
            continue
        location = (children[0].text or "").strip()
        if not location:
            errors.append("sitemap.xml: empty loc element")
            continue
        sitemap_urls.append(location)

    if sitemap_urls != EXPECTED_SITEMAP_URLS:
        errors.append(
            "sitemap.xml: stable-page URL inventory differs from the approved page order"
        )
    if len(sitemap_urls) != len(set(sitemap_urls)):
        errors.append("sitemap.xml: duplicate URL found")

    for location in sitemap_urls:
        relative_path = urlsplit(location).path.lstrip("/") or "index.html"
        if not (ROOT / relative_path).is_file():
            errors.append(f"sitemap.xml: URL has no matching site file: {location}")

    return errors


def audit_cashier_shortcut() -> list[str]:
    """The unlisted shortcut is a fixed redirect, not another public page shell."""
    errors: list[str] = []
    path = ROOT / "cashier.html"
    if not path.is_file():
        return ["cashier.html: unlisted cashier shortcut is missing"]
    destination = "https://cashier.tlpt.org/"

    class ShortcutParser(HTMLParser):
        def __init__(self):
            super().__init__()
            self.metas = []
            self.links = []
            self.tags = []

        def handle_starttag(self, tag, attrs):
            self.tags.append(tag)
            values = dict(attrs)
            if tag == "meta":
                self.metas.append(values)
            if tag == "a":
                self.links.append(values.get("href"))

    parser = ShortcutParser()
    parser.feed(path.read_text(encoding="utf-8"))
    refreshes = [m.get("content") for m in parser.metas if m.get("http-equiv", "").lower() == "refresh"]
    robots = [m.get("content") for m in parser.metas if m.get("name") == "robots"]
    if refreshes != ["0; url=" + destination] or parser.links != [destination]:
        errors.append("cashier.html: redirect and fallback must open the date-independent private Cash Register")
    if robots != ["noindex, nofollow, noarchive"]:
        errors.append("cashier.html: unlisted shortcut must discourage search discovery")
    if set(parser.tags) & {"script", "form", "iframe", "nav", "link"}:
        errors.append("cashier.html: shortcut must not add scripts, forms, frames, navigation, or asset dependencies")
    if "cashier.html" in (ROOT / "sitemap.xml").read_text(encoding="utf-8"):
        errors.append("cashier.html: unlisted shortcut must stay out of the sitemap")
    for page in ROOT.glob("*.html"):
        if page.name != "cashier.html" and re.search(r'href=[\"\'][^\"\']*cashier\.html', page.read_text(encoding="utf-8")):
            errors.append(f"{page.name}: unlisted cashier shortcut must not appear in public links")
    return errors


def audit_mtt_player_guide() -> list[str]:
    """Keep the approved PDF intact and accessible through an inline viewer."""
    errors = []
    href = "downloads/tlpt-mtt-know-before-you-go.pdf?v=20261018-3"
    pdf = ROOT / href.split("?")[0]
    # October 18 owner-approved evergreen guide and copy cleanup from the guide chat.
    approved_sha = "f0d31202eaef7dd7242b0cbe86f70cf2efa5e41f604b284a3b24bfe7fb113cc9"
    if not pdf.is_file() or hashlib.sha256(pdf.read_bytes()).hexdigest() != approved_sha:
        errors.append("MTT guide must match the approved two-page PDF; review any replacement explicitly")
    for page in ("rules.html", "structures.html"):
        source = (ROOT / page).read_text(encoding="utf-8")
        links = re.findall(r'<button\b([^>]*)>MTT Know Before You Go</button>', source)
        if len(links) != 1:
            errors.append(f"{page}: expected one clearly named inline MTT guide button")
            continue
        attributes = links[0]
        if 'class="btn btn-format mtt-guide-button"' not in attributes:
            errors.append(f"{page}: MTT guide must share the format-button typography and sizing")
        if ('data-mtt-guide-toggle' not in attributes or 'aria-expanded="false"' not in attributes
                or 'aria-controls="mtt-guide-panel"' not in attributes):
            errors.append(f"{page}: MTT guide must control its initially collapsed inline panel")
        if page == "structures.html" and not re.search(
                r'id="format-btn-two-table"[^>]*>[^<]+</button>\s*<button\b[^>]*class="btn btn-format mtt-guide-button"', source):
            errors.append("structures.html: MTT guide must immediately follow the deep-stack selector")
        if not re.search(
                rf'<a\b[^>]*href="{re.escape(href)}"[^>]*\bdownload>Download PDF</a>', source):
            errors.append(f"{page}: MTT guide needs an explicit download link")
        for token in ('id="mtt-guide-panel"', 'data-mtt-guide-print', 'data-mtt-guide-status',
                      f'src="{asset_reference("mtt-guide.js")}"', asset_reference('rules.css'),
                      'data-src="downloads/mtt-guide-viewer.html?v=20261018-2"', 'title="MTT Know Before You Go — two-page PDF guide"'):
            if token not in source:
                errors.append(f"{page}: inline MTT viewer is missing {token}")
        if not (source.index('data-mtt-guide-toggle') < source.index('data-mtt-guide-print') < source.index('<iframe class="mtt-guide-frame"')):
            errors.append(f"{page}: PDF controls must appear above the embedded guide, below the viewing button")
        if re.search(r'<a\b[^>]*tlpt-mtt-know-before-you-go[^>]*target="_blank"', source):
            errors.append(f"{page}: MTT guide must not open a separate tab")
    viewer = (ROOT / "downloads/mtt-guide-viewer.html").read_text(encoding="utf-8")
    if f'url: "{href.removeprefix("downloads/")}"' not in viewer:
        errors.append("MTT inline viewer must load the same current PDF version as the download links")
    workflow = (ROOT / ".github/workflows/site-quality.yml").read_text(encoding="utf-8")
    pipeline = (ROOT / ".github/workflows/tlpt-update.yml").read_text(encoding="utf-8")
    if workflow.count('"downloads/**"') != 1 or pipeline.count('"downloads/**"') != 1:
        errors.append("PDF changes must trigger PR quality checks and the main rebuild/quality pipeline")
    return errors


def check_display_transcript(row: dict, errors: list[str]) -> None:
    """Flag known recording spellings for review. Never modify source audio or text."""
    text = row["transcript"]
    reading_copy = row.get("title", "") + " " + text
    spoken = re.search(
        r"\b(?:Boston Mike|Providence Mike|AI Dave|two thousand seven|fifty-two cards|"
        r"zero percent|ten thousand games|a hundred thousand|eight hours|thirty seconds|"
        r"ten seconds|twenty years)\b", reading_copy, re.IGNORECASE
    )
    if spoken:
        errors.append(f"{row['id']}: review display wording {spoken.group()!r} per the transcript runbook")
    if not re.fullmatch(r'[^“”]*(?:“[^“”]+”[^“”]*)*', text):
        errors.append(f"{row['id']}: unmatched dialogue quotes in public transcript")


def main() -> int:
    errors: list[str] = []
    errors.extend(audit_mtt_player_guide())
    errors.extend(audit_cashier_shortcut())
    errors.extend(audit_rsvp_table_switch())
    errors.extend(audit_site_quality_workflow())
    errors.extend(audit_workflow_runtimes())
    errors.extend(audit_search_discovery())
    errors.extend(audit_post_freeze_title_watermark())
    errors.extend(audit_phase_3h8_maintenance_baseline())
    errors.extend(audit_phase_3h7_data_build_runner())
    errors.extend(audit_phase_3h5_single_source_audit())
    errors.extend(audit_phase_3h6_single_source_quality_runner())
    errors.extend(audit_phase_3h4_cache_rotation_automation())
    errors.extend(audit_phase_3h2_validation_parity())
    errors.extend(audit_phase_3g4_rsvp_control_spacing())
    errors.extend(audit_phase_3h3_home_dot_centering())
    # Lily owns its microsite; audit_cashier_shortcut validates the redirect.
    pages = sorted(page for page in ROOT.glob("*.html") if page.name not in {"lily.html", "cashier.html"})
    page_names = {page.name for page in pages}

    missing_pages = sorted(EXPECTED_PAGES - page_names)
    unexpected_pages = sorted(page_names - EXPECTED_PAGES)
    if missing_pages:
        errors.append(f"site: missing expected pages: {', '.join(missing_pages)}")
    if unexpected_pages:
        errors.append(f"site: unexpected root pages: {', '.join(unexpected_pages)}")

    navigation_by_page: dict[str, list[str]] = {}
    global_asset_references_by_path: dict[str, dict[str, list[str]]] = {
        asset_path: {} for asset_path in GLOBAL_SHARED_ASSETS
    }
    app_script_references_by_page: dict[str, list[str]] = {}
    for page in pages:
        parser = PageAuditParser(page)
        page_text = page.read_text(encoding="utf-8")
        parser.feed(page_text)
        parser.close()

        expected_shell_revision = EXPECTED_SHELL_REVISION_MARKERS.get(page.name)
        if expected_shell_revision:
            marker = (
                f'<meta name="tlpt-shell-revision" '
                f'content="{expected_shell_revision}" />'
            )
            if marker not in page_text:
                parser.errors.append(
                    "page shell revision marker is missing or stale"
                )

        for tag in ("html", "head", "body"):
            if parser.start_counts[tag] != 1 or parser.end_counts[tag] != 1:
                parser.errors.append(
                    f"expected one <{tag}> and one </{tag}>; found "
                    f"{parser.start_counts[tag]} and {parser.end_counts[tag]}"
                )
        if parser.heading_counts["h1"] != 1:
            parser.errors.append(
                "document must contain exactly one primary h1 heading"
            )
        if parser.html_lang.lower() != "en":
            parser.errors.append('root <html> must use lang="en"')
        if parser.charsets != ["UTF-8"]:
            parser.errors.append('document must contain exactly one charset="UTF-8" meta tag')
        if parser.viewports != [EXPECTED_VIEWPORT]:
            parser.errors.append(
                "document must contain exactly one canonical viewport meta tag"
            )
        expected_shared_stylesheet = (
            EXPECTED_ISOLATED_MARCHAND_SHARED_STYLESHEET
            if page.name == "marchand.html"
            else f"/{EXPECTED_SHARED_STYLESHEET}"
            if page.name == "404.html"
            else EXPECTED_SHARED_STYLESHEET
        )
        if expected_shared_stylesheet not in parser.stylesheet_references:
            parser.errors.append(
                "shared visible-focus stylesheet cache version is stale"
            )

        if page.name == "404.html":
            for record in parser.element_records:
                attrs = record["attrs"]
                assert isinstance(attrs, dict)
                for attribute in ("href", "src"):
                    reference = attrs.get(attribute, "")
                    reference_path = urlsplit(reference).path
                    if (
                        reference_path
                        and is_local_reference(reference)
                        and not reference_path.startswith("/")
                    ):
                        parser.errors.append(
                            "404 recovery references must be root-absolute: "
                            + reference
                        )

        page_title = " ".join(" ".join(parser.title_text).split())
        if page_title != EXPECTED_PAGE_TITLES.get(page.name, ""):
            parser.errors.append("document title differs from the page-head contract")

        expected_site_page_title = UNIFIED_TITLE_PAGES.get(page.name)
        rendered_site_page_title = " ".join(
            " ".join(parser.site_page_title_text).split()
        )
        if expected_site_page_title:
            expected_site_page_title_tag = "h1"
            if parser.site_page_title_count != 1:
                parser.errors.append(
                    "expected exactly one shared site-page-title heading"
                )
            elif parser.site_page_title_tag != expected_site_page_title_tag:
                parser.errors.append(
                    "shared site-page-title uses the wrong heading level for its page shell"
                )
            elif rendered_site_page_title != expected_site_page_title:
                parser.errors.append(
                    "shared site-page-title text differs from the page contract"
                )
        elif parser.site_page_title_count:
            parser.errors.append(
                "site-page-title is reserved for the current Phase 3A rollout"
            )

        if page.name in TROPHY_INSPIRED_HERO_PAGES:
            for required_class in (
                "site-page-hero",
                "site-page-hero-copy",
                "site-page-hero-kicker",
                "site-page-hero-title",
                "site-page-hero-chip",
            ):
                if parser.class_counts[required_class] != 1:
                    parser.errors.append(
                        f"expected exactly one .{required_class} in the Phase 3A page hero"
                    )

        expected_description = EXPECTED_META_DESCRIPTIONS.get(page.name, "")
        if parser.descriptions != [expected_description]:
            parser.errors.append("meta description differs from the page-head contract")

        if page.name == "404.html":
            expected_robots_metadata = ["noindex"]
        elif page.name in {"marchand.html", "register.html"}:
            expected_robots_metadata = ["noindex,nofollow,noarchive"]
        else:
            expected_robots_metadata = []
        if parser.meta_names.get("robots", []) != expected_robots_metadata:
            parser.errors.append("robots metadata differs from the page-head contract")

        expected_canonical = EXPECTED_CANONICAL_URLS.get(page.name)
        if expected_canonical:
            if parser.canonical_links != [expected_canonical]:
                parser.errors.append(
                    "self-referential canonical URL differs from the page-head contract"
                )
        elif parser.canonical_links:
            parser.errors.append(
                "page must not publish a static canonical URL"
            )

        expected_social_image = EXPECTED_SOCIAL_IMAGES.get(page.name, "")
        expected_image_alt = EXPECTED_SOCIAL_IMAGE_ALT.get(page.name, "")
        expected_social_title = (
            "Brad Marchand Puck Vault"
            if page.name == "marchand.html"
            else EXPECTED_PAGE_TITLES.get(page.name, "")
        )
        expected_social_site_name = (
            "Marchand Puck Vault"
            if page.name == "marchand.html"
            else "TLPT Poker League"
        )
        expected_og_metadata = {} if page.name in {"404.html", "register.html"} else {
            "og:type": "profile" if page.name == "player.html" else "website",
            "og:site_name": expected_social_site_name,
            "og:title": expected_social_title,
            "og:description": expected_description,
            "og:image": expected_social_image,
            "og:image:alt": expected_image_alt,
        }
        if page.name == "marchand.html":
            expected_og_metadata.update({
                "og:image:type": "image/jpeg",
                "og:image:width": "1200",
                "og:image:height": "630",
            })
        if expected_canonical:
            expected_og_metadata["og:url"] = expected_canonical
        for key, value in expected_og_metadata.items():
            if parser.meta_properties.get(key, []) != [value]:
                parser.errors.append(f"{key} differs from the social-metadata contract")
        unexpected_og_properties = sorted(
            set(parser.meta_properties) - set(expected_og_metadata)
        )
        if unexpected_og_properties:
            parser.errors.append(
                "unexpected Open Graph metadata: "
                + ", ".join(unexpected_og_properties)
            )

        expected_twitter_metadata = {} if page.name in {"404.html", "register.html"} else {
            "twitter:card": (
                "summary_large_image" if page.name in {"marchand.html", "rebuy-hard.html", "through-history.html"} else "summary"
            ),
            "twitter:title": expected_social_title,
            "twitter:description": expected_description,
            "twitter:image": expected_social_image,
            "twitter:image:alt": expected_image_alt,
        }
        for key, value in expected_twitter_metadata.items():
            if parser.meta_names.get(key, []) != [value]:
                parser.errors.append(f"{key} differs from the social-metadata contract")

        unexpected_twitter_metadata = sorted(
            key
            for key in parser.meta_names
            if key.startswith("twitter:") and key not in expected_twitter_metadata
        )
        if unexpected_twitter_metadata:
            parser.errors.append(
                "unexpected Twitter metadata: "
                + ", ".join(unexpected_twitter_metadata)
            )

        if expected_social_image:
            social_image_path = urlsplit(expected_social_image).path.lstrip("/")
            if not social_image_path or not (ROOT / social_image_path).is_file():
                parser.errors.append("social preview image does not resolve to a local asset")

        parsed_structured_data: list[object] = []
        for block in parser.structured_data_blocks:
            try:
                parsed_structured_data.append(json.loads("".join(block)))
            except json.JSONDecodeError as exc:
                parser.errors.append(f"invalid JSON-LD structured data: {exc}")
        expected_json_ld = expected_structured_data(page.name)
        if expected_json_ld is None:
            if parsed_structured_data:
                parser.errors.append(
                    "page must not publish static structured data"
                )
        elif parsed_structured_data != [expected_json_ld]:
            parser.errors.append(
                "JSON-LD structured data differs from the page-head contract"
            )

        expected_icon_links = (
            [
                (rel, f"/{href}", icon_type, sizes)
                for rel, href, icon_type, sizes in EXPECTED_ICON_LINKS
            ]
            if page.name == "404.html"
            else EXPECTED_ICON_LINKS
        )
        if parser.icon_links != expected_icon_links:
            parser.errors.append("favicon links differ from the shared page-head contract")

        if page.name == "form-lab.html":
            if EXPECTED_FORM_LAB_STYLESHEET not in parser.stylesheet_references:
                parser.errors.append(
                    "Form Lab accessibility stylesheet cache version is stale"
                )
            if EXPECTED_FORM_LAB_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Form Lab portrait-delivery script cache version is stale"
                )
            form_lab_charts = [
                record
                for record in parser.element_records
                if record["tag"] == "svg"
                and record["attrs"].get("id") == "fl-chart"
            ]
            if len(form_lab_charts) != 1:
                parser.errors.append("Form Lab must contain exactly one #fl-chart")
            else:
                chart_attrs = form_lab_charts[0]["attrs"]
                if chart_attrs.get("role", "").lower() != "group":
                    parser.errors.append(
                        "Form Lab chart must expose its interactive points as a group"
                    )
                if chart_attrs.get("aria-labelledby") != (
                    "fl-chart-title fl-chart-subtitle"
                ):
                    parser.errors.append(
                        "Form Lab chart must use the visible title and subtitle as its name"
                    )

        if page.name == "streaks.html":
            if EXPECTED_STREAKS_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Streak Tracker portrait-delivery script cache version is stale"
                )

        if page.name == "news.html":
            if EXPECTED_NEWS_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "News portrait-delivery script cache version is stale"
                )

        if page.name == "trophy-room.html":
            if EXPECTED_TROPHY_ROOM_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Trophy Room portrait-delivery script cache version is stale"
                )

        if page.name == "player.html":
            if EXPECTED_PLAYER_STYLESHEET not in parser.stylesheet_references:
                parser.errors.append(
                    "Player Profile accessibility stylesheet cache version is stale"
                )
            if EXPECTED_PLAYER_KNOCKOUTS_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Player Profile knockout portrait script cache version is stale"
                )

        if page.name == "knockouts.html":
            if EXPECTED_KNOCKOUTS_STYLESHEET not in parser.stylesheet_references:
                parser.errors.append(
                    "Knockout Central view-switch stylesheet cache version is stale"
                )
            if EXPECTED_KNOCKOUTS_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Knockout Central portrait script cache version is stale"
                )

            knockout_view_buttons = [
                record["attrs"] for record in parser.button_records
                if record["attrs"].get("data-knockouts-view")
            ]
            if [attrs.get("data-knockouts-view") for attrs in knockout_view_buttons] != [
                "knockouts", "bounties"
            ]:
                parser.errors.append("Knockout Central view switch must retain both ordered views")
            elif [attrs.get("aria-pressed") for attrs in knockout_view_buttons] != ["true", "false"]:
                parser.errors.append("Knockout Central view switch must default to Knockouts")

            knockout_view_icons = [
                record for record in parser.element_records
                if record["tag"] == "span"
                and "knockouts-view-icon" in record["attrs"].get("class", "").split()
            ]
            if len(knockout_view_icons) != 2 or any(
                "aria-hidden" not in record["attrs"] for record in knockout_view_icons
            ):
                parser.errors.append("Knockout Central views must retain two decorative icon pockets")
            if "Bounty Hunters" not in page_text or "Bounty Hunts" in page_text:
                parser.errors.append("Knockout Central bounty view label must remain Bounty Hunters")

        if page.name == "media.html":
            film_embeds = [
                record
                for record in parser.element_records
                if record["tag"] == "iframe"
                and record["attrs"].get("src", "").startswith(
                    "https://www.youtube.com/embed/"
                )
            ]
            if len(film_embeds) != 70:
                parser.errors.append(
                    "Film Room must contain the 70 approved YouTube embeds"
                )
            elif any(
                record["attrs"].get("loading", "").lower() != "lazy"
                for record in film_embeds
            ):
                parser.errors.append(
                    "Every Film Room YouTube embed must use native lazy loading"
                )
            film_thumbnails = [
                record
                for record in parser.element_records
                if record["tag"] == "img"
                and record["attrs"].get("src")
                == "images/site/TheNitroStrikesBack.png"
            ]
            if len(film_thumbnails) != 1:
                parser.errors.append(
                    "Film Room must contain the approved Nitro thumbnail"
                )
            else:
                thumbnail_attrs = film_thumbnails[0]["attrs"]
                if thumbnail_attrs.get("loading", "").lower() != "lazy":
                    parser.errors.append(
                        "Film Room Nitro thumbnail must use native lazy loading"
                    )
                if thumbnail_attrs.get("decoding", "").lower() != "async":
                    parser.errors.append(
                        "Film Room Nitro thumbnail must decode asynchronously"
                    )
                if thumbnail_attrs.get("fetchpriority", "").lower() != "auto":
                    parser.errors.append(
                        "Film Room Nitro thumbnail must retain automatic fetch priority"
                    )
                if (
                    thumbnail_attrs.get("width") != "1536"
                    or thumbnail_attrs.get("height") != "1024"
                ):
                    parser.errors.append(
                        "Film Room Nitro thumbnail must publish its source aspect ratio"
                    )

        if page.name == "gallery.html":
            if EXPECTED_GALLERY_STYLESHEET not in parser.stylesheet_references:
                parser.errors.append(
                    "Gallery lightbox focus stylesheet cache version is stale"
                )
            if EXPECTED_GALLERY_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Gallery poster-delivery script cache version is stale"
                )
            lightbox_images = [
                record
                for record in parser.element_records
                if record["tag"] == "img"
                and record["attrs"].get("id") == "gallery-lightbox-image"
            ]
            if len(lightbox_images) != 1:
                parser.errors.append("Gallery lightbox image is missing")
            else:
                lightbox_image_attrs = lightbox_images[0]["attrs"]
                if lightbox_image_attrs.get("decoding", "").lower() != "async":
                    parser.errors.append(
                        "Gallery lightbox image must decode asynchronously"
                    )
                if (
                    lightbox_image_attrs.get("width") != "1024"
                    or lightbox_image_attrs.get("height") != "1536"
                ):
                    parser.errors.append(
                        "Gallery lightbox image must publish its poster aspect ratio"
                    )
            lightbox = parser.gallery_lightbox_attrs
            if not lightbox:
                parser.errors.append("Gallery lightbox modal wrapper is missing")
            else:
                if lightbox.get("role", "").lower() != "dialog":
                    parser.errors.append("Gallery lightbox wrapper must own dialog role")
                if lightbox.get("aria-modal", "").lower() != "true":
                    parser.errors.append("Gallery lightbox wrapper must be aria-modal")
                if lightbox.get("aria-labelledby") != "gallery-lightbox-title":
                    parser.errors.append("Gallery lightbox has the wrong accessible title")
                if lightbox.get("aria-describedby") != "gallery-lightbox-date":
                    parser.errors.append("Gallery lightbox has the wrong description")
                if "hidden" not in lightbox:
                    parser.errors.append("Gallery lightbox must be hidden by default")
            if len(parser.gallery_lightbox_dialog_attrs) != 1:
                parser.errors.append("Gallery lightbox must contain one visual dialog shell")
            elif "role" in parser.gallery_lightbox_dialog_attrs[0]:
                parser.errors.append(
                    "Gallery visual dialog shell must not exclude sibling controls from the modal"
                )
            backdrop = parser.gallery_lightbox_backdrop_attrs
            if not backdrop or backdrop.get("aria-hidden", "").lower() != "true":
                parser.errors.append("Gallery lightbox backdrop must be decorative")

        if page.name == "voice-of-god.html":
            if EXPECTED_VOICE_OF_GOD_STYLESHEET not in parser.stylesheet_references:
                parser.errors.append("Voice of God stylesheet cache version is stale")
            if EXPECTED_VOICE_OF_GOD_SCRIPT not in parser.script_references:
                parser.errors.append("Voice of God archive script cache version is stale")

            required_ids = {
                "vog-collections",
                "vog-audio",
                "vog-current-victims",
                "vog-current-transcript",
                "vog-search",
                "vog-player-filter",
                "vog-category-filter",
                "vog-sort",
                "vog-clip-grid",
                "vog-load-more",
                "vog-status",
            }
            missing_ids = sorted(required_ids - set(parser.ids))
            if missing_ids:
                parser.errors.append(
                    "Voice of God is missing required controls: "
                    + ", ".join(missing_ids)
                )

            # Keep the original numbered catalog independent of the event mixes.
            try:
                intro_data = (ROOT / "data/voice-of-god-intros.json").read_bytes()
                version = hashlib.sha256(intro_data).hexdigest()[:16]
                if f"data/voice-of-god-intros.json?v={version}" not in (ROOT / "voice-of-god.js").read_text():
                    parser.errors.append("Voice of God intro catalog version is stale")
                intros = json.loads(intro_data)
                fields = {"id", "title", "speaker", "transcript", "file", "duration",
                          "audioVersion", "canonicalPlayersMentioned"}
                expected = [f"TLPT-INTRO-SHARED-{n:04d}" for n in range(5, 55)]
                if [row["id"] for row in intros] != expected:
                    parser.errors.append("Expected all 50 ordered event intros")
                paths = {f"audio/countdown-intro/{key}.mp3" for key in expected}
                if set((ROOT / "audio/countdown-intro").iterdir()) != {ROOT / path for path in paths}:
                    parser.errors.append("Unexpected event intro file inventory")
                hashes = set()
                for row in intros:
                    if (set(row) != fields or row["file"] not in paths
                            or Path(row["file"]).stem != row["id"] or not row["transcript"].strip()
                            or not row["title"].strip() or row["speaker"] not in {"Norm", "Lon"}
                            or not row["duration"] > 0):
                        parser.errors.append("Invalid public event intro metadata")
                        continue
                    check_display_transcript(row, parser.errors)
                    digest = hashlib.sha256((ROOT / row["file"]).read_bytes()).hexdigest()
                    if row["audioVersion"] != digest[:16] or digest in hashes:
                        parser.errors.append(f"Duplicate or stale event intro {row['id']}")
                    hashes.add(digest)
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
                parser.errors.append(f"Voice of God intro validation failed: {exc}")

            archive_path = ROOT / "data" / "voice-of-god.json"
            if not archive_path.is_file():
                parser.errors.append("Voice of God archive data is missing")
            else:
                try:
                    archive = json.loads(archive_path.read_text(encoding="utf-8"))
                except json.JSONDecodeError as exc:
                    parser.errors.append(f"Voice of God archive JSON is invalid: {exc}")
                else:
                    clips = archive.get("clips", [])
                    clip_ids = [clip.get("id") for clip in clips]
                    if archive.get("activeClipCount") != 1000 or len(clips) != 1000:
                        parser.errors.append("Voice of God must preserve exactly 1000 original clips")
                    if archive.get("ignoredClipIds") != []:
                        parser.errors.append("Voice of God must not have reserved clip IDs")
                    if len(clip_ids) != len(set(clip_ids)):
                        parser.errors.append("Voice of God clip IDs must be unique")
                    expected_clip_ids = [f"{number:03d}" for number in range(1, 1001)]
                    if clip_ids != expected_clip_ids:
                        parser.errors.append(
                            "Voice of God clip IDs must cover the complete 001-1000 sequence"
                        )
                    required_fields = {
                        "id",
                        "file",
                        "transcript",
                        "canonicalPlayersMentioned",
                        "category",
                        "keywords",
                        "duration",
                    }
                    for clip in clips:
                        if not required_fields.issubset(clip):
                            parser.errors.append(
                                f"Voice of God clip {clip.get('id', '?')} is incomplete"
                            )
                            continue
                        # Preserve verbatim history for the first 1,000 numbered recordings.
                        if not re.fullmatch(r"(?:[0-9]{3}|1000)", str(clip["id"])):
                            check_display_transcript(clip, parser.errors)
                        audio_path = ROOT / str(clip["file"])
                        if not audio_path.is_file():
                            parser.errors.append(
                                f"Voice of God audio is missing: {clip['file']}"
                            )
                    transcripts = "\n".join(
                        str(clip.get("transcript", "")) for clip in clips
                    )
                    noncanonical_deckmate = any(
                        match.group(0) != "DeckMate"
                        for match in re.finditer(r"\bdeckmate\b", transcripts, re.IGNORECASE)
                    )
                    if noncanonical_deckmate or re.search(
                        r"\bSquadouche\b|\bwham boozle\b|\bMatt\b|\bBoston Mike\b|\bLaser\b",
                        transcripts,
                        re.IGNORECASE,
                    ):
                        parser.errors.append(
                            "Voice of God archive contains a noncanonical spelling"
                        )
                    clips_by_id = {
                        str(clip.get("id", "")): clip for clip in clips
                    }
                    for lazar_clip_id in ("148", "522"):
                        lazar_clip = clips_by_id.get(lazar_clip_id, {})
                        if (
                            "Lazar" not in str(lazar_clip.get("transcript", ""))
                            or "Lazar" not in lazar_clip.get("aliasesDetected", [])
                        ):
                            parser.errors.append(
                                f"Voice of God clip {lazar_clip_id} must use canonical Lazar"
                            )
                    wit_sec_clip = clips_by_id.get("176", {})
                    if (
                        "wit-sec protection"
                        not in str(wit_sec_clip.get("transcript", "")).casefold()
                        or "wit-sec" not in wit_sec_clip.get("keywords", [])
                    ):
                        parser.errors.append(
                            "Voice of God clip 176 must use canonical wit-sec"
                        )
                    clip_243 = clips_by_id.get("243", {})
                    expected_clip_243 = (
                        "Vish whispers, ‘Vamos,’ softly, and Tony wonders if that "
                        "means ‘all in.’ No, Tony. It means ‘stop tanking.’ Signed, "
                        "the rest of the table."
                    )
                    if (
                        str(clip_243.get("transcript", "")) != expected_clip_243
                        or "vamos" not in clip_243.get("keywords", [])
                    ):
                        parser.errors.append(
                            "Voice of God clip 243 must retain its approved transcript"
                        )
                    clip_263 = clips_by_id.get("263", {})
                    expected_clip_263 = (
                        "Hiro caught bluffing again, and calmly admits it, which is "
                        "more honesty than the table deserves."
                    )
                    if (
                        str(clip_263.get("transcript", "")) != expected_clip_263
                        or clip_263.get("canonicalPlayersMentioned") != ["hiro"]
                        or clip_263.get("aliasesDetected") != ["Hiro"]
                    ):
                        parser.errors.append(
                            "Voice of God clip 263 must retain its approved Hiro transcript and tag"
                        )
                    clip_429 = clips_by_id.get("429", {})
                    expected_clip_429 = (
                        "Red approaches every tournament like this is finally the one "
                        "where the deck apologizes."
                    )
                    if str(clip_429.get("transcript", "")) != expected_clip_429:
                        parser.errors.append(
                            "Voice of God clip 429 must retain its approved transcript"
                        )
                    clip_503 = clips_by_id.get("503", {})
                    expected_clip_503 = (
                        "BostnMike studied musical theater, and his poker range remains "
                        "mostly: The Sound of Mucking."
                    )
                    if str(clip_503.get("transcript", "")) != expected_clip_503:
                        parser.errors.append(
                            "Voice of God clip 503 must retain its approved transcript"
                        )
                    clip_526 = clips_by_id.get("526", {})
                    expected_clip_526 = (
                        "Ahmed says, ‘Yeah, man,’ a lot, usually immediately before "
                        "or after something requiring more serious analysis."
                    )
                    if str(clip_526.get("transcript", "")) != expected_clip_526:
                        parser.errors.append(
                            "Voice of God clip 526 must retain its approved transcript"
                        )
                    clip_587 = clips_by_id.get("587", {})
                    expected_clip_587 = (
                        "And that, Lon, is the beauty of the TLPT. Engineers ignore "
                        "math. Comedians tempt fate. NASA embraces superstition. And "
                        "somehow Tony is still thinking."
                    )
                    if (
                        str(clip_587.get("transcript", "")) != expected_clip_587
                        or clip_587.get("canonicalPlayersMentioned") != ["li-fo"]
                        or clip_587.get("aliasesDetected") != ["Li-Fo"]
                    ):
                        parser.errors.append(
                            "Voice of God clip 587 must retain its approved transcript and tags"
                        )
                    clip_669 = clips_by_id.get("669", {})
                    expected_clip_669 = (
                        "ProvidenceMike's greatest poker talent may be surviving "
                        "decisions that sounded questionable when he made them and "
                        "worse when he explains them."
                    )
                    if str(clip_669.get("transcript", "")) != expected_clip_669:
                        parser.errors.append(
                            "Voice of God clip 669 must retain its approved transcript"
                        )
                    clip_712 = clips_by_id.get("712", {})
                    expected_clip_712 = (
                        "ProvidenceMike's greatest statistical achievement may be "
                        "proving that ‘I definitely should not be in this hand’ is "
                        "not legally binding."
                    )
                    if (
                        str(clip_712.get("transcript", "")) != expected_clip_712
                        or clip_712.get("canonicalPlayersMentioned")
                        != ["providencemike"]
                    ):
                        parser.errors.append(
                            "Voice of God clip 712 must remain the approved Providence Mike transcript"
                        )
                    noncanonical_providence_mike = [
                        str(clip.get("id", "?"))
                        for clip in clips
                        if re.search(
                            r"\bProvidence\s+Mike\b",
                            str(clip.get("transcript", "")),
                            flags=re.IGNORECASE,
                        )
                    ]
                    if noncanonical_providence_mike:
                        parser.errors.append(
                            "Voice of God transcripts must use ProvidenceMike: "
                            + ", ".join(noncanonical_providence_mike)
                        )
                    clip_713 = clips_by_id.get("713", {})
                    expected_clip_713 = (
                        "AI Dave has plenty of hits, but not as much profit as you'd "
                        "expect. He's basically running a successful business, with "
                        "NO accounting department."
                    )
                    if (
                        str(clip_713.get("transcript", "")) != expected_clip_713
                        or clip_713.get("canonicalPlayersMentioned") != ["ai-dave"]
                        or clip_713.get("aliasesDetected") != ["AI Dave"]
                    ):
                        parser.errors.append(
                            "Voice of God clip 713 must retain its approved AI Dave transcript and tag"
                        )
                    clip_738 = clips_by_id.get("738", {})
                    expected_clip_738 = (
                        "Ahmed has caused enough misery for Li-Fo, Hiro, and BostnMike "
                        "that his famous invitation of, ‘You should get in there, man,’ "
                        "now sounds like a threat."
                    )
                    if (
                        str(clip_738.get("transcript", "")) != expected_clip_738
                        or clip_738.get("canonicalPlayersMentioned")
                        != ["ahmed", "li-fo", "hiro", "bostnmike"]
                        or clip_738.get("aliasesDetected")
                        != ["Ahmed", "Li-Fo", "Hiro", "BostnMike"]
                    ):
                        parser.errors.append(
                            "Voice of God clip 738 must retain its approved transcript and tags"
                        )
                    clip_810 = clips_by_id.get("810", {})
                    expected_clip_810 = (
                        "Nat and BostnMike have a history that goes so far back that "
                        "the next doctor Nat calls should specialize in Mike removal."
                    )
                    if (
                        str(clip_810.get("transcript", "")) != expected_clip_810
                        or clip_810.get("canonicalPlayersMentioned")
                        != ["phattedcalf", "bostnmike"]
                        or clip_810.get("aliasesDetected")
                        != ["Nat", "BostnMike"]
                    ):
                        parser.errors.append(
                            "Voice of God clip 810 must retain its approved transcript and tags"
                        )
                    clip_818 = clips_by_id.get("818", {})
                    expected_clip_818 = (
                        "The Trophy Room celebrates excellence. The Streak Tracker "
                        "documents suffering. Finally, a website structured like my "
                        "romantic life."
                    )
                    if (
                        str(clip_818.get("transcript", "")) != expected_clip_818
                        or clip_818.get("canonicalPlayersMentioned") != []
                        or clip_818.get("category") != "league-wide"
                    ):
                        parser.errors.append(
                            "Voice of God clip 818 must retain its approved league-wide transcript"
                        )
                    def balanced_dialogue(line):
                        # Contractions, possessives and the elision ’em are not closing quotes.
                        line = re.sub(r"(?<=\w)’(?=\w)|(?<!\w)’(?=em\b)", "'", line)
                        for opening, closing in (("‘", "’"), ("“", "”")):
                            depth = 0
                            for char in line:
                                if char == opening:
                                    depth += 1
                                elif char == closing:
                                    depth -= 1
                                    if depth < 0:
                                        return False
                            if depth:
                                return False
                        return True

                    unbalanced_dialogue = [
                        str(clip.get("id", "?"))
                        for clip in clips
                        if not balanced_dialogue(str(clip.get("transcript", "")))
                    ]
                    if unbalanced_dialogue:
                        parser.errors.append(
                            "Voice of God clips have unbalanced dialogue punctuation: "
                            + ", ".join(unbalanced_dialogue)
                        )

                    catchphrases = (
                        "any two cards",
                        "one more card",
                        "skill game",
                        "priced in",
                        "I had a feeling",
                        "tight is right",
                        "can I see the river",
                        "last in, first out",
                        "Vamos",
                        "I shove",
                        "Don't do that",
                        "What's the worst that can happen",
                        "On my big blind",
                        "Come on, aces",
                        "You got me",
                    )
                    unquoted_catchphrases = []
                    for clip in clips:
                        transcript = str(clip.get("transcript", ""))
                        folded_transcript = transcript.casefold()
                        for catchphrase in catchphrases:
                            folded_catchphrase = catchphrase.casefold()
                            start = 0
                            while True:
                                start = folded_transcript.find(folded_catchphrase, start)
                                if start < 0:
                                    break
                                opening = transcript.rfind("‘", 0, start + 1)
                                closing = transcript.rfind("’", 0, start + 1)
                                if opening <= closing or "’" not in transcript[start:]:
                                    unquoted_catchphrases.append(
                                        f"{clip.get('id', '?')}:{catchphrase}"
                                    )
                                start += len(folded_catchphrase)
                    if unquoted_catchphrases:
                        parser.errors.append(
                            "Voice of God catchphrases must use nested quotation marks: "
                            + ", ".join(unquoted_catchphrases)
                        )
                    untagged_deckmate_clips = [
                        str(clip.get("id", "?"))
                        for clip in clips
                        if re.search(
                            r"\b(?:shuffler|dealer|deckmate)\b",
                            str(clip.get("transcript", "")),
                            re.IGNORECASE,
                        )
                        and "deckmate" not in clip.get("canonicalPlayersMentioned", [])
                    ]
                    if untagged_deckmate_clips:
                        parser.errors.append(
                            "Voice of God DeckMate clips are missing the DeckMate tag: "
                            + ", ".join(untagged_deckmate_clips)
                        )

        if page.name == "standings.html":
            standings_tables = [
                record
                for record in parser.element_records
                if record["tag"] == "table"
                and record["attrs"].get("id") == "standings-table"
            ]
            if len(standings_tables) != 1:
                parser.errors.append("expected exactly one #standings-table")
            else:
                table_attrs = standings_tables[0]["attrs"]
                assert isinstance(table_attrs, dict)
                if table_attrs.get("aria-label") != "TLPT standings sorted by the selected metric":
                    parser.errors.append("Standings table accessible name differs from the contract")

            standings_scroll_regions = [
                record
                for record in parser.element_records
                if record["tag"] == "div"
                and "table-wrap" in record["classes"]
            ]
            if len(standings_scroll_regions) != 1:
                parser.errors.append("expected exactly one Standings table scroll region")
            else:
                region_attrs = standings_scroll_regions[0]["attrs"]
                assert isinstance(region_attrs, dict)
                for attribute, value in (
                    ("role", "region"),
                    ("aria-label", "Scrollable TLPT standings"),
                    ("tabindex", "0"),
                ):
                    if region_attrs.get(attribute) != value:
                        parser.errors.append(
                            f"Standings table scroll region must use {attribute}={value}"
                        )

            standings_headers = [
                record
                for record in parser.element_records
                if record["tag"] == "th"
            ]
            if len(standings_headers) != 10:
                parser.errors.append("Standings table must expose ten column headers")
            elif any(
                record["attrs"].get("scope", "").lower() != "col"
                for record in standings_headers
            ):
                parser.errors.append("Every Standings header must use scope=col")
            sortable_headers = {
                record["attrs"].get("data-standings-column", ""):
                record["attrs"].get("aria-sort", "")
                for record in standings_headers
                if record["attrs"].get("data-standings-column")
            }
            expected_sortable_headers = {
                "totalWinnings", "profit", "timesPlaced", "bubbles",
                "hits", "buyIns", "rebuys", "entries",
            }
            if set(sortable_headers) != expected_sortable_headers:
                parser.errors.append("Standings sortable columns differ from the table contract")
            elif sortable_headers.get("totalWinnings") != "descending" or any(
                value for key, value in sortable_headers.items() if key != "totalWinnings"
            ):
                parser.errors.append("Standings initial aria-sort state differs from the default")

        if page.name in EXPECTED_APP_SCRIPT_PAGES:
            if EXPECTED_APP_SCRIPT_REFERENCE not in parser.script_references:
                parser.errors.append(
                    "shared selected-state app script cache version is stale"
                )
        if page.name == "player-movement.html":
            if EXPECTED_PLAYER_MOVEMENT_SCRIPT not in parser.script_references:
                parser.errors.append(
                    "Heater Meter selected-state script cache version is stale"
                )

        if page.name == "dashboard.html":
            metric_selects = [
                record for record in parser.element_records
                if record["tag"] == "select"
                and record["attrs"].get("id") == "dashboard-metric-select"
            ]
            if len(metric_selects) != 1:
                parser.errors.append("Dashboard must expose one contextual metric select")
            else:
                select_attrs = metric_selects[0]["attrs"]
                if select_attrs.get("aria-label") != "Performance metric":
                    parser.errors.append("Dashboard metric select must name its default category")
                if select_attrs.get("aria-controls") != EXPECTED_CONTROLLED_RESULTS[page.name]:
                    parser.errors.append("Dashboard metric select controls differ from the page contract")

            metric_icons = [
                record for record in parser.element_records
                if record["tag"] == "span"
                and record["attrs"].get("id") == "dashboard-metric-icon"
            ]
            if len(metric_icons) != 1 or "aria-hidden" not in metric_icons[0]["attrs"]:
                parser.errors.append("Dashboard metric selector must expose one decorative icon pocket")

            metric_options = [
                record["attrs"] for record in parser.element_records
                if record["tag"] == "option"
                and record["attrs"].get("value")
            ]
            if [attrs.get("value") for attrs in metric_options] != [
                "roi", "cashRate", "hitRate", "bubbleRate"
            ]:
                parser.errors.append("Dashboard initial Performance metric menu differs from the contract")
            elif [attrs.get("value") for attrs in metric_options if "selected" in attrs] != ["roi"]:
                parser.errors.append("Dashboard metric select must default to ROI")

            category_tabs = [
                record["attrs"] for record in parser.button_records
                if record["attrs"].get("data-dashboard-category")
            ]
            if [attrs.get("data-dashboard-category") for attrs in category_tabs] != [
                "performance", "bounties", "player-dna", "coffee"
            ]:
                parser.errors.append("Dashboard categories must end with Caffeination after Player DNA")
            elif any(attrs.get("aria-controls") != "dashboard-metric-panel" for attrs in category_tabs):
                parser.errors.append("Dashboard categories must control the contextual metric panel")
            elif [attrs.get("aria-selected") for attrs in category_tabs] != [
                "true", "false", "false", "false"
            ]:
                parser.errors.append("Dashboard categories must default to Performance")

            if any(
                record["attrs"].get("data-dashboard-sort")
                for record in parser.button_records
            ):
                parser.errors.append("Dashboard metric buttons must not return beside the selector")

        pressed_group = EXPECTED_PRESSED_BUTTON_GROUPS.get(page.name)
        if pressed_group:
            identifier, expected_values, default_value = pressed_group
            records: dict[str, dict[str, object]] = {}
            for record in parser.button_records:
                attrs = record["attrs"]
                assert isinstance(attrs, dict)
                value = attrs.get(identifier, "")
                if value in expected_values:
                    records[value] = record
            if set(records) != expected_values:
                parser.errors.append(
                    "selected-state button group differs from the page contract"
                )
            else:
                pressed_values: set[str] = set()
                active_values: set[str] = set()
                for value, record in records.items():
                    attrs = record["attrs"]
                    classes = record["classes"]
                    assert isinstance(attrs, dict)
                    assert isinstance(classes, set)
                    pressed = attrs.get("aria-pressed", "").lower()
                    if pressed not in {"true", "false"}:
                        parser.errors.append(
                            f"{value} must expose a boolean aria-pressed state"
                        )
                    if pressed == "true":
                        pressed_values.add(value)
                    if "active" in classes:
                        active_values.add(value)
                    expected_results = EXPECTED_CONTROLLED_RESULTS[page.name]
                    if attrs.get("aria-controls") != expected_results:
                        parser.errors.append(
                            f"{value} controlled results differ from the page contract"
                        )
                if pressed_values != {default_value}:
                    parser.errors.append(
                        "selected-state button group has the wrong initial pressed option"
                    )
                if active_values != pressed_values:
                    parser.errors.append(
                        "selected-state button group visual and semantic defaults differ"
                    )

        expected_control_group = EXPECTED_CONTROL_GROUPS.get(page.name)
        if expected_control_group:
            group_class, group_label = expected_control_group
            matching_groups = [
                record
                for record in parser.element_records
                if group_class in record["classes"]
            ]
            if len(matching_groups) != 1:
                parser.errors.append(
                    f"expected exactly one .{group_class} control group"
                )
            else:
                group_attrs = matching_groups[0]["attrs"]
                assert isinstance(group_attrs, dict)
                if group_attrs.get("role", "").lower() != "group":
                    parser.errors.append(
                        f".{group_class} must expose role=group"
                    )
                if group_attrs.get("aria-label") != group_label:
                    parser.errors.append(
                        f".{group_class} accessible name differs from the control-group contract"
                    )

        expected_switch = EXPECTED_SWITCH_INPUT_LABELS.get(page.name)
        if expected_switch:
            switch_id, switch_label, switch_controls = expected_switch
            matching_switches = [
                record
                for record in parser.element_records
                if record["tag"] == "input"
                and record["attrs"].get("id") == switch_id
            ]
            if len(matching_switches) != 1:
                parser.errors.append(
                    f"expected exactly one #{switch_id} switch input"
                )
            else:
                switch_attrs = matching_switches[0]["attrs"]
                assert isinstance(switch_attrs, dict)
                if switch_attrs.get("aria-label") != switch_label:
                    parser.errors.append(
                        f"#{switch_id} must expose its own accessible name"
                    )
                if switch_attrs.get("aria-controls") != switch_controls:
                    parser.errors.append(
                        f"#{switch_id} controlled results differ from the page contract"
                    )

        expected_status_id = EXPECTED_LIVE_STATUSES.get(page.name)
        if expected_status_id:
            matching_statuses = [
                record
                for record in parser.element_records
                if record["attrs"].get("id") == expected_status_id
            ]
            if len(matching_statuses) != 1:
                parser.errors.append(
                    f"expected exactly one #{expected_status_id} live status"
                )
            else:
                status_attrs = matching_statuses[0]["attrs"]
                assert isinstance(status_attrs, dict)
                for attribute, value in (
                    ("role", "status"),
                    ("aria-live", "polite"),
                    ("aria-atomic", "true"),
                ):
                    if status_attrs.get(attribute, "").lower() != value:
                        parser.errors.append(
                            f"#{expected_status_id} must use {attribute}={value}"
                        )

        if len(parser.skip_link_records) != 1:
            parser.errors.append("expected exactly one shared skip link")
        else:
            skip_link = parser.skip_link_records[0]
            skip_text_parts = skip_link["text"]
            assert isinstance(skip_text_parts, list)
            skip_text = " ".join(" ".join(skip_text_parts).split())
            if skip_link["href"] != EXPECTED_SKIP_LINK_HREF:
                parser.errors.append("skip link must target #main-content")
            if skip_text != EXPECTED_SKIP_LINK_TEXT:
                parser.errors.append("skip link text differs from the shared contract")
        if parser.main_content_count != 1:
            parser.errors.append("expected exactly one <main id=\"main-content\"> target")

        if parser.site_footer_count != 1:
            parser.errors.append(
                f"expected one site footer; found {parser.site_footer_count}"
            )
        if parser.site_footer_inner_count != 1:
            parser.errors.append(
                "site footer must contain exactly one .site-footer-inner wrapper"
            )

        footer_text = " ".join("".join(parser.site_footer_text).split())
        if footer_text != EXPECTED_FOOTER_TEXT:
            parser.errors.append("site footer text differs from the shared footer contract")

        # Marchand retains its independently owned shell.
        footer_links = parser.site_footer_links
        expected_count = 1 if page.name == "marchand.html" else 2
        if len(footer_links) != expected_count:
            parser.errors.append("site footer must retain its exact approved link inventory")
        td_links = [link for link in footer_links if link.get("href") == EXPECTED_FOOTER_URL]
        if len(td_links) != 1:
            parser.errors.append("site footer must contain exactly one Tournament Director link")
        else:
            footer_link = td_links[0]
            footer_rel = set(footer_link.get("rel", "").lower().split())
            if footer_link.get("target", "").lower() != "_blank":
                parser.errors.append("Tournament Director link must open in a new tab")
            if not {"noopener", "noreferrer"}.issubset(footer_rel):
                parser.errors.append('Tournament Director link must use rel="noopener noreferrer"')
        if page.name != "marchand.html":
            expected_href = "/ecosystem.html" if page.name == "404.html" else "ecosystem.html"
            if not footer_links or footer_links[0].get("href") != expected_href:
                parser.errors.append("BostnMike Production must link to the owned ecosystem route")
            elif footer_links[0].get("target"):
                parser.errors.append("Behind the Cards footer entry must stay in the same tab")
            if not re.search(r'<a href="' + re.escape(expected_href) + r'">BostnMike Production</a>\.\.\.', page_text):
                parser.errors.append("footer entry must use only BostnMike Production, with the ellipsis outside")

        duplicate_ids = sorted(item for item, count in Counter(parser.ids).items() if count > 1)
        if duplicate_ids:
            parser.errors.append(f"duplicate id values: {', '.join(duplicate_ids)}")

        for record in parser.element_records:
            attrs = record["attrs"]
            assert isinstance(attrs, dict)
            for controlled_id in attrs.get("aria-controls", "").split():
                if controlled_id not in parser.ids:
                    parser.errors.append(
                        f"aria-controls references missing id: {controlled_id}"
                    )

        if not parser.nav_links and page.name != "marchand.html":
            parser.errors.append("primary navigation was not found")
        elif parser.nav_links:
            navigation_by_page[page.name] = parser.nav_links

        nav_labels: list[str] = []
        nav_active_labels: list[str] = []
        nav_current_labels: list[str] = []
        for record in parser.nav_link_records:
            text_parts = record["text"]
            classes = record["classes"]
            assert isinstance(text_parts, list)
            assert isinstance(classes, set)
            label = " ".join(" ".join(text_parts).split())
            nav_labels.append(label)
            if "is-active" in classes:
                nav_active_labels.append(label)
            if record["aria_current"] == "page":
                nav_current_labels.append(label)

        if page.name != "marchand.html" and nav_labels != EXPECTED_NAV_LABELS:
            parser.errors.append(
                "primary navigation labels/order differ from the shared contract"
            )

        expected_active_labels = EXPECTED_NAV_ACTIVE_LABELS.get(page.name, [])
        if nav_active_labels != expected_active_labels:
            parser.errors.append(
                "active navigation labels must be: "
                + " → ".join(expected_active_labels)
            )

        expected_current_label = EXPECTED_NAV_CURRENT_LABEL.get(page.name, "")
        expected_current_labels = [expected_current_label] if expected_current_label else []
        if nav_current_labels != expected_current_labels:
            parser.errors.append(
                "aria-current navigation labels must be: "
                + " → ".join(expected_current_labels)
            )

        expected_style_prefix = ["style.css"]
        if page.name in {"rules.html", "structures.html"}:
            expected_style_prefix.append("rules.css")
        elif page.name == "register.html":
            expected_style_prefix.append("register.css")
        elif page.name == "media.html":
            expected_style_prefix.append("media.css")
        elif page.name == "marchand.html":
            expected_style_prefix.append("marchand.css")
        expected_style_prefix.append("site-tail.css")
        if page.name == "index.html":
            expected_style_prefix.append("home.css")
        elif page.name == "schedule.html":
            expected_style_prefix.append("schedule.css")
        elif page.name == "news.html":
            expected_style_prefix.append("news.css")
        elif page.name == "voice-of-god.html":
            expected_style_prefix.append("voice-of-god.css")
        elif page.name == "ecosystem.html":
            expected_style_prefix.append("ecosystem.css")
        if parser.stylesheets[: len(expected_style_prefix)] != expected_style_prefix:
            parser.errors.append(
                "stylesheet ownership/order must begin with: "
                + " → ".join(expected_style_prefix)
            )

        if parser.scripts.count(SHARED_SHELL_SCRIPT) != 1:
            parser.errors.append("site-shell.js must be loaded exactly once")
        elif parser.scripts[0] != SHARED_SHELL_SCRIPT:
            parser.errors.append("site-shell.js must load before page and feature scripts")

        for reference in parser.stylesheet_references + parser.script_references:
            asset_path = urlsplit(reference).path.lstrip("/")
            if asset_path in global_asset_references_by_path:
                global_asset_references_by_path[asset_path].setdefault(
                    page.name, []
                ).append(reference)

        app_script_references = [
            reference
            for reference in parser.script_references
            if urlsplit(reference).path.lstrip("/") == SHARED_APP_SCRIPT
        ]
        if app_script_references:
            app_script_references_by_page[page.name] = app_script_references

        if page.name not in {"rules.html", "structures.html"} and "rules.css" in parser.stylesheets:
            parser.errors.append("rules.css may be loaded only by rules.html or structures.html")
        if page.name != "media.html" and "media.css" in parser.stylesheets:
            parser.errors.append("media.css may be loaded only by media.html")
        if page.name != "marchand.html" and "marchand.css" in parser.stylesheets:
            parser.errors.append("marchand.css may be loaded only by marchand.html")
        if page.name != "index.html" and "home.css" in parser.stylesheets:
            parser.errors.append("home.css may be loaded only by index.html")
        if page.name != "schedule.html" and "schedule.css" in parser.stylesheets:
            parser.errors.append("schedule.css may be loaded only by schedule.html")
        if page.name != "news.html" and "news.css" in parser.stylesheets:
            parser.errors.append("news.css may be loaded only by news.html")
        if page.name != "voice-of-god.html" and "voice-of-god.css" in parser.stylesheets:
            parser.errors.append("voice-of-god.css may be loaded only by voice-of-god.html")

        if page.name == "news.html":
            if "news-page" not in parser.html_classes:
                parser.errors.append("News page <html> is missing the news-page class")
            if "news-page" not in parser.body_classes:
                parser.errors.append("News page <body> is missing the news-page class")
        elif "news-page" in parser.html_classes or "news-page" in parser.body_classes:
            parser.errors.append("news-page class may be used only by news.html")

        errors.extend(f"{page.name}: {message}" for message in parser.errors)

    reference_nav = navigation_by_page.get("index.html", [])
    for page_name, nav_links in sorted(navigation_by_page.items()):
        if nav_links != reference_nav:
            errors.append(f"{page_name}: primary navigation links/order differ from index.html")

    for asset_path, references_by_page in global_asset_references_by_path.items():
        actual_asset_pages = set(references_by_page)
        missing_asset_pages = sorted(EXPECTED_PAGES - actual_asset_pages)
        unexpected_asset_pages = sorted(actual_asset_pages - EXPECTED_PAGES)
        if missing_asset_pages:
            errors.append(
                f"site: pages missing {asset_path}: " + ", ".join(missing_asset_pages)
            )
        if unexpected_asset_pages:
            errors.append(
                f"site: unexpected {asset_path} consumers: "
                + ", ".join(unexpected_asset_pages)
            )

        cache_references_by_page = (
            {
                page_name: references
                for page_name, references in references_by_page.items()
                if page_name != "marchand.html"
            }
            if asset_path in {"style.css", "site-tail.css", "ux-convergence.css", SHARED_SHELL_SCRIPT}
            else references_by_page
        )
        single_asset_references: set[str] = set()
        for page_name, references in sorted(cache_references_by_page.items()):
            if len(references) != 1:
                errors.append(f"{page_name}: {asset_path} must be loaded exactly once")
            else:
                single_asset_references.add(references[0].lstrip("/"))
        if len(single_asset_references) != 1:
            errors.append(
                f"site: {asset_path} consumers must use one shared "
                "cache-version reference"
            )
        if asset_path == "site-tail.css" and single_asset_references != {EXPECTED_SITE_TAIL_REFERENCE}:
            errors.append(
                "site: site-tail.css consumers must use the current shared visual cache reference "
                + EXPECTED_SITE_TAIL_REFERENCE
            )
        if (
            asset_path == "ux-convergence.css"
            and single_asset_references != {EXPECTED_UX_CONVERGENCE_REFERENCE}
        ):
            errors.append(
                "site: ux-convergence.css consumers must use the current shared UX cache reference "
                + EXPECTED_UX_CONVERGENCE_REFERENCE
            )

    actual_app_script_pages = set(app_script_references_by_page)
    missing_app_script_pages = sorted(
        EXPECTED_APP_SCRIPT_PAGES - actual_app_script_pages
    )
    unexpected_app_script_pages = sorted(
        actual_app_script_pages - EXPECTED_APP_SCRIPT_PAGES
    )
    if missing_app_script_pages:
        errors.append(
            "site: pages missing app.js: " + ", ".join(missing_app_script_pages)
        )
    if unexpected_app_script_pages:
        errors.append(
            "site: unexpected app.js consumers: "
            + ", ".join(unexpected_app_script_pages)
        )

    single_app_script_references: set[str] = set()
    for page_name, references in sorted(app_script_references_by_page.items()):
        if len(references) != 1:
            errors.append(f"{page_name}: app.js must be loaded exactly once")
        else:
            single_app_script_references.add(references[0])
    if len(single_app_script_references) != 1:
        errors.append(
            "site: app.js consumers must use one shared cache-version reference"
        )

    for stylesheet in sorted(ROOT.glob("*.css")):
        stylesheet_text = stylesheet.read_text(encoding="utf-8")
        errors.extend(f"{stylesheet.name}: {message}" for message in audit_css(stylesheet))
        root_rule_blocks = [
            (selector, body, line)
            for context, selector, body, line in css_rule_blocks(stylesheet_text)
            if not context
        ]
        for selectors, expected_radius in INTERACTIVE_CONTROL_RADIUS_CONTRACTS.get(
            stylesheet.name, ()
        ):
            matches = [
                (body, line)
                for selector, body, line in root_rule_blocks
                if frozenset(part.strip() for part in selector.split(",")) == selectors
            ]
            selector_label = ", ".join(sorted(selectors))
            if len(matches) != 1:
                errors.append(
                    f"{stylesheet.name}: expected exactly one interactive-control radius rule for {selector_label}"
                )
                continue
            control_body, control_line = matches[0]
            if not re.search(
                rf"(?:^|;)\s*border-radius\s*:\s*{re.escape(expected_radius)}\s*(?:;|$)",
                control_body,
                flags=re.IGNORECASE,
            ):
                errors.append(
                    f"{stylesheet.name}:{control_line}: {selector_label} must use border-radius:{expected_radius}"
                )
        if stylesheet.name == "style.css":
            style_rule_blocks = css_rule_blocks(stylesheet_text)
            root_style_rules = [
                (selector, body, line)
                for context, selector, body, line in style_rule_blocks
                if not context
            ]
            root_token_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if selector == ":root"
            ]
            if len(root_token_rules) != 1:
                errors.append(
                    "style.css: expected exactly one :root design-token rule"
                )
            else:
                token_body, token_line = root_token_rules[0]
                for property_name, property_value in (
                    ("--control-radius", "12px"),
                    ("--control-inner-radius", "8px"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        token_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{token_line}: button/pill design system must use "
                            f"{property_name}:{property_value}"
                        )
            reduced_motion_rules = [
                (body, line)
                for context, selector, body, line in style_rule_blocks
                if any(
                    re.sub(r"\s+", "", scope).lower()
                    == "@media(prefers-reduced-motion:reduce)"
                    for scope in context
                )
                and {part.strip() for part in selector.split(",")}
                == {"*", "*::before", "*::after"}
            ]
            if len(reduced_motion_rules) != 1:
                errors.append(
                    "style.css: expected exactly one shared reduced-motion safety rule"
                )
            else:
                motion_body, motion_line = reduced_motion_rules[0]
                for property_name, property_value in (
                    ("animation-duration", ".01ms !important"),
                    ("animation-iteration-count", "1 !important"),
                    ("animation-delay", "0ms !important"),
                    ("transition-duration", ".01ms !important"),
                    ("transition-delay", "0ms !important"),
                    ("scroll-behavior", "auto !important"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        motion_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{motion_line}: reduced-motion rule must use "
                            f"{property_name}:{property_value}"
                        )
            hidden_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if selector == "[hidden]"
            ]
            if len(hidden_rules) != 1:
                errors.append(
                    "style.css: expected exactly one root [hidden] visibility rule"
                )
            elif not re.search(
                r"(?:^|;)\s*display\s*:\s*none\s*!important\s*(?:;|$)",
                hidden_rules[0][0],
                flags=re.IGNORECASE,
            ):
                errors.append(
                    "style.css: root [hidden] rule must enforce display:none !important"
                )
            skip_link_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if selector == ".skip-link"
            ]
            if len(skip_link_rules) != 1:
                errors.append(
                    "style.css: expected exactly one root .skip-link rule"
                )
            else:
                skip_body, skip_line = skip_link_rules[0]
                for property_name, property_value in (
                    ("position", "fixed"),
                    ("z-index", "10000"),
                    ("transform", "translateY(calc(-100% - 24px))"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        skip_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{skip_line}: .skip-link must use "
                            f"{property_name}:{property_value}"
                        )
            skip_focus_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if selector == ".skip-link:focus"
            ]
            if len(skip_focus_rules) != 1:
                errors.append(
                    "style.css: expected exactly one root .skip-link:focus rule"
                )
            else:
                focus_body, focus_line = skip_focus_rules[0]
                if not re.search(
                    r"(?:^|;)\s*transform\s*:\s*translateY\(0\)\s*(?:;|$)",
                    focus_body,
                    flags=re.IGNORECASE,
                ):
                    errors.append(
                        f"style.css:{focus_line}: focused skip link must be visible"
                    )
                if not re.search(
                    r"(?:^|;)\s*outline\s*:\s*3px\s+solid\s+var\(--white\)\s*(?:;|$)",
                    focus_body,
                    flags=re.IGNORECASE,
                ):
                    errors.append(
                        f"style.css:{focus_line}: focused skip link must keep its outline"
                    )
            rsvp_avatar_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if RSVP_DESKTOP_AVATAR_SELECTORS.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(rsvp_avatar_rules) != 1:
                errors.append(
                    "style.css: expected exactly one RSVP-specific desktop table-avatar rule"
                )
            else:
                rsvp_body, rsvp_line = rsvp_avatar_rules[0]
                for dimension in ("width", "height"):
                    if not re.search(
                        rf"(?:^|;)\s*{dimension}\s*:\s*{re.escape(RSVP_DESKTOP_AVATAR_SIZE)}\s*(?:;|$)",
                        rsvp_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{rsvp_line}: RSVP desktop avatar {dimension} "
                            f"must be {RSVP_DESKTOP_AVATAR_SIZE}"
                        )
                if "!important" in rsvp_body.lower():
                    errors.append(
                        f"style.css:{rsvp_line}: RSVP desktop avatar rule must not use !important"
                    )
            for seat_number, (child_number, expected_x, expected_y) in (
                RSVP_DESKTOP_SEAT_POSITIONS.items()
            ):
                selector = (
                    f".event-rsvp-avatar-row > :nth-child({child_number})"
                )
                seat_rules = [
                    (body, line)
                    for rule_selector, body, line in root_style_rules
                    if rule_selector == selector
                ]
                if len(seat_rules) != 1:
                    errors.append(
                        f"style.css: expected exactly one desktop RSVP Seat {seat_number} rule"
                    )
                    continue
                seat_body, seat_line = seat_rules[0]
                for property_name, property_value in (
                    ("--seat-x", expected_x),
                    ("--seat-y", expected_y),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        seat_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{seat_line}: RSVP Seat {seat_number} must use "
                            f"{property_name}:{property_value}"
                        )
            control_focus_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if ACCESSIBLE_CONTROL_FOCUS_SELECTORS.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(control_focus_rules) != 1:
                errors.append(
                    "style.css: expected exactly one shared visible-focus control rule"
                )
            else:
                focus_body, focus_line = control_focus_rules[0]
                for property_name, property_value in (
                    ("outline", "3px solid var(--white)"),
                    ("outline-offset", "3px"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        focus_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{focus_line}: shared control focus rule must use "
                            f"{property_name}:{property_value}"
                        )
            switch_focus_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if ACCESSIBLE_SWITCH_FOCUS_SELECTORS.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(switch_focus_rules) != 1:
                errors.append(
                    "style.css: expected exactly one shared visible-focus switch-track rule"
                )
            else:
                focus_body, focus_line = switch_focus_rules[0]
                for property_name, property_value in (
                    ("outline", "3px solid var(--white)"),
                    ("outline-offset", "3px"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        focus_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{focus_line}: shared switch focus rule must use "
                            f"{property_name}:{property_value}"
                        )
            table_scroll_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if selector == ".standings-table-shell .table-wrap"
            ]
            if len(table_scroll_rules) != 1:
                errors.append(
                    "style.css: expected exactly one Standings responsive table-scroll rule"
                )
            elif not re.search(
                r"(?:^|;)\s*overflow-x\s*:\s*auto\s*(?:;|$)",
                table_scroll_rules[0][0],
                flags=re.IGNORECASE,
            ):
                errors.append(
                    "style.css: Standings table wrapper must allow horizontal scrolling"
                )
            blind_scroll_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if selector == ".blind-table-scroll"
            ]
            if len(blind_scroll_rules) != 1:
                errors.append(
                    "style.css: expected exactly one Rules blind-table scroll rule"
                )
            elif not re.search(
                r"(?:^|;)\s*overflow-x\s*:\s*auto\s*(?:;|$)",
                blind_scroll_rules[0][0],
                flags=re.IGNORECASE,
            ):
                errors.append(
                    "style.css: Rules blind-table wrapper must allow horizontal scrolling"
                )
            table_focus_rules = [
                (body, line)
                for selector, body, line in root_style_rules
                if TABLE_SCROLL_FOCUS_SELECTORS.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(table_focus_rules) != 1:
                errors.append(
                    "style.css: expected exactly one table-scroll visible-focus rule"
                )
            else:
                focus_body, focus_line = table_focus_rules[0]
                for property_name, property_value in (
                    ("outline", "3px solid var(--white)"),
                    ("outline-offset", "-3px"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        focus_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"style.css:{focus_line}: table-scroll focus rule must use "
                            f"{property_name}:{property_value}"
                        )
            continue
        if stylesheet.name == "site-tail.css":
            mobile_header_rules = [
                (selector, body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if any("@media (max-width:700px)" == scope for scope in context)
                and selector in {"body", ".site-header", ".nav"}
            ]
            mobile_header_by_selector = {
                selector: (body, line)
                for selector, body, line in mobile_header_rules
            }
            mobile_header_contract = {
                "body": (("padding-top", "0"),),
                ".site-header": (
                    ("position", "relative"),
                    ("width", "calc(100% - 24px)"),
                    ("transform", "none"),
                ),
                ".nav": (
                    ("flex-wrap", "wrap"),
                    ("overflow", "visible"),
                ),
            }
            for selector, properties in mobile_header_contract.items():
                if selector not in mobile_header_by_selector:
                    errors.append(
                        f"site-tail.css: missing 700px mobile navigation rule for {selector}"
                    )
                    continue
                rule_body, rule_line = mobile_header_by_selector[selector]
                for property_name, property_value in properties:
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        rule_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"site-tail.css:{rule_line}: {selector} mobile navigation "
                            f"must use {property_name}:{property_value}"
                        )
            mobile_nav_target_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if any("@media (max-width:700px)" == scope for scope in context)
                and {part.strip() for part in selector.split(",")}
                == {".nav > a", ".nav-dropdown-parent"}
            ]
            if len(mobile_nav_target_rules) != 1:
                errors.append(
                    "site-tail.css: expected exactly one 700px mobile navigation tap-target rule"
                )
            elif not re.search(
                r"(?:^|;)\s*min-height\s*:\s*44px\s*(?:;|$)",
                mobile_nav_target_rules[0][0],
                flags=re.IGNORECASE,
            ):
                errors.append(
                    "site-tail.css: mobile navigation tap targets must be at least 44px high"
                )
            rsvp_visual_group_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if any("@media (min-width:981px)" == scope for scope in context)
                and {part.strip() for part in selector.split(",")}
                == RSVP_VISUAL_GROUP_SELECTORS
            ]
            if len(rsvp_visual_group_rules) != 1:
                errors.append(
                    "site-tail.css: expected exactly one 981px desktop Home/Schedule RSVP visual-group lift rule"
                )
            else:
                visual_body, visual_line = rsvp_visual_group_rules[0]
                if not re.search(
                    rf"(?:^|;)\s*transform\s*:\s*translateY\(\s*{re.escape(RSVP_VISUAL_GROUP_SHIFT)}\s*\)\s*(?:;|$)",
                    visual_body,
                    flags=re.IGNORECASE,
                ):
                    errors.append(
                        f"site-tail.css:{visual_line}: Home/Schedule RSVP visual group must use "
                        f"transform:translateY({RSVP_VISUAL_GROUP_SHIFT})"
                    )
            misplaced_rsvp_lift_rules = [
                (context, selector, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if "event-rsvp-block" in selector
                and re.search(r"(?:^|;)\s*transform\s*:\s*translateY\(", body, flags=re.IGNORECASE)
                and not (
                    any("@media (min-width:981px)" == scope for scope in context)
                    and {part.strip() for part in selector.split(",")} == RSVP_VISUAL_GROUP_SELECTORS
                )
            ]
            if misplaced_rsvp_lift_rules:
                errors.append(
                    "site-tail.css: RSVP visual-group lift must remain desktop-only and scoped only to Home/Schedule"
                )
            shifted_event_detail_rules = [
                line
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if "event-details-col" in selector
                and re.search(r"(?:^|;)\s*transform\s*:\s*translateY\(", body, flags=re.IGNORECASE)
            ]
            if shifted_event_detail_rules:
                errors.append(
                    "site-tail.css: Home/Schedule event details must not receive a vertical translate"
                )
            rsvp_mobile_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if any("@media (max-width:640px)" == scope for scope in context)
                and RSVP_DESKTOP_AVATAR_SELECTORS.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(rsvp_mobile_rules) != 1:
                errors.append(
                    "site-tail.css: expected exactly one RSVP-specific 640px table-avatar rule"
                )
            else:
                rsvp_body, rsvp_line = rsvp_mobile_rules[0]
                for dimension in ("width", "height"):
                    if not re.search(
                        rf"(?:^|;)\s*{dimension}\s*:\s*{re.escape(RSVP_MOBILE_AVATAR_SIZE)}\s*(?:;|$)",
                        rsvp_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"site-tail.css:{rsvp_line}: RSVP mobile avatar {dimension} "
                            f"must be {RSVP_MOBILE_AVATAR_SIZE}"
                        )
        if stylesheet.name == "form-lab.css":
            form_lab_select_contracts = (
                (".fl-control-shell", "overflow", "visible"),
                (".fl-select-trigger", "border-radius", "var(--control-radius)"),
                (".fl-select-menu", "position", "fixed"),
                (".fl-select-menu", "z-index", "10000"),
                (".fl-select-menu", "overflow-y", "auto"),
                (".fl-point-hit", "stroke", "none"),
                (".fl-point-hit", "pointer-events", "all"),
            )
            root_form_lab_rules = [
                (selector, body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
            ]
            for expected_selector, property_name, property_value in form_lab_select_contracts:
                matching_rules = [
                    (body, line)
                    for selector, body, line in root_form_lab_rules
                    if expected_selector in {part.strip() for part in selector.split(",")}
                    and re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*{re.escape(property_value)}\s*(?:;|$)",
                        body,
                        flags=re.IGNORECASE,
                    )
                ]
                if not matching_rules:
                    errors.append(
                        f"form-lab.css: {expected_selector} must keep "
                        f"{property_name}: {property_value}"
                    )
            point_focus_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context and selector == ".fl-point:focus-visible .fl-point-dot"
            ]
            if len(point_focus_rules) != 1:
                errors.append(
                    "form-lab.css: expected exactly one chart-point focus-visible rule"
                )
            else:
                focus_body, focus_line = point_focus_rules[0]
                if not re.search(
                    r"(?:^|;)\s*stroke-width\s*:\s*4\s*(?:;|$)",
                    focus_body,
                    flags=re.IGNORECASE,
                ):
                    errors.append(
                        f"form-lab.css:{focus_line}: chart-point keyboard focus "
                        "must use a 4px stroke"
                    )
            avatar_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
                and {".fl-player-card img", ".fl-player-avatar-fallback"}.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(avatar_rules) != 1:
                errors.append(
                    "form-lab.css: expected exactly one player-avatar dimension rule"
                )
            else:
                avatar_body, avatar_line = avatar_rules[0]
                for dimension in ("width", "height"):
                    if not re.search(
                        rf"(?:^|;)\s*{dimension}\s*:\s*54px\s*(?:;|$)",
                        avatar_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"form-lab.css:{avatar_line}: Form Lab portrait {dimension} "
                            "must remain 54px"
                        )
        if stylesheet.name == "streaks.css":
            streak_avatar_selectors = {
                ".streak-row .player-avatar.table",
                ".streak-row .player-avatar-fallback.table",
                ".streak-player-summary .player-avatar.table",
                ".streak-player-summary .player-avatar-fallback.table",
            }
            avatar_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
                and streak_avatar_selectors.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(avatar_rules) != 1:
                errors.append(
                    "streaks.css: expected exactly one streak-avatar dimension rule"
                )
            else:
                avatar_body, avatar_line = avatar_rules[0]
                for dimension in ("width", "height", "min-width", "min-height"):
                    if not re.search(
                        rf"(?:^|;)\s*{dimension}\s*:\s*46px\s*(?:;|$)",
                        avatar_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"streaks.css:{avatar_line}: Streak Tracker portrait "
                            f"{dimension} must remain 46px"
                        )
        if stylesheet.name == "news.css":
            news_avatar_contracts = (
                ({
                    ".news-title-avatar .player-avatar.table",
                    ".news-title-avatar .player-avatar-fallback.table",
                }, 68, "heading author"),
                ({
                    ".news-summary-head .player-avatar.table",
                    ".news-summary-head .player-avatar-fallback.table",
                }, 46, "single-player summary"),
                ({
                    ".news-summary-avatar-row .player-avatar.table",
                    ".news-summary-avatar-row .player-avatar-fallback.table",
                }, 38, "multi-player summary"),
                ({
                    ".news-receipt-top .player-avatar.table",
                    ".news-receipt-top .player-avatar-fallback.table",
                }, 42, "spotlight"),
                ({
                    ".news-pull-quote-row .player-avatar.table",
                    ".news-pull-quote-row .player-avatar-fallback.table",
                }, 44, "roast"),
            )
            news_rules = [
                (selector, body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
            ]
            for selectors, expected_size, label in news_avatar_contracts:
                matches = [
                    (body, line)
                    for selector, body, line in news_rules
                    if selectors.issubset(
                        {part.strip() for part in selector.split(",")}
                    )
                ]
                if len(matches) != 1:
                    errors.append(
                        f"news.css: expected exactly one {label} portrait dimension rule"
                    )
                    continue
                avatar_body, avatar_line = matches[0]
                for dimension in ("width", "height"):
                    if not re.search(
                        rf"(?:^|;)\s*{dimension}\s*:\s*{expected_size}px\s*(?:;|$)",
                        avatar_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"news.css:{avatar_line}: News {label} portrait {dimension} "
                            f"must remain {expected_size}px"
                        )
        if stylesheet.name == "trophy-room.css":
            trophy_avatar_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
                and selector == ".trophy-room-page .trophy-card-avatar-wrap"
            ]
            if len(trophy_avatar_rules) != 1:
                errors.append(
                    "trophy-room.css: expected exactly one card-avatar dimension rule"
                )
            elif not re.search(
                r"(?:^|;)\s*width\s*:\s*min\(\s*128px\s*,\s*100%\s*\)\s*(?:;|$)",
                trophy_avatar_rules[0][0],
                flags=re.IGNORECASE,
            ):
                errors.append(
                    f"trophy-room.css:{trophy_avatar_rules[0][1]}: Trophy Room "
                    "portrait width must remain capped at 128px"
                )
        if stylesheet.name == "gallery.css":
            for token, message in (
                (
                    ".gallery-year-head.gallery-coming-head{",
                    "Gallery Coming Attractions plaque must have a centered heading override",
                ),
                (
                    ".gallery-year-head.gallery-coming-head > div{",
                    "Gallery Coming Attractions plaque must have its own shadow treatment",
                ),
                (
                    "linear-gradient(135deg, #27241e 0%, #30291f 52%, #1d1b18 100%);",
                    "Gallery Coming Attractions must retain its muted warm backdrop",
                ),
                (
                    ".gallery-coming-group .gallery-year-rule{",
                    "Gallery Coming Attractions must retain a readable warm divider",
                ),
            ):
                if token not in stylesheet_text:
                    errors.append(f"gallery.css: {message}")
            gallery_rules = [
                (selector, body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
            ]
            poster_focus_rules = [
                (body, line)
                for selector, body, line in gallery_rules
                if selector == ".gallery-poster-button:focus-visible"
            ]
            modal_focus_selectors = {
                ".gallery-lightbox-close:focus-visible",
                ".gallery-lightbox-nav:focus-visible",
            }
            modal_focus_rules = [
                (body, line)
                for selector, body, line in gallery_rules
                if modal_focus_selectors.issubset(
                    {part.strip() for part in selector.split(",")}
                )
            ]
            if len(poster_focus_rules) != 1:
                errors.append(
                    "gallery.css: expected exactly one poster-button focus-visible rule"
                )
            if len(modal_focus_rules) != 1:
                errors.append(
                    "gallery.css: expected exactly one modal-control focus-visible rule"
                )
            for body, line in poster_focus_rules + modal_focus_rules:
                if not re.search(
                    r"(?:^|;)\s*outline\s*:\s*3px\s+solid\s+[^;]+(?:;|$)",
                    body,
                    flags=re.IGNORECASE,
                ):
                    errors.append(
                        f"gallery.css:{line}: Gallery focus-visible rule must keep a 3px outline"
                    )
        if stylesheet.name == "player.css":
            player_stat_focus_rules = [
                (body, line)
                for context, selector, body, line in css_rule_blocks(stylesheet_text)
                if not context
                and selector == (
                    ".player-page .player-stat-grid-enhanced "
                    ".player-stat-card:focus-visible"
                )
            ]
            if len(player_stat_focus_rules) != 1:
                errors.append(
                    "player.css: expected exactly one Player Profile stat-card focus-visible rule"
                )
            else:
                focus_body, focus_line = player_stat_focus_rules[0]
                for property_name, property_value in (
                    ("outline", "3px solid #ffe39a"),
                    ("outline-offset", "3px"),
                ):
                    if not re.search(
                        rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*"
                        rf"{re.escape(property_value)}\s*(?:;|$)",
                        focus_body,
                        flags=re.IGNORECASE,
                    ):
                        errors.append(
                            f"player.css:{focus_line}: Player Profile stat focus rule "
                            f"must use {property_name}:{property_value}"
                        )
        for context, selector, _body, line in css_rule_blocks(
            stylesheet_text
        ):
            if context:
                continue
            selector_parts = {part.strip() for part in selector.split(",")}
            for owned_selector in sorted(STYLE_FOUNDATION_SELECTORS & selector_parts):
                errors.append(
                    f"{stylesheet.name}:{line}: {owned_selector} is owned by style.css"
                )

    scripts = sorted(ROOT.glob("*.js"))
    for script in scripts:
        errors.extend(
            f"{script.name}: {message}" for message in audit_javascript(script)
        )

    if errors:
        print(f"❌ Code hygiene audit failed with {len(errors)} issue(s):")
        for error in errors:
            print(f" - {error}")
        return 1

    print(
        f"✅ Code hygiene audit passed: {len(pages)} HTML pages and "
        f"{len(list(ROOT.glob('*.css')))} stylesheets and "
        f"{len(scripts)} JavaScript files checked."
    )
    return 0




def audit_phase_3g4_rsvp_control_spacing() -> list[str]:
    """Phase 3G.4: preserve table/avatar lift; lower only desktop dots/pill rails."""
    errors: list[str] = []
    css_path = ROOT / "site-tail.css"
    css = css_path.read_text(encoding="utf-8")
    required = [
        "@media (min-width:981px)",
        "#home-events-list .home-rotator-nav-inline",
        "transform:translateY(8px);",
        "#home-events-list .event-rsvp-summary-wrap,",
        "#schedule-list .event-rsvp-summary-wrap",
        "transform:translateY(10px);",
        "#home-events-list .event-rsvp-block,",
        "#schedule-list .event-rsvp-block{",
        "transform:translateY(-18px);",
    ]
    for token in required:
        if token not in css:
            errors.append(f"site-tail.css: Phase 3G.4 spacing contract missing: {token}")

    phase = css.split("PHASE 3G.4 — RSVP CONTROL BREATHING ROOM", 1)[-1]
    forbidden = [
        ("#home-events-list .event-rsvp-avatar-row", "Home table/chairs/avatar geometry"),
        ("#schedule-list .event-rsvp-avatar-row", "Schedule table/chairs/avatar geometry"),
        (".event-details-col", "left event details"),
    ]
    for token, label in forbidden:
        if token in phase:
            errors.append(f"site-tail.css: Phase 3G.4 must not move or restyle the {label}")
    return errors


def audit_rsvp_table_switch() -> list[str]:
    """Keep Friday/Saturday/optional Sunday at one table and the MTT at two."""
    errors: list[str] = []
    events_path = ROOT / "data" / "events.json"
    try:
        events = json.loads(events_path.read_text(encoding="utf-8")).get("events", [])
    except (OSError, json.JSONDecodeError) as exc:
        return [f"data/events.json: unable to audit RSVP table switch: {exc}"]

    expected_slots = ["friday", "saturday", "sunday", "mtt"]
    actual_slots = [str(event.get("slot", "")).strip().lower() for event in events]
    # The live schedule can have multiple dates per format or no current Friday.
    # Validate real format/order constraints, not an obsolete three-event fixture.
    if any(slot not in expected_slots for slot in actual_slots) or actual_slots != sorted(
        actual_slots, key=lambda slot: expected_slots.index(slot) if slot in expected_slots else -1
    ):
        errors.append(
            "data/events.json: use valid slots ordered as friday, saturday, sunday, mtt (multiple dates allowed)"
        )

    events_by_slot = {
        str(event.get("slot", "")).strip().lower(): event
        for event in events
    }

    for event in events:
        if "tables" in event and (
            type(event["tables"]) is not int or event["tables"] not in (1, 2)
        ):
            errors.append(
                f"data/events.json: {event.get('day', 'event')} tables must be 1 or 2"
            )
        slot = str(event.get("slot", "")).strip().lower()
        if slot in ("friday", "saturday", "sunday") and event.get("tables", 1) != 1:
            errors.append(f"data/events.json: {slot} must be fixed at one table")
        if slot == "mtt" and event.get("tables") != 2:
            errors.append("data/events.json: MTT must be fixed at two tables")

    saturday_event = events_by_slot.get("saturday")
    if saturday_event and saturday_event.get("tables") != 1:
        errors.append("data/events.json: Saturday must be fixed at one table")

    mtt_event = events_by_slot.get("mtt")
    if not mtt_event or mtt_event.get("tables") != 2:
        errors.append("data/events.json: MTT must be fixed at two tables")
    elif str(mtt_event.get("day", "")).strip() != "Next MTT":
        errors.append("data/events.json: MTT display label must be Next MTT")

    css = (ROOT / "style.css").read_text(encoding="utf-8")
    for token in (
        ".event-rsvp-tables-two{",
        ".event-rsvp-table-heading{",
        ".event-rsvp-avatar-row.is-two-table-row{",
        "grid-template-columns:456px minmax(0, 1fr);",
        "height:228px;",
        "flex-direction:column;",
        "grid-row:1 / span 2;",
        ".event-rsvp-block-two-table .home-rotator-nav-inline{",
        '.home-event-dot[data-home-event-slot="mtt"].is-active{',
        ".schedule-event-card-mtt{",
        "rgba(37,99,235,.24)",
        ".btn-rsvp.is-disabled{",
        "@media (max-width:760px)",
    ):
        if token not in css:
            errors.append(f"style.css: two-table RSVP layout contract missing: {token}")

    return errors



def audit_phase_3h2_validation_parity() -> list[str]:
    """Phase 3H.2/3H.6: maintenance paths must use the same authoritative quality runner."""
    errors: list[str] = []
    runner = "bash scripts/run-quality-gates.sh"
    targets = (
        (ROOT / ".github" / "workflows" / "site-quality.yml", 1),
        (ROOT / ".github" / "workflows" / "tlpt-update.yml", 1),
        (ROOT / "scripts" / "run-weekly-update.sh", 1),
        (ROOT / ".github" / "workflows" / "rotate-shared-css-cache.yml", 1),
    )
    legacy_commands = (
        "scripts/test-site-shell.mjs",
        "scripts/test-app-load-failure.mjs",
        "scripts/validate-site-data.py",
        "scripts/audit-site-integrity.py",
        "scripts/audit-page-calculations.mjs",
    )
    for path, expected_count in targets:
        text = path.read_text(encoding="utf-8")
        actual = text.count(runner)
        if actual != expected_count:
            errors.append(
                f"{path.relative_to(ROOT)}: expected {expected_count} authoritative quality-runner call(s), found {actual}"
            )
        for command in legacy_commands:
            if command in text:
                errors.append(
                    f"{path.relative_to(ROOT)}: quality-gate command is duplicated outside scripts/run-quality-gates.sh: {command}"
                )
    return errors


def audit_phase_3h3_home_dot_centering() -> list[str]:
    """Phase 3H.3: Home rotator dots center across the full right visual column."""
    errors: list[str] = []
    css = (ROOT / "site-tail.css").read_text(encoding="utf-8")
    phase = css.split("PHASE 3G.4 — RSVP CONTROL BREATHING ROOM", 1)[-1]
    rule_match = re.search(
        r"#home-events-list\s+\.home-rotator-nav-inline\s*\{([^}]*)\}",
        phase,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if not rule_match:
        errors.append("site-tail.css: Phase 3H.3 Home dot-control rule is missing")
        return errors

    rule_body = rule_match.group(1)
    required_properties = (
        ("width", "100%"),
        ("box-sizing", "border-box"),
        ("transform", "translateY(8px)"),
    )
    for property_name, property_value in required_properties:
        if not re.search(
            rf"(?:^|;)\s*{re.escape(property_name)}\s*:\s*{re.escape(property_value)}\s*(?:;|$)",
            rule_body,
            flags=re.IGNORECASE,
        ):
            errors.append(
                f"site-tail.css: Phase 3H.3 Home dot-control rule must keep "
                f"{property_name}:{property_value}"
            )

    forbidden = (
        "#home-events-list .event-rsvp-avatar-row",
        "#schedule-list .event-rsvp-avatar-row",
        ".event-details-col",
    )
    for token in forbidden:
        if token in phase:
            errors.append(
                f"site-tail.css: Phase 3H.3 must not move table/avatar or left-column geometry: {token}"
            )
    return errors


def audit_phase_3h4_cache_rotation_automation() -> list[str]:
    """Automatic hashes replace manual cache keys; no competing writer survives."""
    errors: list[str] = []
    script = ROOT / "scripts" / "rotate-shared-css-cache.py"
    workflow = ROOT / ".github" / "workflows" / "rotate-shared-css-cache.yml"

    if not script.exists():
        errors.append("scripts/rotate-shared-css-cache.py: shared-cache rotation helper is missing")
    else:
        text = script.read_text(encoding="utf-8")
        required = (
            'runpy.run_path',
            'build-site-shell.py',
        )
        for token in required:
            if token not in text:
                errors.append(
                    f"scripts/rotate-shared-css-cache.py: required safety contract missing: {token}"
                )

    if not workflow.exists():
        errors.append(".github/workflows/rotate-shared-css-cache.yml: manual cache-rotation workflow is missing")
    else:
        text = workflow.read_text(encoding="utf-8")
        required = (
            "workflow_dispatch:",
            "contents: read",
            'python scripts/build-site-shell.py --check',
            "bash scripts/run-quality-gates.sh",
        )
        for token in required:
            if token not in text:
                errors.append(
                    f".github/workflows/rotate-shared-css-cache.yml: required automation contract missing: {token}"
                )
        if 'git push' in text or 'contents: write' in text:
            errors.append('Automatic asset verification must not become a competing publisher')
    return errors



def audit_phase_3h6_single_source_quality_runner() -> list[str]:
    """Phase 3H.6: one script owns the complete TLPT validation suite."""
    errors: list[str] = []
    runner = ROOT / "scripts" / "run-quality-gates.sh"
    if not runner.is_file():
        return ["scripts/run-quality-gates.sh: authoritative quality-gate runner is missing"]

    text = runner.read_text(encoding="utf-8")
    required = (
        'scripts/audit-code-hygiene.py',
        'scripts/test-site-shell.mjs',
        'scripts/test-register-page.mjs',
        'scripts/test-app-load-failure.mjs',
        'scripts/validate-site-data.py',
        'scripts/audit-site-integrity.py',
        'scripts/audit-page-calculations.mjs',
        'set -euo pipefail',
        'command -v python3',
        'command -v node',
    )
    for token in required:
        if text.count(token) != 1:
            errors.append(
                f"scripts/run-quality-gates.sh: expected exactly one quality-gate contract token: {token}"
            )
    return errors

def audit_phase_3h5_single_source_audit() -> list[str]:
    """Phase 3H.5: root audit remains a compatibility launcher, not a second implementation."""
    errors: list[str] = []
    root_audit = ROOT / "audit-code-hygiene.py"
    if not root_audit.exists():
        return ["audit-code-hygiene.py: compatibility launcher is missing"]

    text = root_audit.read_text(encoding="utf-8")
    required = (
        'Path(__file__).resolve().parent / "scripts" / "audit-code-hygiene.py"',
        'AUDIT.is_file()',
        'runpy.run_path(str(AUDIT), run_name="__main__")',
    )
    for token in required:
        if token not in text:
            errors.append(
                f"audit-code-hygiene.py: single-source compatibility contract missing: {token}"
            )

    forbidden = (
        "def audit_javascript(",
        "def css_rule_blocks(",
        "def audit_workflow_runtimes(",
        "def audit_phase_3h4_cache_rotation_automation(",
    )
    for token in forbidden:
        if token in text:
            errors.append(
                "audit-code-hygiene.py: root launcher must not duplicate the authoritative audit implementation"
            )
            break
    return errors


def audit_phase_3h7_data_build_runner() -> list[str]:
    """Phase 3H.7: keep the generated-data build sequence authoritative in one runner."""
    errors: list[str] = []
    runner = ROOT / "scripts" / "run-data-build.sh"
    weekly = ROOT / "scripts" / "run-weekly-update.sh"
    pipeline = ROOT / ".github" / "workflows" / "tlpt-update.yml"

    if not runner.exists():
        errors.append("scripts/run-data-build.sh: authoritative data-build runner is missing")
        return errors

    runner_text = runner.read_text(encoding="utf-8")
    required_runner_tokens = (
        'scripts/parse-event-reports.py',
        'scripts/generate-event-index.js',
        'scripts/build-site-data.py',
        'scripts/build-knockouts.py',
        'set -euo pipefail',
    )
    for token in required_runner_tokens:
        if runner_text.count(token) != 1:
            errors.append(
                f"scripts/run-data-build.sh: expected exactly one authoritative build step `{token}`"
            )

    weekly_text = weekly.read_text(encoding="utf-8")
    pipeline_text = pipeline.read_text(encoding="utf-8")
    generator_text = (ROOT / "scripts" / "generate-event-index.js").read_text(encoding="utf-8")

    if weekly_text.count("bash scripts/run-data-build.sh") != 1:
        errors.append(
            "scripts/run-weekly-update.sh: must call the authoritative data-build runner exactly once"
        )
    if pipeline_text.count("bash scripts/run-data-build.sh") != 1:
        errors.append(
            ".github/workflows/tlpt-update.yml: data pipeline must call the authoritative data-build runner exactly once"
        )
    if 'data/generated/event-history.json' not in generator_text:
        errors.append(
            "scripts/generate-event-index.js: consolidated event-history output is missing"
        )
    package_text = (ROOT / "scripts" / "package-site.py").read_text(encoding="utf-8")
    if '"data/generated/event-history.json"' not in package_text:
        errors.append(
            "scripts/package-site.py: the public package must require the generated event-history bundle"
        )
    if "data/generated/event-history.json" not in weekly_text:
        errors.append(
            "scripts/run-weekly-update.sh: event-history bundle must be listed as generated output"
        )

    forbidden_direct = (
        "scripts/parse-event-reports.py",
        "scripts/generate-event-index.js",
        "scripts/build-site-data.py",
        "scripts/build-knockouts.py",
    )
    for path, content in ((weekly, weekly_text), (pipeline, pipeline_text)):
        for token in forbidden_direct:
            if token in content:
                errors.append(
                    f"{path.relative_to(ROOT)}: must not bypass run-data-build.sh with `{token}`"
                )
    return errors



def audit_phase_3h8_maintenance_baseline() -> list[str]:
    """Phase 3H.8: keep the maintenance runbook and baseline verifier active."""
    errors: list[str] = []
    required_files = (
        ROOT / "MAINTENANCE-RUNBOOK.md",
        ROOT / "maintenance-baseline.json",
        ROOT / "scripts" / "verify-maintenance-baseline.py",
    )
    for path in required_files:
        if not path.is_file():
            errors.append(f"{path.relative_to(ROOT)}: maintenance closeout file is missing")

    quality = ROOT / "scripts" / "run-quality-gates.sh"
    if quality.is_file():
        quality_text = quality.read_text(encoding="utf-8")
        if quality_text.count("scripts/verify-maintenance-baseline.py") != 1:
            errors.append(
                "scripts/run-quality-gates.sh: must verify the maintenance baseline exactly once"
            )

    baseline = ROOT / "maintenance-baseline.json"
    if baseline.is_file():
        try:
            contract = json.loads(baseline.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"maintenance-baseline.json: invalid JSON ({exc})")
        else:
            if contract.get("schemaVersion") != 1:
                errors.append("maintenance-baseline.json: schemaVersion must remain 1")
            if contract.get("publicPageCount") != len(EXPECTED_PAGES):
                errors.append("maintenance-baseline.json: publicPageCount must match the approved page inventory")
            if contract.get("assetVersionStrategy") != "sha256-content-16":
                errors.append(
                    "maintenance-baseline.json: asset versions must be derived from file contents"
                )
    return errors



def audit_post_freeze_title_watermark() -> list[str]:
    """Protect the locked brand-pair system and the two bespoke header exceptions."""
    errors: list[str] = []
    asset = ROOT / "images" / "site" / "MutedLogo.png"
    stylesheet = ROOT / "site-tail.css"

    if not asset.is_file():
        errors.append("images/site/MutedLogo.png: page-title watermark asset is missing")
        return errors
    if not stylesheet.is_file():
        errors.append("site-tail.css: shared page-title watermark stylesheet is missing")
        return errors

    text = stylesheet.read_text(encoding="utf-8")

    for fragment in (
        "--tlpt-watermark-opacity:.09;",
        "--tlpt-watermark-desktop-h:112px;",
        "--tlpt-watermark-desktop-w:246px;",
        "--tlpt-watermark-desktop-gap:40px;",
        "--tlpt-watermark-tablet-h:78px;",
        "--tlpt-watermark-tablet-w:171px;",
        "--tlpt-watermark-tablet-gap:28px;",
        "--tlpt-watermark-mobile-h:58px;",
        "--tlpt-watermark-mobile-w:128px;",
        "--tlpt-watermark-mobile-gap:20px;",
        ".site-page-hero-brand{",
        ".site-page-hero-brand::before{",
        ".site-page-hero-watermark{",
        "rgba(var(--site-page-hero-accent-rgb),.42)",
        'background-image:url("images/site/MutedLogo.png");',
        "right:calc(100% + var(--tlpt-watermark-desktop-gap));",
    ):
        if fragment not in text:
            errors.append(f"site-tail.css: locked brand-pair contract missing `{fragment}`")

    # Standard hero markup contract.
    brand_pattern = re.compile(
        r'<div\s+class="site-page-hero-brand"\s+aria-hidden="true">\s*'
        r'<span\s+class="site-page-hero-watermark"></span>\s*'
        r'<img\b[^>]*class="site-page-hero-chip"[^>]*/>\s*</div>',
        flags=re.DOTALL,
    )
    for page_name in sorted(TROPHY_INSPIRED_HERO_PAGES):
        page = ROOT / page_name
        if not page.is_file():
            continue
        source = page.read_text(encoding="utf-8")
        if len(brand_pattern.findall(source)) != 1:
            errors.append(
                f"{page_name}: shared hero must contain exactly one locked watermark/chip brand pair"
            )

    trophy_page = ROOT / "trophy-room.html"
    if trophy_page.is_file():
        source = trophy_page.read_text(encoding="utf-8")
        trophy_pattern = re.compile(
            r'<div\s+class="site-page-hero-brand trophy-room-brand"\s+aria-hidden="true">\s*'
            r'<span\s+class="site-page-hero-watermark"></span>\s*'
            r'<img\b[^>]*class="trophy-room-chip"[^>]*/>\s*</div>',
            flags=re.DOTALL,
        )
        if len(trophy_pattern.findall(source)) != 1:
            errors.append(
                "trophy-room.html: Trophy Room must contain exactly one locked watermark/chip brand pair"
            )

    # Bespoke Felt Whispers desktop treatment: explicit title-zone placement and stronger opacity.
    news_match = re.search(r"\.news-header-shell::before\s*\{([^}]*)\}", text, re.S)
    if not news_match:
        errors.append("site-tail.css: Felt Whispers watermark selector is missing")
    else:
        block = news_match.group(1)
        for fragment in (
            "top:32px;",
            "right:52px;",
            "width:var(--tlpt-watermark-desktop-w);",
            "height:var(--tlpt-watermark-desktop-h);",
            "transform:none;",
            "opacity:.14;",
        ):
            if fragment not in block:
                errors.append(f"site-tail.css: Felt Whispers watermark missing `{fragment}`")

    # Bespoke Player Profile: same shared opacity, but image must be right-justified.
    profile_match = re.search(
        r"\.player-page #player-profile \.tlpt-player-summary::before\s*\{([^}]*)\}",
        text,
        re.S,
    )
    if not profile_match:
        errors.append("site-tail.css: Player Profile watermark selector is missing")
    else:
        block = profile_match.group(1)
        for fragment in (
            "top:14px;",
            "right:18px;",
            "width:min(72%, 620px);",
            "height:132px;",
            "background-position:right center;",
            "opacity:var(--tlpt-watermark-opacity);",
        ):
            if fragment not in block:
                errors.append(f"site-tail.css: Player Profile watermark missing `{fragment}`")

    for forbidden in (
        ".site-page-hero::after",
        ".trophy-room-page .trophy-room-hero::after",
        ".hall-page .hall-page-hero::before",
        ".hall-page .hall-page-hero::after",
    ):
        if forbidden in text:
            errors.append(f"site-tail.css: obsolete or forbidden watermark selector found `{forbidden}`")

    for selector in (
        ".home-page-hero::after{",
        ".dashboard-top-shell::after{",
        ".fl-header-shell::after{",
        ".pm-header-shell::after{",
        ".streak-header-shell::after{",
        ".knockouts-header-shell::after{",
        ".standings-top-shell::after{",
        ".crew-header-shell::after{",
        ".schedule-hero::after{",
        ".rules-header::after{",
        ".media-header::after{",
        ".gallery-hero::after{",
    ):
        if selector in text:
            errors.append(
                f"site-tail.css: page-specific watermark geometry must remain removed (`{selector}` found)"
            )

    for selector in (
        ".site-page-hero-chip{",
        ".site-page-hero-copy{",
        ".site-page-hero-lower{",
    ):
        if selector in text:
            errors.append(
                f"site-tail.css: exact root `{selector[:-1]}` remains owned by style.css"
            )

    return errors

if __name__ == "__main__":
    sys.exit(main())
