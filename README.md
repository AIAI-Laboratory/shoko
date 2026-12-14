# Shoko *(書庫)*

A local-first personal research workspace for macOS — designed to connect **Research Questions**, **Literature (Zotero)**, **Datasets**, **Experiment Runs**, **Comparison Matrices (LaTeX/Markdown)**, and **Paper Drafts** in one calm, minimal application.

Built with **Go + Wails v2**, **React 19 + TypeScript**, and **Tailwind CSS v4**. All data is stored locally as plain, Git-friendly **YAML & Markdown** files.

---

## Features

### 1. Hierarchical Workspace (`Category → Project`)
- Organize research projects into collapsible **Categories** in the sidebar.
- Create, rename, and delete categories (deleting a category safely moves its projects to *Uncategorized* without deleting files).
- **Drag & drop** projects between categories or create new projects directly inside any category.

### 2. Overview, Idea Notes & Deadlines Calendar
- **Project Metadata**: track target venue, status, main deadline, Overleaf link, Git repo, and Zotero collection.
- **Quick Idea Notes**: Keep-style sticky notes locked to the calendar height, with color tags, RQ linking, pinning, full-note view/edit modal, and automatic `See more` overflow handling.
- **Deadlines Calendar**: interactive monthly mini-calendar with color-coded milestones and full calendar modal.
- **Collapsible Research Questions (`RQ1`, `RQ2`, …)**: track status (`Open`, `Investigating`, `Answered`), findings/conclusions, and 1-click cross-links to related papers, experiments, and draft sections.

### 3. Literature & Zotero Integration
- Connects to **Zotero 7+ Local HTTP API** (`http://localhost:23119/api`) with automatic read-only **SQLite snapshot fallback** (`zotero.sqlite`).
- **Hierarchical Zotero Collections**: preserves Zotero's parent → child collection tree and supports **1-click batch import** of an entire collection.
- **Paper Reader Drawer**: pulls PDF attachment links (`zotero://open-pdf/...`) and PDF highlights/annotations, organize notes by kind (`idea`, `evidence`, `gap`, `thought`, `highlight`), and synthesize across papers.

### 4. Datasets & Benchmarks
- Manage evaluation datasets with domain, split info, local path, URL, and `\cite{...}` copy shortcut.
- Track linked experiment runs and baselines per dataset.

### 5. Experiment Tracking
- Unified, cleanly aligned table with grouping modes (**By Dataset**, **By RQ**, **By Status**, **Flat**) and filters.
- Expandable run details for **Takeaway**, **Hyperparameters**, and Markdown **Notes**.
- Clone runs quickly and **Star (`★`)** key runs to automatically sync their metrics into the Results Matrix.

### 6. Results Matrix & Academic Export
- Booktabs-inspired comparison table combining literature baselines and your starred experiment runs, with automatic **best** (bold) and **second-best** (underline) highlighting.
- Inline cell editing for baseline numbers.
- **1-click export** to **LaTeX (`booktabs`)** and **Markdown** tables.

### 7. Drafts & Revisions
- Track paper drafts (`main`, `appendix`, `rebuttal`, `slides`), section-level progress linked to RQs, revision history, and direct Overleaf links.

---

## Local Data Storage

All data lives in plain files under `~/Shoko` by default (configurable in **Settings**):

```text
~/Shoko/
├── config.yaml                 # Data dir, Zotero settings, sidebar categories
└── projects/
    └── <project-slug>/
        ├── project.yaml        # Metadata, links, datasets, metrics, notes, deadlines
        ├── rqs.yaml            # Research questions
        ├── literature.yaml     # Imported papers & annotations
        ├── baselines.yaml      # Baseline methods & reported metrics
        ├── drafts.yaml         # Paper drafts, sections & revisions
        └── experiments/
            └── exp-001.md      # YAML frontmatter + Markdown notes
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘1` – `⌘6` | Switch between Overview, Literature, Datasets, Experiments, Results Matrix, Drafts |
| `⌘+` / `⌘-` / `⌘0` | Zoom UI in / out / reset to Auto |
| `Esc` | Close active modal or drawer |

---

## Zotero Setup (Optional)

1. Open **Zotero 7+ → Settings → Advanced**.
2. Enable **Allow other applications on this computer to communicate with Zotero**.
3. Open **Settings** in Shoko to verify connection status (default API URL: `http://localhost:23119/api`).
4. If Zotero is closed, Shoko automatically falls back to a safe read-only snapshot of `zotero.sqlite`.

---

## Development & Building

### Prerequisites
- **Go** `1.26+`
- **Node.js** `18+` & `npm`
- **Wails CLI v2** (`go install github.com/wailsapp/wails/v2/cmd/wails@latest`)

### Run in Live Development Mode
```bash
wails dev
```

### Run Tests
```bash
go test ./...
```

### Build Production App (macOS)
```bash
wails build
```
The packaged application bundle will be generated at:
```text
build/bin/Shoko.app
```

---

## Project Structure

```text
.
├── main.go                     # Wails app entrypoint
├── app.go                      # Go RPC methods exposed to frontend
├── internal/
│   ├── models/                 # Core domain structs (YAML/JSON)
│   ├── storage/                # Local YAML/Markdown persistence & sample project seeder
│   ├── exporter/               # Comparison matrix builder, LaTeX & Markdown exporters
│   └── zotero/                 # Zotero Local API + read-only SQLite reader
└── frontend/
    └── src/
        ├── App.tsx             # Sidebar (Category → Project tree), tabs & modals
        ├── types.ts            # TypeScript interfaces
        └── components/         # Overview, Literature, Datasets, Experiments, Matrix, Drafts
```
