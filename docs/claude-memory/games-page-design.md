---
name: games-page-design
description: «Ойындар» page must match the owner's three collage pictures exactly; art made with ChatGPT in high quality, three languages
metadata:
  type: feedback
---

The games page (`viewGames()` in words.js, `.gm` block in styles.css, pictures in `media/ui/games/`) must look exactly («точь в точь») like the three pictures the owner sent on 2026-12-16: same objects, colours, positions and words. Art is to be made in ChatGPT for quality, in RU/EN/KZ.

**Why:** the owner said «мне нужно чтобы было точь в точь запомни» and «с гпт нам нужно качество», after I offered to crop the pictures instead.

**How to apply:** compare every generated picture with the owner's original side by side and redo the ones that differ; do not add or drop elements on my own. When the owner sends a design picture, treat it as the exact target. Related: [[ask-before-any-action]].

State 2026-12-16: all art is made and cut (`media/ui/games/`: 16 games, `choose-ru`, `match-ru`, `flip-ru`, transparent `hero.webp`); `gameArt` in words.js picks the Russian copy when LANG is ru. The page keeps the site's common snow background (the owner removed a separate background from «Словарь» in r61). Live since r62 (2026-12-16), deployed after the owner's «да»; next deploy is r62 → r63. Owner wants one common snow background on all pages.
