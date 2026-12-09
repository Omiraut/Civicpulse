# Civic Pulse district pilot setup

The supplied exercise uses fictional Suryanagar District. The deployment runs one pilot catalog per database. A partner proposal records the data needed for approval without changing the running application.

## Prepare a partner proposal

Copy [the proposal template](../pilot/proposal.example.json) into a working file. Its place names and coordinates are placeholders.

| Record | Information to collect | Who confirms it |
| --- | --- | --- |
| Pilot identity | District, catalog version, operating scope, proposed district review desk | District sponsor and nodal officer |
| Area | Official name, area type, LGD code or agreed official location identifier, official boundary, source, and verification date | GIS, revenue, municipal, or Panchayati Raj data steward |
| Receiving desk | Office name, area, reference to the approved receiving process, named accountable officer and alternate in the partner’s own contact register | Department head or municipal/panchayat lead |
| Routing rule | One receiving desk for each supported area and issue type, plus the reference that establishes responsibility | Receiving officer and district nodal officer |
| Escalation and closure | Acknowledgment window, escalation contact, evidence standard, and citizen dispute process | District nodal officer and participating departments |

Store personal contact details in the partner’s contact register. The catalog carries office labels and document references.

Use GeoJSON Polygon or MultiPolygon boundaries with WGS 84 coordinates ordered as longitude and latitude. For an exercise, the map and PostGIS use the same catalog geometry. Where zones overlap or a pin lies on a shared boundary, the router sends the case for review. Keep road and drainage ownership with the asset owner. Enable automatic routing only for a category and area where one receiving office has agreed to take responsibility.

Run a structural check and list missing references with:

```sh
pnpm pilot:validate path/to/proposal.json
```

This check does not authenticate a document or grant authority approval. A catalog with mode `proposed` cannot run in the exercise application. The starter packet deliberately omits real boundaries, references, and sign-offs.

## Run or expand an exercise

1. Edit [the exercise catalog](../pilot/catalog.json). Use synthetic names and records. Add a new area with its geometry, the desk that serves it, and explicitly approved **exercise** rules for the categories that desk should receive.
2. Keep the stable pilot, area, and desk IDs. Bump the catalog version for every revision. Use a separate database when changing pilot IDs. Keep IDs referenced by existing cases so officers can continue to access their history.
3. Run `pnpm pilot:validate` and `pnpm db:setup`. Setup validates polygon geometry in PostGIS, records the catalog revision, and applies the shapes in a database transaction. An existing revision with different content is rejected.
4. Build and restart the web process and worker so both use the same catalog revision. New complaints are blocked while the web app and database catalog differ. Existing cases retain their routing details and timeline.
5. Test a matching report for each live exercise rule, a conflicting area and pin, an ambiguous boundary, an unsupported category, and a review-desk transfer. The exercise uses synthetic reports, labeled demo access, and simulated WhatsApp.

## Conditions for a live pilot

- Name the district sponsor, nodal officer, participating offices, and an owner for each supported service category.
- Agree on receiving and escalation procedures, case status responsibilities, proof handling, and dispute review.
- Obtain partner sign-off on authoritative jurisdiction data and on the staging test results. Include boundary edges, overlapping responsibility, and service-area exceptions.
- Set up verified citizen and officer identity, enforce department-scoped access, and enable audited evidence storage with retention and deletion controls.
- Approve the privacy notice and data-processing arrangements. Validate what can safely be published, including small counts and sensitive categories.
- Enable WhatsApp only after approvals and staging tests. Confirm opt-in, vendor delivery behavior, and partner acceptance of the alert channel.
- Record the approval to begin the limited trial. Exercise access must be replaced with verified identity before accepting real complaints.

## Pilot measures

| Measure | Calculation | Why it matters |
| --- | --- | --- |
| Correct first assignment | Correct first desk assignments divided by assessed complaints eligible for direct routing | Identifies where rules or ownership data need correction |
| Acknowledgment time | Median elapsed time from Civic Pulse submission to recorded acknowledgment, with sample size | Shows whether cases enter the department queue |
| Unacknowledged workload | Assigned, open cases beyond the partner’s agreed acknowledgment window | Provides a list for the nodal officer to investigate |
| Resolution evidence completeness | Authority resolutions carrying an approved action reference or evidence divided by reviewed resolutions | Checks whether closure is documented |
| Disputes and reopenings | Disputed resolutions divided by cases where citizen feedback was received | Helps distinguish closure from a satisfactory outcome |

Confirm baselines and thresholds with the pilot offices before the trial. Expand by area and service category after reviewing results with the nodal officer.
