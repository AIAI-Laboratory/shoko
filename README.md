<div align="center">

<img src="build/appicon.png" width="84" alt="Shoko" />

# Shoko *(書庫)*

**A calm, local-first research workspace for macOS and Windows.**
Manage **Research Projects**, read & annotate papers in a **Zotero-style Library**, and write & compile papers in a built-in **Overleaf-style LaTeX Studio** — all stored locally as plain Git-friendly YAML, Markdown, PDFs, and `.tex`.

<p>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-18181b?style=flat-square" alt="macOS and Windows" />
  <img src="https://img.shields.io/badge/Go-1.26+-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go" />
  <img src="https://img.shields.io/badge/Wails-v2-DF0000?style=flat-square&logo=go&logoColor=white" alt="Wails v2" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/LaTeX-Tectonic-059669?style=flat-square" alt="Tectonic LaTeX" />
  <img src="https://img.shields.io/badge/storage-Local%20YAML%20%2F%20MD-2563eb?style=flat-square" alt="Local YAML/MD" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-18181b?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#screenshots">Screenshots</a> •
  <a href="#why-shoko">Why Shoko</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#zotero--webdav-setup">Zotero & WebDAV</a> •
  <a href="#data-storage">Data Storage</a>
</p>

<br />

<img src="docs/screenshots/overview.png" alt="Shoko Overview — Research Questions, Idea Notes, and Deadlines Calendar" width="100%" />

</div>

---

## Why Shoko?

Academic research usually fragments across Zotero, spreadsheets, terminal logs, sticky notes, and cloud LaTeX editors. **Shoko** *(書庫 — personal archive)* brings the entire research lifecycle into one local desktop app:

### 1. Research Projects
- **Category → Project Sidebar** — Organize papers into collapsible categories with drag-and-drop.
- **RQ-First Overview** — Anchor every paper, experiment, and draft section to Research Questions (`RQ1`, `RQ2`, …), paired with color-coded Idea Notes and a Deadlines Calendar.
- **Structured Experiment Tracking** — Unified grouped table (`By Dataset`, `By RQ`, `By Status`, `Flat`) with expandable takeaways, hyperparameters, and Markdown notes.
- **Auto-Synced Results Matrix** — Star (`★`) any run to sync it alongside literature baselines in a Booktabs-style table with automatic **best** / <u>second-best</u> highlighting and 1-click **LaTeX** / **Markdown** export.

### 2. Paper Library & In-App PDF Annotator
- **Zotero 7 Three-Pane Desktop Layout** — Nested multi-level Collections tree, bottom Tag Cloud with instant `Filter Tags`, sortable high-density table, and a collapsible Right Inspector (`Info`, `Abstract`, live Page-1 PDF preview thumbnail, `Notes`, `Libraries and Collections`, `Tags`, `BibTeX`).
- **One-Click Full Zotero & WebDAV Sync** — Mirrors your entire Zotero collection hierarchy, imports 500+ papers with metadata and highlights, and fetches attachment PDFs from local Zotero storage, Zotero Local API, or WebDAV (`Koofr`, `Nextcloud`, `InfiniCLOUD`).
- **Multi-Tab Full-Width PDF Reader** — Open multiple PDFs side-by-side in browser-style tabs with `Zoom to Page Width`, smooth continuous line-merged **Highlight** & **Underline** tools, and `Delete` key removal.
- **Instant Import & BibTeX Export** — Fetch papers by DOI / arXiv ID, drag-and-drop PDFs, import/export `.bib` files, and copy `\cite{...}` in one click.

### 3. Built-in LaTeX Studio *(Overleaf-Style)*
- **Document Dashboard** — Manage all manuscripts across projects, filter by Research Project or Tag, and jump directly from any Project into its LaTeX document.
- **Overleaf Three-Pane Editor** — Collapsible `File tree` + live `File outline` (nested `\section` / `\subsection` / `\paragraph`), multi-file tabs, auto-wrapping syntax-highlighted code editor, Library `\cite{}` picker, and 1-click `Sync Library → references.bib`.
- **Fast Local PDF Compilation** — Powered by **Tectonic** with an offline-first cache path (`~0.4s` per recompile), live full-width PDF preview, text selection, and **click-to-code inverse jump**.
- **Version History & Restore** — Automatic compile checkpoints plus named version snapshots (`v1.0 Submitted`) with file preview and safe 1-click restore (auto-backing up your current files first).

---

## Screenshots

<table>
  <tr>
    <td colspan="2">
      <strong>Paper Library & Zotero 7 Sync</strong><br />
      <sub>Nested Collections, Tag Cloud, 500+ papers table, live Page-1 PDF thumbnail, and multi-tab in-app PDF annotator.</sub>
      <br /><br />
      <img src="docs/screenshots/library.png" alt="Shoko Paper Library" />
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>Built-in LaTeX Studio (Tectonic)</strong><br />
      <sub>File tree, live parsed outline, auto-wrapping syntax-highlighted editor, ~0.4s local PDF compile, click-to-code jump, and Version History.</sub>
      <br /><br />
      <img src="docs/screenshots/latex.png" alt="Shoko LaTeX Studio" />
    </td>
  </tr>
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
- **Tectonic** *(recommended lightweight LaTeX compiler for LaTeX Studio)*
  ```bash
  brew install tectonic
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

### Build and Install on Windows

Use the x64 installer on Intel or AMD PCs and the ARM64 installer on Windows on Arm. The installer installs for the current user and downloads Microsoft Edge WebView2 Runtime if it is missing. Research data is stored under `%USERPROFILE%\Shoko` by default. To compile in LaTeX Studio, install a TeX engine such as Tectonic or MiKTeX and make it available on `PATH`.

[Download the latest Shoko installers](https://github.com/AIAI-Laboratory/shoko/releases/latest)

With the [Wails v2 toolchain and NSIS](https://v2.wails.io/docs/guides/windows-installer/) installed, build both installers into `build/bin`.

```bash
wails build -platform windows/amd64,windows/arm64 -nsis -installscope user
```

### Update Shoko on macOS

Shoko checks GitHub Releases shortly after launch and every four hours while it is open. Use **Settings → Shoko Updates** to check manually. When a new version is available, choose **Download Update**, save any open edits, then choose **Install & Restart**.

To publish an update, set `info.productVersion` in `wails.json`, tag the release `vX.Y.Z`, and attach the Universal disk image as `Shoko-X.Y.Z-macOS-universal.dmg`. The image must contain a signed `Shoko.app` with the matching version and bundle identifier. Shoko verifies the download against GitHub's asset SHA-256 before mounting it.

### Run Tests
```bash
go test ./...
```

---

## Zotero & WebDAV Setup

1. Open **Zotero 7+ → Settings → Advanced**.
2. Enable **Allow other applications on this computer to communicate with Zotero**.
3. Open **Settings** in Shoko (gear icon at bottom-left) to verify the Local API connection (`http://localhost:23119/api`). When Zotero is closed, Shoko falls back to a safe read-only snapshot of `zotero.sqlite`.
4. *(Optional)* If your Zotero PDFs are synced via **WebDAV** (e.g. Koofr, Nextcloud), enter your WebDAV URL, Username, and App Password in **Settings → Zotero File Syncing (WebDAV)** and click **Verify Server**.
5. In the **Library** tab, click **Sync All from Zotero** to mirror all nested collections, papers, PDFs, and highlights.

---

## Data Storage

Everything is stored locally as plain, human-readable files under `~/Shoko` (configurable in **Settings**), making it effortless to back up or version with Git:

```text
~/Shoko/
├── config.yaml                 # Workspace settings, Zotero/WebDAV config & sidebar categories
├── projects/
│   └── <project-slug>/
│       ├── project.yaml        # Metadata, datasets, metrics, idea notes & deadlines
│       ├── rqs.yaml            # Research questions & findings
│       ├── literature.yaml     # Project literature & evidence notes
│       ├── baselines.yaml      # Literature baselines & reported scores
│       ├── drafts.yaml         # Draft outline, TODOs & milestones
│       └── experiments/
│           └── exp-001.md      # YAML frontmatter + Markdown experiment notes
├── library/
│   ├── index.yaml              # Global paper metadata, BibTeX & nested collection folders
│   ├── pdfs/                   # Local PDF copies for offline reading
│   └── annotations/            # Non-destructive YAML highlight & note overlays
└── latex/
    └── <doc-id>/
        ├── .shoko-latex.yaml   # Document metadata, linked project & tags
        ├── .shoko-history/     # Auto & named version snapshots for 1-click restore
        ├── main.tex            # LaTeX source
        ├── references.bib      # Synced from Shoko Library
        └── figures/            # Figures and assets
```

---

## Keyboard Shortcuts

| Context | Shortcut | Action |
| :--- | :--- | :--- |
| **Global** | `⌘1` – `⌘6` | Switch Project tabs (*Overview → Drafts*) |
| **Global** | `⌘+` / `⌘-` / `⌘0` | Zoom UI in / out / reset to Auto |
| **Global** | `Esc` | Close active modal or drawer |
| **PDF Reader** | `Delete` / `Backspace` | Delete selected highlight or underline |
| **LaTeX Studio** | `⌘S` / `⌘⏎` | Save file / Save & Recompile PDF |
| **LaTeX Studio** | `⌘B` / `⌘I` / `⌘/` | Bold (`\textbf`) / Italic (`\textit`) / Toggle `%` comment |
| **LaTeX Studio** | `⌘F` | Find in current `.tex` file |

---

<details>
<summary><strong>Project Architecture</strong></summary>

```text
.
├── main.go                     # Wails desktop entrypoint + macOS EditMenu
├── app.go                      # Go RPC bindings & local asset middleware
├── internal/
│   ├── models/                 # Domain structs (YAML/JSON)
│   ├── storage/                # Local YAML/Markdown store & English sample seeder
│   ├── library/                # Global Paper Library, DOI/arXiv/BibTeX importer & PDF store
│   ├── latex/                  # LaTeX workspace manager, Tectonic compiler & version history
│   ├── exporter/               # Comparison matrix builder, LaTeX & Markdown exporters
│   └── zotero/                 # Zotero Local API, SQLite snapshot reader & WebDAV ZIP fetcher
└── frontend/
    └── src/
        ├── App.tsx             # Vertical icon rail (Projects | Library | LaTeX) & modals
        ├── types.ts            # TypeScript definitions
        └── components/         # Project tabs, LibraryView, InAppPDFReader, LatexDashboard, LatexWorkspace
```

</details>

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, coding guidelines, and pull request instructions.

## License

Shoko is released under the [MIT License](LICENSE).
