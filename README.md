# AYNTRIA Doctor Workspace

A dependency-free, browser-only demonstration of a clinical intelligence workspace. The interface uses a deterministic, fabricated dataset to illustrate monitoring, research review workflows, and synthetic data-quality context.

> **SYNTHETIC RESEARCH DEMO — NOT FOR CLINICAL USE.** This project is not a medical device or a validated clinical system. It does not diagnose patients, provide treatment recommendations, connect to real patient records or devices, or make clinically validated predictions. Never use it to make decisions about patient care.

## Run locally

No package installation or build step is required. From the project directory, start a static HTTP server:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000> in a browser with JavaScript enabled. The workspace is implemented in plain HTML, CSS, and JavaScript.

## Workspace routes

The app uses hash-based navigation:

- `#/doctor/overview` — department-scoped overview, synthetic activity trends, attention queue, and data-quality summaries
- `#/doctor/monitoring` — searchable synthetic records with filters, configurable columns, sorting, pagination, and CSV export
- `#/doctor/patients` — synthetic patient directory
- `#/doctor/patients/AT-1048` — example synthetic patient workspace (other bundled references are also available)
- `#/doctor/alerts` — fabricated research workflow items and browser-local review controls
- `#/doctor/activity` — synthetic encounter, observation, and review history
- `#/doctor/settings` — local display, notification, and data-privacy preferences

## Demo behavior and privacy

- Patient references, demographics, conditions, medications, observations, laboratory values, alerts, and scores are fabricated in `app.js` for demonstration only.
- Dashboard and monitoring exports contain synthetic demo records. Treat downloaded exports as local data and do not add them to version control.
- Review changes and display preferences are stored in this browser's `localStorage` under `ayntria-doctor-demo-v1`. They are not sent to a server and are not shared across browsers.
- There is no authentication, authorization, backend, live hospital/device feed, or remote persistence.
- `.gitignore` excludes environment files, common credentials, local databases, and data/export files. Do not commit real patient information or secrets.

## Project files

- `index.html` — document shell and static asset references
- `styles.css` — responsive interface styling
- `app.js` — deterministic synthetic data, hash routes, UI rendering, local interactions, and exports

## Development checks

Check JavaScript syntax with:

```sh
node --check app.js
```

The app has no automated test runner or third-party runtime dependencies.