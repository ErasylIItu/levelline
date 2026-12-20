---
name: invite-only-signup
description: "LIVE r78 since 2026-12-20: requests for access, group/curator/admin invite links (7 days), 14-day cleanup; migration 20261221000200_access.sql applied; backup pilot_private.backup_r78_functions"
metadata:
  node_type: memory
  type: project
  originSessionId: 39be38d9-e773-4509-8485-7df7a8a04ab5
  modified: 2026-12-20T16:26:32.079Z
---

Owner's decisions 2026-12-20 (to build later, nothing done yet):
- Sign-up without a link: account is created but closed; the person sees «Заявка отправлена, ждите подтверждения» and cannot enter. Admin sees «Заявки на доступ» in «Команда»: accept as student (choose the group right there), accept as curator, or reject (account deleted).
- Each group has its own invite link (made from the group): registering through it puts the student straight into that group with its curator, no waiting.
- General link = for curators (owner agreed «можно вообще ссылка для куратора»); a student who just comes without a link sends a request.
- Unaccepted requests are deleted automatically after 14 days.
- CORRECTION 2026-12-20: since r75 choosing «Админ» at sign-up is only a request that an existing admin accepts («Команда» → «Заявки в админы»), so admin sign-up is NOT an open hole (I wrongly said it was). Owner's idea, proposed: hide «Админ» from the sign-up page; admins register via a hidden link (still a request); curators via a general curator link; sign-in page unchanged.
- Brevo is not needed for this feature itself; only optional «Доступ открыт» letters. Brevo is needed anyway for confirmation / password letters at 400 students.

BUILT 2026-12-20 on the test copy only (not committed, not deployed, live DB untouched):
- Migration `supabase/migrations/20261221000200_access.sql`: tables `pilot_private.access_requests`, `pilot_private.invite_links` (one live link per kind/group, 7 days, a new one replaces the old); `pilot_setup_profile` reads `raw_user_meta_data->>'invite'`; «Куратор» chosen at sign-up no longer makes a curator; RPCs `prototype_access_status`, `prototype_invite_info` (anon), `prototype_invite_make/off`, `prototype_access_admin` (also deletes requests older than 14 days), `prototype_access_answer(user, 'student'|'curator'|'no', class)`. Triggers end a request when the person lands in a group/curators/teachers (so «Добавить по email» also lets them in).
- Site: route `#/join/<token>`; sign-up page has no role picker; waiting window in roles.js `viewWaiting`; «Команда» has «Заявки на доступ» and «Ссылки-приглашения» (curator, admin); group «Студенты» tab has «Ссылка-приглашение». kk/en translations added.
- Checked: roles-test ALL OK (238), browser flows on 8794 (group link → straight into the group; no link → waiting window; admin accepts → cabinet opens by itself within ~30 s).
- Still possible: metadata requested_role='teacher' without a link makes an admin REQUEST (harmless, still needs approval).
- DEPLOYED r78 2026-12-20 with the owner's «да»: migration applied to live (backup table pilot_private.backup_r78_functions, drop in ~2 weeks with backup_r76_*), files match, admin «Команда» checked live without errors.

**Why:** strangers must not get in; the owner wants admins to control every account.
**How to apply:** build on the test copy first ([[test-copy]]), DB change → owner's «да» before deploy.
