# Jurisdiction Workflow Security Review

Review date: 2026-12-11

## Scope

Read-only review of the interim case jurisdiction-verification workflow, including case and document authorization, SYS_ADMIN assignment, owner access, Lawyer assessment review, and queue refresh behavior.

## Findings

| # | Severity | File | Lines | Finding | Confidence |
|---|---|---|---|---|---|
| 1 | LOW | `apps/web/src/pages/Cases.tsx` | 85-117, 162-190 | An administrator's open unassigned queue is not refreshed when a different administrator assigns a case. A stale card remains until the page reloads/remounts; an attempted assignment is rejected server-side with `409`. | 9/10 |
| 2 | LOW | `apps/api/src/routes/cases.ts` | 213-216, 300-305 | The unassigned queue includes all cases with `districtId: null`, but assignment also requires `status: NEW`. A null-district case with another status appears in the queue but cannot be assigned through this route. | 9/10 |

## Confirmed controls

- Intake rejects client-supplied district IDs and creates new cases with `districtId: null`.
- The unassigned queue and jurisdiction assignment routes require `SYS_ADMIN`.
- Assignment validates that the destination district has an active PLV account, requires a meaningful verification note and source reference, and conditionally updates only an unassigned `NEW` case.
- District assignment, status advancement to `PENDING_VERIFICATION`, and the `DISTRICT_ASSIGNED` event are performed in one transaction. The event actor is the authenticated administrator.
- Citizen and Family case/document access is owner-scoped. PLV case, document, verification, and assessment access is district-scoped.
- Lawyer case and assessment access remains district- and assignment-scoped. Lawyer document access additionally rejects null-district cases.
- Existing cases with a district retain their existing district values and remain subject to their existing district and Lawyer-assignment scopes.

## Verification limits

The API tests and TypeScript checks passed during implementation; the API suite reported 12 files and 141 tests. This review did not apply the Prisma migration, connect to a production database, or exercise the UI in a browser. The queue's cross-administrator refresh behavior was not covered by a browser-level test.
