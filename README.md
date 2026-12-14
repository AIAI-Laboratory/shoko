<div align="center">

# Shoko *(書庫)*

**A calm, local-first research workspace for macOS.**  
Connect your **Research Questions**, **Zotero Literature**, **Datasets**, **Experiments**, **LaTeX Results Matrix**, and **Paper Drafts** — stored as plain Git-friendly YAML & Markdown.

<p>
  <img src="https://img.shields.io/badge/platform-macOS-18181b?style=flat-square&logo=apple&logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Go-1.26+-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go" />
  <img src="https://img.shields.io/badge/Wails-v2-DF0000?style=flat-square" alt="Wails v2" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/storage-Local%20YAML%20%2F%20MD-2563eb?style=flat-square" alt="Local YAML/MD" />
</p>

<p>
  <a href="#screenshots">Screenshots</a> •
  <a href="#why-shoko">Why Shoko</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#zotero-setup">Zotero Setup</a> •
  <a href="#data-storage">Data Storage</a>
</p>

<br />

<img src="docs/screenshots/overview.png" alt="Shoko Overview — Research Questions, Idea Notes, and Deadlines Calendar" width="100%" />

</div>

---

## Why Shoko?

Academic research usually fragments across Zotero, spreadsheets, terminal logs, sticky notes, and Overleaf. **Shoko** *(書庫 — personal archive)* brings the full paper lifecycle into one lightweight native macOS app with zero cloud lock-in:

- **Category → Project Sidebar** — Group papers into collapsible categories with drag-and-drop organization.
- **RQ-First Overview** — Anchor every paper, run, and draft section to collapsible Research Questions (`RQ1`, `RQ2`, …), paired with Keep-style Idea Notes and a Deadlines Calendar.
- **Native Zotero 7+ Sync** — Connects to Zotero's Local HTTP API (with automatic read-only `zotero.sqlite` fallback), preserves hierarchical collections, imports entire collections in one click, and pulls PDF highlights & annotations.
- **Structured Experiment Tracking** — Unified grouped table (`By Dataset`, `By RQ`, `By Status`, `Flat`) with expandable takeaways, hyperparameters, and Markdown notes.
- **Auto-Synced Results Matrix** — Star (`★`) any run to sync it alongside literature baselines in a Booktabs-style table with automatic **best** / <u>second-best</u> highlighting and 1-click **LaTeX** / **Markdown** export.
- **Drafts & Overleaf Bridge** — Track section progress, revision logs, and jump straight to Overleaf, Git repos, or Finder.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>Experiments Tracking</strong><br />
      <sub>Unified grouped runs with expandable takeaways, hyperparameters, and 1-click star sync.</sub>
      <br /><br />
      <img src="docs/screenshots/experiments.png" alt="Shoko Experiments Tab" />
    </td>
    <td width="50%">
      <strong>Results Matrix & LaTeX Export</strong><br />
      <sub>Booktabs comparison table with inline baseline editing, best/second-best highlights, and LaTeX export.</sub>
      <br /><br />
      <img src="docs/screenshots/matrix.png" alt="Shoko Results Matrix Tab" />
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>Literature & Zotero Integration</strong><br />
      <sub>Hierarchical Zotero collection browser, batch import, role tags, PDF annotation reader, and literature synthesis view.</sub>
      <br /><br />
      <img src="docs/screenshots/literature.png" alt="Shoko Literature Tab" />
    </td>
  </tr>
</table>

---

## Quick Start

### Prerequisites
- **Go** `1.26+`
- **Node.js** `18+` & `npm`
- **Wails CLI v2**
  ```bash
  go install github.com/wailsapp/wails/v2/cmd/wails@latest
  ```

### Run in Development Mode
```bash
git clone https://github.com/AIAI-Laboratory/shoko.git
cd shoko
wails dev
```

### Build macOS App
```bash
wails build
open build/bin/Shoko.app
```

### Run Tests
```bash
go test ./...
```

---

## Zotero Setup

1. Open **Zotero 7+ → Settings → Advanced**.
2. Enable **Allow other applications on this computer to communicate with Zotero**.
3. Open **Settings** in Shoko to verify the connection (default: `http://localhost:23119/api`).
4. When Zotero is closed, Shoko automatically falls back to a safe read-only snapshot of `zotero.sqlite`.

---

## Data Storage

Everything is stored locally as plain, human-readable files under `~/Shoko` (configurable in **Settings**), making it effortless to back up or version with Git:

```text
~/Shoko/
├── config.yaml                 # Workspace settings, Zotero config & sidebar categories
└── projects/
    └── <project-slug>/
        ├── project.yaml        # Metadata, links, datasets, metrics, idea notes & deadlines
        ├── rqs.yaml            # Research questions & findings
        ├── literature.yaml     # Imported papers & PDF annotations
        ├── baselines.yaml      # Literature baselines & reported scores
        ├── drafts.yaml         # Draft sections & revision history
        └── experiments/
            └── exp-001.md      # YAML frontmatter + Markdown experiment notes
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘1` – `⌘6` | Switch tabs (*Overview → Literature → Datasets → Experiments → Results Matrix → Drafts*) |
| `⌘+` / `⌘-` / `⌘0` | Zoom UI in / out / reset to Auto |
| `Esc` | Close active modal or drawer |

---

<details>
<summary><strong>Project Architecture</strong></summary>

```text
.
├── main.go                     # Wails desktop entrypoint
├── app.go                      # Go RPC bindings exposed to React
├── internal/
│   ├── models/                 # Domain structs (YAML/JSON)
│   ├── storage/                # Local YAML/Markdown store & sample seeder
│   ├── exporter/               # Comparison matrix builder, LaTeX & Markdown exporters
│   └── zotero/                 # Zotero Local API + read-only SQLite snapshot reader
└── frontend/
    └── src/
        ├── App.tsx             # Sidebar (Category → Project tree), tabs & modals
        ├── types.ts            # TypeScript definitions
        └── components/         # Overview, Literature, Datasets, Experiments, Matrix, Drafts
```

</details>
