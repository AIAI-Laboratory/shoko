package library

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"Shoko/internal/models"
)

func TestBatchImportAndIndexRefresh(t *testing.T) {
	mgr, err := NewManager(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := mgr.SaveFolders([]models.LibraryFolder{{ID: "research"}}); err != nil {
		t.Fatal(err)
	}
	raw := `@article{First, title={One}}
@article{first, title={Duplicate}}
@article{Second, title={Two}}`
	for _, want := range []int{2, 0} {
		if n, err := mgr.ImportBibTeX(raw, "research"); err != nil || n != want {
			t.Fatalf("imported %d, want %d, err=%v", n, want, err)
		}
	}
	idx, err := mgr.LoadIndex()
	if err != nil || len(idx.Papers) != 2 || idx.Papers[0].ID == idx.Papers[1].ID {
		t.Fatalf("unexpected papers: %+v, err=%v", idx.Papers, err)
	}
	id := idx.Papers[0].ID
	if idx.Papers[0].Title != "Two" || idx.Papers[0].FolderID != "research" {
		t.Fatalf("unexpected paper: %+v", idx.Papers[0])
	}
	idx.Papers[0].Tags = []string{"original"}
	if err := mgr.SaveIndex(idx); err != nil {
		t.Fatal(err)
	}
	snapshot, err := mgr.LoadIndex()
	if err != nil {
		t.Fatal(err)
	}
	snapshot.Papers[0].Tags[0] = "unsaved"
	snapshot.Papers[0].Title = "unsaved"
	snapshot.Folders[0].ID = "unsaved"
	if _, err := mgr.SaveFolders(nil); err != nil {
		t.Fatal(err)
	}
	updated, err := mgr.LoadIndex()
	if err != nil || len(updated.Papers) != 2 || updated.Papers[0].Tags[0] != "original" ||
		updated.Papers[0].Title != "Two" || updated.Papers[0].FolderID != "" || updated.Papers[1].FolderID != "" {
		t.Fatalf("unexpected result after removing folder: %+v, err=%v", updated, err)
	}
	if bib, err := mgr.PaperBibTeX(id); err != nil || !strings.Contains(bib, "Two") {
		t.Fatalf("cached BibTeX: %q, err=%v", bib, err)
	}
	if err := os.WriteFile(mgr.indexPath(), []byte("papers: []\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := mgr.PaperBibTeX(id); err == nil {
		t.Fatal("lookup returned a stale paper after external edit")
	}
	if err := os.WriteFile(mgr.indexPath(), []byte("papers: ["), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := mgr.ImportBibTeX(raw, ""); err == nil {
		t.Fatal("import should reject a malformed index")
	}
}

func TestLibraryStorePDFAndBibTeX(t *testing.T) {
	mgr, err := NewManager(t.TempDir())
	if err != nil {
		t.Fatalf("NewManager failed: %v", err)
	}

	rawBib := `
@inproceedings{vaswani2017attention,
  title = {Attention Is All You Need},
  author = {Vaswani, Ashish and Shazeer, Noam},
  booktitle = {Advances in Neural Information Processing Systems},
  year = {2017},
  doi = {10.5555/3295222.3295349}
}
`
	parsed := ParseBibTeX(rawBib)
	if len(parsed) != 1 {
		t.Fatalf("expected 1 parsed BibTeX entry, got %d", len(parsed))
	}
	if parsed[0].CiteKey != "vaswani2017attention" || parsed[0].Authors != "Ashish Vaswani, Noam Shazeer" {
		t.Fatalf("unexpected parsed fields: %+v", parsed[0])
	}

	saved, err := mgr.UpsertPaper(parsed[0])
	if err != nil {
		t.Fatalf("UpsertPaper failed: %v", err)
	}

	// Attach PDF bytes and verify /local-pdf/ HTTP middleware serves it cleanly
	withPDF, err := mgr.AttachPDFBytes(saved.ID, []byte("%PDF-1.7 mock pdf content"))
	if err != nil || withPDF.PDFFile == "" {
		t.Fatalf("AttachPDFBytes failed: %v", err)
	}

	req := httptest.NewRequest("GET", "/local-pdf/"+withPDF.PDFFile, nil)
	rec := httptest.NewRecorder()
	mgr.WrapAssetMiddleware(nil).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "application/pdf" {
		t.Fatalf("unexpected pdf HTTP response: code=%d type=%s", rec.Code, rec.Header().Get("Content-Type"))
	}

	// Save & load highlights
	err = mgr.SaveHighlights(saved.ID, []models.LibraryHighlight{
		{
			ID:    "hl-1",
			Page:  2,
			Text:  "The Transformer relies entirely on self-attention.",
			Color: "yellow",
			Kind:  "highlight",
			Rects: []models.HighlightRect{{X: 0.1, Y: 0.2, W: 0.5, H: 0.03}},
		},
	})
	if err != nil {
		t.Fatalf("SaveHighlights failed: %v", err)
	}
	gotHL, err := mgr.GetHighlights(saved.ID)
	if err != nil || len(gotHL) != 1 || gotHL[0].Page != 2 {
		t.Fatalf("unexpected highlights: %+v, err=%v", gotHL, err)
	}

	exported := ExportBibTeX([]models.LibraryPaper{withPDF})
	if !strings.Contains(exported, "@inproceedings{vaswani2017attention,") {
		t.Fatalf("unexpected exported BibTeX:\n%s", exported)
	}
}
