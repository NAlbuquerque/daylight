# Persistent calendar reminders

Proposed implementation for Daylight. Apple Calendar sets the alert time. Daylight remembers which occurrences still need attention on the wall. Dismissing a reminder changes only Daylight.

## Household setup

In the phone console, add **Keep alerts until dismissed** to each calendar shown on the wall. Offer **Off** (default), **Events marked #sticky** and **All events with alerts**. Off preserves today's ordinary alerts. All is useful for a dedicated household calendar, including a read-only feed if it supplies alarms.

For Family, choose **Events marked #sticky**. In Apple Calendar, set the recurring Recycling Day alert for the evening before collection and add `#sticky` on its own line in Notes for the series. Explain that other calendar members can see the note. Match a trimmed line case-insensitively on the server. Send only the resulting flag to the wall. A marked event without a supported alert has no trigger. Do not invent a default time.

**First check** — Use a test series on the actual shared iCloud calendar. Confirm the Pi's account receives both the note marker and the intended display or audio alarm, including on an edited occurrence. Check the calculated local time, especially for all-day events. Inspect booleans and timing only. Avoid logging raw calendar content. If the marker is absent, consider a title marker like the existing [Countdown] convention. If the alarm is absent, changing the marker cannot fix timing. Resolve that separately before rollout.

## When several alerts arrive

Keep the upper-right stack within the current 45% viewport height. Use two independent areas so a backlog never consumes the whole stack.

- **New alerts** get space above persistent reminders. Show urgent departure and delivery alerts first, then ordinary calendar alerts, then Sonos. Keep existing expiry times. Show the newest within each priority and provide a visible count and access to all other active alerts. Keep this area usable even with a long reminder list.
- **Until dismissed** shows up to two compact cards, newest alert first, then a **View all (N)** button when there is overflow. At smaller heights, reduce to one card and a count. Always leave a visible reminder or count. Show the occurrence date and calendar name to distinguish repeated titles. Use a stable tie-breaker for simultaneous alerts. Never rotate or automatically clear pending cards.
- **View all** opens a scrollable list with separate sections, individual actions and no bulk dismissal. New arrivals update the count without resetting scroll or moving a target under a finger or keyboard focus. Announce new items once. Return focus on close. Keep the front-door takeover, editing, settings and screen saver visibility rules in `src/App.tsx`. Hidden time never acknowledges an alert.
- Require a large, named **Dismiss** button on persistent cards. Disable swipe dismissal for these cards to avoid accidental clears while scrolling. Keep swipe and × for ordinary alerts. Respect reduced motion. Acknowledge by occurrence ID, never by position. Keep the action disabled while saving and offer retry if saving fails.
- Multiple alarms on **one occurrence** produce one card at the earliest supported alarm, matching `server/calendar/ical.ts`. Later alarms do not create copies or reopen a dismissal. Keep **Time to leave** independent even for the same event. Separate occurrences always have independent dismissals, including consecutive overdue collections.

| Example | Expected wall behavior |
| --- | --- |
| Monday 7 PM, Recycling and Trash both fire | Two pending cards. Dismissing Trash leaves Recycling. |
| 7:05 PM, a departure, delivery and track change arrive | The departure is visible above Recycling. Other live alerts are accessible by count. Temporary expiry never moves Recycling into dismissed history. |
| 8 PM, Recycling has a second Apple alert | Still one Recycling card, or none if already dismissed. |
| More chores arrive while someone is pressing Dismiss | Only the pressed occurrence clears. Overflow remains reachable and the next pending card fills the gap. |
| Wednesday, after Tuesday's collection and a restart | Monday's undismissed reminder still shows Tuesday's date. The next collection gets its own card when due. |

## Implementation sequence

1. **Settings and parsing.** Extend `src/modules/today/settings.ts`, `server/calendar/settings.ts`, layout validation and the integration editor. Preserve existing configurations, use Apply and revision conflict handling, and gate eligibility on Show in Calendar. In `server/calendar/ical.ts` respect explicit occurrence overrides before falling back to series notes and alarms. Preserve the existing first-alert calculation. Keep raw notes, provider IDs and credentials off the client.
2. **Occurrence identity.** The existing event ID includes the actual start and can change on a move. Add a separate opaque reminder key based on source, UID and original recurrence identity (RECURRENCE-ID for an exception, original occurrence start for a normal repeat, UID alone within a source for a one-off). Preserve date-only values for all-day recurrences. Verify the recurrence library exposes the original identity for moved exceptions. Do not change existing travel or calendar IDs.
3. **Durable state.** Add a SQLite table on the Pi independent of layout revisions. Store the key, source, minimal display title, occurrence dates, all-day flag, trigger time and state. Upsert eligible scheduled occurrences from the shared agenda in `server/calendar/route.ts`. Derive pending from trigger time and acknowledgement, so known reminders become due even across sleep or a restart. Never expire pending rows at event end. On dismissal remove display text and retain a compact acknowledgement while the occurrence can be returned again. Prune obsolete scheduled records and acknowledgements outside the supported replay window. Prevent a stale read from undoing a dismissal.
4. **Reconciliation.** Refresh details and timing on edits. If an undismissed occurrence moves into the future, hide it until its revised alarm. Respect a prior acknowledgement for the same occurrence. Clear confirmed cancellations, removed alerts and loss of eligibility. A successful complete read can establish absence only for the source and occurrence interval it covers. A past event dropping out of today's query is expected. Preserve pending rows during partial failures and mark stale data **Last known**. Purge affected state on calendar removal, account change or disabling access. Recheck eligibility before applying outstanding reads.
5. **Wall integration.** Return scheduled and pending reminders through the shared wall-only agenda response. Keep saved pending reminders readable when iCloud fails. Add an idempotent same-origin, on-device dismissal operation using existing access checks. Refresh the shared snapshot after success. In `src/components/WallNotifications.tsx`, exclude persistent occurrences from the ordinary alarm path, preserve departure notices and keep temporary history in its existing local store. Use the next trigger timer and recalculate on wake. Keep mock previews isolated from real persistence.
6. **Scope and limits.** Reuse the existing today plus seven days agenda read. No extra provider poll per card. The Pi can only schedule occurrences it has received. An event first created and completed while the Pi was offline may be missed. Alerts farther ahead can appear late. Edits outside the refreshed date range may go unseen. Defer historical backfill, snooze, custom schedules and title-matching rules.

## Verification before shipping

- Test marker matching, missing alarms, multiple alarms, recurring exceptions, moved events, time zones and daylight-saving transitions. Verify settings migration, Apply conflicts and unchanged ordinary behavior.
- Test duplicate reads, dismissal during refresh, failed writes, restart after midnight, cancellations, outages, reconnection and access removal. Check that a remote or unauthorized client cannot read or dismiss private reminders. Count provider requests and verify recovery after failure.
- Add a mock scenario with ten pending reminders, duplicate titles, an ordinary alert, travel, delivery and Sonos. Check portrait overflow, touch and keyboard dismissal during arrivals, screen saver on and off, front-door takeover, both themes and reduced motion.
- Update `src/help/guide.ts` and README when shipped. Run `npm run check` and `npm run check:release`. Verify the example on the Pi with the shared iCloud series before enabling it for household use.
