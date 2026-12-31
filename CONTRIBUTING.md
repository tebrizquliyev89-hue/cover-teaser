# Contributing to Cover Teaser

New browser reports, small fixes and translation corrections are welcome.

## Report a playback problem

Start with **Use test files** in the standalone app. Include the browser and OS versions, selected format, actual file extension, error message, and whether the downloaded file has both sound and a moving picture. State if the problem appears with the included synthetic example or only with a specific file type. Keep personal files, credentials and unreleased tracks out of public reports.

## Change the code

1. Use Node.js 24 or later. Edit `src/cover-teaser.ts` or the three files under `demo/`.
2. Run `node tools/build.mjs` and `node --test test/*.test.mjs`. Include the regenerated files with your changes.
3. Add a regression test for behavior changes. Keep the standalone page functional offline.
4. Submit a focused change. Describe the behavior before and after the change and state which browser checks you ran.

## Browser checklist

| Test | Expected behavior |
| --- | --- |
| Open the local HTML file offline | A portrait test card is visible and creation is disabled until both inputs are ready |
| Load the test files and export in Auto | A two-second clip has a moving cover, level bars, and quiet noise during playback |
| Request MP4 and WebM separately | Supported formats export with matching file extensions. Unsupported formats show a message |
| Try a track longer than 15 seconds | Recording ends near 15 seconds with both sound and picture |
| Cancel mid-recording, then retry | No stale download appears. A new recording can complete |
| Switch RU and EN after export | The result and download link survive the language switch |
| Hide the tab during recording | Recording is cancelled and the interface explains how to retry |
| Reset after download | The previous player and link disappear |
| Try a corrupt file or an empty file | A useful error replaces the recording state |

Please distinguish a local test from verified compatibility on another device.
