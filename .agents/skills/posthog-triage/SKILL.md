---
name: posthog-triage
description: Review Fontsource PostHog alerts and linked GitHub tickets. Use for triage, duplicate grouping, suppression, or finding actionable regressions.
---

# PostHog triage

For review requests, recommend actions only. During authorized cleanup,
apply changes without posting GitHub comments.

## Check the evidence

1. List all open issues from `app/posthog-eu` in `fontsource/fontsource`.
   Match each link's fingerprint to events in PostHog EU project 280021.
   Check recent active groups too, prioritizing broken tasks and affected users.
2. Compare sample events across browsers and releases. Trace mapped frames
   to current code and recent fixes. Check whether users recovered.
   A handled exception can still break a page.

## Decide by impact

| Level | Evidence | Action |
| --- | --- | --- |
| 3 Fix | Current product bug with a concrete fix | Keep one ticket open. Explain the failing path and smallest fix. |
| 2 Group | Recurring failure with plausible user impact | Keep one visible group and ticket. Merge confirmed duplicates. |
| 1 Hide | Isolated browser error with no actionable trace | Suppress that issue only. Close as not planned. |
| 0 Drop | Confirmed external noise or expected recovery | Suppress future matches and existing issues. Close as not planned. |

For shipped fixes, verify the affected release and check for recurrence
before resolving and closing as completed.

## Prevent repeats

Check existing filters on every pass. Find why variants escaped before
adding rules. Group future duplicates by shared cause. Close duplicate
tickets separately. Keep hydration and download failures visible.

Preview filters across all statuses over 30 days, including test accounts.
Check for unrelated matches. Prefer library, exception type and stable
message over bundle names. Full suppression permanently drops events.
If uncertain, keep the signal.

Read back rules and statuses, then re-list open bot tickets. Report changes,
remaining actionable links and any verification gaps.
