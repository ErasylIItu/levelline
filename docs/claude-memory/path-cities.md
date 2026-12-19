---
name: path-cities
description: New street backgrounds for «Мой путь» (12 places wanted, 8 new) - every city must be unique, also along the road; drawn in ChatGPT in the app browser (started 2026-12-15)
metadata:
  type: project
---

The user wants 10-12 backgrounds instead of 4. New: Harvard, Oxford, London, Edinburgh, Washington, Chicago, San Francisco, Toronto; Times Square stays last.

- First try had the same lamp / stall / cart / garland square in every city; the user rejected it: «у каждого города у каждого фото своя уникальность». Never reuse objects or the bottom scene between cities.
- Must stay common only: empty middle for the buttons, same lilac snow, same width, winter evening. No text, logos or coats of arms.
- Drawn in ChatGPT chat "Harvard Winter Campus Image" in the built-in browser (the user signs in there, not in Chrome). Desktop 1051x1496, phone 887x1774. Downloading opens a save dialog only the user can answer.
- Accepted: the second Harvard (books, red boat, globe, snowman, telescope and owl, frozen pond).

**Why:** repeats look boring to the user.
**How to apply:** then cut into pieces like `media/ui/path` (see STREET in path.js), show on a test page, deploy only after «да». Related: [[lion-mascot-path]].

**State 2026-12-15:** all 8 cities are built into path.js in the working copy and passed the local check (54 streets, phone and computer, 3 languages). LIVE since r56 (2026-12-15, after the user's «да»), not committed. Originals: 16 PNG files in the user's Downloads folder (saved 21:33-21:57), cutter: `tools/dev/path-pictures.py` (reads src/<place>-<d|p>.png). Similar pairs told to the user: boat (Harvard, Oxford), old car (London, Chicago), sled (Harvard, Toronto), fire (Edinburgh, Washington). The four New York places still share lamps, carts and the same garland square among themselves.
