---
name: two-devices
description: 2026-12-21: student signs in from max 2 devices (3rd logs out the 1st) + no paste in essays, built on the test copy; Excel DECLINED by the owner
metadata:
  type: project
---

2026-12-21 the client asked (Kazakh text) for two things; the owner decided: **only the device limit**, «Excel не нужно» (no export, no Google/Excel sync, no 5/10 points scale) — do not offer again.

Rule built: students only (curators/admins free); a device = a browser sign-in (Supabase session_id); the 3rd sign-in logs out the earliest one, which sees a message on the login page; the admin sees the devices in the student card and can reset them. Not watertight: a modified client could still read data; it stops ordinary password sharing.

Same day the owner also asked: **no copy-paste in written tasks (essays)** — built as essayNoPaste in exercises.js, students only, browser-side. LIVE in r76 since 2026-12-20 (with the words table and the curator cabinet); backup tables pilot_private.backup_r76_* inside the live DB, to drop after ~2 weeks.

**Why:** the client wants to stop students sharing one paid account.
**How to apply:** see HANDOVER «Вход максимум с двух устройств»; related [[roles-and-final-test-plan]].
