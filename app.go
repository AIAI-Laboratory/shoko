package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"Shoko/internal/exporter"
	"Shoko/internal/latex"
	"Shoko/internal/library"
	"Shoko/internal/models"
	"Shoko/internal/storage"
	shokosync "Shoko/internal/sync"
	"Shoko/internal/updater"
	"Shoko/internal/zotero"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx     context.Context
	store   *storage.Store
	lib     *library.Manager
	tex     *latex.Manager
	updates *updater.Updater
}

func NewApp() *App {
	return &App{updates: updater.New()}
}

func (a *App) ensureStore() {
	if a.store == nil {
		store, err := storage.NewStore("")
		if err != nil {
			panic(fmt.Sprintf("failed to initialize storage: %v", err))
		}
		a.store = store
	}
	if a.lib == nil {
		mgr, err := library.NewManager(a.store.GetConfig().DataDir)
		if err != nil {
			panic(fmt.Sprintf("failed to initialize library: %v", err))
		}
		a.lib = mgr
	}
	if a.tex == nil {
		tm, err := latex.NewManager(a.store.GetConfig().DataDir)
		if err != nil {
			panic(fmt.Sprintf("failed to initialize latex workspace: %v", err))
		}
		a.tex = tm
	}
}

func (a *App) AssetMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/local-pdf/") && a.lib != nil {
			a.lib.ServePDF(w, r)
			return
		}
		if r.URL.Path == "/local-pdf-upload" && a.lib != nil {
			a.lib.ServePDFUpload(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/local-latex/") && a.tex != nil {
			a.tex.ServeLatex(w, r)
			return
		}
		if next != nil {
			next.ServeHTTP(w, r)
		}
	})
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

func (a *App) CheckForAppUpdate() (updater.Status, error) {
	if a.ctx == nil || runtime.Environment(a.ctx).BuildType != "production" {
		return updater.Status{}, nil
	}
	return a.updates.Check()
}

func (a *App) DownloadAppUpdate(version string) (updater.Status, error) {
	return a.updates.Prepare(version)
}

func (a *App) InstallAppUpdate() error {
	if a.ctx == nil {
		return fmt.Errorf("app not initialized")
	}
	if err := a.updates.Install(); err != nil {
		return err
	}
	runtime.Quit(a.ctx)
	return nil
}

func (a *App) GetConfig() models.AppConfig {
	return a.store.GetConfig()
}

func (a *App) SaveConfig(cfg models.AppConfig) (models.AppConfig, error) {
	if err := a.store.SaveConfig(cfg); err != nil {
		return a.store.GetConfig(), err
	}
	if a.lib != nil {
		_ = a.lib.SetDataDir(a.store.GetConfig().DataDir)
	}
	if a.tex != nil {
		_ = a.tex.SetDataDir(a.store.GetConfig().DataDir)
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

// OpenExternal opens web and Zotero links or an absolute local path.
func (a *App) OpenExternal(target string) error {
	target = strings.TrimSpace(target)
	if target == "" {
		return fmt.Errorf("empty target")
	}
	allowed := strings.HasPrefix(target, "https://") ||
		strings.HasPrefix(target, "http://") ||
		strings.HasPrefix(target, "zotero://") ||
		filepath.IsAbs(target)
	if !allowed {
		return fmt.Errorf("unsupported URI scheme: %s", target)
	}
	return openExternal(target)
}

func (a *App) OpenProjectFolder(slug string) error {
	if !storage.ValidProjectSlug(slug) {
		return fmt.Errorf("invalid project slug")
	}
	dir := filepath.Join(a.store.GetConfig().DataDir, "projects", slug)
	return openExternal(dir)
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
	bundle, err := a.store.LoadProjectBundle(slug)
	if err != nil {
		return bundle, err
	}
	matrix := exporter.BuildComparisonMatrix(bundle)
	bundle.Matrix = &matrix
	return bundle, nil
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
	proj, baselines, exps, err := a.store.LoadMatrixData(slug)
	if err != nil {
		return models.ComparisonMatrix{}, err
	}
	return exporter.BuildComparisonMatrix(models.ProjectBundle{
		Project:     proj,
		Baselines:   baselines,
		Experiments: exps,
	}), nil
}

func (a *App) ExportMatrixLaTeX(slug string) (string, error) {
	proj, baselines, exps, err := a.store.LoadMatrixData(slug)
	if err != nil {
		return "", err
	}
	matrix := exporter.BuildComparisonMatrix(models.ProjectBundle{
		Project:     proj,
		Baselines:   baselines,
		Experiments: exps,
	})
	return exporter.ExportLaTeX(proj.Title, matrix), nil
}

func (a *App) ExportMatrixMarkdown(slug string) (string, error) {
	proj, baselines, exps, err := a.store.LoadMatrixData(slug)
	if err != nil {
		return "", err
	}
	matrix := exporter.BuildComparisonMatrix(models.ProjectBundle{
		Project:     proj,
		Baselines:   baselines,
		Experiments: exps,
	})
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
	lit, err := a.store.LoadLiterature(slug)
	if err != nil {
		return 0, err
	}
	reader := a.zoteroReader()
	entries, err := reader.SearchItems("", collectionKey, 200)
	if err != nil {
		return 0, err
	}

	existing := make(map[string]bool, len(lit))
	for _, l := range lit {
		if l.ZoteroKey != "" {
			existing[l.ZoteroKey] = true
		}
	}

	var newEntries []models.ZoteroEntry
	var newKeys []string
	for _, e := range entries {
		if existing[e.Key] {
			continue
		}
		existing[e.Key] = true
		newEntries = append(newEntries, e)
		newKeys = append(newKeys, e.Key)
	}
	if len(newEntries) == 0 {
		return 0, nil
	}

	detailsMap := reader.GetPaperDetailsBatch(newKeys)
	now := time.Now().Format(time.RFC3339)
	newlyAdded := make([]models.LiteratureItem, 0, len(newEntries))
	for _, e := range newEntries {
		item := models.LiteratureItem{
			ID:        "lit-" + e.Key,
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
		if details, ok := detailsMap[e.Key]; ok {
			item.PDFAttachKey = details.PDFAttachKey
			item.PDFURI = details.PDFURI
			if len(details.Annotations) > 0 {
				item.Notes = details.Annotations
			}
		}
		newlyAdded = append(newlyAdded, item)
	}

	updated := append(newlyAdded, lit...)
	if err := a.store.SaveLiterature(slug, updated); err != nil {
		return 0, err
	}
	return len(newlyAdded), nil
}

// --- Global Paper Library & In-App PDF Annotator ---

func (a *App) GetLibraryIndex() (models.LibraryIndex, error) {
	a.ensureStore()
	return a.lib.LoadIndex()
}

func (a *App) SaveLibraryFolders(folders []models.LibraryFolder) ([]models.LibraryFolder, error) {
	a.ensureStore()
	return a.lib.SaveFolders(folders)
}

func (a *App) SaveLibraryPaper(p models.LibraryPaper) (models.LibraryPaper, error) {
	a.ensureStore()
	return a.lib.UpsertPaper(p)
}

func (a *App) DeleteLibraryPaper(paperID string) error {
	a.ensureStore()
	return a.lib.DeletePaper(paperID)
}

func (a *App) GetLibraryHighlights(paperID string) ([]models.LibraryHighlight, error) {
	a.ensureStore()
	return a.lib.GetHighlights(paperID)
}

func (a *App) SaveLibraryHighlights(paperID string, list []models.LibraryHighlight) error {
	a.ensureStore()
	return a.lib.SaveHighlights(paperID, list)
}

// ImportPaperByIdentifier fetches metadata (+ arXiv PDF if available) by arXiv ID/URL or DOI.
func (a *App) ImportPaperByIdentifier(identifier, folderID string) (models.LibraryPaper, error) {
	a.ensureStore()
	paper, pdfBytes, err := library.FetchByIdentifier(identifier, nil)
	if err != nil {
		return models.LibraryPaper{}, err
	}
	paper.FolderID = folderID
	saved, err := a.lib.UpsertPaper(paper)
	if err != nil {
		return saved, err
	}
	if len(pdfBytes) > 0 {
		if withPDF, err := a.lib.AttachPDFBytes(saved.ID, pdfBytes); err == nil {
			saved = withPDF
		}
	}
	return saved, nil
}

// ImportBibTeXToLibrary parses raw BibTeX entries (pasted text) into the Global Library.
func (a *App) ImportBibTeXToLibrary(rawBib, folderID string) (int, error) {
	a.ensureStore()
	return a.lib.ImportBibTeX(rawBib, folderID)
}

// ChooseAndImportBibFile opens a native file dialog for a .bib file and imports its entries.
func (a *App) ChooseAndImportBibFile(folderID string) (int, error) {
	if a.ctx == nil {
		return 0, fmt.Errorf("app not initialized")
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Import BibTeX (.bib) File",
		Filters: []runtime.FileFilter{
			{DisplayName: "BibTeX (*.bib)", Pattern: "*.bib"},
		},
	})
	if err != nil || path == "" {
		return 0, err
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0, err
	}
	return a.ImportBibTeXToLibrary(string(raw), folderID)
}

// ChooseAndAttachPDF opens a native file dialog to copy a local PDF into Shoko's library.
func (a *App) ChooseAndAttachPDF(paperID string) (models.LibraryPaper, error) {
	a.ensureStore()
	if a.ctx == nil {
		return models.LibraryPaper{}, fmt.Errorf("app not initialized")
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Select PDF File",
		Filters: []runtime.FileFilter{
			{DisplayName: "PDF Document (*.pdf)", Pattern: "*.pdf"},
		},
	})
	if err != nil || path == "" {
		return models.LibraryPaper{}, err
	}
	return a.lib.AttachPDFFromPath(paperID, path)
}

// UploadPDFToNewPaper creates a new LibraryPaper from a dropped/selected PDF (base64) + filename.
func (a *App) UploadPDFToNewPaper(filename, dataBase64, folderID string) (models.LibraryPaper, error) {
	a.ensureStore()
	title := strings.TrimSuffix(filepath.Base(filename), filepath.Ext(filename))
	title = strings.ReplaceAll(title, "_", " ")
	p, err := a.lib.UpsertPaper(models.LibraryPaper{
		FolderID: folderID,
		ItemType: "article",
		Title:    title,
		Year:     strconv.Itoa(time.Now().Year()),
	})
	if err != nil {
		return p, err
	}
	return a.lib.AttachPDFBase64(p.ID, dataBase64)
}

func (a *App) AttachPDFBase64ToPaper(paperID, dataBase64 string) (models.LibraryPaper, error) {
	a.ensureStore()
	return a.lib.AttachPDFBase64(paperID, dataBase64)
}

// GetPaperBibTeX returns formatted BibTeX for one paper.
func (a *App) GetPaperBibTeX(paperID string) (string, error) {
	a.ensureStore()
	return a.lib.PaperBibTeX(paperID)
}

// ExportLibraryBibTeX exports BibTeX for all papers (or filtered by folderID).
func (a *App) ExportLibraryBibTeX(folderID string) (string, error) {
	a.ensureStore()
	idx, err := a.lib.LoadIndex()
	if err != nil {
		return "", err
	}
	var list []models.LibraryPaper
	for _, p := range idx.Papers {
		if folderID != "" && p.FolderID != folderID {
			continue
		}
		list = append(list, p)
	}
	return library.ExportBibTeX(list), nil
}

// SyncAllFromZotero mirrors the entire Zotero collection hierarchy (multi-level folders),
// all papers (with full metadata & folder assignment), and attaches local/API/WebDAV PDFs + highlights.
func (a *App) SyncAllFromZotero() (models.ZoteroSyncReport, error) {
	a.ensureStore()
	reader := a.zoteroReader()

	cols, err := reader.ListCollections()
	if err != nil {
		return models.ZoteroSyncReport{}, err
	}
	entries, err := reader.ListAllItems()
	if err != nil {
		return models.ZoteroSyncReport{}, err
	}

	idx, err := a.lib.LoadIndex()
	if err != nil {
		return models.ZoteroSyncReport{}, err
	}

	// 1. Merge Zotero collections hierarchy into Library folders (preserving non-Zotero custom folders)
	colDepth := make(map[string]int, len(cols))
	zotFolders := make([]models.LibraryFolder, 0, len(cols))
	for _, c := range cols {
		colDepth[c.Key] = c.Depth
		parentID := ""
		if c.ParentKey != "" {
			parentID = "zcol-" + c.ParentKey
		}
		zotFolders = append(zotFolders, models.LibraryFolder{
			ID:       "zcol-" + c.Key,
			Name:     c.Name,
			ParentID: parentID,
		})
	}
	mergedFolders := make([]models.LibraryFolder, 0, len(idx.Folders)+len(zotFolders))
	for _, f := range idx.Folders {
		if !strings.HasPrefix(f.ID, "zcol-") {
			mergedFolders = append(mergedFolders, f)
		}
	}
	mergedFolders = append(mergedFolders, zotFolders...)
	idx.Folders = mergedFolders

	// 2. Upsert all Zotero papers in memory and map each to its deepest Zotero collection
	byZotIdx := make(map[string]int, len(idx.Papers))
	for i, p := range idx.Papers {
		if p.ZoteroKey != "" {
			byZotIdx[p.ZoteroKey] = i
		}
	}

	report := models.ZoteroSyncReport{
		CollectionsSynced: len(cols),
	}
	now := time.Now().Format(time.RFC3339)

	var needPDFIDs []struct {
		paperID   string
		zoteroKey string
	}

	for i, e := range entries {
		bestFolderID := ""
		bestDepth := -1
		for _, ck := range e.CollectionKeys {
			if d, ok := colDepth[ck]; ok && d > bestDepth {
				bestDepth = d
				bestFolderID = "zcol-" + ck
			}
		}

		normType := "article"
		lowType := strings.ToLower(e.ItemType)
		if strings.Contains(lowType, "conference") || strings.Contains(lowType, "proceeding") {
			normType = "inproceedings"
		} else if strings.Contains(lowType, "book") {
			normType = "book"
		} else if strings.Contains(lowType, "preprint") {
			normType = "misc"
		}

		if existingPos, ok := byZotIdx[e.Key]; ok {
			p := &idx.Papers[existingPos]
			changed := false
			if bestFolderID != "" && p.FolderID != bestFolderID {
				p.FolderID = bestFolderID
				changed = true
			}
			if e.Abstract != "" && p.Summary == "" {
				p.Summary = e.Abstract
				p.Abstract = e.Abstract
				changed = true
			}
			if e.Volume != "" && p.Volume == "" {
				p.Volume = e.Volume
				changed = true
			}
			if e.Pages != "" && p.Pages == "" {
				p.Pages = e.Pages
				changed = true
			}
			if e.Publisher != "" && p.Publisher == "" {
				p.Publisher = e.Publisher
				changed = true
			}
			if len(e.Tags) > 0 && len(p.Tags) == 0 {
				p.Tags = e.Tags
				changed = true
			}
			if changed {
				p.UpdatedAt = now
				report.PapersUpdated++
			}
			if p.PDFFile == "" {
				needPDFIDs = append(needPDFIDs, struct {
					paperID   string
					zoteroKey string
				}{paperID: p.ID, zoteroKey: e.Key})
			}
			continue
		}

		newID := fmt.Sprintf("lib-%d-%d", time.Now().UnixNano()/1e6, i)
		tags := e.Tags
		if tags == nil {
			tags = []string{}
		}
		paper := models.LibraryPaper{
			ID:        newID,
			FolderID:  bestFolderID,
			CiteKey:   e.CiteKey,
			ItemType:  normType,
			Title:     e.Title,
			Authors:   e.Authors,
			Year:      e.Year,
			Venue:     e.Venue,
			Publisher: e.Publisher,
			Volume:    e.Volume,
			Pages:     e.Pages,
			Abstract:  e.Abstract,
			Summary:   e.Abstract,
			DOI:       e.DOI,
			URL:       e.URL,
			ZoteroKey: e.Key,
			Tags:      tags,
			AddedAt:   now,
			UpdatedAt: now,
		}
		idx.Papers = append(idx.Papers, paper)
		byZotIdx[e.Key] = len(idx.Papers) - 1
		report.PapersAdded++
		needPDFIDs = append(needPDFIDs, struct {
			paperID   string
			zoteroKey string
		}{paperID: newID, zoteroKey: e.Key})
	}

	if err := a.lib.SaveIndex(idx); err != nil {
		return report, err
	}

	// 3. Attach available PDFs & highlights concurrently (bounded 6 workers) + single index commit
	if len(needPDFIDs) > 0 {
		type job struct {
			paperID   string
			zoteroKey string
		}
		jobs := make(chan job, len(needPDFIDs))
		for _, item := range needPDFIDs {
			jobs <- job{paperID: item.paperID, zoteroKey: item.zoteroKey}
		}
		close(jobs)

		wd := a.webdavConfig()
		pdfUpdates := make(map[string]string)
		var mu sync.Mutex
		var wg sync.WaitGroup
		workers := 6
		if len(needPDFIDs) < workers {
			workers = len(needPDFIDs)
		}
		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for j := range jobs {
					details, err := reader.GetPaperDetails(j.zoteroKey)
					if err != nil || details.PDFAttachKey == "" {
						continue
					}
					var filename string
					if localPDF := reader.ResolveLocalPDFPath(details.PDFAttachKey); localPDF != "" {
						if fn, err := a.lib.CopyPDFFile(j.paperID, localPDF); err == nil {
							filename = fn
						}
					}
					if filename == "" {
						if pdfBytes, err := reader.FetchPDFBytesViaAPI(details.PDFAttachKey); err == nil && len(pdfBytes) > 0 {
							if fn, err := a.lib.WritePDFBytes(j.paperID, pdfBytes); err == nil {
								filename = fn
							}
						}
					}
					if filename == "" && wd.Enabled() {
						if pdfBytes, err := zotero.FetchPDFFromWebDAV(wd, details.PDFAttachKey); err == nil && len(pdfBytes) > 0 {
							if fn, err := a.lib.WritePDFBytes(j.paperID, pdfBytes); err == nil {
								filename = fn
							}
						}
					}
					if filename != "" {
						mu.Lock()
						pdfUpdates[j.paperID] = filename
						report.PDFsAttached++
						mu.Unlock()
					}
					if len(details.Annotations) > 0 {
						hl := make([]models.LibraryHighlight, 0, len(details.Annotations))
						for _, ann := range details.Annotations {
							pg, _ := strconv.Atoi(ann.Page)
							if pg <= 0 {
								pg = 1
							}
							hl = append(hl, models.LibraryHighlight{
								ID:        ann.ID,
								Page:      pg,
								Text:      ann.Content,
								Comment:   ann.Comment,
								Color:     "yellow",
								Kind:      "highlight",
								CreatedAt: ann.CreatedAt,
							})
						}
						_ = a.lib.SaveHighlights(j.paperID, hl)
					}
				}
			}()
		}
		wg.Wait()
		if len(pdfUpdates) > 0 {
			_ = a.lib.BatchAttachPDFs(pdfUpdates)
		}
	}

	finalIdx, _ := a.lib.LoadIndex()
	report.TotalPapers = len(finalIdx.Papers)
	return report, nil
}

// ImportZoteroToLibrary copies papers (and their local PDF files + highlights!) from Zotero into Shoko's Library.
func (a *App) ImportZoteroToLibrary(collectionKey, targetFolderID string) (int, error) {
	a.ensureStore()
	reader := a.zoteroReader()
	entries, err := reader.SearchItems("", collectionKey, 200)
	if err != nil {
		return 0, err
	}

	idx, _ := a.lib.LoadIndex()
	existingZot := make(map[string]models.LibraryPaper, len(idx.Papers))
	for _, p := range idx.Papers {
		if p.ZoteroKey != "" {
			existingZot[p.ZoteroKey] = p
		}
	}

	type pdfJob struct {
		paperID   string
		zoteroKey string
		isNew     bool
	}
	var toUpsert []models.LibraryPaper
	var jobs []pdfJob
	for _, e := range entries {
		if existing, ok := existingZot[e.Key]; ok {
			if existing.PDFFile == "" {
				jobs = append(jobs, pdfJob{paperID: existing.ID, zoteroKey: e.Key, isNew: false})
			}
			continue
		}
		normType := "article"
		if strings.Contains(strings.ToLower(e.ItemType), "conference") || strings.Contains(strings.ToLower(e.ItemType), "proceeding") {
			normType = "inproceedings"
		}
		toUpsert = append(toUpsert, models.LibraryPaper{
			FolderID:  targetFolderID,
			CiteKey:   e.CiteKey,
			ItemType:  normType,
			Title:     e.Title,
			Authors:   e.Authors,
			Year:      e.Year,
			Venue:     e.Venue,
			DOI:       e.DOI,
			URL:       e.URL,
			ZoteroKey: e.Key,
			Tags:      e.Tags,
		})
	}

	added := 0
	if len(toUpsert) > 0 {
		savedPapers, err := a.lib.BatchUpsertPapers(toUpsert)
		if err != nil {
			return 0, err
		}
		added += len(savedPapers)
		for _, sp := range savedPapers {
			jobs = append(jobs, pdfJob{paperID: sp.ID, zoteroKey: sp.ZoteroKey, isNew: true})
		}
	}

	if len(jobs) > 0 {
		wd := a.webdavConfig()
		jobCh := make(chan pdfJob, len(jobs))
		for _, j := range jobs {
			jobCh <- j
		}
		close(jobCh)

		pdfUpdates := make(map[string]string)
		var mu sync.Mutex
		var wg sync.WaitGroup
		workers := 6
		if len(jobs) < workers {
			workers = len(jobs)
		}
		wg.Add(workers)
		for range workers {
			go func() {
				defer wg.Done()
				for j := range jobCh {
					details, err := reader.GetPaperDetails(j.zoteroKey)
					if err != nil || details.PDFAttachKey == "" {
						continue
					}
					var filename string
					if localPDF := reader.ResolveLocalPDFPath(details.PDFAttachKey); localPDF != "" {
						if fn, err := a.lib.CopyPDFFile(j.paperID, localPDF); err == nil {
							filename = fn
						}
					}
					if filename == "" {
						if pdfBytes, err := reader.FetchPDFBytesViaAPI(details.PDFAttachKey); err == nil && len(pdfBytes) > 0 {
							if fn, err := a.lib.WritePDFBytes(j.paperID, pdfBytes); err == nil {
								filename = fn
							}
						}
					}
					if filename == "" && wd.Enabled() {
						if pdfBytes, err := zotero.FetchPDFFromWebDAV(wd, details.PDFAttachKey); err == nil && len(pdfBytes) > 0 {
							if fn, err := a.lib.WritePDFBytes(j.paperID, pdfBytes); err == nil {
								filename = fn
							}
						}
					}
					if filename != "" {
						mu.Lock()
						pdfUpdates[j.paperID] = filename
						if !j.isNew {
							added++
						}
						mu.Unlock()
					}
					if j.isNew && len(details.Annotations) > 0 {
						hl := make([]models.LibraryHighlight, 0, len(details.Annotations))
						for _, ann := range details.Annotations {
							pg, _ := strconv.Atoi(ann.Page)
							if pg <= 0 {
								pg = 1
							}
							hl = append(hl, models.LibraryHighlight{
								ID:        ann.ID,
								Page:      pg,
								Text:      ann.Content,
								Comment:   ann.Comment,
								Color:     "yellow",
								Kind:      "highlight",
								CreatedAt: ann.CreatedAt,
							})
						}
						_ = a.lib.SaveHighlights(j.paperID, hl)
					}
				}
			}()
		}
		wg.Wait()
		if len(pdfUpdates) > 0 {
			_ = a.lib.BatchAttachPDFs(pdfUpdates)
		}
	}
	return added, nil
}

// LinkLibraryPaperToProject attaches a LibraryPaper into a Research Project's Literature list.
func (a *App) LinkLibraryPaperToProject(paperID, projectSlug, role string) error {
	a.ensureStore()
	found, ok, err := a.lib.GetPaper(paperID)
	if err != nil {
		return err
	}
	if !ok {
		return fmt.Errorf("library paper not found")
	}
	lit, err := a.store.LoadLiterature(projectSlug)
	if err != nil {
		return err
	}
	for _, l := range lit {
		if l.LibraryPaperID == found.ID || (found.CiteKey != "" && l.CiteKey == found.CiteKey) {
			return nil // already linked
		}
	}
	if role == "" {
		role = "gap"
	}
	item := models.LiteratureItem{
		ID:             fmt.Sprintf("lit-%d", time.Now().UnixNano()/1e6),
		LibraryPaperID: found.ID,
		ZoteroKey:      found.ZoteroKey,
		CiteKey:        found.CiteKey,
		Title:          found.Title,
		Authors:        found.Authors,
		Year:           found.Year,
		Venue:          found.Venue,
		DOI:            found.DOI,
		URL:            found.URL,
		Role:           role,
		Summary:        found.Summary,
		Limitations:    found.Limitations,
		Tags:           found.Tags,
		Notes:          []models.PaperNote{},
		AddedAt:        time.Now().Format(time.RFC3339),
	}
	updated := append([]models.LiteratureItem{item}, lit...)
	return a.store.SaveLiterature(projectSlug, updated)
}

// EnsureLibraryPaper resolves a project's literature entry to a Global Library paper.
func (a *App) EnsureLibraryPaper(lit models.LiteratureItem) (models.LibraryPaper, error) {
	a.ensureStore()
	paper, ok, err := a.lib.FindPaper(lit.LibraryPaperID, lit.ZoteroKey, lit.CiteKey)
	if err != nil {
		return models.LibraryPaper{}, err
	}
	if ok && paper.ID != lit.LibraryPaperID && lit.ZoteroKey != "" && paper.ZoteroKey != "" && paper.ZoteroKey != lit.ZoteroKey {
		// CiteKey collision between two distinct Zotero items; treat as not found.
		ok = false
		paper = models.LibraryPaper{}
	}
	if !ok || paper.ID == "" {
		paper, err = a.lib.UpsertPaper(models.LibraryPaper{
			CiteKey:     lit.CiteKey,
			ItemType:    "article",
			Title:       lit.Title,
			Authors:     lit.Authors,
			Year:        lit.Year,
			Venue:       lit.Venue,
			DOI:         lit.DOI,
			URL:         lit.URL,
			Summary:     lit.Summary,
			Limitations: lit.Limitations,
			ZoteroKey:   lit.ZoteroKey,
			Tags:        lit.Tags,
		})
		if err != nil {
			return paper, err
		}
	}
	return a.resolveLiteraturePDF(paper, lit), nil
}

func (a *App) webdavConfig() zotero.WebDAVConfig {
	a.ensureStore()
	cfg := a.store.GetConfig()
	return zotero.WebDAVConfig{
		URL:      cfg.WebDAVURL,
		Username: cfg.WebDAVUsername,
		Password: cfg.WebDAVPassword,
	}
}

// VerifyWebDAV tests the given WebDAV server URL and credentials.
func (a *App) VerifyWebDAV(rawURL, username, password string) (string, error) {
	return zotero.VerifyWebDAV(zotero.WebDAVConfig{
		URL:      rawURL,
		Username: username,
		Password: password,
	})
}

// VerifyWorkspaceSync tests the Shoko Workspace WebDAV sync endpoint and credentials.
func (a *App) VerifyWorkspaceSync(rawURL, username, password string) (string, error) {
	return shokosync.VerifyWorkspaceWebDAV(shokosync.Config{
		URL:      rawURL,
		Username: username,
		Password: password,
	})
}

// SyncWorkspaceNow performs a two-way WebDAV sync of projects, library metadata, annotations, and optional PDFs.
func (a *App) SyncWorkspaceNow() (models.WorkspaceSyncReport, error) {
	a.ensureStore()
	cfg := a.store.GetConfig()
	report, err := shokosync.SyncWorkspace(cfg.DataDir, shokosync.Config{
		URL:         cfg.SyncWebDAVURL,
		Username:    cfg.SyncWebDAVUsername,
		Password:    cfg.SyncWebDAVPassword,
		IncludePDFs: cfg.SyncIncludePDFs,
	})
	if err != nil {
		return report, err
	}
	cfg.LastSyncAt = report.SyncedAt
	_ = a.store.SaveConfig(cfg)
	if a.lib != nil {
		_ = a.lib.SetDataDir(cfg.DataDir)
	}
	return report, nil
}

// SyncPaperPDFFromZotero fetches a single Library paper's PDF from Zotero (Local / API / WebDAV).
func (a *App) SyncPaperPDFFromZotero(paperID string) (models.LibraryPaper, error) {
	a.ensureStore()
	p, ok, err := a.lib.GetPaper(paperID)
	if err != nil {
		return models.LibraryPaper{}, err
	}
	if !ok {
		return models.LibraryPaper{}, fmt.Errorf("paper not found")
	}
	if p.ZoteroKey == "" {
		return p, fmt.Errorf("paper is not linked to a Zotero item")
	}
	updated := a.tryCopyZoteroPDFToPaper(p, p.ZoteroKey, "")
	if updated.PDFFile == "" {
		return updated, fmt.Errorf("could not locate PDF in local Zotero or WebDAV")
	}
	return updated, nil
}

// SyncMissingPDFsFromWebDAV scans all Zotero-linked Library papers missing a local PDF
// and fetches them concurrently from Local Zotero / Zotero API / WebDAV.
func (a *App) SyncMissingPDFsFromWebDAV() (int, error) {
	a.ensureStore()
	idx, err := a.lib.LoadIndex()
	if err != nil {
		return 0, err
	}
	var missing []models.LibraryPaper
	for _, p := range idx.Papers {
		if p.PDFFile == "" && p.ZoteroKey != "" {
			missing = append(missing, p)
		}
	}
	if len(missing) == 0 {
		return 0, nil
	}

	reader := a.zoteroReader()
	wd := a.webdavConfig()
	jobCh := make(chan models.LibraryPaper, len(missing))
	for _, p := range missing {
		jobCh <- p
	}
	close(jobCh)

	pdfUpdates := make(map[string]string)
	var mu sync.Mutex
	var wg sync.WaitGroup
	workers := 6
	if len(missing) < workers {
		workers = len(missing)
	}
	wg.Add(workers)
	for range workers {
		go func() {
			defer wg.Done()
			for p := range jobCh {
				details, err := reader.GetPaperDetails(p.ZoteroKey)
				if err != nil || details.PDFAttachKey == "" {
					continue
				}
				var filename string
				if localPDF := reader.ResolveLocalPDFPath(details.PDFAttachKey); localPDF != "" {
					if fn, err := a.lib.CopyPDFFile(p.ID, localPDF); err == nil {
						filename = fn
					}
				}
				if filename == "" {
					if pdfBytes, err := reader.FetchPDFBytesViaAPI(details.PDFAttachKey); err == nil && len(pdfBytes) > 0 {
						if fn, err := a.lib.WritePDFBytes(p.ID, pdfBytes); err == nil {
							filename = fn
						}
					}
				}
				if filename == "" && wd.Enabled() {
					if pdfBytes, err := zotero.FetchPDFFromWebDAV(wd, details.PDFAttachKey); err == nil && len(pdfBytes) > 0 {
						if fn, err := a.lib.WritePDFBytes(p.ID, pdfBytes); err == nil {
							filename = fn
						}
					}
				}
				if filename != "" {
					mu.Lock()
					pdfUpdates[p.ID] = filename
					mu.Unlock()
				}
			}
		}()
	}
	wg.Wait()
	if len(pdfUpdates) > 0 {
		if err := a.lib.BatchAttachPDFs(pdfUpdates); err != nil {
			return 0, err
		}
	}
	return len(pdfUpdates), nil
}

func (a *App) tryCopyZoteroPDFToPaper(p models.LibraryPaper, zoteroKey, pdfAttachKey string) models.LibraryPaper {
	reader := a.zoteroReader()
	attachKey := pdfAttachKey
	if attachKey == "" && zoteroKey != "" {
		if details, err := reader.GetPaperDetails(zoteroKey); err == nil {
			attachKey = details.PDFAttachKey
		}
	}
	if attachKey == "" {
		return p
	}
	if localPDF := reader.ResolveLocalPDFPath(attachKey); localPDF != "" {
		if updated, err := a.lib.AttachPDFFromPath(p.ID, localPDF); err == nil {
			return updated
		}
	}
	if pdfBytes, err := reader.FetchPDFBytesViaAPI(attachKey); err == nil && len(pdfBytes) > 0 {
		if updated, err := a.lib.AttachPDFBytes(p.ID, pdfBytes); err == nil {
			return updated
		}
	}
	if wd := a.webdavConfig(); wd.Enabled() {
		if pdfBytes, err := zotero.FetchPDFFromWebDAV(wd, attachKey); err == nil && len(pdfBytes) > 0 {
			if updated, err := a.lib.AttachPDFBytes(p.ID, pdfBytes); err == nil {
				return updated
			}
		}
	}
	return p
}

// --- Built-in Overleaf-Style LaTeX Workspace ---

func (a *App) GetLatexEngine() string {
	name, _ := latex.DetectEngine()
	return name
}

func (a *App) ListLatexDocs() ([]models.LatexDoc, error) {
	a.ensureStore()
	return a.tex.ListDocs()
}

func (a *App) CreateLatexDoc(title, template, projectSlug string, tags []string) (models.LatexDoc, error) {
	a.ensureStore()
	return a.tex.CreateDoc(title, template, projectSlug, tags)
}

func (a *App) UpdateLatexDocMeta(docID, title, projectSlug string, tags []string) (models.LatexDoc, error) {
	a.ensureStore()
	return a.tex.UpdateDocMeta(docID, title, projectSlug, tags)
}

func (a *App) ListLatexVersions(docID string) ([]models.LatexVersion, error) {
	a.ensureStore()
	return a.tex.ListVersions(docID)
}

func (a *App) CreateLatexVersion(docID, label, note string) (models.LatexVersion, error) {
	a.ensureStore()
	return a.tex.CreateVersion(docID, label, note, false)
}

func (a *App) PreviewLatexVersionFile(docID, versionID, relPath string) (string, error) {
	a.ensureStore()
	return a.tex.PreviewVersionFile(docID, versionID, relPath)
}

func (a *App) RestoreLatexVersion(docID, versionID string) error {
	a.ensureStore()
	return a.tex.RestoreVersion(docID, versionID)
}

func (a *App) DeleteLatexVersion(docID, versionID string) error {
	a.ensureStore()
	return a.tex.DeleteVersion(docID, versionID)
}

func (a *App) DeleteLatexDoc(docID string) error {
	a.ensureStore()
	return a.tex.DeleteDoc(docID)
}

func (a *App) ListLatexFiles(docID string) ([]models.LatexFileNode, error) {
	a.ensureStore()
	return a.tex.ListFiles(docID)
}

func (a *App) ReadLatexFile(docID, relPath string) (string, error) {
	a.ensureStore()
	return a.tex.ReadFile(docID, relPath)
}

func (a *App) WriteLatexFile(docID, relPath, content string) error {
	a.ensureStore()
	return a.tex.WriteFile(docID, relPath, content)
}

func (a *App) CreateLatexNode(docID, relPath string, isDir bool) error {
	a.ensureStore()
	return a.tex.CreateNode(docID, relPath, isDir)
}

func (a *App) DeleteLatexNode(docID, relPath string) error {
	a.ensureStore()
	return a.tex.DeleteNode(docID, relPath)
}

func (a *App) ChooseAndUploadLatexAsset(docID, targetSubDir string) (string, error) {
	a.ensureStore()
	if a.ctx == nil {
		return "", fmt.Errorf("app not initialized")
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Add Image, Style, or LaTeX File",
		Filters: []runtime.FileFilter{
			{DisplayName: "LaTeX & Assets (*.png, *.jpg, *.pdf, *.eps, *.tex, *.bib, *.cls, *.sty)", Pattern: "*.png;*.jpg;*.jpeg;*.pdf;*.eps;*.tex;*.bib;*.cls;*.sty"},
		},
	})
	if err != nil || path == "" {
		return "", err
	}
	return a.tex.CopyAsset(docID, path, targetSubDir)
}

func (a *App) SyncLibraryBibToLatexDoc(docID string) (int, error) {
	a.ensureStore()
	idx, err := a.lib.LoadIndex()
	if err != nil {
		return 0, err
	}
	bib := library.ExportBibTeX(idx.Papers)
	if err := a.tex.WriteFile(docID, "references.bib", bib); err != nil {
		return 0, err
	}
	return len(idx.Papers), nil
}

func (a *App) CompileLatexDoc(docID, mainFile string) (models.LatexCompileResult, error) {
	a.ensureStore()
	return a.tex.Compile(docID, mainFile)
}

func (a *App) RevealLatexDocInFinder(docID string) error {
	a.ensureStore()
	dir, err := a.tex.DocDirPath(docID)
	if err != nil {
		return err
	}
	return openExternal(dir)
}
