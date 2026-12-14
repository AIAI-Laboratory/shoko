package zotero

import (
	"archive/zip"
	"bytes"
	"testing"
)

func TestCandidateBaseURLs(t *testing.T) {
	got := candidateBaseURLs("app.koofr.net/dav/Koofr/")
	if len(got) != 2 || got[0] != "https://app.koofr.net/dav/Koofr/zotero" || got[1] != "https://app.koofr.net/dav/Koofr" {
		t.Fatalf("unexpected candidates: %v", got)
	}
	got2 := candidateBaseURLs("https://app.koofr.net/dav/Koofr/zotero/")
	if len(got2) != 1 || got2[0] != "https://app.koofr.net/dav/Koofr/zotero" {
		t.Fatalf("unexpected candidates for /zotero: %v", got2)
	}
}

func TestExtractPDFFromZip(t *testing.T) {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, err := zw.Create("sample_paper.pdf")
	if err != nil {
		t.Fatal(err)
	}
	pdfPayload := []byte("%PDF-1.7\nhello world")
	if _, err := w.Write(pdfPayload); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}

	out, ok := extractPDFFromZip(buf.Bytes())
	if !ok {
		t.Fatal("expected PDF to be extracted from zip")
	}
	if !bytes.Equal(out, pdfPayload) {
		t.Fatalf("payload mismatch: got %q", string(out))
	}
}
