package sync

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"Shoko/internal/models"

	"gopkg.in/yaml.v3"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// newFakeWebDAVTransport returns an in-memory RoundTripper supporting PROPFIND, MKCOL, GET, PUT, DELETE.
func newFakeWebDAVTransport() http.RoundTripper {
	var mu sync.Mutex
	files := map[string][]byte{}
	dirs := map[string]bool{"/": true, "/shoko": true}

	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		p := strings.TrimRight(r.URL.Path, "/")
		if p == "" {
			p = "/"
		}
		switch r.Method {
		case "PROPFIND":
			if dirs[p] {
				w.WriteHeader(http.StatusMultiStatus)
				return
			}
			w.WriteHeader(http.StatusNotFound)
		case "MKCOL":
			if dirs[p] {
				w.WriteHeader(http.StatusMethodNotAllowed)
				return
			}
			dirs[p] = true
			w.WriteHeader(http.StatusCreated)
		case "PUT":
			body, _ := io.ReadAll(r.Body)
			files[p] = body
			w.WriteHeader(http.StatusCreated)
		case "GET":
			if data, ok := files[p]; ok {
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write(data)
				return
			}
			w.WriteHeader(http.StatusNotFound)
		case "DELETE":
			delete(files, p)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, r)
		return rec.Result(), nil
	})
}

func TestSyncWorkspaceTwoWayAndConflictMerge(t *testing.T) {
	tr := newFakeWebDAVTransport()

	deviceA := t.TempDir()
	deviceB := t.TempDir()

	// Seed device A with library/index.yaml, annotations, a PDF, and a project
	if err := os.MkdirAll(filepath.Join(deviceA, "library", "annotations"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(deviceA, "library", "pdfs"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(deviceA, "projects", "demo"), 0o755); err != nil {
		t.Fatal(err)
	}

	idxA := models.LibraryIndex{
		Folders: []models.LibraryFolder{{ID: "f1", Name: "NLP"}},
		Papers: []models.LibraryPaper{
			{ID: "p1", Title: "Attention Is All You Need", CiteKey: "vaswani2017", AddedAt: "2026-01-01T00:00:00Z", UpdatedAt: "2026-01-01T00:00:00Z"},
		},
	}
	rawIdxA, _ := yaml.Marshal(idxA)
	_ = os.WriteFile(filepath.Join(deviceA, "library", "index.yaml"), rawIdxA, 0o644)
	_ = os.WriteFile(filepath.Join(deviceA, "library", "pdfs", "p1.pdf"), []byte("%PDF-1.7 demo"), 0o644)

	hlA := []models.LibraryHighlight{{ID: "h1", Page: 1, Text: "Scaled dot-product", Color: "yellow", Kind: "highlight", CreatedAt: "2026-01-01T01:00:00Z"}}
	rawHlA, _ := yaml.Marshal(hlA)
	_ = os.WriteFile(filepath.Join(deviceA, "library", "annotations", "p1.yaml"), rawHlA, 0o644)

	projA := models.Project{
		Slug:      "demo",
		Title:     "Demo Project",
		Status:    "active",
		UpdatedAt: "2026-01-01T01:00:00Z",
		QuickNotes: []models.QuickNote{
			{ID: "n1", Content: "Note from Desktop", CreatedAt: "2026-01-01T01:00:00Z"},
		},
	}
	rawProjA, _ := yaml.Marshal(projA)
	_ = os.WriteFile(filepath.Join(deviceA, "projects", "demo", "project.yaml"), rawProjA, 0o644)

	cfg := Config{URL: "https://dav.example.test/shoko", IncludePDFs: true, Transport: tr}

	// 1. Device A pushes initial workspace
	rep1, err := SyncWorkspace(deviceA, cfg)
	if err != nil {
		t.Fatalf("deviceA initial sync failed: %v", err)
	}
	if rep1.Uploaded != 4 {
		t.Fatalf("expected 4 uploads, got %+v", rep1)
	}

	// 2. Device B pulls entire workspace
	rep2, err := SyncWorkspace(deviceB, cfg)
	if err != nil {
		t.Fatalf("deviceB initial sync failed: %v", err)
	}
	if rep2.Downloaded != 4 {
		t.Fatalf("expected 4 downloads on deviceB, got %+v", rep2)
	}

	// 3. Both devices edit annotations & project quick notes concurrently (conflict!)
	hlA2 := append(hlA, models.LibraryHighlight{ID: "h2", Page: 2, Text: "Desktop highlight", Color: "sky", Kind: "highlight", CreatedAt: "2026-01-02T01:00:00Z"})
	rawHlA2, _ := yaml.Marshal(hlA2)
	_ = os.WriteFile(filepath.Join(deviceA, "library", "annotations", "p1.yaml"), rawHlA2, 0o644)

	hlB2 := append(hlA, models.LibraryHighlight{ID: "h3", Page: 3, Text: "Mobile highlight", Color: "emerald", Kind: "highlight", CreatedAt: "2026-01-02T02:00:00Z"})
	rawHlB2, _ := yaml.Marshal(hlB2)
	_ = os.WriteFile(filepath.Join(deviceB, "library", "annotations", "p1.yaml"), rawHlB2, 0o644)

	projB := projA
	projB.UpdatedAt = "2026-01-02T02:00:00Z"
	projB.QuickNotes = append(projB.QuickNotes, models.QuickNote{ID: "n2", Content: "Note from Mobile", CreatedAt: "2026-01-02T02:00:00Z"})
	rawProjB, _ := yaml.Marshal(projB)
	_ = os.WriteFile(filepath.Join(deviceB, "projects", "demo", "project.yaml"), rawProjB, 0o644)

	projA.UpdatedAt = "2026-01-02T01:00:00Z"
	projA.QuickNotes = append(projA.QuickNotes, models.QuickNote{ID: "n3", Content: "Second Desktop Note", CreatedAt: "2026-01-02T01:00:00Z"})
	rawProjA2, _ := yaml.Marshal(projA)
	_ = os.WriteFile(filepath.Join(deviceA, "projects", "demo", "project.yaml"), rawProjA2, 0o644)

	// Device A syncs first, then Device B syncs and merges both
	if _, err := SyncWorkspace(deviceA, cfg); err != nil {
		t.Fatalf("deviceA second sync failed: %v", err)
	}
	repMerge, err := SyncWorkspace(deviceB, cfg)
	if err != nil {
		t.Fatalf("deviceB merge sync failed: %v", err)
	}
	if repMerge.Merged != 2 {
		t.Fatalf("expected 2 merged files (annotations + project), got %+v", repMerge)
	}

	// Verify merged highlights contain h1, h2, h3
	mergedHlBytes, _ := os.ReadFile(filepath.Join(deviceB, "library", "annotations", "p1.yaml"))
	var mergedHls []models.LibraryHighlight
	_ = yaml.Unmarshal(mergedHlBytes, &mergedHls)
	if len(mergedHls) != 3 {
		t.Fatalf("expected 3 merged highlights, got %d: %+v", len(mergedHls), mergedHls)
	}

	// Verify merged project contains n1, n2, n3
	mergedProjBytes, _ := os.ReadFile(filepath.Join(deviceB, "projects", "demo", "project.yaml"))
	var mergedProj models.Project
	_ = yaml.Unmarshal(mergedProjBytes, &mergedProj)
	if len(mergedProj.QuickNotes) != 3 {
		t.Fatalf("expected 3 merged quick notes, got %d: %+v", len(mergedProj.QuickNotes), mergedProj.QuickNotes)
	}
}
