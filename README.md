# AYNTRIA Doctor Workspace

A lightweight synthetic-research demonstration that extends the original browser workspace with an optional local document-retrieval sidecar. The supplied static HTML/CSS/JS app and existing hash routes remain intact.

> **SYNTHETIC RESEARCH DEMO — NOT FOR CLINICAL USE.** The bundled patient references, histories, observations, alerts, illustrative indices, and review events are fabricated. This project does not diagnose patients, make care recommendations, connect to real patient records/devices, or claim clinical validation. Never use it for patient care.

## Run the workspace

No package installation or build step is required. In terminal 1, serve the static frontend from the project root:

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. Existing routes are hash-based:

- `#/doctor/overview` — synthetic overview and research workflow
- `#/doctor/monitoring` — synthetic monitoring records and filters
- `#/doctor/patients` — synthetic directory
- `#/doctor/patients/AT-1048` — patient workspace with fabricated context, observations, legacy illustrative demo index, actual-provider availability, research status, and document knowledge panel
- `#/doctor/alerts` — fabricated review items
- `#/doctor/activity` — synthetic activity
- `#/doctor/settings` — local display and privacy preferences

## Enterprise modules

The enterprise routes are served by `enterprise.js`, loaded before the existing `app.js`; they share the same bundled synthetic patients and encounters, department filters, browser-local preferences, and the existing Python sidecar status/audit endpoints. Existing Doctor routes remain unchanged.

- `#/hospital/overview` and `#/hospital/departments/:slug` — synthetic encounter summaries and department views. Capacity is unavailable until explicitly entered as demo data in Admin; emergency, live census, workforce, and hospital-system feeds are not connected.
- `#/hospital/flow` and `#/hospital/beds` — date-filtered synthetic encounter activity, department/status filters, completed transfer-route counts, explicitly requested transfer workflow, and locally configured demo beds. Transfer completion checks configured destination capacity and updates the shared synthetic department; a separate human-triggered discharge action updates the encounter and bed occupancy. These actions change local demo state only.
- `#/trust/overview`, `#/trust/reviews`, and `#/trust/models/:id` — actual local provider availability checks, evidence gaps, and editable governance notes; not model evaluation or validation.
- `#/admin/overview`, `/organizations`, `/departments`, `/users`, `/roles`, `/subscriptions`, `/integrations`, `/system`, and `/audit` (each under `#/admin/`) — one browser-local synthetic organization with search/status filtering, departments and configurable demo capacity, profile labels, conceptual plans/module flags, service metadata, and searchable source/date-filtered audit events. Hospital, Flow, and bed views include local department/date or status filters; exports follow the visible filters.

Enterprise settings and workflow entries persist in this browser's localStorage. Role labels, permission matrices, organization scopes, and journal entries are not authentication, enforced RBAC, billing, independent review, or immutable audit. The local sidecar has no authenticated access control. Unsupported integrations and clinical data are not simulated as connected. All enterprise encounter/flow records are fabricated and clearly labeled **SYNTHETIC RESEARCH DEMO — NOT FOR CLINICAL USE**.

The existing Patient Workspace's fixed illustrative index is retained as a visibly synthetic demonstration; it is **not model inference, a probability, or a validated prediction**. The new “Actual model inference” indicator reports backend/provider readiness separately.

## Architecture and trust boundaries

- The original static frontend remains the source of truth for the existing routes and synthetic patient workflows. Its bundled records and local review preferences remain browser-side; they are not posted to the sidecar.
- The optional Python sidecar is a separate loopback service: HTTP handler → SQLite document/audit/research metadata → provenance-preserving extraction/chunking → approved-only retrieval. MedGemma generation and EmbeddingGemma embeddings are separate optional HTTP providers; no provider means no generated answer and a clearly labeled lexical fallback.
- The synthetic-content attestation is operator input, not content detection. Approval labels are unauthenticated and local, not real separation-of-duties governance. Organization scoping is a local data filter, not an authorization boundary.
- Predictive research preparation is a distinct, disabled-by-default offline path. It reads only the explicitly configured local dataset, writes a manifest and feature CSV under ignored local storage, and has no route into synthetic patient records or prediction UI.

## Optional local backend

The sidecar uses only Python's standard library and SQLite. Start it in terminal 2 from the project root:

```sh
python3 -m backend.app.server
```

It listens on `127.0.0.1:8765` by default. It rejects binding to a non-loopback interface because it has no authentication or user-level access control. The browser talks to it only from configured local frontend origins. Set `AYNTRIA_FRONTEND_ORIGINS` to a comma-separated list if the frontend is served on a different local origin. If you change `AYNTRIA_API_PORT`, also change the `INTELLIGENCE_API` constant in `app.js` to match.

Local data is written under `data/` (database, uploaded files, and optional research outputs), which is git-ignored. `AYNTRIA_DATA_DIR` changes that location. Do not upload real patient information or secrets. The operator attestation and typed reviewer labels are not identity verification, independent governance, or access control; the backend is for a trusted local demo only.

### Document knowledge workflow

1. Upload **synthetic/demo-only** PDF, DOCX, TXT, or Markdown material and check the synthetic-content attestation.
2. The document is extracted and stored locally with source filename, page/section, chunk, SHA-256, and audit metadata. It starts `pending_review` and is excluded from retrieval.
3. A different typed local reviewer label can record `approved` or `rejected`. The UI warns that the label is not authenticated and does not provide real independent approval.
4. Only approved chunks in the local organization scope are searched. Retrieval is labeled **lexical fallback** unless a configured EmbeddingGemma-compatible endpoint is actually available. Keyword search is not semantic inference.
5. Optional MedGemma-compatible chat inference only runs when the configured endpoint responds and lists the configured model. When no model is available, the API returns retrieved excerpts and no generated answer—no fake/model-shaped response is substituted. Citations refer to displayed excerpts; human verification remains necessary.

PDF text extraction uses the system `pdftotext` executable when installed; DOCX, TXT, and Markdown extraction use the standard library. Images/OCR, HTML, and arbitrary office formats are not supported. Document uploads are capped (10 MiB by default, configurable up to 25 MiB); extracted text is capped and chunk/provider request sizes are bounded.

Useful environment variables:

- `AYNTRIA_API_PORT` — local API port (default `8765`)
- `AYNTRIA_API_HOST` — loopback only (`127.0.0.1`, `localhost`, or `::1`)
- `AYNTRIA_FRONTEND_ORIGINS` — comma-separated allowed local browser origins
- `AYNTRIA_DATA_DIR` — local sidecar storage directory
- `AYNTRIA_ORGANIZATION_ID` — local document/audit scope (not authentication or a tenancy boundary)
- `AYNTRIA_MAX_UPLOAD_BYTES` — upload cap, clamped to 25 MiB
- `MEDGEMMA_BASE_URL` — OpenAI-compatible chat API base URL, e.g. a locally running LiteRT-LM `/v1` endpoint
- `MEDGEMMA_MODEL_ID` — model identifier returned by that endpoint's `/models` (default `medgemma-2-E4B-it`)
- `MEDGEMMA_TIMEOUT_SECONDS` — provider request timeout (1–180 seconds)
- `EMBEDDINGGEMMA_BASE_URL` — optional OpenAI-compatible embeddings endpoint
- `EMBEDDINGGEMMA_MODEL_ID` — model identifier returned by `/models` (default `google/embeddinggemma-2`)
- `EMBEDDINGGEMMA_API_KEY` — optional bearer credential for an explicitly configured embedding endpoint
- `EMBEDDINGGEMMA_MODEL_PATH` — reports a configured local path only; no local embedding runtime is implemented in this build
- `PHYSIONET2019_DATA_DIR` — operator-supplied local research dataset directory; not downloaded by this project
- `AYNTRIA_ENABLE_RESEARCH_PREP=1` — explicit opt-in for offline rolling-window feature preparation
- `AYNTRIA_SEPSIS_MODEL_PATH` — reported configuration only; no inference adapter is implemented

For local LiteRT-LM, follow its current official installation/model-access instructions, import a model for which you have the required rights, start `litert-lm serve`, then configure `MEDGEMMA_BASE_URL` to that server's OpenAI-compatible `/v1` base and set the returned model identifier. MedGemma use is governed by the Health AI Developer Foundations terms; this repo neither obtains model access nor downloads model weights. Hardware/endpoint compatibility and inference quality are not validated here.

## Predictive research status

The bundled “demo index” remains deterministic fabricated UI content and is not used by the backend. The separate predictive foundation currently reports unavailable inference: this environment has no trained model, model weights, PyHealth/XGBoost runtime, or PhysioNet dataset. No scores, probabilities, training metrics, or clinical-validity claims are generated.

If explicitly enabled and pointed to an operator-supplied `.psv` directory, `/api/research/prepare` can create **offline causal rolling-window features only**, with a manifest, hashed stay keys, and no patient-workspace exposure. The preparation uses each current timepoint and prior observations only; its target is a future provided `SepsisLabel` window (not clinical onset), and PhysioNet's supplied label uses a lead interval. Each API run also requires a local operator attestation that source provenance, access rights, and license were reviewed for non-clinical research. This is not identity verification or authenticated independent approval. Dataset provenance and label correctness are not verified by the tool. PhysioNet data is not synthetic; it is kept separate from the fabricated patient UI. This output is not training or prediction, and is not clinically validated. Explicit opt-in is disabled by default.

## Local API

- `GET /api/health`, `GET /api/status`
- `GET /api/documents`, `POST /api/documents` (multipart upload + explicit synthetic attestation)
- `POST /api/documents/{id}/review` (`approved`/`rejected`; local workflow label only)
- `POST /api/knowledge/search` (approved chunks only + synthetic attestation)
- `GET /api/audit`
- `GET /api/research/runs`, `POST /api/research/prepare` (environment opt-in plus per-run local provenance/license/non-clinical attestation)

## Development checks

```sh
node --check app.js
node --check enterprise.js
python3 -m compileall -q backend
python3 -m unittest discover -s backend/tests -v
```

## Official references

- [Google AI Edge Gallery](https://github.com/google-ai-edge/gallery) — its documented Biosafety Docs example uses on-device EmbeddingGemma retrieval. This project does not copy the app or its sample manual.
- [LiteRT-LM OpenAI-compatible server](https://developers.google.com/edge/litert-lm/cli/openai_server) — local server and default port documentation.
- [EmbeddingGemma 2 model card](https://huggingface.co/google/embeddinggemma-2) — `SearchQuery` and titled-document formatting guidance.
- [MedGemma 2 setup and terms](https://developers.google.com/health-ai-developer-foundations/medgemma/get-started) — model/access and deployment requirements.
- [PyHealth PhysioNet 2019 sepsis task](https://pyhealth.readthedocs.io/en/latest/api/tasks/pyhealth.tasks.PhysioNet2019Sepsis.html) — task cohort and at-most-one-sample-per-stay behavior; this project implements its own separate causal rolling preparation, not that task.
- [PhysioNet 2019 license](https://physionet.org/content/challenge-2019/1.0.0/LICENSE.txt) — ODbL notice; verify applicable license/attribution terms for any externally obtained data.

## Project files

- `index.html`, `styles.css`, `app.js` — existing static Doctor Workspace and incremental Patient Workspace extension
- `backend/app/` — standard-library API, SQLite storage, document extraction/retrieval, and isolated research preparation
- `backend/tests/` — backend lifecycle, safety-boundary, scope, and causal-window tests
- `.gitignore` — excludes local database, documents, research outputs, exports, secrets, and generated runtime data
