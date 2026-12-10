# Incident timeline

The Incidents page groups stored Windows events into incidents and shows the
inventory changes recorded before each one. The logic is in
`src/appcompat/engine/incidents.py`; it is served by
`GET /api/incidents/timeline?days=N` (1–30) and the MCP tool
`get_incident_timeline`.

## Incidents

An incident is one event repeating: the same provider, event id, category and
subject, with no gap longer than 30 minutes between occurrences. A longer gap
starts a new incident. Each incident has its first and last time, the number
of occurrences, and the most severe level among them. Up to 5,000 events in
the period are grouped; the page says so if there were more.

## Recorded changes

A snapshot is stored only when an inventory (applications, drivers, kernel
drivers, services) changes. So a change is known only to have happened
**between** two times:

- **not before:** the last time the previous snapshot was seen unchanged;
- **not after:** the time the new snapshot was collected.

Both times are shown. No single moment is invented. Items from a source that
failed in either snapshot are not counted as added or removed, as on the
Recent changes page. Only Windows snapshots are used.

## "Changes recorded before"

A change is listed with an incident when its *not after* time is before the
incident started and within the 24 hours before it. This is closeness in time
only. The page, the inspector, the API and the MCP tool all carry the same
note: being close in time does not show that a change caused the incident.

## Tests

`tests/python/test_incidents.py` covers grouping and gaps, the time window of
a change, non-Windows snapshots, and the look-back rule (a change that may
have happened long before is not listed). `App.test.tsx` checks that the page
lists an incident with its prior change and the note.
