package main

import (
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"Shoko/internal/models"
	"Shoko/internal/storage"
)

func TestReadLiteraturePDFUsesLinkedPaperAndLocalSource(t *testing.T) {
	root := t.TempDir()
	store, err := storage.NewStore(root)
	if err != nil {
		t.Fatal(err)
	}
	app := NewApp()
	app.store = store
	app.ensureStore()
	pdf := filepath.Join(root, "Research PDF.pdf")
	data := []byte("%PDF-1.7\n test fixture")
	if err := os.WriteFile(pdf, data, 0o600); err != nil {
		t.Fatal(err)
	}
	linkPath := filepath.ToSlash(pdf)
	if runtime.GOOS == "windows" {
		linkPath = "/" + linkPath
	}
	fileURL := (&url.URL{Scheme: "file", Path: linkPath}).String()

	linked := models.LibraryPaper{ID: "linked", CiteKey: "same", PDFFile: "missing.pdf"}
	other := models.LibraryPaper{ID: "other", CiteKey: "same"}
	if err := app.lib.SaveIndex(models.LibraryIndex{Papers: []models.LibraryPaper{other, linked}}); err != nil {
		t.Fatal(err)
	}
	result, err := app.EnsureLibraryPaper(models.LiteratureItem{
		LibraryPaperID: linked.ID, CiteKey: linked.CiteKey, PDFURI: fileURL,
	})
	if err != nil || result.ID != linked.ID || result.PDFFile == "" || result.PDFFile == linked.PDFFile {
		t.Fatalf("unexpected reader document: %+v, %v", result, err)
	}
	attached, err := os.ReadFile(app.lib.PDFPath(result.PDFFile))
	if err != nil || string(attached) != string(data) {
		t.Fatalf("unexpected attached PDF bytes: %q, %v", attached, err)
	}
}
