package sync

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"Shoko/internal/models"

	"gopkg.in/yaml.v3"
)

const (
	ManifestVersion = 1
	ManifestFile    = "shoko-manifest.json"
	LocalStateFile  = ".shoko-sync-state.json"
)

// Config configures a Shoko Workspace WebDAV sync target.
type Config struct {
	URL         string
	Username    string
	Password    string
	IncludePDFs bool
	Transport   http.RoundTripper
}

// FileEntry records metadata for a single synced workspace file.
type FileEntry struct {
	SHA256    string `json:"sha256"`
	Size      int64  `json:"size"`
	UpdatedAt string `json:"updatedAt"`
	Kind      string `json:"kind"` // "metadata" | "pdf"
}

// Manifest is stored remotely as shoko-manifest.json and locally as .shoko-sync-state.json.
type Manifest struct {
	Version   int                  `json:"version"`
	UpdatedAt string               `json:"updatedAt"`
	Files     map[string]FileEntry `json:"files"`
}

func newManifest() Manifest {
	return Manifest{
		Version:   ManifestVersion,
		UpdatedAt: time.Now().UTC().Format(time.RFC3339),
		Files:     map[string]FileEntry{},
	}
}

func NormalizeBaseURL(raw string) string {
	u := strings.TrimSpace(raw)
	if u == "" {
		return ""
	}
	if !strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "https://") {
		u = "https://" + u
	}
	return strings.TrimRight(u, "/")
}

// Client performs WebDAV operations against a Shoko sync root.
type Client struct {
	baseURL string
	user    string
	pass    string
	http    *http.Client
}

func NewClient(cfg Config) (*Client, error) {
	base := NormalizeBaseURL(cfg.URL)
	if base == "" {
		return nil, fmt.Errorf("WebDAV sync URL is empty")
	}
	return &Client{
		baseURL: base,
		user:    strings.TrimSpace(cfg.Username),
		pass:    cfg.Password,
		http:    &http.Client{Timeout: 60 * time.Second, Transport: cfg.Transport},
	}, nil
}

func (c *Client) targetURL(rel string) string {
	rel = strings.TrimPrefix(path.Clean("/"+rel), "/")
	if rel == "" || rel == "." {
		return c.baseURL + "/"
	}
	parts := strings.Split(rel, "/")
	for i, p := range parts {
		parts[i] = url.PathEscape(p)
	}
	return c.baseURL + "/" + strings.Join(parts, "/")
}

func (c *Client) do(method, target string, body []byte, headers map[string]string) (*http.Response, error) {
	var r io.Reader
	if body != nil {
		r = bytes.NewReader(body)
	}
	req, err := http.NewRequest(method, target, r)
	if err != nil {
		return nil, err
	}
	if c.user != "" || c.pass != "" {
		req.SetBasicAuth(c.user, c.pass)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	return c.http.Do(req)
}

// Verify checks connectivity and credentials, creating the root collection if needed (404 -> MKCOL).
func (c *Client) Verify() (string, error) {
	resp, err := c.do("PROPFIND", c.baseURL+"/", nil, map[string]string{"Depth": "0"})
	if err != nil {
		return "", fmt.Errorf("cannot reach WebDAV server: %w", err)
	}
	resp.Body.Close()

	switch resp.StatusCode {
	case http.StatusOK, http.StatusMultiStatus:
		return fmt.Sprintf("Connected to %s/", c.baseURL), nil
	case http.StatusUnauthorized, http.StatusForbidden:
		return "", fmt.Errorf("authentication failed (HTTP %d) — check username and password", resp.StatusCode)
	case http.StatusNotFound:
		// Try creating the collection
		if err := c.ensureDir(""); err != nil {
			return "", fmt.Errorf("remote folder does not exist and could not be created: %w", err)
		}
		return fmt.Sprintf("Created & connected to %s/", c.baseURL), nil
	default:
		return "", fmt.Errorf("unexpected HTTP %d from %s/", resp.StatusCode, c.baseURL)
	}
}

func (c *Client) ensureDir(relDir string) error {
	relDir = strings.Trim(strings.TrimSpace(relDir), "/")
	if relDir == "" || relDir == "." {
		resp, err := c.do("MKCOL", c.baseURL+"/", nil, nil)
		if err != nil {
			return err
		}
		resp.Body.Close()
		if resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusMethodNotAllowed || resp.StatusCode == http.StatusOK {
			return nil
		}
		return fmt.Errorf("MKCOL %s failed (HTTP %d)", c.baseURL, resp.StatusCode)
	}

	parts := strings.Split(relDir, "/")
	cur := ""
	for _, p := range parts {
		if cur == "" {
			cur = p
		} else {
			cur = cur + "/" + p
		}
		resp, err := c.do("MKCOL", c.targetURL(cur)+"/", nil, nil)
		if err != nil {
			return err
		}
		resp.Body.Close()
		// 201 Created, 405 Method Not Allowed (already exists), 301/200 OK
		if resp.StatusCode == http.StatusCreated ||
			resp.StatusCode == http.StatusMethodNotAllowed ||
			resp.StatusCode == http.StatusOK ||
			resp.StatusCode == http.StatusMovedPermanently {
			continue
		}
		return fmt.Errorf("MKCOL %s failed (HTTP %d)", cur, resp.StatusCode)
	}
	return nil
}

func (c *Client) GetFile(rel string) ([]byte, bool, error) {
	resp, err := c.do("GET", c.targetURL(rel), nil, nil)
	if err != nil {
		return nil, false, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, false, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, false, fmt.Errorf("GET %s failed (HTTP %d)", rel, resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 150<<20))
	return data, true, err
}

func (c *Client) PutFile(rel string, data []byte, contentType string) error {
	dir := path.Dir(rel)
	if dir != "." && dir != "" && dir != "/" {
		if err := c.ensureDir(dir); err != nil {
			return err
		}
	}
	headers := map[string]string{}
	if contentType != "" {
		headers["Content-Type"] = contentType
	}
	resp, err := c.do("PUT", c.targetURL(rel), data, headers)
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return nil
	}
	return fmt.Errorf("PUT %s failed (HTTP %d)", rel, resp.StatusCode)
}

func (c *Client) DeleteFile(rel string) error {
	resp, err := c.do("DELETE", c.targetURL(rel), nil, nil)
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound || (resp.StatusCode >= 200 && resp.StatusCode < 300) {
		return nil
	}
	return fmt.Errorf("DELETE %s failed (HTTP %d)", rel, resp.StatusCode)
}

// VerifyWorkspaceWebDAV verifies connectivity to a Shoko workspace WebDAV endpoint.
func VerifyWorkspaceWebDAV(cfg Config) (string, error) {
	client, err := NewClient(cfg)
	if err != nil {
		return "", err
	}
	return client.Verify()
}

// SyncWorkspace performs a 3-way two-way sync between dataDir and the remote WebDAV server.
func SyncWorkspace(dataDir string, cfg Config) (models.WorkspaceSyncReport, error) {
	report := models.WorkspaceSyncReport{}
	client, err := NewClient(cfg)
	if err != nil {
		return report, err
	}
	if _, err := client.Verify(); err != nil {
		return report, err
	}

	// 1. Load local sync base state (previous sync snapshot)
	baseManifest := loadLocalState(dataDir)

	// 2. Load remote manifest
	remoteManifest := newManifest()
	if raw, found, err := client.GetFile(ManifestFile); err != nil {
		return report, fmt.Errorf("failed to read remote manifest: %w", err)
	} else if found && len(raw) > 0 {
		if err := json.Unmarshal(raw, &remoteManifest); err != nil {
			return report, fmt.Errorf("corrupt remote manifest: %w", err)
		}
		if remoteManifest.Files == nil {
			remoteManifest.Files = map[string]FileEntry{}
		}
	}

	// 3. Scan local workspace files
	localFiles, err := scanLocalWorkspace(dataDir, cfg.IncludePDFs)
	if err != nil {
		return report, fmt.Errorf("failed to scan local workspace: %w", err)
	}

	// 4. Build union of all relative paths
	allPathsMap := map[string]struct{}{}
	for p := range localFiles {
		allPathsMap[p] = struct{}{}
	}
	for p, entry := range remoteManifest.Files {
		if !cfg.IncludePDFs && entry.Kind == "pdf" {
			continue
		}
		allPathsMap[p] = struct{}{}
	}
	for p, entry := range baseManifest.Files {
		if !cfg.IncludePDFs && entry.Kind == "pdf" {
			continue
		}
		allPathsMap[p] = struct{}{}
	}

	allPaths := make([]string, 0, len(allPathsMap))
	for p := range allPathsMap {
		allPaths = append(allPaths, p)
	}
	sort.Strings(allPaths)

	// Start next manifest from remote so untouched entries (e.g. PDFs when IncludePDFs=false) are preserved
	nextManifest := newManifest()
	for p, e := range remoteManifest.Files {
		nextManifest.Files[p] = e
	}

	// 5. Reconcile each path
	for _, rel := range allPaths {
		loc, hasLoc := localFiles[rel]
		rem, hasRem := remoteManifest.Files[rel]
		base, hasBase := baseManifest.Files[rel]

		switch {
		case hasLoc && hasRem && loc.SHA256 == rem.SHA256:
			nextManifest.Files[rel] = loc
			report.Skipped++

		case hasLoc && !hasRem:
			if hasBase && loc.SHA256 == base.SHA256 {
				// Deleted on remote, untouched locally -> delete local
				_ = os.Remove(filepath.Join(dataDir, filepath.FromSlash(rel)))
				delete(nextManifest.Files, rel)
				report.Deleted++
			} else {
				// New locally or modified locally -> upload
				if err := uploadLocalFile(client, dataDir, rel); err != nil {
					report.Warnings = append(report.Warnings, fmt.Sprintf("upload %s: %v", rel, err))
					continue
				}
				nextManifest.Files[rel] = loc
				report.Uploaded++
			}

		case !hasLoc && hasRem:
			if hasBase && rem.SHA256 == base.SHA256 {
				// Deleted locally, untouched on remote -> delete remote
				if err := client.DeleteFile(rel); err != nil {
					report.Warnings = append(report.Warnings, fmt.Sprintf("delete remote %s: %v", rel, err))
					continue
				}
				delete(nextManifest.Files, rel)
				report.Deleted++
			} else {
				// New or updated on remote -> download
				if err := downloadRemoteFile(client, dataDir, rel); err != nil {
					report.Warnings = append(report.Warnings, fmt.Sprintf("download %s: %v", rel, err))
					continue
				}
				nextManifest.Files[rel] = rem
				report.Downloaded++
			}

		case hasLoc && hasRem:
			locChanged := !hasBase || loc.SHA256 != base.SHA256
			remChanged := !hasBase || rem.SHA256 != base.SHA256

			if locChanged && !remChanged {
				if err := uploadLocalFile(client, dataDir, rel); err != nil {
					report.Warnings = append(report.Warnings, fmt.Sprintf("upload %s: %v", rel, err))
					continue
				}
				nextManifest.Files[rel] = loc
				report.Uploaded++
			} else if !locChanged && remChanged {
				if err := downloadRemoteFile(client, dataDir, rel); err != nil {
					report.Warnings = append(report.Warnings, fmt.Sprintf("download %s: %v", rel, err))
					continue
				}
				nextManifest.Files[rel] = rem
				report.Downloaded++
			} else {
				// Both sides changed -> smart merge for known YAML files, else LWW by UpdatedAt
				mergedEntry, didMerge, err := resolveConflict(client, dataDir, rel, loc, rem)
				if err != nil {
					report.Warnings = append(report.Warnings, fmt.Sprintf("conflict %s: %v", rel, err))
					continue
				}
				nextManifest.Files[rel] = mergedEntry
				if didMerge {
					report.Merged++
				} else if mergedEntry.SHA256 == loc.SHA256 {
					report.Uploaded++
				} else {
					report.Downloaded++
				}
			}
		}
	}

	now := time.Now().UTC().Format(time.RFC3339)
	nextManifest.UpdatedAt = now
	manifestBytes, err := json.MarshalIndent(nextManifest, "", "  ")
	if err != nil {
		return report, err
	}
	if err := client.PutFile(ManifestFile, manifestBytes, "application/json"); err != nil {
		return report, fmt.Errorf("failed to upload manifest: %w", err)
	}
	if err := saveLocalState(dataDir, nextManifest); err != nil {
		report.Warnings = append(report.Warnings, fmt.Sprintf("save local sync state: %v", err))
	}

	report.SyncedAt = now
	return report, nil
}

func scanLocalWorkspace(dataDir string, includePDFs bool) (map[string]FileEntry, error) {
	result := map[string]FileEntry{}
	roots := []string{"projects", "library"}

	for _, root := range roots {
		absRoot := filepath.Join(dataDir, root)
		if _, err := os.Stat(absRoot); os.IsNotExist(err) {
			continue
		}
		err := filepath.Walk(absRoot, func(p string, info os.FileInfo, err error) error {
			if err != nil {
				return nil
			}
			name := info.Name()
			if info.IsDir() {
				if strings.HasPrefix(name, ".") {
					return filepath.SkipDir
				}
				return nil
			}
			if strings.HasPrefix(name, ".") {
				return nil
			}
			relPath, err := filepath.Rel(dataDir, p)
			if err != nil {
				return nil
			}
			rel := filepath.ToSlash(relPath)
			kind, ok := classifyPath(rel)
			if !ok {
				return nil
			}
			if kind == "pdf" && !includePDFs {
				return nil
			}
			entry, err := hashFile(p, kind)
			if err != nil {
				return nil
			}
			result[rel] = entry
			return nil
		})
		if err != nil {
			return nil, err
		}
	}
	return result, nil
}

func classifyPath(rel string) (string, bool) {
	lower := strings.ToLower(rel)
	switch {
	case strings.HasPrefix(lower, "library/pdfs/") && strings.HasSuffix(lower, ".pdf"):
		return "pdf", true
	case lower == "library/index.yaml":
		return "metadata", true
	case strings.HasPrefix(lower, "library/annotations/") && strings.HasSuffix(lower, ".yaml"):
		return "metadata", true
	case strings.HasPrefix(lower, "projects/") && (strings.HasSuffix(lower, ".yaml") || strings.HasSuffix(lower, ".yml") || strings.HasSuffix(lower, ".md")):
		return "metadata", true
	default:
		return "", false
	}
}

func hashFile(absPath, kind string) (FileEntry, error) {
	data, err := os.ReadFile(absPath)
	if err != nil {
		return FileEntry{}, err
	}
	info, err := os.Stat(absPath)
	if err != nil {
		return FileEntry{}, err
	}
	sum := sha256.Sum256(data)
	return FileEntry{
		SHA256:    hex.EncodeToString(sum[:]),
		Size:      int64(len(data)),
		UpdatedAt: info.ModTime().UTC().Format(time.RFC3339),
		Kind:      kind,
	}, nil
}

func hashBytes(data []byte, kind string) FileEntry {
	sum := sha256.Sum256(data)
	return FileEntry{
		SHA256:    hex.EncodeToString(sum[:]),
		Size:      int64(len(data)),
		UpdatedAt: time.Now().UTC().Format(time.RFC3339),
		Kind:      kind,
	}
}

func contentTypeFor(rel string) string {
	lower := strings.ToLower(rel)
	switch {
	case strings.HasSuffix(lower, ".pdf"):
		return "application/pdf"
	case strings.HasSuffix(lower, ".json"):
		return "application/json"
	case strings.HasSuffix(lower, ".yaml"), strings.HasSuffix(lower, ".yml"):
		return "text/yaml; charset=utf-8"
	case strings.HasSuffix(lower, ".md"):
		return "text/markdown; charset=utf-8"
	default:
		return "application/octet-stream"
	}
}

func uploadLocalFile(client *Client, dataDir, rel string) error {
	data, err := os.ReadFile(filepath.Join(dataDir, filepath.FromSlash(rel)))
	if err != nil {
		return err
	}
	return client.PutFile(rel, data, contentTypeFor(rel))
}

func downloadRemoteFile(client *Client, dataDir, rel string) error {
	data, found, err := client.GetFile(rel)
	if err != nil {
		return err
	}
	if !found {
		return fmt.Errorf("remote file missing: %s", rel)
	}
	abs := filepath.Join(dataDir, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
		return err
	}
	return os.WriteFile(abs, data, 0o644)
}

func resolveConflict(client *Client, dataDir, rel string, loc, rem FileEntry) (FileEntry, bool, error) {
	abs := filepath.Join(dataDir, filepath.FromSlash(rel))
	localBytes, err := os.ReadFile(abs)
	if err != nil {
		return FileEntry{}, false, err
	}
	remoteBytes, found, err := client.GetFile(rel)
	if err != nil {
		return FileEntry{}, false, err
	}
	if !found {
		if err := client.PutFile(rel, localBytes, contentTypeFor(rel)); err != nil {
			return FileEntry{}, false, err
		}
		return loc, false, nil
	}

	var merged []byte
	var didMerge bool

	switch {
	case rel == "library/index.yaml":
		if m, ok := mergeLibraryIndex(localBytes, remoteBytes); ok {
			merged, didMerge = m, true
		}
	case strings.HasPrefix(rel, "library/annotations/") && strings.HasSuffix(rel, ".yaml"):
		if m, ok := mergeHighlights(localBytes, remoteBytes); ok {
			merged, didMerge = m, true
		}
	case strings.HasPrefix(rel, "projects/") && strings.HasSuffix(rel, "/project.yaml"):
		if m, ok := mergeProjectYAML(localBytes, remoteBytes); ok {
			merged, didMerge = m, true
		}
	}

	if didMerge {
		if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
			return FileEntry{}, false, err
		}
		if err := os.WriteFile(abs, merged, 0o644); err != nil {
			return FileEntry{}, false, err
		}
		if err := client.PutFile(rel, merged, contentTypeFor(rel)); err != nil {
			return FileEntry{}, false, err
		}
		return hashBytes(merged, loc.Kind), true, nil
	}

	// Fallback: Last-Writer-Wins using UpdatedAt
	if loc.UpdatedAt >= rem.UpdatedAt {
		if err := client.PutFile(rel, localBytes, contentTypeFor(rel)); err != nil {
			return FileEntry{}, false, err
		}
		return loc, false, nil
	}
	if err := os.MkdirAll(filepath.Dir(abs), 0o755); err != nil {
		return FileEntry{}, false, err
	}
	if err := os.WriteFile(abs, remoteBytes, 0o644); err != nil {
		return FileEntry{}, false, err
	}
	return rem, false, nil
}

func mergeLibraryIndex(localBytes, remoteBytes []byte) ([]byte, bool) {
	var loc, rem models.LibraryIndex
	if err := yaml.Unmarshal(localBytes, &loc); err != nil {
		return nil, false
	}
	if err := yaml.Unmarshal(remoteBytes, &rem); err != nil {
		return nil, false
	}

	folderMap := map[string]models.LibraryFolder{}
	for _, f := range rem.Folders {
		folderMap[f.ID] = f
	}
	for _, f := range loc.Folders {
		folderMap[f.ID] = f
	}
	folders := make([]models.LibraryFolder, 0, len(folderMap))
	for _, f := range folderMap {
		folders = append(folders, f)
	}
	sort.Slice(folders, func(i, j int) bool { return folders[i].ID < folders[j].ID })

	paperMap := map[string]models.LibraryPaper{}
	for _, p := range rem.Papers {
		paperMap[p.ID] = p
	}
	for _, p := range loc.Papers {
		if existing, ok := paperMap[p.ID]; ok {
			if p.UpdatedAt >= existing.UpdatedAt {
				paperMap[p.ID] = p
			}
		} else {
			paperMap[p.ID] = p
		}
	}
	papers := make([]models.LibraryPaper, 0, len(paperMap))
	for _, p := range paperMap {
		papers = append(papers, p)
	}
	sort.Slice(papers, func(i, j int) bool { return papers[i].AddedAt > papers[j].AddedAt })

	out, err := yaml.Marshal(models.LibraryIndex{Folders: folders, Papers: papers})
	if err != nil {
		return nil, false
	}
	return out, true
}

func mergeHighlights(localBytes, remoteBytes []byte) ([]byte, bool) {
	var loc, rem []models.LibraryHighlight
	if err := yaml.Unmarshal(localBytes, &loc); err != nil {
		return nil, false
	}
	if err := yaml.Unmarshal(remoteBytes, &rem); err != nil {
		return nil, false
	}
	m := map[string]models.LibraryHighlight{}
	for _, h := range rem {
		m[h.ID] = h
	}
	for _, h := range loc {
		m[h.ID] = h
	}
	merged := make([]models.LibraryHighlight, 0, len(m))
	for _, h := range m {
		merged = append(merged, h)
	}
	sort.Slice(merged, func(i, j int) bool {
		if merged[i].Page != merged[j].Page {
			return merged[i].Page < merged[j].Page
		}
		return merged[i].CreatedAt < merged[j].CreatedAt
	})
	out, err := yaml.Marshal(merged)
	if err != nil {
		return nil, false
	}
	return out, true
}

func mergeProjectYAML(localBytes, remoteBytes []byte) ([]byte, bool) {
	var loc, rem models.Project
	if err := yaml.Unmarshal(localBytes, &loc); err != nil {
		return nil, false
	}
	if err := yaml.Unmarshal(remoteBytes, &rem); err != nil {
		return nil, false
	}
	base := rem
	other := loc
	if loc.UpdatedAt >= rem.UpdatedAt {
		base = loc
		other = rem
	}

	// Merge QuickNotes by ID
	noteMap := map[string]models.QuickNote{}
	for _, n := range other.QuickNotes {
		noteMap[n.ID] = n
	}
	for _, n := range base.QuickNotes {
		noteMap[n.ID] = n
	}
	notes := make([]models.QuickNote, 0, len(noteMap))
	for _, n := range noteMap {
		notes = append(notes, n)
	}
	sort.Slice(notes, func(i, j int) bool { return notes[i].CreatedAt > notes[j].CreatedAt })
	base.QuickNotes = notes

	// Merge Deadlines by ID
	dlMap := map[string]models.DeadlineItem{}
	for _, d := range other.Deadlines {
		dlMap[d.ID] = d
	}
	for _, d := range base.Deadlines {
		dlMap[d.ID] = d
	}
	dls := make([]models.DeadlineItem, 0, len(dlMap))
	for _, d := range dlMap {
		dls = append(dls, d)
	}
	sort.Slice(dls, func(i, j int) bool { return dls[i].Date < dls[j].Date })
	base.Deadlines = dls

	base.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	out, err := yaml.Marshal(base)
	if err != nil {
		return nil, false
	}
	return out, true
}

func loadLocalState(dataDir string) Manifest {
	raw, err := os.ReadFile(filepath.Join(dataDir, LocalStateFile))
	if err != nil {
		return newManifest()
	}
	var m Manifest
	if err := json.Unmarshal(raw, &m); err != nil || m.Files == nil {
		return newManifest()
	}
	return m
}

func saveLocalState(dataDir string, m Manifest) error {
	raw, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dataDir, LocalStateFile), raw, 0o644)
}
