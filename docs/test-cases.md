# Civic Pulse test cases

## Automated checks

| Case | Expected result | Coverage |
| --- | --- | --- |
| Category suggestion | Clear English or Marathi text suggests the issue type. Multiple matching categories go to review. | Vitest |
| Responsibility | Civic complaints route to the matching local office. An out-of-area or conflicting pin and uncertain road ownership go to district review. | Vitest and API |
| Criminal report | Civic Pulse presents an official police handoff and a call 112 link. | Vitest and Playwright |
| Duplicate submission retry | The same idempotency key and input returns the original receipt. Changed input returns a conflict. | API |
| Case and officer access | Invalid tracking codes fail. Officer sessions only expose the selected desk's cases. | API |
| State update conflicts | An update based on an old case version returns a conflict. Invalid transitions fail. | Vitest and API |
| Resolution proof | Resolution requires a note plus a proof photo or action reference. The citizen can see the proof and confirm resolution. | Playwright |
| Dashboard privacy | The public API exposes aggregate data. Sensitive categories and small counts are withheld, and filenames, private messages and tracking credentials stay out of the response. | Vitest and API |
| Responsive interaction | Filters update the dashboard; the layout fits mobile and desktop; the report form uses keyboard focus for the next step. | Playwright |

## Manual acceptance cases

| Case | Steps | Expected result |
| --- | --- | --- |
| Map or GPS unavailable | Deny geolocation, enter a village or landmark, and review the report. | Manual entry remains usable. Unconfirmed jurisdiction goes to district review. |
| Border correction | Submit a report with a conflicting area and map pin. Open the District Review Desk and transfer it to the corrected local office with a reason. | The receiving desk sees the complaint with the corrected area. The citizen sees the transfer in the timeline. |
| Additional information | Acknowledge a report and request a landmark. Sign in with the tracking code and reply. | The additional information appears in the timeline and case handling resumes. |
| Duplicate incident | Submit two reports for the same issue with the same area and category. Link the newer report to the original from the authority queue. | Both reports have their own receipt. The public dashboard counts one incident once the worker refreshes. |
| Disputed resolution | Resolve an in-progress case and select Dispute resolution from tracking. | The case is reopened with the citizen's explanation. |
| Official case reference | Submit a state grievance referral and record the reference received after official filing. | Tracking shows a reference supplied by the citizen. The case keeps the referral status. |
| Simulated WhatsApp | Submit a local case with simulated updates enabled and run the background worker. | The delivery log records the citizen and officer notification events as simulated. |
