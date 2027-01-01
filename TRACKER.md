# Release candidate R2 • acceptance board

Owner for lab review and demonstration — Muhammad Saad (241892). Baseline tag starter-baseline. R2 commit bcf5a6e, evidence commit 0762d2a. Confirmed branch feature/archive-release. Evidence below is from the isolated test workspace unless stated otherwise. No remote approval or successful push is assumed.

| ID | Marks | User outcome and acceptance | Dependency | Evidence and review status |
|---|---:|---|---|---|
| 01 | 20 | Curator sees the best legal inspection, competing values and two levels | 07 | Verified on supplied cases. See flood.json, oracle.json and tests. Large examiner cases still need timing. |
| 02 | 20 | Two desks cannot advance the same version twice. Replay preserves earlier results | 07 | Verified with PostgreSQL, Redis and two processes. See integration.txt, database.json, restore.txt and offline.txt. Windows isolated restore and replay passed. See recovery-check.json. |
| 03 | 20 | Student traces a command and changes an unfamiliar case | 01,02 | Live individual defence outstanding. Use Report page 1 and trace web/main.jsx to src/main.ts, store.ts, folio.ts and evidence.ts. |
| 04 | 16 | Reader checks historical evidence, revisions and temporary comparisons | 02 | Implemented. See ash-before.json and ash-after.json. Independent reader observation and repeat pending. |
| 05 | 14 | All desks operate on narrow and wide screens | 04 | Three Chromium journeys passed. See browser.txt, examiner.png and desk.png. Full accessibility audit pending. |
| 06 | 14 | Operator keeps service available through replica loss | 02 | NGINX process run verified. See healthy.json, interrupted.json and incident.log.txt. Windows Docker and SingleReplica firing verified. Docker recovery confirmed. Grafana capture in evidence/grafana.webp. |
| 07 | 14 | Historian proves the classification and smallest sets | 09 | Supplied hearings and synthetic cases verified with tests and independent oracle. See ash.json and flood.json. |
| 08 | 14 | Reviewer can reproduce and promote a tested image | 01–07,09 | 42 cases passed, checks and build passed. Workflow supplied. Isolated Docker rollback passed at c42c51f. Remote CI, registry digest, staging and approvals still require verification. |
| 09 | 12 | Conservator evaluates three methods and ranks legal seams | archive.json | Verified. See model.json in evidence, data/model.json and Report page 2. |
| 10 | 6 | Individual work is traceable from story to release | 08 | Local record and AI disclosure in report. Private board, personal review, commit, PR and release links pending. |

## Definition of done

Test the user outcome against the supplied campaign and an independent expectation. Review the diff and disclosure. Verify the build, deployment, publication, rollback and evidence. Record the real board, review, commit, workflow URL, tested image digest and tagged release before closing the story.

## Minimal regression checks

- T4 blank previously left N1 reusable. T2 must be unavailable. See blank consumes shared patch.
- A before B across rows was previously true. The independent coordinate check and before test require false.
- A repeated key with changed answer previously passed an action-only comparison. The integration client expects 409 and three events.
- Previously a live cache key could answer a past request. The client reads versions 0, 1, 3, 2 and 3 across two endpoints.
- The supplied prometheus.yml used folio_name. The corrected job_name and board queries require a live dashboard check.
- Development and inference previously scaled gap differently. Both now divide by 25. Compare the held-out metrics using npm run evaluate.

## Known limits

The solver enumerates physical layouts in memory. Very permissive inputs can be expensive. The deployment scripts require an available loopback port 18080. Existing pre-R2 folios without an opening snapshot cannot recover lost historical catalogue versions. Use a fresh ID for the panel. The lab starter audit showed three moderate findings. Review the dependency audit and scan before promotion. Do not claim external approvals, user observations or lab evidence that have not occurred.
