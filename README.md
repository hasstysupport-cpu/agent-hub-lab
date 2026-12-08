# Agent Hub Lab

Private testbed for Agent Hub's remote execution experiments.

Contents:

- `.github/workflows/agent-hub-codex.yml` — the self-contained Agent Hub runner
  workflow (identical to `templates/github-actions/agent-hub-codex.yml` in the main
  repository). Installing it here is what enables launching remote Codex sessions
  against this repository from the Agent Hub app.
- `sample/` — a tiny project (notes + a Python script) so Codex has something real
  to work on during test sessions.

## Running a session against this repo

1. Deploy the Agent Hub gateway (see the main repo's `docs/deployment.md`).
2. In the Agent Hub app: connect GitHub → Projects → `agent-hub-lab` → pick a branch →
   Codex → Launch.
3. Approve the ChatGPT device code on the phone when prompted.

## Transport smoke test (no Codex login required)

Dispatch the workflow manually with `mode=bash` and a session created via the gateway
API, then attach any protocol-compatible client to `/ws/client`.
