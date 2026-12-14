package library

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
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

type cachedHighlights struct {
	info os.FileInfo
	list []models.LibraryHighlight
}

type indexCacheSidecar struct {
	SourceSize    int64               `json:"sourceSize"`
	SourceModNano int64               `json:"sourceModNano"`
	Index         models.LibraryIndex `json:"index"`
}

type Manager struct {
	mu             sync.RWMutex
	dataDir        string
	indexFile      os.FileInfo
	index          models.LibraryIndex
	paperPositions map[string]int
	byZoteroKey    map[string]int
	byCiteKey      map[string]int

	annotMu    sync.RWMutex
	annotCache map[string]cachedHighlights
}

func NewManager(dataDir string) (*Manager, error) {
	m := &Manager{
		dataDir:    dataDir,
		annotCache: make(map[string]cachedHighlights),
	}
	if err := m.ensureDirs(); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *Manager) SetDataDir(dataDir string) error {
	m.mu.Lock()
	m.dataDir = dataDir
	m.indexFile = nil
	m.paperPositions = nil
	m.byZoteroKey = nil
	m.byCiteKey = nil
	err := m.ensureDirs()
	m.mu.Unlock()

	m.annotMu.Lock()
	m.annotCache = make(map[string]cachedHighlights)
	m.annotMu.Unlock()
	return err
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

func (m *Manager) indexCachePath() string {
	return filepath.Join(m.baseDir(), ".index.cache.json")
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

func sameFileMeta(prev, info os.FileInfo) bool {
	return prev != nil && info != nil && os.SameFile(prev, info) &&
		info.Size() == prev.Size() && info.ModTime().Equal(prev.ModTime())
}

func clonePaper(p models.LibraryPaper) models.LibraryPaper {
	p.Tags = slices.Clone(p.Tags)
	return p
}

func cloneIndex(src models.LibraryIndex) models.LibraryIndex {
	idx := models.LibraryIndex{
		Folders: slices.Clone(src.Folders),
		Papers:  slices.Clone(src.Papers),
	}
	for i := range idx.Papers {
		idx.Papers[i].Tags = slices.Clone(idx.Papers[i].Tags)
	}
	return idx
}

func buildIndexMaps(papers []models.LibraryPaper) (pos, byZotero, byCite map[string]int) {
	n := len(papers)
	pos = make(map[string]int, n)
	byZotero = make(map[string]int, n)
	byCite = make(map[string]int, n)
	for i := range papers {
		if papers[i].Tags == nil {
			papers[i].Tags = []string{}
		}
		if id := papers[i].ID; id != "" {
			if _, exists := pos[id]; !exists {
				pos[id] = i
			}
		}
		if zk := papers[i].ZoteroKey; zk != "" {
			if _, exists := byZotero[zk]; !exists {
				byZotero[zk] = i
			}
		}
		if ck := strings.ToLower(papers[i].CiteKey); ck != "" {
			if _, exists := byCite[ck]; !exists {
				byCite[ck] = i
			}
		}
	}
	return pos, byZotero, byCite
}

// ensureFreshRead runs fn under RLock if the cached index is still fresh on disk;
// otherwise upgrades to Lock, reloads, and runs fn.
func (m *Manager) ensureFreshRead(fn func() error) error {
	m.mu.RLock()
	path := m.indexPath()
	info, err := os.Stat(path)
	if err == nil && sameFileMeta(m.indexFile, info) {
		runErr := fn()
		m.mu.RUnlock()
		return runErr
	}
	if os.IsNotExist(err) && m.indexFile == nil && m.paperPositions != nil {
		runErr := fn()
		m.mu.RUnlock()
		return runErr
	}
	m.mu.RUnlock()

	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.refreshIndexLocked(); err != nil {
		return err
	}
	return fn()
}

func (m *Manager) LoadIndex() (models.LibraryIndex, error) {
	var out models.LibraryIndex
	err := m.ensureFreshRead(func() error {
		out = cloneIndex(m.index)
		return nil
	})
	return out, err
}

func (m *Manager) GetPaper(id string) (models.LibraryPaper, bool, error) {
	var out models.LibraryPaper
	var ok bool
	err := m.ensureFreshRead(func() error {
		pos, found := m.paperPositions[id]
		if found {
			out = clonePaper(m.index.Papers[pos])
			ok = true
		}
		return nil
	})
	return out, ok, err
}

func (m *Manager) FindPaper(id, zoteroKey, citeKey string) (models.LibraryPaper, bool, error) {
	var out models.LibraryPaper
	var ok bool
	ckLower := strings.ToLower(citeKey)
	err := m.ensureFreshRead(func() error {
		if id != "" {
			if pos, found := m.paperPositions[id]; found {
				out = clonePaper(m.index.Papers[pos])
				ok = true
				return nil
			}
		}
		if zoteroKey != "" {
			if pos, found := m.byZoteroKey[zoteroKey]; found {
				out = clonePaper(m.index.Papers[pos])
				ok = true
				return nil
			}
		}
		if ckLower != "" {
			if pos, found := m.byCiteKey[ckLower]; found {
				out = clonePaper(m.index.Papers[pos])
				ok = true
				return nil
			}
		}
		return nil
	})
	return out, ok, err
}

func (m *Manager) PaperBibTeX(id string) (string, error) {
	var out string
	err := m.ensureFreshRead(func() error {
		position, ok := m.paperPositions[id]
		if !ok {
			return fmt.Errorf("paper not found")
		}
		out = FormatBibTeX(m.index.Papers[position])
		return nil
	})
	return out, err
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
	return m.saveIndexUnlocked(cloneIndex(idx))
}

func (m *Manager) loadIndexUnlocked() (models.LibraryIndex, error) {
	if err := m.refreshIndexLocked(); err != nil {
		return models.LibraryIndex{}, err
	}
	return cloneIndex(m.index), nil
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
			m.indexFile = nil
			m.index = idx
			m.paperPositions = make(map[string]int)
			m.byZoteroKey = make(map[string]int)
			m.byCiteKey = make(map[string]int)
			return nil
		}
		return err
	}
	if sameFileMeta(m.indexFile, info) {
		return nil
	}

	// Fast path: try binary/JSON sidecar cache (~10-20x faster than yaml.Unmarshal).
	loadedFromCache := false
	if cacheRaw, err := os.ReadFile(m.indexCachePath()); err == nil {
		var sidecar indexCacheSidecar
		if json.Unmarshal(cacheRaw, &sidecar) == nil &&
			sidecar.SourceSize == info.Size() &&
			sidecar.SourceModNano == info.ModTime().UnixNano() {
			idx = sidecar.Index
			loadedFromCache = true
		}
	}

	if !loadedFromCache {
		raw, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		if err := yaml.Unmarshal(raw, &idx); err != nil {
			return err
		}
	}

	if idx.Folders == nil {
		idx.Folders = []models.LibraryFolder{}
	}
	if idx.Papers == nil {
		idx.Papers = []models.LibraryPaper{}
	}
	pos, byZotero, byCite := buildIndexMaps(idx.Papers)
	m.indexFile = info
	m.index = idx
	m.paperPositions = pos
	m.byZoteroKey = byZotero
	m.byCiteKey = byCite

	if !loadedFromCache && len(idx.Papers) >= 50 {
		m.writeSidecarCache(info, idx)
	}
	return nil
}

func (m *Manager) writeSidecarCache(info os.FileInfo, idx models.LibraryIndex) {
	if info == nil {
		return
	}
	sidecar := indexCacheSidecar{
		SourceSize:    info.Size(),
		SourceModNano: info.ModTime().UnixNano(),
		Index:         idx,
	}
	if data, err := json.Marshal(sidecar); err == nil {
		_ = os.WriteFile(m.indexCachePath(), data, 0o644)
	}
}

func (m *Manager) saveIndexUnlocked(idx models.LibraryIndex) error {
	if idx.Folders == nil {
		idx.Folders = []models.LibraryFolder{}
	}
	if idx.Papers == nil {
		idx.Papers = []models.LibraryPaper{}
	}
	data := marshalLibraryIndexYAML(idx)
	path := m.indexPath()
	if err := os.WriteFile(path, data, 0o644); err != nil {
		m.indexFile = nil
		return err
	}
	info, err := os.Stat(path)
	if err != nil {
		m.indexFile = nil
		return nil
	}
	pos, byZotero, byCite := buildIndexMaps(idx.Papers)
	m.indexFile = info
	m.index = idx
	m.paperPositions = pos
	m.byZoteroKey = byZotero
	m.byCiteKey = byCite
	return nil
}

func (m *Manager) SaveFolders(folders []models.LibraryFolder) ([]models.LibraryFolder, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if err := m.refreshIndexLocked(); err != nil {
		return nil, err
	}
	if folders == nil {
		folders = []models.LibraryFolder{}
	}
	idx := m.index
	// Removing a collection and moving its papers is one index update.
	removed := make(map[string]bool, len(idx.Folders))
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
	idx.Folders = slices.Clone(folders)
	if err := m.saveIndexUnlocked(idx); err != nil {
		return nil, err
	}
	return slices.Clone(idx.Folders), nil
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
	if err := m.refreshIndexLocked(); err != nil {
		return 0, err
	}
	idx := m.index
	seen := make(map[string]bool, len(m.byCiteKey)+len(parsed))
	for key := range m.byCiteKey {
		seen[key] = true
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
	combined := make([]models.LibraryPaper, 0, len(added)+len(idx.Papers))
	combined = append(combined, added...)
	combined = append(combined, idx.Papers...)
	idx.Papers = combined
	sortPapers(idx.Papers)
	if err := m.saveIndexUnlocked(idx); err != nil {
		return 0, err
	}
	return len(added), nil
}

func (m *Manager) UpsertPaper(p models.LibraryPaper) (models.LibraryPaper, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.refreshIndexLocked(); err != nil {
		return p, err
	}
	idx := m.index
	p = preparePaper(p, nowISO())
	p.Tags = slices.Clone(p.Tags)

	if pos, found := m.paperPositions[p.ID]; found {
		if p.PDFFile == "" {
			p.PDFFile = idx.Papers[pos].PDFFile
		}
		idx.Papers[pos] = p
	} else {
		papers := make([]models.LibraryPaper, len(idx.Papers)+1)
		papers[0] = p
		copy(papers[1:], idx.Papers)
		idx.Papers = papers
	}

	sortPapers(idx.Papers)

	if err := m.saveIndexUnlocked(idx); err != nil {
		return p, err
	}
	return clonePaper(p), nil
}

// BatchUpsertPapers upserts multiple papers with a single index.yaml write.
func (m *Manager) BatchUpsertPapers(papers []models.LibraryPaper) ([]models.LibraryPaper, error) {
	if len(papers) == 0 {
		return []models.LibraryPaper{}, nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.refreshIndexLocked(); err != nil {
		return nil, err
	}
	idx := m.index
	now := nowISO()
	out := make([]models.LibraryPaper, len(papers))
	var added []models.LibraryPaper
	for i, p := range papers {
		p = preparePaper(p, now)
		p.Tags = slices.Clone(p.Tags)
		if pos, found := m.paperPositions[p.ID]; found {
			if p.PDFFile == "" {
				p.PDFFile = idx.Papers[pos].PDFFile
			}
			idx.Papers[pos] = p
		} else {
			added = append(added, p)
		}
		out[i] = clonePaper(p)
	}
	if len(added) > 0 {
		combined := make([]models.LibraryPaper, 0, len(added)+len(idx.Papers))
		combined = append(combined, added...)
		combined = append(combined, idx.Papers...)
		idx.Papers = combined
	}
	sortPapers(idx.Papers)
	if err := m.saveIndexUnlocked(idx); err != nil {
		return out, err
	}
	return out, nil
}

func (m *Manager) DeletePaper(paperID string) error {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return fmt.Errorf("invalid paper id")
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	if err := m.refreshIndexLocked(); err != nil {
		return err
	}
	idx := m.index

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
	m.annotMu.Lock()
	delete(m.annotCache, paperID)
	m.annotMu.Unlock()
	return nil
}

// --- PDF Storage ---

func (m *Manager) CopyPDFFile(paperID, srcPath string) (string, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return "", fmt.Errorf("invalid paper id")
	}
	in, err := os.Open(srcPath)
	if err != nil {
		return "", fmt.Errorf("open source pdf: %w", err)
	}
	defer in.Close()

	filename := paperID + ".pdf"
	dstPath := filepath.Join(m.pdfsDir(), filename)
	out, err := os.Create(dstPath)
	if err != nil {
		return "", fmt.Errorf("create library pdf: %w", err)
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		_ = os.Remove(dstPath)
		return "", fmt.Errorf("copy pdf: %w", err)
	}
	if err := out.Close(); err != nil {
		return "", err
	}
	return filename, nil
}

func (m *Manager) WritePDFBytes(paperID string, data []byte) (string, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return "", fmt.Errorf("invalid paper id")
	}
	filename := paperID + ".pdf"
	dstPath := filepath.Join(m.pdfsDir(), filename)
	if err := os.WriteFile(dstPath, data, 0o644); err != nil {
		return "", err
	}
	return filename, nil
}

func (m *Manager) WritePDFStream(paperID string, r io.Reader) (string, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return "", fmt.Errorf("invalid paper id")
	}
	filename := paperID + ".pdf"
	dstPath := filepath.Join(m.pdfsDir(), filename)
	tmpPath := dstPath + ".tmp"
	out, err := os.Create(tmpPath)
	if err != nil {
		return "", fmt.Errorf("create library pdf: %w", err)
	}
	if _, err := io.Copy(out, r); err != nil {
		out.Close()
		_ = os.Remove(tmpPath)
		return "", fmt.Errorf("write pdf: %w", err)
	}
	if err := out.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return "", err
	}
	if err := os.Rename(tmpPath, dstPath); err != nil {
		_ = os.Remove(tmpPath)
		return "", err
	}
	return filename, nil
}

func (m *Manager) AttachPDFFromPath(paperID, srcPath string) (models.LibraryPaper, error) {
	filename, err := m.CopyPDFFile(paperID, srcPath)
	if err != nil {
		return models.LibraryPaper{}, err
	}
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
	filename, err := m.WritePDFBytes(paperID, data)
	if err != nil {
		return models.LibraryPaper{}, err
	}
	return m.setPaperPDFFile(paperID, filename)
}

func (m *Manager) AttachPDFStream(paperID string, r io.Reader) (models.LibraryPaper, error) {
	filename, err := m.WritePDFStream(paperID, r)
	if err != nil {
		return models.LibraryPaper{}, err
	}
	return m.setPaperPDFFile(paperID, filename)
}

// BatchAttachPDFs updates PDFFile for many papers with a single index.yaml write.
func (m *Manager) BatchAttachPDFs(updates map[string]string) error {
	if len(updates) == 0 {
		return nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.refreshIndexLocked(); err != nil {
		return err
	}
	idx := m.index
	now := nowISO()
	changed := false
	for paperID, filename := range updates {
		if pos, ok := m.paperPositions[paperID]; ok {
			idx.Papers[pos].PDFFile = filename
			idx.Papers[pos].UpdatedAt = now
			changed = true
		}
	}
	if !changed {
		return nil
	}
	return m.saveIndexUnlocked(idx)
}

func (m *Manager) setPaperPDFFile(paperID, filename string) (models.LibraryPaper, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if err := m.refreshIndexLocked(); err != nil {
		return models.LibraryPaper{}, err
	}
	pos, found := m.paperPositions[paperID]
	if !found {
		return models.LibraryPaper{}, fmt.Errorf("paper %s not found", paperID)
	}
	idx := m.index
	idx.Papers[pos].PDFFile = filename
	idx.Papers[pos].UpdatedAt = nowISO()
	updated := clonePaper(idx.Papers[pos])
	if err := m.saveIndexUnlocked(idx); err != nil {
		return updated, err
	}
	return updated, nil
}

func (m *Manager) PDFPath(filename string) string {
	return filepath.Join(m.pdfsDir(), filepath.Base(filename))
}

// --- Highlights & Annotations (decoupled lock + stat-validated cache) ---

func cloneHighlights(list []models.LibraryHighlight) []models.LibraryHighlight {
	out := slices.Clone(list)
	for i := range out {
		out[i].Rects = slices.Clone(out[i].Rects)
	}
	return out
}

func (m *Manager) GetHighlights(paperID string) ([]models.LibraryHighlight, error) {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return []models.LibraryHighlight{}, fmt.Errorf("invalid paper id")
	}
	path := filepath.Join(m.annotationsDir(), paperID+".yaml")
	info, err := os.Stat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.LibraryHighlight{}, nil
		}
		return []models.LibraryHighlight{}, err
	}

	m.annotMu.RLock()
	if cached, ok := m.annotCache[paperID]; ok && sameFileMeta(cached.info, info) {
		res := cloneHighlights(cached.list)
		m.annotMu.RUnlock()
		return res, nil
	}
	m.annotMu.RUnlock()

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

	m.annotMu.Lock()
	m.annotCache[paperID] = cachedHighlights{info: info, list: cloneHighlights(list)}
	m.annotMu.Unlock()
	return list, nil
}

func (m *Manager) SaveHighlights(paperID string, list []models.LibraryHighlight) error {
	if paperID == "" || strings.Contains(paperID, "..") || strings.Contains(paperID, "/") {
		return fmt.Errorf("invalid paper id")
	}
	if list == nil {
		list = []models.LibraryHighlight{}
	}
	data, err := yaml.Marshal(list)
	if err != nil {
		return err
	}
	path := filepath.Join(m.annotationsDir(), paperID+".yaml")
	m.annotMu.Lock()
	defer m.annotMu.Unlock()
	if err := os.WriteFile(path, data, 0o644); err != nil {
		delete(m.annotCache, paperID)
		return err
	}
	if info, err := os.Stat(path); err == nil {
		m.annotCache[paperID] = cachedHighlights{info: info, list: cloneHighlights(list)}
	} else {
		delete(m.annotCache, paperID)
	}
	return nil
}

// --- HTTP Asset Handlers for Fast Local PDF Streaming (/local-pdf/<filename>) ---

func (m *Manager) ServePDF(w http.ResponseWriter, r *http.Request) {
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
}

// ServePDFUpload streams raw PDF bytes directly to disk without Base64/JSON IPC overhead.
// Query params: paperId (existing paper) OR filename + folderId (create new paper).
func (m *Manager) ServePDFUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	defer r.Body.Close()

	paperID := strings.TrimSpace(r.URL.Query().Get("paperId"))
	var paper models.LibraryPaper
	var err error

	if paperID == "" {
		filename := strings.TrimSpace(r.URL.Query().Get("filename"))
		folderID := strings.TrimSpace(r.URL.Query().Get("folderId"))
		title := strings.TrimSuffix(filepath.Base(filename), filepath.Ext(filename))
		title = strings.ReplaceAll(title, "_", " ")
		title = strings.ReplaceAll(title, "-", " ")
		if strings.TrimSpace(title) == "" {
			title = "Untitled PDF"
		}
		paper, err = m.UpsertPaper(models.LibraryPaper{
			FolderID: folderID,
			Title:    title,
			ItemType: "article",
			Year:     time.Now().Format("2006"),
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		paperID = paper.ID
	}

	paper, err = m.AttachPDFStream(paperID, io.LimitReader(r.Body, 250<<20))
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(paper)
}

func (m *Manager) WrapAssetMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/local-pdf/") {
			m.ServePDF(w, r)
			return
		}
		if r.URL.Path == "/local-pdf-upload" {
			m.ServePDFUpload(w, r)
			return
		}
		if next != nil {
			next.ServeHTTP(w, r)
		}
	})
}

// --- Fast Zero-Reflection YAML Serializer for LibraryIndex ---

func marshalLibraryIndexYAML(idx models.LibraryIndex) []byte {
	// Pre-allocate roughly ~512 bytes per paper + 64 per folder.
	buf := make([]byte, 0, 64+len(idx.Folders)*64+len(idx.Papers)*512)

	if len(idx.Folders) == 0 {
		buf = append(buf, "folders: []\n"...)
	} else {
		buf = append(buf, "folders:\n"...)
		for i := range idx.Folders {
			f := &idx.Folders[i]
			buf = append(buf, "    - id: "...)
			buf = appendYAMLScalar(buf, f.ID)
			buf = append(buf, "\n      name: "...)
			buf = appendYAMLScalar(buf, f.Name)
			buf = append(buf, '\n')
			if f.ParentID != "" {
				buf = append(buf, "      parent_id: "...)
				buf = appendYAMLScalar(buf, f.ParentID)
				buf = append(buf, '\n')
			}
		}
	}

	if len(idx.Papers) == 0 {
		buf = append(buf, "papers: []\n"...)
	} else {
		buf = append(buf, "papers:\n"...)
		for i := range idx.Papers {
			p := &idx.Papers[i]
			buf = append(buf, "    - id: "...)
			buf = appendYAMLScalar(buf, p.ID)
			buf = append(buf, '\n')
			buf = appendYAMLOptField(buf, "      folder_id: ", p.FolderID)
			buf = appendYAMLField(buf, "      cite_key: ", p.CiteKey)
			buf = appendYAMLField(buf, "      item_type: ", p.ItemType)
			buf = appendYAMLField(buf, "      title: ", p.Title)
			buf = appendYAMLField(buf, "      authors: ", p.Authors)
			buf = appendYAMLField(buf, "      year: ", p.Year)
			buf = appendYAMLOptField(buf, "      venue: ", p.Venue)
			buf = appendYAMLOptField(buf, "      publisher: ", p.Publisher)
			buf = appendYAMLOptField(buf, "      volume: ", p.Volume)
			buf = appendYAMLOptField(buf, "      issue: ", p.Issue)
			buf = appendYAMLOptField(buf, "      pages: ", p.Pages)
			buf = appendYAMLOptField(buf, "      issn: ", p.ISSN)
			buf = appendYAMLOptField(buf, "      language: ", p.Language)
			buf = appendYAMLOptField(buf, "      doi: ", p.DOI)
			buf = appendYAMLOptField(buf, "      arxiv_id: ", p.ArxivID)
			buf = appendYAMLOptField(buf, "      url: ", p.URL)
			buf = appendYAMLOptField(buf, "      abstract: ", p.Abstract)
			buf = appendYAMLOptField(buf, "      summary: ", p.Summary)
			buf = appendYAMLOptField(buf, "      limitations: ", p.Limitations)
			buf = appendYAMLOptField(buf, "      bibtex: ", p.BibTeX)
			buf = appendYAMLOptField(buf, "      pdf_file: ", p.PDFFile)
			buf = appendYAMLOptField(buf, "      zotero_key: ", p.ZoteroKey)
			if len(p.Tags) > 0 {
				buf = append(buf, "      tags:\n"...)
				for _, t := range p.Tags {
					buf = append(buf, "        - "...)
					buf = appendYAMLScalar(buf, t)
					buf = append(buf, '\n')
				}
			}
			buf = appendYAMLField(buf, "      added_at: ", p.AddedAt)
			buf = appendYAMLField(buf, "      updated_at: ", p.UpdatedAt)
		}
	}
	return buf
}

func appendYAMLField(buf []byte, prefix, val string) []byte {
	buf = append(buf, prefix...)
	buf = appendYAMLScalar(buf, val)
	return append(buf, '\n')
}

func appendYAMLOptField(buf []byte, prefix, val string) []byte {
	if val == "" {
		return buf
	}
	buf = append(buf, prefix...)
	buf = appendYAMLScalar(buf, val)
	return append(buf, '\n')
}

func isSimplePlainYAML(s string) bool {
	if len(s) == 0 {
		return false
	}
	// Reject leading/trailing whitespace or YAML indicator characters.
	c0 := s[0]
	if c0 == '-' || c0 == '?' || c0 == ':' || c0 == ' ' || c0 == '\t' || c0 == '.' || (c0 >= '0' && c0 <= '9') {
		return false
	}
	if s[len(s)-1] == ' ' || s[len(s)-1] == ':' {
		return false
	}
	// Reject YAML boolean/null literals.
	switch strings.ToLower(s) {
	case "true", "false", "null", "yes", "no", "on", "off", "y", "n", "~", ".inf", "-.inf", ".nan":
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.' || c == '/' {
			continue
		}
		return false
	}
	return true
}

func appendYAMLScalar(buf []byte, s string) []byte {
	if isSimplePlainYAML(s) {
		return append(buf, s...)
	}
	buf = append(buf, '"')
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch c {
		case '\\':
			buf = append(buf, '\\', '\\')
		case '"':
			buf = append(buf, '\\', '"')
		case '\n':
			buf = append(buf, '\\', 'n')
		case '\r':
			buf = append(buf, '\\', 'r')
		case '\t':
			buf = append(buf, '\\', 't')
		default:
			if c < 0x20 || c == 0x7f {
				const hex = "0123456789abcdef"
				buf = append(buf, '\\', 'u', '0', '0', hex[c>>4], hex[c&0xf])
			} else {
				buf = append(buf, c)
			}
		}
	}
	return append(buf, '"')
}
