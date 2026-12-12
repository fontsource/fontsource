---
name: posthog-triage
description: Triage Fontsource PostHog errors and linked GitHub issues. Use for alert cleanup, recurring exceptions, grouping, suppression, and identifying actionable website or API bugs.
---

# PostHog triage

Use an authenticated PostHog integration or UI and GitHub CLI or equivalent.
Confirm the project against the ticket links (Fontsource EU project 280021).
For a review, report proposed changes only. For an authorized cleanup, apply
the requested actions without posting comments. Report unavailable access.

## Build the queue

- List open issues with `gh issue list -R fontsource/fontsource --state open --limit 500 --json number,author,title,body`. Page further if needed. Only manage tickets from `app/posthog-eu` linking to this project.
- Match each link's fingerprint to PostHog events. A fingerprint is different from an issue UUID. Check older dates and merged or suppressed groups when a ticket has no recent match.
- Also review active errors over the last 30 days, including older groups with new activity. Rank by affected users, recent spikes and broken tasks. Read existing grouping and suppression filters and check whether they are enabled.
- Inspect representative events across fingerprints and releases. Compare library, exception type and value, handled state, browser, route, mapped frames and subsequent successful activity. Check current main and merged PRs against event times. A handled error can still break a page.

## Choose the highest applicable level

| Level | Evidence | Action |
| --- | --- | --- |
| 3 Fix | Current app code breaks a user task or a repeatable regression has a concrete fix | Keep one ticket and group visible. Give the failing path and smallest fix. |
| 2 Group | Same cause across variants, or meaningful impact with unclear cause | Merge confirmed duplicates, group future events and retain one signal. Close duplicate tickets. |
| 1 Hide | Isolated, opaque browser failure with no actionable app evidence after inspection | Suppress the individual issue and close the ticket as not planned. Limit any ingestion filter to a verified fingerprint. |
| 0 Drop | Repeated external noise or confirmed benign recovery | Suppress the family at ingestion, hide existing groups and close tickets as not planned. |

For a shipped fix, verify the affected release and check for recurrence before
resolving in PostHog and closing as completed. Leave unrelated issues alone.

## Prevent repeats

- Check every pass for a stable shared rule. Compare missed events with each existing condition, including browser aliases, missing properties and changed wording. Extend a matching rule when safe. Preserve its other constraints.
- Grouping controls future grouping. Merge historical duplicates separately. Keep the canonical group linked to the surviving ticket. Closing GitHub alone cannot prevent new alerts.
- For example, keep the standing web Error suppression for `Unable to decode turbo-stream response` across fingerprints. Review different decoder errors separately. Keep React hydration failures and download failures visible when grouping. Avoid blanket filters for TypeError, HTTP 500 or network errors.
- Preview proposed filters over 30 days across all statuses including test accounts. Inspect unexpected matches and check a known positive and an unrelated negative. Prefer library + type + stable message, adding source or function when needed. If evidence is insufficient, narrow the rule or skip it.
- Full ingestion suppression permanently discards matching events. Use it only with authorization for that scope. For retained signals, check whether grouping creates a new issue before closing duplicates.

## Verify

Read back changed rules and statuses, then re-list open bot tickets. Report
counts, links to actionable issues, rule scope, and any gaps. Distinguish
verified configuration from future results that require new events.
