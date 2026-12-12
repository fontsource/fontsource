---
name: posthog-triage
description: Triage Fontsource PostHog alerts and linked GitHub issues. Decide what to fix, monitor, close, group, or suppress.
---

# PostHog triage

Treat each alert as a claim to test, not a request for code. Recommend
only unless cleanup is authorized. Never post GitHub comments.

## Challenge the ticket

List all open `app/posthog-eu` issues in `fontsource/fontsource`. Match each
fingerprint to events in PostHog EU project 280021. Check recent active
groups and existing rules, prioritizing broken tasks and affected users.

- **What failed for users?** Check frequency, severity and recovery. A handled
  error can break a page; a missing next pageview doesn't prove it did.
- **What evidence argues against a product bug?** Compare browsers and releases.
  Trace mapped frames to current code and recent fixes. Separate stale tabs
  after a deploy from failures on fresh loads.
- **What happens if we do nothing?** Recommend the smallest fix only when
  likely harm outweighs maintenance and regression risk. One severe failure
  can justify action. Give temporary workarounds a removal condition.

## Decide separately

- **GitHub:** Keep a ticket only for a justified fix or a concrete follow-up.
  For monitoring, name when to recheck and what would change the decision.
  Close acceptable failures as not planned. Close as completed only after
  verifying the shipped fix and checking for recurrence on the new release.
- **Grouping:** Merge confirmed duplicates, keep one tracking ticket if needed,
  and close duplicates separately. Group future events by shared cause, not
  just matching messages. Check why existing rules missed them.
- **Suppression:** Closing a ticket doesn't mean dropping events. Suppress only
  the individual issue for isolated, unactionable browser noise. Suppress
  future matches only for confirmed external noise or expected recovery.
  Keep hydration, download failures and uncertain cases visible.

Preview proposed rules over 30 days across all statuses, including test
accounts. Prefer library, exception type and stable message over bundle names.
Reject unrelated matches. Full suppression permanently drops events.

Report decisions with evidence, links and verification gaps. After cleanup,
read back rules and statuses and re-list open bot tickets.
