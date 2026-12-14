# Contributing to Shoko

Thank you for your interest in contributing to **Shoko** *(書庫)*! Whether you are fixing a bug, improving performance, refining the UI, adding documentation, or proposing a new feature, your help is welcome.

---

## Ways to Contribute

- **Report bugs** — Open an issue with clear reproduction steps, expected vs. actual behavior, your OS (macOS / Windows), and Shoko version.
- **Suggest features** — Open an issue describing the research workflow problem you want to solve and how you envision it working.
- **Improve documentation** — Fix typos, clarify setup steps, or add guides in `README.md` and `docs/`.
- **Submit code** — Fix issues, add tests, or implement enhancements via Pull Request.

For large features or architectural changes, please open an issue first so we can align on the design before you invest significant effort.

---

## Development Setup

### Prerequisites

- **Go** `1.26+`
- **Node.js** `18+` and `npm`
- **Wails CLI v2**
  ```bash
  go install github.com/wailsapp/wails/v2/cmd/wails@latest
  ```
- **Tectonic** *(optional, for testing LaTeX Studio compilation)*
  ```bash
  brew install tectonic
  ```

### Fork & Run Locally

1. Fork the repository on GitHub and clone your fork:
   ```bash
   git clone https://github.com/<your-username>/shoko.git
   cd shoko
   ```
2. Install frontend dependencies:
   ```bash
   cd frontend && npm install && cd ..
   ```
3. Start the app in development mode with live reload:
   ```bash
   wails dev
   ```

---

## Project Structure

```text
.
├── main.go                 # Wails entrypoint & application menu
├── app.go                  # Go RPC methods bound to the frontend & asset middleware
├── internal/
│   ├── models/             # Shared domain structs (YAML / JSON)
│   ├── storage/            # Local YAML/Markdown store & workspace persistence
│   ├── library/            # Global paper library, DOI/arXiv/BibTeX import & PDF storage
│   ├── latex/              # LaTeX workspace manager, Tectonic compiler & version history
│   ├── exporter/           # Results matrix builder, LaTeX & Markdown exporters
│   ├── zotero/             # Zotero Local API, SQLite snapshot reader & WebDAV sync
│   └── updater/            # macOS in-app GitHub Releases updater
└── frontend/
    └── src/
        ├── App.tsx         # Top-level layout, navigation rail & modals
        ├── types.ts        # TypeScript types mirroring Go models
        └── components/     # UI components (Projects, Library, PDF Reader, LaTeX Studio)
```

---

## Development Workflow

1. **Create a branch** from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   # or
   git checkout -b fix/your-bug-fix
   ```
2. **Make focused changes** — Keep each PR scoped to a single bug fix or feature so it is easy to review.
3. **Follow commit conventions** — Use clear, concise [Conventional Commits](https://www.conventionalcommits.org/):
   - `feat:` a new feature
   - `fix:` a bug fix
   - `perf:` a performance improvement
   - `docs:` documentation-only changes
   - `refactor:` code changes that neither fix a bug nor add a feature
   - `test:` adding or updating tests

---

## Testing & Verification

Before opening a Pull Request, please verify that all checks pass:

```bash
# Run Go unit tests
go test ./...

# Type-check and build the frontend
cd frontend && npm run build && cd ..

# Verify the desktop binary builds cleanly
wails build
```

When fixing a bug or adding backend logic in `internal/`, please include unit tests covering the new behavior or regression.

---

## Coding Guidelines

- **Go**: Format code with `gofmt` and follow idiomatic Go conventions. Keep platform-specific code behind build tags (`*_windows.go`, `*_other.go`, `*_darwin.go`) so both macOS and Windows builds stay green.
- **TypeScript / React**: Keep strict TypeScript types in sync with Go structs (`frontend/src/types.ts`). Avoid introducing unnecessary runtime dependencies.
- **Data Compatibility**: Shoko stores user research data locally as plain YAML and Markdown files under `~/Shoko`. Avoid breaking changes to on-disk schemas; if a new field is needed, make it additive with safe defaults.
- **Cross-Platform**: Consider both macOS and Windows file paths (`filepath.Join`, not hardcoded `/`), keyboard shortcuts, and external URL/file opening behavior.

---

## Pull Request Checklist

- [ ] Changes are focused and clearly described in the PR body.
- [ ] `go test ./...` passes without errors.
- [ ] `cd frontend && npm run build` succeeds with no TypeScript errors.
- [ ] UI changes include screenshots or a short screen recording when helpful.
- [ ] Documentation (`README.md`, comments) is updated if user-facing behavior changed.

---

## License

By contributing to Shoko, you agree that your contributions will be licensed under the [MIT License](LICENSE).
