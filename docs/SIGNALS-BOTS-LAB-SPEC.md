# Signals & Bots Lab — implementation specification

## Scope
A separate read-only Signals & Bots page at /signals-bots.html, linked from Home 2. Existing Home 1, Home 2 sections, ICT, Time-Based, Synthesis, signal ledgers and execution settings are not refactored or replaced.

## Public naming
Use neutral, descriptive trading terms only. Do not publish guest names, source-channel branding or guest-branded/proprietary method labels. Public strategy templates identify whether an item is an entry model, context model, filter, confirmation or trade-management overlay.

## Existing integrations reused
- /api/x?a=tbsignals: existing Time-Based paper records and summary.
- /api/x?a=board28: existing multi-strategy board and history.
- /api/x?a=homefeed: existing platform activity feed.
- /api/x?a=perfpub: existing technical performance summary.
- /api/x?a=fundsig: existing economic event monitor, event phases, macro context and delayed market snapshots.
- /api/x?a=fundhist: stored release history, surprise statistics and reaction summaries.
- /api/x?a=techtrack: existing technical-model records and performance by instrument/model key.
- /api/x?a=candles&sym=...&tf=...: existing delayed candle service.

The page keeps Time-Based, multi-strategy-board, technical-model and fundamental-history records separate. It must not combine win rates, R results, exit rules or sample sizes. The technical-model tracker has its own published rule definition; its statistics are not merged into the other ledgers.

## Data and execution boundaries
- Candle data is labelled delayed when the API marks it delayed.
- Paper records are not broker trades.
- No new live order endpoint or broker execution control is added.
- The MT5 bridge remains unconnected until a separate authenticated bridge is verified.
- Missing feeds are shown as unavailable; the page never substitutes invented prices, signals or performance numbers.
- Account metrics are not displayed until authorised broker telemetry is available.
- AI explanations are not claimed to run unless an actual inference service is connected.

## Strategy catalogue
The page includes 60 neutral templates grouped into seven families. Many are filters or context modules, not separate bots. Catalogue presence is not evidence of profitability or implementation.

## Bot catalogue
Sixteen scanner families and fourteen trade-management modules are described as a registry. They are not represented as active execution bots. Existing services are labelled as existing services; missing dependencies are stated.

## Illustrations
A same-origin SVG sprite provides fallback icon geometry and an original AI-generated WebP sprite provides ten distinct section illustrations. Both are served from the same origin and included in the PWA cache.

## Delivery
Add the page and illustration asset; add one Home 2 navigation link; update asset synchronisation and PWA cache; add regression tests; validate Worker syntax, asset sync and tests on a feature branch. Do not merge or deploy to production until reviewed.
