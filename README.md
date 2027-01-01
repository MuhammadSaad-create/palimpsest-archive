# PALIMPSEST | CS-301L

The examination paper defines the rules of the Royal Archive. All manuscripts, historical claims, readings and training examples are fictional. Preserve a baseline in your private repository.

## First launch

Use Node.js 22.12 or later in the 22 series, or Node.js 24, with npm. In the directory containing package.json run

    npm ci
    npm run build
    npm test
    npm start

Open http://127.0.0.1:3000/ in three independent browser profiles. Use the same folio identifier on each desk. Choose 1 to 40 lowercase letters, digits or hyphens.

| Account | Local password | Desk |
|---|---|---|
| curator | curator-local | Conservation |
| examiner | examiner-local | Transcription |
| historian | historian-local | Publication |

Use the single-process profile only on a private development machine. It stores the local archive in palimpsest.sqlite. The Postman collection in ops uses collection variables. Run Sign in after changing roles. Use a new folio identifier for each rehearsal.

## Hearing records

In another terminal in the same directory, run

    npm run smoke
    node scripts/field.cjs data/hearing.json hearing
    node scripts/replay.cjs exports/hearing.json 3
    node scripts/replay.cjs exports/hearing.json

The optional integer selects the version to reproduce. The field client uses all three accounts and writes the journal in exports. Change the last argument of the field command for a new hearing. Use npm run load for a local workload.

For the Ash Copy stop the first server. Set COLLECTION to ash and DB_FILE to ash.sqlite before starting the service. In Bash use

    COLLECTION=ash DB_FILE=ash.sqlite npm start

In PowerShell use

    $env:COLLECTION="ash"
    $env:DB_FILE="ash.sqlite"
    npm start

In the second terminal set COLLECTION to ash as well, using export COLLECTION=ash in Bash or $env:COLLECTION="ash" in PowerShell. Run

    node scripts/field.cjs data/appeal.json appeal
    node scripts/replay.cjs exports/appeal.json

Use separate databases per collection. Return to the Flood Depositions by clearing both settings in fresh terminals.

## Repository guide

- data/flood.json and data/ash.json define the two collections. The hearing and appeal files are command inputs.
- data/archive.json holds synthetic seams. Run node scripts/generate.cjs to regenerate the records. Run npm run train on a working copy to write data/model.json. Restart the service after a model change. Run npm run evaluate for evaluation.
- src contains the domain logic, service and persistence layer. web holds the React client. scripts provides local tools. Run npm run check and npm run build after editing.

## Network deployment in the lab

Use Docker with Compose v2. In a fresh working copy run these commands.

    node scripts/setup.cjs
    docker build -t palimpsest:local .
    docker compose up --no-build -d --wait
    docker compose ps

Setup generates an untracked .env file once. Use its role passwords for the network profile. The NGINX address is http://127.0.0.1:18080/. The two services use PostgreSQL and Redis. Open Grafana at http://127.0.0.1:3100/ using admin and GRAFANA_PASSWORD. Open the Palimpsest dashboard. Prometheus runs at http://127.0.0.1:9090/. PostgreSQL runs ops/schema.sql when its named volume is first created. Stop the stack with docker compose down to retain the database.

Set BASE_URL to http://127.0.0.1:18080 using export BASE_URL=http://127.0.0.1:18080 in bash or $env:BASE_URL="http://127.0.0.1:18080" in PowerShell. Run network clients as follows.

    node --env-file=.env scripts/rehearsal.cjs
    node --env-file=.env scripts/field.cjs
    node --env-file=.env scripts/load.cjs

## Release environment

Retain .github when importing the repository. GitHub Actions uses GHCR on main. Use a private repository with package publishing permission. Configure the archive environment with approvals and an isolated trusted Linux runner labelled palimpsest with Docker Compose, curl and registry pull access. RELEASE_DIR points to a private directory outside the checkout with a separately generated .env. Set ENABLE_RELEASE to yes only on the intended repository. The script uses the palimpsest Compose project and the local ports above.

Use an isolated lab environment. Exclude private credentials, access tokens, development databases and dependency folders from submissions.

## Release R2 • Windows fast path

Use the existing feature branch and extract the contents over the supplied starter, preserving .git and .env. In the directory with package.json run:

    node scripts/launch.cjs --rotate-curator

This builds the local TypeScript replay tool, rebuilds Docker, preserves the PostgreSQL volume, applies migration 002, restarts services, authenticates all three roles and verifies version 7. The console prints a fresh study URL and the published hearing URL. Use the three passwords privately from .env. Only use the rotate option on first launch after the 8080 collision. The main app is at http://127.0.0.1:18080. The public health reply must identify palimpsest-r2. Do not expose or submit .env.

In Windows PowerShell from the same folder:

    $env:BASE_URL="http://127.0.0.1:18080"
    node --env-file=.env scripts/integration.cjs
    node --env-file=.env scripts/load.cjs
    node --env-file=.env scripts/load.cjs --interrupt
    node scripts/oracle.cjs data/flood.json evidence/lab-journal.json 7
    powershell.exe -NoProfile -File ops/ash.ps1

Only run the interruption exercise on this isolated stack. It stops west, waits for an alert window, starts west and reloads NGINX. If interrupted manually run docker compose start west and docker compose exec -T edge nginx -s reload. Watch http://127.0.0.1:9090/alerts and the dashboard at http://127.0.0.1:3100. Save your own dashboard capture in evidence. The load commands replace healthy.json and interrupted.json with your lab runs. Retain the original ZIP to preserve reference results. Use Git Bash from this project to run bash ops/restore.sh after launch. The second database container has no network and is removed when the comparison ends.

Browser checks require Python, pip install playwright and python -m playwright install chromium. Run python scripts/browser.py after launch. For a separate local Ash rehearsal, the helper uses SQL.js on port 3002. For a PostgreSQL Ash deployment use a separate Compose project on an isolated host with COLLECTION=ash and a new data volume, and run scripts/field.cjs data/appeal.json appeal using .env. Do not mix collections in a shared demonstration.

Folio deep links use /?folio=demo&at=3#/ledger or /?folio=demo#/lab. Read-only analysis accepts ?at=3&omit=T4 or ?allowance=0. Check accepts POST with a key and optional ?at=3. In Postman set base, folio, role and password locally, then sign in again whenever the desk changes. Never export filled credentials.

CI checks pull requests. A successful main run publishes the tested image to GHCR. ENABLE_RELEASE=yes allows staging then archive on separate trusted runners carrying the matching environment label plus palimpsest. Each environment must supply RELEASE_DIR and a private .env. Require reviewer approval on archive. In isolation keep a working active digest, try a deliberately unhealthy test image and capture the restored digest, health and replay. A missing registry image fails before replacement. Never claim an approval or rollback without the run log.
