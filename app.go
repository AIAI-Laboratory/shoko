package main

import (
	"context"
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"Shoko/internal/exporter"
	"Shoko/internal/models"
	"Shoko/internal/storage"
	"Shoko/internal/zotero"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx   context.Context
	store *storage.Store
}

func NewApp() *App {
	return &App{}
}

func (a *App) ensureStore() {
	if a.store != nil {
		return
	}
	store, err := storage.NewStore("")
	if err != nil {
		panic(fmt.Sprintf("failed to initialize storage: %v", err))
	}
	a.store = store
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	a.ensureStore()
	// On first launch, seed a sample project if none exist so the workflow is immediately clear.
	projects, err := a.store.ListProjects()
	if err == nil && len(projects) == 0 {
		_, _ = a.store.SeedSampleProject()
	}
}

// --- Config & System ---

func (a *App) GetConfig() models.AppConfig {
	return a.store.GetConfig()
}

func (a *App) SaveConfig(cfg models.AppConfig) (models.AppConfig, error) {
	if err := a.store.SaveConfig(cfg); err != nil {
		return a.store.GetConfig(), err
	}
	return a.store.GetConfig(), nil
}

func (a *App) ChooseDataDir() (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("app not initialized")
	}
	return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            "Select Shoko Data Folder",
		DefaultDirectory: a.store.GetConfig().DataDir,
	})
}

func (a *App) ChooseZoteroDB() (string, error) {
	if a.ctx == nil {
		return "", fmt.Errorf("app not initialized")
	}
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select zotero.sqlite",
		Filters: []runtime.FileFilter{
			{DisplayName: "SQLite Database (*.sqlite)", Pattern: "*.sqlite"},
		},
	})
}

// OpenExternal opens URLs (https://overleaf.com/..., zotero://select/..., or local folders) via macOS `open`.
func (a *App) OpenExternal(target string) error {
	target = strings.TrimSpace(target)
	if target == "" {
		return fmt.Errorf("empty target")
	}
	allowed := strings.HasPrefix(target, "https://") ||
		strings.HasPrefix(target, "http://") ||
		strings.HasPrefix(target, "zotero://") ||
		strings.HasPrefix(target, "/")
	if !allowed {
		return fmt.Errorf("unsupported URI scheme: %s", target)
	}
	return exec.Command("open", target).Start()
}

func (a *App) OpenProjectFolder(slug string) error {
	if slug == "" || strings.Contains(slug, "..") || strings.Contains(slug, "/") {
		return fmt.Errorf("invalid project slug")
	}
	dir := filepath.Join(a.store.GetConfig().DataDir, "projects", slug)
	return exec.Command("open", dir).Start()
}

// --- Projects ---

func (a *App) ListProjects() ([]models.Project, error) {
	return a.store.ListProjects()
}

func (a *App) CreateProject(p models.Project) (models.Project, error) {
	return a.store.CreateProject(p)
}

func (a *App) SaveProject(p models.Project) (models.Project, error) {
	return a.store.SaveProject(p)
}

func (a *App) DeleteProject(slug string) error {
	return a.store.DeleteProject(slug)
}

func (a *App) LoadProjectBundle(slug string) (models.ProjectBundle, error) {
	return a.store.LoadProjectBundle(slug)
}

func (a *App) SeedSampleProject() (models.Project, error) {
	return a.store.SeedSampleProject()
}

// --- RQs, Literature, Baselines, Drafts ---

func (a *App) SaveRQs(slug string, rqs []models.ResearchQuestion) error {
	return a.store.SaveRQs(slug, rqs)
}

func (a *App) SaveLiterature(slug string, items []models.LiteratureItem) error {
	return a.store.SaveLiterature(slug, items)
}

func (a *App) SaveBaselines(slug string, baselines []models.Baseline) error {
	return a.store.SaveBaselines(slug, baselines)
}

func (a *App) SaveDrafts(slug string, drafts []models.Draft) error {
	return a.store.SaveDrafts(slug, drafts)
}

// --- Experiments ---

func (a *App) SaveExperiment(slug string, exp models.Experiment) (models.Experiment, error) {
	return a.store.SaveExperiment(slug, exp)
}

func (a *App) DeleteExperiment(slug, expID string) error {
	return a.store.DeleteExperiment(slug, expID)
}

// --- Comparison Matrix & Exports ---

func (a *App) GetComparisonMatrix(slug string) (models.ComparisonMatrix, error) {
	bundle, err := a.store.LoadProjectBundle(slug)
	if err != nil {
		return models.ComparisonMatrix{}, err
	}
	return exporter.BuildComparisonMatrix(bundle), nil
}

func (a *App) ExportMatrixLaTeX(slug string) (string, error) {
	bundle, err := a.store.LoadProjectBundle(slug)
	if err != nil {
		return "", err
	}
	matrix := exporter.BuildComparisonMatrix(bundle)
	return exporter.ExportLaTeX(bundle.Project.Title, matrix), nil
}

func (a *App) ExportMatrixMarkdown(slug string) (string, error) {
	bundle, err := a.store.LoadProjectBundle(slug)
	if err != nil {
		return "", err
	}
	matrix := exporter.BuildComparisonMatrix(bundle)
	return exporter.ExportMarkdown(matrix), nil
}

// --- Zotero Integration (Local HTTP API first, Read-Only SQLite fallback) ---

func (a *App) zoteroReader() *zotero.Reader {
	cfg := a.store.GetConfig()
	return zotero.NewReader(cfg.ZoteroAPIURL, cfg.ZoteroDBPath)
}

func (a *App) GetZoteroStatus() models.ZoteroStatus {
	return a.zoteroReader().CheckStatus()
}

func (a *App) ListZoteroCollections() ([]models.ZoteroCollection, error) {
	return a.zoteroReader().ListCollections()
}

func (a *App) SearchZotero(query string, collectionKey string, limit int) ([]models.ZoteroEntry, error) {
	return a.zoteroReader().SearchItems(query, collectionKey, limit)
}

func (a *App) GetZoteroPaperDetails(zoteroKey string) (models.ZoteroPaperDetails, error) {
	return a.zoteroReader().GetPaperDetails(zoteroKey)
}

// ImportZoteroCollection imports all top-level papers from a Zotero collection into a project,
// deduplicating by ZoteroKey and resolving PDF attachment links automatically.
func (a *App) ImportZoteroCollection(slug, collectionKey, defaultRole string) (int, error) {
	if strings.TrimSpace(collectionKey) == "" {
		return 0, fmt.Errorf("collection key is required")
	}
	if defaultRole == "" {
		defaultRole = "gap"
	}
	bundle, err := a.store.LoadProjectBundle(slug)
	if err != nil {
		return 0, err
	}
	reader := a.zoteroReader()
	entries, err := reader.SearchItems("", collectionKey, 200)
	if err != nil {
		return 0, err
	}

	existing := make(map[string]bool)
	for _, l := range bundle.Literature {
		if l.ZoteroKey != "" {
			existing[l.ZoteroKey] = true
		}
	}

	now := time.Now().Format(time.RFC3339)
	added := 0
	var newlyAdded []models.LiteratureItem
	for _, e := range entries {
		if existing[e.Key] {
			continue
		}
		item := models.LiteratureItem{
			ID:        fmt.Sprintf("lit-%s", e.Key),
			ZoteroKey: e.Key,
			CiteKey:   e.CiteKey,
			Title:     e.Title,
			Authors:   e.Authors,
			Year:      e.Year,
			Venue:     e.Venue,
			DOI:       e.DOI,
			URL:       e.URL,
			ZoteroURI: e.ZoteroURI,
			Role:      defaultRole,
			Tags:      e.Tags,
			Notes:     []models.PaperNote{},
			AddedAt:   now,
		}
		if details, err := reader.GetPaperDetails(e.Key); err == nil {
			item.PDFAttachKey = details.PDFAttachKey
			item.PDFURI = details.PDFURI
			if len(details.Annotations) > 0 {
				item.Notes = details.Annotations
			}
		}
		newlyAdded = append(newlyAdded, item)
		existing[e.Key] = true
		added++
	}

	if added > 0 {
		updated := append(newlyAdded, bundle.Literature...)
		if err := a.store.SaveLiterature(slug, updated); err != nil {
			return 0, err
		}
	}
	return added, nil
}
