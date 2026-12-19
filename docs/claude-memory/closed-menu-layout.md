---
name: closed-menu-layout
description: Desktop layout when the left menu is closed (live r50) - pages stretch to 1440px, lessons centred at 1280px; five empty cards stay
metadata:
  type: project
---

Live since 2026-12-14 as r50. With `body.menu-collapsed` above 960px: `.page` up to 1440px and centred; lesson pages (`.page.wide` without `.stretch`) stay 1280px and centred; profile and class settings (`.form-cards`) go in two columns. Open menu and phones unchanged. Mockup: Figma file in [[phone-lesson-layout]], page "Компьютер: панель закрыта".

The user was offered to hide the five empty cards under the home banner (`quickRow`) and chose to keep them; what goes in them is undecided.

**Why:** the user found the empty right side ugly when the menu is closed.
**How to apply:** new pages must look full at 1440px; do not remove the empty cards without asking.
