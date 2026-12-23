# AI Sense — Breath Research v0.1

An initial research platform for breath-sensor data. Built for Ethernal / AI Sense.

## GitHub Pages website and demonstration

The public website lives in `docs/index.html`. It includes the 60-second English product video at the top, a platform overview, a proposed research pilot, FAQs and links to Ethernal and the source repository. Video playback is user-initiated, with native controls, inline mobile playback and an MP4 download fallback. The video has on-screen text and no audio. All landing-page assets are served from this repository; there are no analytics, external fonts or embedded third-party players.

The functional public demonstration lives in `docs/demo/index.html` and is linked as **Explore live demo**. It is self-contained and works under a repository subpath, with no credentials or backend service. Select **Load synthetic demo** to explore 18 generated profiles. The demo stores synthetic workspace state only in the visitor's browser. Research-signal imports are disabled in this public demonstration. Existing demo state is retained because the storage key and origin are unchanged.

Public routes:

- Landing page: `https://srdjan-ethernal.github.io/ai-sense/`
- Synthetic demonstration: `https://srdjan-ethernal.github.io/ai-sense/demo/`

Rebuild after editing the application:

```powershell
node scripts/build-offline-demo.mjs --pages
```

The Pages build regenerates only the demo and synthetic signal illustration; it preserves the hand-authored landing page and video. In **Settings → Pages**, select **GitHub Actions** as the source. On pushes to `main`, the included workflow verifies tests, browser-script syntax, local links and reproducible generated output, then publishes only `docs/`. Pull requests run verification without deployment. A manual run is also available from the Actions tab. GitHub Pages serves both public routes; run the Node server below for the server-backed research workflow.

An offline HTML demonstration can also be generated with `node scripts/build-offline-demo.mjs`. It uses browser-local storage when available and does not connect devices or accept research-signal imports. The source project below includes the actual server-backed import workflow.

## Run locally

Requires Node.js 24 (tested with 24.24.0). No npm install or third-party runtime dependencies are required.

```powershell
node server.mjs
```

Open http://127.0.0.1:4173 in your browser. Keep the terminal running. Stop with Ctrl+C. The server listens only on loopback; local development uses a fixed local-owner identity. It is not a multi-user clinical server. Database records are persisted in `.data/research.sqlite`. Do not publish that file.

## First walkthrough

1. Select **Load synthetic demo** to create a synthetic study with 18 profiles, eight sensor channels, six references and one intentionally high-humidity profile.
2. Open **Samples**, select **Inspect**, then **Compare to reference**. The deliberately shifted synthetic profiles illustrate response-distance changes. None of these measurements are from a human or real device.
3. Under **Protocols**, create a research study and draft protocol. Under **Devices & adapters**, register a file-import device.
4. Download the CSV template. It contains synthetic data, not a clinical collection protocol. Replace it with appropriately authorized measurements, mapped to the documented common schema.
5. Import with a coded subject identifier and review acquisition QC. Keep participant identification, consent documents and reference findings in the institution's approved system.
6. Export the workspace as JSON or an individual signal as CSV. The activity log records changes made through the API.
7. **Partner programs** contains verified public access routes and editable inquiry drafts. No emails or applications are submitted by the application.

## Implemented

- Study, device and protocol-version records.
- Normalized CSV/JSON measurement intake with server-side validation.
- Baseline, sampling and recovery phase checking, baseline stability, environmental and recovery QC rules.
- Raw time-series storage, normalized visualization, cohort and study filters.
- An exploratory reference-distance baseline, versioned as `relative-response-reference-distance/v0.1`.
- Exact study/device/protocol/channel/source matching. Same-subject repeats and QC-failed references are excluded; at least three distinct reference subject codes are needed.
- JSON workspace export, per-signal CSV export, partner brief and inquiry drafts.
- SQLite local persistence and a Cloudflare Worker/D1 deployment build. Hosted access relies on Sites authentication; records are scoped by the authenticated Site user ID.

## Explicit limitations

- This is a working research prototype, not a clinically validated diagnostic product or production medical system.
- The analytical baseline is a deterministic numerical method, not a trained disease classifier. There are no validated sensitivity/specificity results, calibrated disease probabilities or treatment recommendations.
- The default distance threshold of 3 and variance floor of 0.02 are engineering configuration choices, not clinically established limits.
- Vendor-specific hardware connectors are not implemented. Registering a device does not establish a serial, Bluetooth, cloud or live acquisition connection.
- Real clinical reference results remain external in v0.1; the UI does not collect diagnoses, names, emails or direct patient identifiers.
- Coded research data can still be sensitive. This version has not established clinical governance, data residency, institutional approvals, retention/deletion workflows, formal model validation or a certified audit trail.
- Protocol versions are draft configuration; setting timings does not approve a human collection procedure.
- The application is not suitable for unreviewed upload of patient data. Use synthetic data for evaluation until the institution has reviewed deployment and data handling.

## Common signal format

CSV fields: `time_ms,phase,sensor_1,...,sensor_N,temperature_c,humidity_pct`.

- 2–64 channels and 15–5,000 rows; at least five rows per phase.
- Phases: `baseline`, `sample`, `recovery`, in that order.
- Strictly increasing timestamps; finite numerical readings and consistent sensor columns.
- Maximum import/request size: 2 MB. Extra columns and direct-identification fields are rejected.
- Map vendor raw values and acquisition phases before importing. Preserve device-specific sensor units and calibration information in the acquisition documentation. The platform does not make different sensor technologies interchangeable.

## API

`GET /api/health`, `GET /api/bootstrap`, `GET /api/export`.

`POST /api/studies`, `/api/devices`, `/api/protocols`, `/api/samples`, `/api/analysis`, `/api/demo`.

The local server is a loopback-only single-owner development service. The hosted Worker requires dispatch-injected `oai-authenticated-user-id` and scopes every record read/write to that ID. Cross-origin browser writes are rejected. There is no standalone device authentication/token management in v0.1.

## Verify and build

```powershell
node --test tests/core.test.mjs tests/api.test.mjs
node --check public/app.js
node --check docs/landing.js
node scripts/build-offline-demo.mjs --pages
node scripts/check-pages.mjs
```

For an optional Cloudflare/Sites Worker deployment, create a private `.openai/hosting.json` from `hosting.example.json` and set the project ID for your own hosting account. Run `node scripts/build.mjs` and `node --check dist/server/index.js`. This separate dependency-free build embeds the frontend into `dist/server/index.js` and copies the hosting manifest and ordered schema migration to `dist/.openai/`. The private hosting manifest is intentionally excluded from Git. The D1 migration is schema-only; demonstration data is seeded only through the explicit demo action.

The implementation uses standard browser JavaScript and a dependency-free Worker/Node backend.

## Partner access findings

See `AI_Sense_Partner_Brief.md` and the in-app partner page. Access routes are public evidence, not proof of startup acceptance, discounts, free hardware, open application deadlines or raw-data rights. A commercial startup does not automatically qualify for academic support.

## Next development milestones

1. Select one clinical research question and institutional partner; establish study governance and an approved hosting/data architecture.
2. Agree with a sensor provider on raw-data rights, SDK access, costs, repeatability evidence and humid-breath feasibility.
3. Implement and verify one real hardware adapter, with reference gas/blank measurements and device calibration metadata.
4. Add institutional membership/roles, consent/reference-system links, retention/deletion, operational backups and immutable audit requirements.
5. Design participant-grouped, temporal and external-site validation before developing disease-specific models. Synthetic demo results cannot support clinical claims.

## Verification performed

Seven automated core/API tests initially passed: extraction; CSV rejection; invalid numeric/time/phase handling; reference isolation; shifted-signal comparison; humidity QC; and persisted API study/import/export/ownership workflow. See tests for exact scope. Browser and hosted verification status is recorded in the delivery message rather than assumed here.

Core/API tests, module syntax checks and the deployable Worker build passed. Browser rendering verification is not claimed by these automated checks.
