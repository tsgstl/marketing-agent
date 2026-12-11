# Smart Marketing Agent 1.0 Design Spec

Date: 2026-12-11

## Goal

Build a Windows desktop application prototype with a paired LAN mobile controller for enterprise marketing content operations. The prototype uses mock model providers for reasoning, image, and video tasks, while keeping provider boundaries ready for real BOLI, DeepSeek, and custom APIs.

## Scope

Included in 1.0 prototype:

- Electron + React + TypeScript + pnpm desktop app.
- NSIS installer with desktop shortcut, unsigned.
- Local SQLite database and file directory under `%APPDATA%\superagent-pro\data\`.
- Knowledge/material library for images, documents, profiles, scenes, products, people, and extracted text.
- Multiple marketing plans with goal-to-execution-plan generation through a mock reasoning provider.
- Content production for images, image-text posts, posters, video scripts, and document exports.
- Video types: product intro, ancient creative, short drama, commerce, music-product, multi-dimensional showcase, virtual/implanted persona.
- Camera and microphone capture from the local device with preview and capture-to-library flow.
- Viral video template library and teardown workflow.
- Bottom-right AI assistant that can navigate, create plans/tasks, update content, trigger generation, and control exports using command intents.
- LAN gateway with QR code pairing and token-based mobile control.
- Model config with BOLI family defaults and editable DeepSeek/custom provider settings stored in local config.
- Export adapters for Word/PDF/PPT and H.264 MP4 placeholders.

Excluded from 1.0 prototype:

- Real model inference, real BOLI deployment calls, real DeepSeek calls, real ComfyUI rendering.
- Signed installer.
- Public-network mobile access.
- Multi-user enterprise identity system.

## Architecture

```text
Electron Main Process
  +-- App lifecycle, window, menu, NSIS shortcut
  +-- SQLite repository
  +-- Local file store
  +-- LAN gateway (Express + WebSocket)
  +-- Model gateway (mock provider adapters)
  +-- Export workers (docx/pdfkit/pptxgenjs/ffmpeg)
  +-- Hardware service (getUserMedia via renderer, captured files via IPC)

Renderer (React SPA)
  +-- Route pages and nested detail drawers
  +-- Global state and API client
  +-- AI assistant command parser
  +-- Upload, preview, generation, export screens
  +-- Device capture screen

Mobile Web React SPA
  +-- Pairing QR token entry
  +-- Read-only and control views mirroring desktop resources
  +-- Remote commands via REST/WebSocket
```

The desktop renderer never touches the database directly. It calls typed IPC bridges exposed by the main process. The mobile client calls a LAN HTTP API protected by a pairing token. Model calls are abstracted behind `ModelProvider` so mock implementations can be replaced without touching page code.

## Data Model

### config.json

```json
{
  "llmModel": "boli-reasoner",
  "apiKey": "",
  "baseUrl": "",
  "providers": {
    "boli": { "baseUrl": "http://127.0.0.1:9000/v1", "models": ["boli-reasoner", "boli-vision", "boli-video"] },
    "deepseek": { "baseUrl": "https://api.deepseek.com/v1", "models": ["deepseek-chat", "deepseek-reasoner"] },
    "custom": { "baseUrl": "", "models": [] }
  },
  "gateway": { "port": 4317, "lanEnabled": true },
  "hardware": { "cameraEnabled": true, "microphoneEnabled": true }
}
```

### SQLite tables

- `materials(id, name, category, type, filePath, textContent, tags, createdAt)`
- `plans(id, name, goal, status, createdAt, updatedAt)`
- `tasks(id, planId, title, type, status, progress, payload, createdAt, updatedAt)`
- `assets(id, taskId, kind, title, filePath, meta, createdAt)`
- `templates(id, name, videoType, structure, metrics, createdAt)`

## API and IPC Boundaries

Desktop IPC channels:

- `app:getConfig`, `app:saveConfig`
- `material:list`, `material:add`, `material:remove`
- `plan:list`, `plan:create`, `plan:generate`, `plan:get`
- `task:list`, `task:update`, `task:run`
- `asset:list`, `asset:export`
- `template:list`, `template:teardown`
- `hardware:saveCapture`
- `gateway:getStatus`, `gateway:start`, `gateway:stop`
- `assistant:command`

Mobile REST endpoints mirror IPC and add `POST /api/pair` for token verification. WebSocket channel `agent-event` streams task and assistant events.

## Interaction Flow

1. User uploads material; main process copies file into app data directory, extracts text where practical, stores metadata in SQLite.
2. User creates a plan with a goal. Mock reasoning provider returns a structured execution plan and tasks.
3. User opens a task and generates content using selected materials and model. Mock providers create deterministic assets and progress events.
4. Export service writes Word/PDF/PPT to the selected directory. Video export writes a small placeholder H.264 MP4 generated locally.
5. AI assistant parses natural-language commands into intents: navigate, create-plan, generate-plan, run-task, update-task, export, search-material, capture, set-model.
6. Mobile client pairs by scanning QR code shown in desktop settings; after token verification it can call all REST endpoints.

## Visual Direction

Palette: deep-space `#070B14`, panel `#10182B`, cyan `#34E7FF`, violet `#8B5CF6`, orange `#FF7A45`, text `#E6F1FF`. Typography uses Bahnschrift/DIN Alternate for display, Segoe UI/Microsoft YaHei for body, Consolas for data. Signature element: Agent Core Orbit on the dashboard. Every column and function icon uses a pronounced hover: `translateY(-4px) scale(1.12)` and cyan glow.

## Error Handling

- Config write failures show a blocking error in settings and keep last successful in-memory config.
- Material import failures preserve original files and report a user-readable reason.
- Model generation failures mark task as failed with retry available.
- Gateway port conflicts are shown in settings with a retry button on a different port.
- Camera/microphone permission failures show actionable in-app guidance.

## Verification

- Unit tests cover config defaults, goal-to-task mapping, assistant command parsing, and export filename safety.
- Integration smoke test covers database CRUD and asset export.
- Renderer build must pass TypeScript and lint checks.
- Package smoke test verifies installer generation and desktop shortcut entry in NSIS script.
