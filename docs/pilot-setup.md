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

1. Open **Staff sign-in** and navigate to **Pilot administration**. Use the [exercise catalog](../pilot/catalog.json) as a reference. Add an area, its GeoJSON boundary, the receiving desk, and rules that match service ownership. Use only synthetic records in the exercise.
2. Keep the stable pilot, area, and desk IDs. Assign a new revision for changed content, and retain IDs referenced by existing cases or active staff.
3. Validate and save the draft, then preview a sample report. Publishing validates the geometry in PostGIS and activates the catalog revision in one transaction. The application uses the published directory immediately.
4. Check a matching report, a conflicting area and pin, an ambiguous boundary, an unsupported category, and a review-desk transfer. Existing case assignments and their historical events remain in place.

On a fresh installation, `pnpm db:setup` loads the bundled exercise catalog. On an existing deployment, setup preserves the revision already published through the administration workspace. See [Pilot operations](pilot-operations.md) for administrator setup and the limits of the exercise.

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
