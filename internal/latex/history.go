package latex

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"Shoko/internal/models"
	"gopkg.in/yaml.v3"
)

const historyDirName = ".shoko-history"

func isVersionedTextFile(lower string) bool {
	exts := []string{".tex", ".bib", ".cls", ".sty", ".txt", ".md"}
	for _, ext := range exts {
		if strings.HasSuffix(lower, ext) {
			return true
		}
	}
	return false
}

func (m *Manager) historyPaths(docID string) (histDir, metaPath, snapsDir string, err error) {
	base, err := m.docDir(docID)
	if err != nil {
		return "", "", "", err
	}
	histDir = filepath.Join(base, historyDirName)
	metaPath = filepath.Join(histDir, "versions.yaml")
	snapsDir = filepath.Join(histDir, "snapshots")
	return histDir, metaPath, snapsDir, nil
}

func (m *Manager) loadVersionsLocked(docID string) ([]models.LatexVersion, error) {
	_, metaPath, _, err := m.historyPaths(docID)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(metaPath)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.LatexVersion{}, nil
		}
		return nil, err
	}
	var list []models.LatexVersion
	if err := yaml.Unmarshal(data, &list); err != nil {
		return []models.LatexVersion{}, nil
	}
	if list == nil {
		list = []models.LatexVersion{}
	}
	return list, nil
}

func (m *Manager) saveVersionsLocked(docID string, list []models.LatexVersion) error {
	histDir, metaPath, _, err := m.historyPaths(docID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(histDir, 0o755); err != nil {
		return err
	}
	b, err := yaml.Marshal(list)
	if err != nil {
		return err
	}
	return os.WriteFile(metaPath, b, 0o644)
}

func (m *Manager) ListVersions(docID string) ([]models.LatexVersion, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.loadVersionsLocked(docID)
}

func (m *Manager) CreateVersion(docID, label, note string, auto bool) (models.LatexVersion, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.createVersionLocked(docID, label, note, auto, "")
}

func (m *Manager) createVersionLocked(docID, label, note string, auto bool, keepVersionID string) (models.LatexVersion, error) {
	base, err := m.docDir(docID)
	if err != nil {
		return models.LatexVersion{}, err
	}
	_, _, snapsDir, err := m.historyPaths(docID)
	if err != nil {
		return models.LatexVersion{}, err
	}

	// Collect all versionable text files in deterministic order
	type fileEntry struct {
		rel  string
		data []byte
	}
	var entries []fileEntry
	err = filepath.WalkDir(base, func(path string, d os.DirEntry, err error) error {
		if err != nil || path == base {
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			return nil
		}
		if !isVersionedTextFile(strings.ToLower(d.Name())) {
			return nil
		}
		rel, err := filepath.Rel(base, path)
		if err != nil {
			return nil
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		entries = append(entries, fileEntry{rel: filepath.ToSlash(rel), data: b})
		return nil
	})
	if err != nil {
		return models.LatexVersion{}, err
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].rel < entries[j].rel })

	h := sha256.New()
	fileNames := make([]string, 0, len(entries))
	for _, e := range entries {
		h.Write([]byte(e.rel))
		h.Write([]byte{0})
		h.Write(e.data)
		h.Write([]byte{0})
		fileNames = append(fileNames, e.rel)
	}
	digest := hex.EncodeToString(h.Sum(nil))[:16]

	existing, err := m.loadVersionsLocked(docID)
	if err != nil {
		return models.LatexVersion{}, err
	}
	// Skip duplicate auto-snapshots when content hasn't changed
	if auto && len(existing) > 0 && existing[0].Hash == digest {
		return existing[0], nil
	}

	if err := os.MkdirAll(snapsDir, 0o755); err != nil {
		return models.LatexVersion{}, err
	}
	snapRoot, err := os.MkdirTemp(snapsDir, "ver-")
	if err != nil {
		return models.LatexVersion{}, err
	}
	saved := false
	defer func() {
		if !saved {
			_ = os.RemoveAll(snapRoot)
		}
	}()
	for _, e := range entries {
		dest := filepath.Join(snapRoot, filepath.FromSlash(e.rel))
		if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
			return models.LatexVersion{}, err
		}
		if err := os.WriteFile(dest, e.data, 0o644); err != nil {
			return models.LatexVersion{}, err
		}
	}

	cleanLabel := strings.TrimSpace(label)
	if cleanLabel == "" {
		if auto {
			cleanLabel = "Auto-saved checkpoint"
		} else {
			cleanLabel = fmt.Sprintf("Version %d", len(existing)+1)
		}
	}

	ver := models.LatexVersion{
		ID:        filepath.Base(snapRoot),
		Label:     cleanLabel,
		Note:      strings.TrimSpace(note),
		Auto:      auto,
		Hash:      digest,
		Files:     fileNames,
		CreatedAt: time.Now().Format(time.RFC3339),
	}

	next := append([]models.LatexVersion{ver}, existing...)
	var expired []string
	// Retain up to 60 snapshots (always keep named manual versions)
	if len(next) > 60 {
		trimmed := make([]models.LatexVersion, 0, 60)
		for _, v := range next {
			if len(trimmed) < 60 || !v.Auto || v.ID == keepVersionID {
				trimmed = append(trimmed, v)
			} else {
				expired = append(expired, v.ID)
			}
		}
		next = trimmed
	}

	if err := m.saveVersionsLocked(docID, next); err != nil {
		return models.LatexVersion{}, err
	}
	saved = true
	for _, id := range expired {
		if validVersionID(id) {
			_ = os.RemoveAll(filepath.Join(snapsDir, id))
		}
	}
	return ver, nil
}

func validVersionID(id string) bool {
	return id != "." && filepath.IsLocal(id) && !strings.Contains(id, "..") &&
		!strings.ContainsAny(id, `/\:`) && id == strings.TrimRight(id, ". ")
}

func (m *Manager) PreviewVersionFile(docID, versionID, relPath string) (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	if !validVersionID(versionID) {
		return "", fmt.Errorf("invalid version id")
	}
	cleanRel := filepath.Clean(strings.TrimPrefix(relPath, "/"))
	if !filepath.IsLocal(cleanRel) || cleanRel == "." || strings.HasPrefix(cleanRel, "..") {
		return "", fmt.Errorf("invalid relative path")
	}
	_, _, snapsDir, err := m.historyPaths(docID)
	if err != nil {
		return "", err
	}
	full := filepath.Join(snapsDir, versionID, cleanRel)
	data, err := os.ReadFile(full)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

// RestoreVersion safely backs up the current state first, then restores all files from versionID.
func (m *Manager) RestoreVersion(docID, versionID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if !validVersionID(versionID) {
		return fmt.Errorf("invalid version id")
	}
	base, err := m.docDir(docID)
	if err != nil {
		return err
	}
	_, _, snapsDir, err := m.historyPaths(docID)
	if err != nil {
		return err
	}
	snapRoot := filepath.Join(snapsDir, versionID)
	if st, err := os.Stat(snapRoot); err != nil || !st.IsDir() {
		return fmt.Errorf("version snapshot not found")
	}

	// Safety backup before restoring
	if _, err := m.createVersionLocked(docID, "Backup before restore", "Automatic safety snapshot", true, versionID); err != nil {
		return fmt.Errorf("create safety snapshot: %w", err)
	}

	// Restore every file from the snapshot back into the workspace
	err = filepath.WalkDir(snapRoot, func(path string, d os.DirEntry, err error) error {
		if err != nil || path == snapRoot || d.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(snapRoot, path)
		if err != nil {
			return nil
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		dest := filepath.Join(base, rel)
		if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
			return err
		}
		return os.WriteFile(dest, data, 0o644)
	})
	if err != nil {
		return err
	}
	m.touchDocLocked(docID)
	return nil
}

func (m *Manager) DeleteVersion(docID, versionID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	if !validVersionID(versionID) {
		return fmt.Errorf("invalid version id")
	}
	_, _, snapsDir, err := m.historyPaths(docID)
	if err != nil {
		return err
	}
	existing, err := m.loadVersionsLocked(docID)
	if err != nil {
		return err
	}
	next := make([]models.LatexVersion, 0, len(existing))
	for _, v := range existing {
		if v.ID != versionID {
			next = append(next, v)
		}
	}
	_ = os.RemoveAll(filepath.Join(snapsDir, versionID))
	return m.saveVersionsLocked(docID, next)
}
