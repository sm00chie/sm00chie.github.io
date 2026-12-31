# SD Surf Cams

The maintained public app is hosted at https://tylerw.fyi/surf/ via GitHub Pages.

- `index.html` and `insights.js` render the dashboard, camera previews and spot directory.
- `api/` contains the NOAA and CDIP fetchers reused by `scripts/refresh-data.mjs` (Node 22).
- `data/` contains high/low and hourly NOAA predictions (UTC) and CDIP nearshore snapshots with absolute observation timestamps.
- `.github/workflows/refresh-surf-data.yml` refreshes the committed snapshots every 30 minutes, on relevant pushes, and on manual workflow runs. Failed fetches leave the last successful snapshot intact.
- The browser requests NOAA predictions directly with a snapshot fallback. For CDIP it reads raw GitHub first, then the deployed snapshot, because automated commits may not trigger Pages builds.
- CDIP readings older than three hours or without absolute timestamps are not displayed. Camera links remain available independently. Wave heights are modeled nearshore heights, not breaking wave estimates; some nearby beaches share proxy points. Wind descriptions assume a west-facing PB / La Jolla coast.

Manual refresh: run `node surf/scripts/refresh-data.mjs` and commit the changed JSON files.
