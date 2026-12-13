# TACE-TRACE

A clinical decision-support web application for interventional radiologists planning percutaneous TACE (Transarterial Chemoembolization) procedures in Hepatocellular Carcinoma (HCC).

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/tace-planner run dev` — run the frontend (port 25789)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Tailwind CSS (dark theme only)
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- 3D Visualization: Custom WebGL canvas with perspective projection
- File uploads: multer

## Where things live

- `lib/api-spec/openapi.yaml` — API contract (source of truth)
- `lib/db/src/schema/` — DB schema: sessions, tace_paths, segmentation_results
- `artifacts/api-server/src/routes/sessions.ts` — All TACE planning routes
- `artifacts/api-server/src/lib/tace-simulation.ts` — AI simulation logic (A* path generation)
- `artifacts/tace-planner/src/` — React frontend
- `artifacts/api-server/uploads/` — Uploaded CT scan files

## Architecture decisions

- AI simulation is deterministic seeded by session ID, so the same session always produces the same segmentation and paths.
- No external AI model dependency — all segmentation/planning is simulated server-side for demo/MVP purposes.
- The frontend always runs in dark mode (hard-coded `dark` class on `<html>`) — medical UIs stay dark.
- File upload uses multer directly with raw fetch from the frontend (FormData) — not in OpenAPI spec.
- Waypoints and vessel segments stored as JSONB in PostgreSQL.

## Product

- **Dashboard**: Real-time stats (total sessions, completion rate, avg tumor coverage, off-target risk) + recent session list
- **New Session**: Create planning sessions with patient ID, name, scan type, notes
- **Session Workspace**: 4-step workflow — Upload CT → AI Segmentation → Trajectory Planning → Results & 3D Viewer
- **2D Canvas Overlay**: Synthetic CT angiogram with liver (blue), tumor (red), vessel (yellow) mask overlays
- **3D Path Viewer**: Custom perspective-projected 3D wireframe showing liver, tumor, and planned catheter waypoints
- **Risk Heatmap**: Color-coded vessel segments (green=safe, amber=caution, red=high risk)
- **Report View**: AI vs Manual comparison with bar charts + print/PDF export

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Always re-run codegen after OpenAPI spec changes: `pnpm --filter @workspace/api-spec run codegen`
- multer is installed in `@workspace/api-server` as a runtime dependency

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
