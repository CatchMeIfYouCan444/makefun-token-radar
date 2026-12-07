[![make.fun · Build the best token launch radar](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/CatchMeIfYouCan444/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/CatchMeIfYouCan444/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# LaunchScope — Token Launch Radar

An entry for make.fun's **token-radar-01** bounty ("Build the best token launch radar").

`main.ts` (Node 22, standard library only) reads the sealed snapshot at
`/input/snapshot.json`, ranks every pre-token protocol with the LaunchScope model in
`lib/model.ts`, and writes:

- `/output/board.json` — the ranked board (all 40 watchlist protocols plus early finds
  below the watchlist floor),
- `/output/data.js` — the same board for the dashboard,
- `/output/dashboard/` — a static, offline radar page (`index.html`, `app.css`, `app.js`):
  sortable board, category/search/watchlist filters, a live-token view kept apart at
  market value, and a per-protocol detail panel that recomputes the model on the page,
- `/output/screenshots/` — three renders of the dashboard (board, detail, filtered),
- `/output/dossier.json` — written by `buildDossier` from `vendor/makefun-board.ts`,
  byte for byte as the scorer rebuilds it.

The model: implied value = TVL × 0.30 base, × a damped seven-day growth factor,
× a maturity factor from days tracked, × a chain-breadth factor. No protocol name is
ever special-cased; every figure comes from the snapshot itself.

Run it outside the grader with:

```
MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir holding snapshot.json>
```

Implied values are the model's own estimates, not predictions of whether or when a
token is issued, and not financial advice.
