package library

import (
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"Shoko/internal/models"

	"gopkg.in/yaml.v3"
)

type Manager struct {
	mu      sync.RWMutex
	dataDir string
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
	m.dataDir = dataDir
	m.mu.Unlock()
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
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.loadIndexUnlocked()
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
	idx := models.LibraryIndex{
		Folders: []models.LibraryFolder{},
		Papers:  []models.LibraryPaper{},
	}
	raw, err := os.ReadFile(m.indexPath())
	if err != nil {
		if os.IsNotExist(err) {
			return idx, nil
		}
		return idx, err
	}
	if err := yaml.Unmarshal(raw, &idx); err != nil {
		return idx, err
	}
	if idx.Folders == nil {
		idx.Folders = []models.LibraryFolder{}
	}
	if idx.Papers == nil {
		idx.Papers = []models.LibraryPaper{}
	}
	for i := range idx.Papers {
		if idx.Papers[i].Tags == nil {
			idx.Papers[i].Tags = []string{}
		}
	}
	return idx, nil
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
	idx.Folders = folders
	if err := m.saveIndexUnlocked(idx); err != nil {
		return nil, err
	}
	return idx.Folders, nil
}

func (m *Manager) UpsertPaper(p models.LibraryPaper) (models.LibraryPaper, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	idx, err := m.loadIndexUnlocked()
	if err != nil {
		return p, err
	}
	now := nowISO()
	if p.ID == "" {
		p.ID = fmt.Sprintf("lib-%d", time.Now().UnixNano()/1e6)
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

	sort.SliceStable(idx.Papers, func(i, j int) bool {
		return idx.Papers[i].UpdatedAt > idx.Papers[j].UpdatedAt
	})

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
