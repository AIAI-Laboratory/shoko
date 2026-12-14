package library

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"Shoko/internal/models"

	"gopkg.in/yaml.v3"
)

type Manager struct {
	mu             sync.RWMutex
	dataDir        string
	indexFile      os.FileInfo
	index          models.LibraryIndex
	paperPositions map[string]int
}

func NewManager(dataDir string) (*Manager, error) {
	m := &Manager{dataDir: dataDir}
	if err := m.ensureDirs(); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *Manager) SetDataDir(dataDir string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.dataDir = dataDir
	m.indexFile = nil
	return m.ensureDirs()
}

func (m *Manager) baseDir() string {
	return filepath.Join(m.dataDir, "library")
}

func (m *Manager) pdfsDir() string {
	return filepath.Join(m.baseDir(), "pdfs")
}

func (m *Manager) annotationsDir() string {
	return filepath.Join(m.baseDir(), "annotations")
}

func (m *Manager) indexPath() string {
	return filepath.Join(m.baseDir(), "index.yaml")
}

func (m *Manager) ensureDirs() error {
	for _, d := range []string{m.baseDir(), m.pdfsDir(), m.annotationsDir()} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return fmt.Errorf("create library dir %s: %w", d, err)
		}
	}
	return nil
}

func nowISO() string {
	return time.Now().Format(time.RFC3339)
}

func (m *Manager) LoadIndex() (models.LibraryIndex, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.loadIndexUnlocked()
}

func (m *Manager) PaperBibTeX(id string) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.refreshIndexLocked(); err != nil {
		return "", err
	}
	position, ok := m.paperPositions[id]
	if !ok {
		return "", fmt.Errorf("paper not found")
	}
	return FormatBibTeX(m.index.Papers[position]), nil
}

func (m *Manager) SaveIndex(idx models.LibraryIndex) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if idx.Folders == nil {
		idx.Folders = []models.LibraryFolder{}
	}
	if idx.Papers == nil {
		idx.Papers = []models.LibraryPaper{}
	}
	return m.saveIndexUnlocked(idx)
}

func (m *Manager) loadIndexUnlocked() (models.LibraryIndex, error) {
	if err := m.refreshIndexLocked(); err != nil {
		return models.LibraryIndex{}, err
	}
	// Callers edit their copy before saving, including the nested tag slices.
	idx := models.LibraryIndex{
		Folders: slices.Clone(m.index.Folders),
		Papers:  slices.Clone(m.index.Papers),
	}
	for i := range idx.Papers {
		idx.Papers[i].Tags = slices.Clone(idx.Papers[i].Tags)
	}
	return idx, nil
}

func (m *Manager) refreshIndexLocked() error {
	idx := models.LibraryIndex{
		Folders: []models.LibraryFolder{},
		Papers:  []models.LibraryPaper{},
	}
	path := m.indexPath()
	info, err := os.Stat(path)
	if err != nil {
		if os.IsNotExist(err) {
			m.indexFile, m.index, m.paperPositions = nil, idx, nil
			return nil
		}
		return err
	}
	if prev := m.indexFile; prev != nil && os.SameFile(prev, info) &&
		info.Size() == prev.Size() && info.ModTime().Equal(prev.ModTime()) {
		return nil
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if err := yaml.Unmarshal(raw, &idx); err != nil {
		return err
	}
	if idx.Folders == nil {
		idx.Folders = []models.LibraryFolder{}
	}
	if idx.Papers == nil {
		idx.Papers = []models.LibraryPaper{}
	}
	positions := make(map[string]int, len(idx.Papers))
	for i := range idx.Papers {
		id := idx.Papers[i].ID
		if _, exists := positions[id]; !exists {
			positions[id] = i
		}
		if idx.Papers[i].Tags == nil {
			idx.Papers[i].Tags = []string{}
		}
	}
	m.indexFile, m.index, m.paperPositions = info, idx, positions
	return nil
}

func (m *Manager) saveIndexUnlocked(idx models.LibraryIndex) error {
	if idx.Folders == nil {
		idx.Folders = []models.LibraryFolder{}
	}
	if idx.Papers == nil {
		idx.Papers = []models.LibraryPaper{}
	}
	data, err := yaml.Marshal(idx)
	if err != nil {
		return err
	}
	m.indexFile = nil
	return os.WriteFile(m.indexPath(), data, 0o644)
}

func (m *Manager) SaveFolders(folders []models.LibraryFolder) ([]models.LibraryFolder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	idx, err := m.loadIndexUnlocked()
	if err != nil {
		return nil, err
	}
	if folders == nil {
		folders = []models.LibraryFolder{}
	}
	// Removing a collection and moving its papers is one index update.
	removed := make(map[string]bool)
	for _, old := range idx.Folders {
		removed[old.ID] = true
	}
	for _, folder := range folders {
		delete(removed, folder.ID)
	}
	if len(removed) > 0 {
		now := nowISO()
		for i := range idx.Papers {
			if removed[idx.Papers[i].FolderID] {
				idx.Papers[i].FolderID = ""
				idx.Papers[i].UpdatedAt = now
			}
		}
		sortPapers(idx.Papers)
	}
	idx.Folders = folders
	if err := m.saveIndexUnlocked(idx); err != nil {
		return nil, err
	}
	return idx.Folders, nil
}

func preparePaper(p models.LibraryPaper, now string) models.LibraryPaper {
	if p.ID == "" {
		p.ID = "lib-" + rand.Text()
	}
	if p.ItemType == "" {
		p.ItemType = "article"
	}
	if strings.TrimSpace(p.CiteKey) == "" {
		p.CiteKey = GenerateCiteKey(p.Authors, p.Year, p.Title)
	}
	if p.Tags == nil {
		p.Tags = []string{}
	}
	if p.AddedAt == "" {
		p.AddedAt = now
	}
	p.UpdatedAt = now
	return p
}

func sortPapers(papers []models.LibraryPaper) {
	sort.SliceStable(papers, func(i, j int) bool {
		return papers[i].UpdatedAt > papers[j].UpdatedAt
	})
}

func (m *Manager) ImportBibTeX(raw, folderID string) (int, error) {
	parsed := ParseBibTeX(raw)
	if len(parsed) == 0 {
		return 0, fmt.Errorf("no valid BibTeX entries found")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	idx, err := m.loadIndexUnlocked()
	if err != nil {
		return 0, err
	}
	seen := make(map[string]bool, len(idx.Papers))
	for _, paper := range idx.Papers {
		seen[strings.ToLower(paper.CiteKey)] = true
	}
	now := nowISO()
	added := make([]models.LibraryPaper, 0, len(parsed))
	for _, paper := range parsed {
		key := strings.ToLower(paper.CiteKey)
		if key != "" && seen[key] {
			continue
		}
		seen[key] = true
		paper.FolderID = folderID
		added = append(added, preparePaper(paper, now))
	}
	if len(added) == 0 {
		return 0, nil
	}
	// Match the ordering of successive inserts at the front of the library.
	slices.Reverse(added)
	idx.Papers = append(added, idx.Papers...)
	sortPapers(idx.Papers)
	if err := m.saveIndexUnlocked(idx); err != nil {
		return 0, err
	}
	return len(added), nil
}

func (m *Manager) UpsertPaper(p models.LibraryPaper) (models.LibraryPaper, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	idx, err := m.loadIndexUnlocked()
	if err != nil {
		return p, err
	}
	p = preparePaper(p, nowISO())

	found := false
	for i := range idx.Papers {
		if idx.Papers[i].ID == p.ID {
			if p.PDFFile == "" {
				p.PDFFile = idx.Papers[i].PDFFile
			}
			idx.Papers[i] = p
			found = true
			break
		}
	}
	if !found {
		idx.Papers = append([]models.LibraryPaper{p}, idx.Papers...)
	}

	sortPapers(idx.Papers)

	if err := m.saveIndexUnlocked(idx); err != nil {
		return p, err
	}
	return p, nil
}

func (m *Manager) DeletePaper(paperID string) error {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return fmt.Errorf("invalid paper id")
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	idx, err := m.loadIndexUnlocked()
	if err != nil {
		return err
	}

	var pdfToRemove string
	filtered := make([]models.LibraryPaper, 0, len(idx.Papers))
	for _, p := range idx.Papers {
		if p.ID == paperID {
			pdfToRemove = p.PDFFile
			continue
		}
		filtered = append(filtered, p)
	}
	idx.Papers = filtered
	if err := m.saveIndexUnlocked(idx); err != nil {
		return err
	}

	if pdfToRemove != "" {
		_ = os.Remove(filepath.Join(m.pdfsDir(), filepath.Base(pdfToRemove)))
	}
	_ = os.Remove(filepath.Join(m.annotationsDir(), paperID+".yaml"))
	return nil
}

// --- PDF Storage ---

func (m *Manager) AttachPDFFromPath(paperID, srcPath string) (models.LibraryPaper, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return models.LibraryPaper{}, fmt.Errorf("invalid paper id")
	}
	in, err := os.Open(srcPath)
	if err != nil {
		return models.LibraryPaper{}, fmt.Errorf("open source pdf: %w", err)
	}
	defer in.Close()

	filename := paperID + ".pdf"
	dstPath := filepath.Join(m.pdfsDir(), filename)
	out, err := os.Create(dstPath)
	if err != nil {
		return models.LibraryPaper{}, fmt.Errorf("create library pdf: %w", err)
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return models.LibraryPaper{}, fmt.Errorf("copy pdf: %w", err)
	}
	out.Close()

	return m.setPaperPDFFile(paperID, filename)
}

func (m *Manager) AttachPDFBase64(paperID, dataBase64 string) (models.LibraryPaper, error) {
	if idx := strings.Index(dataBase64, ","); idx != -1 && strings.Contains(dataBase64[:idx], "base64") {
		dataBase64 = dataBase64[idx+1:]
	}
	raw, err := base64.StdEncoding.DecodeString(dataBase64)
	if err != nil {
		return models.LibraryPaper{}, fmt.Errorf("decode pdf base64: %w", err)
	}
	return m.AttachPDFBytes(paperID, raw)
}

func (m *Manager) AttachPDFBytes(paperID string, data []byte) (models.LibraryPaper, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return models.LibraryPaper{}, fmt.Errorf("invalid paper id")
	}
	filename := paperID + ".pdf"
	dstPath := filepath.Join(m.pdfsDir(), filename)
	if err := os.WriteFile(dstPath, data, 0o644); err != nil {
		return models.LibraryPaper{}, err
	}
	return m.setPaperPDFFile(paperID, filename)
}

func (m *Manager) setPaperPDFFile(paperID, filename string) (models.LibraryPaper, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	idx, err := m.loadIndexUnlocked()
	if err != nil {
		return models.LibraryPaper{}, err
	}
	var updated models.LibraryPaper
	found := false
	for i := range idx.Papers {
		if idx.Papers[i].ID == paperID {
			idx.Papers[i].PDFFile = filename
			idx.Papers[i].UpdatedAt = nowISO()
			updated = idx.Papers[i]
			found = true
			break
		}
	}
	if !found {
		return models.LibraryPaper{}, fmt.Errorf("paper %s not found", paperID)
	}
	if err := m.saveIndexUnlocked(idx); err != nil {
		return updated, err
	}
	return updated, nil
}

func (m *Manager) PDFPath(filename string) string {
	return filepath.Join(m.pdfsDir(), filepath.Base(filename))
}

// --- Highlights & Annotations ---

func (m *Manager) GetHighlights(paperID string) ([]models.LibraryHighlight, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return []models.LibraryHighlight{}, fmt.Errorf("invalid paper id")
	}
	m.mu.RLock()
	defer m.mu.RUnlock()

	path := filepath.Join(m.annotationsDir(), paperID+".yaml")
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.LibraryHighlight{}, nil
		}
		return []models.LibraryHighlight{}, err
	}
	var list []models.LibraryHighlight
	if err := yaml.Unmarshal(raw, &list); err != nil {
		return []models.LibraryHighlight{}, err
	}
	if list == nil {
		list = []models.LibraryHighlight{}
	}
	return list, nil
}

func (m *Manager) SaveHighlights(paperID string, list []models.LibraryHighlight) error {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return fmt.Errorf("invalid paper id")
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	if list == nil {
		list = []models.LibraryHighlight{}
	}
	data, err := yaml.Marshal(list)
	if err != nil {
		return err
	}
	path := filepath.Join(m.annotationsDir(), paperID+".yaml")
	return os.WriteFile(path, data, 0o644)
}

// --- HTTP Asset Middleware for Fast Local PDF Streaming (/local-pdf/<filename>) ---

func (m *Manager) WrapAssetMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/local-pdf/") {
			name := filepath.Base(strings.TrimPrefix(r.URL.Path, "/local-pdf/"))
			if name == "" || name == "." || name == "/" {
				http.NotFound(w, r)
				return
			}
			fullPath := filepath.Join(m.pdfsDir(), name)
			f, err := os.Open(fullPath)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			defer f.Close()
			stat, err := f.Stat()
			if err != nil || stat.IsDir() {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "application/pdf")
			w.Header().Set("Cache-Control", "no-store")
			http.ServeContent(w, r, name, stat.ModTime(), f)
			return
		}
		if next != nil {
			next.ServeHTTP(w, r)
		}
	})
}
