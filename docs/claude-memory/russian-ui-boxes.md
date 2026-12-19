---
name: russian-ui-boxes
description: "The wrap-up box (recap, question, buttons) must be in Russian too, not English"
metadata:
  node_type: memory
  type: feedback
  originSessionId: be3413b9-e700-4146-ad46-61ab1276504b
  modified: 2026-12-09T21:11:42.634Z
---

Write the wrap_up recap, the question and the button labels in Russian, the same as the chat replies.

**Why:** the user saw the question box in English and asked «на рус проси».
**How to apply:** every mcp__ccd_turn__wrap_up call and every AskUserQuestion is in Russian. See also [[ask-before-any-action]].
