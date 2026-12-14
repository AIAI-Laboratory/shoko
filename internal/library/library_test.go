package library

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"Shoko/internal/models"
)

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
