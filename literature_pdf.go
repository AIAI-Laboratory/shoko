package main

import (
	"bytes"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"Shoko/internal/models"
)

func (a *App) resolveLiteraturePDF(paper models.LibraryPaper, lit models.LiteratureItem) models.LibraryPaper {
	if paper.PDFFile != "" {
		if info, err := os.Stat(a.lib.PDFPath(paper.PDFFile)); err == nil && info.Mode().IsRegular() && info.Size() > 0 {
			return paper
		}
		paper.PDFFile = ""
	}
	source := strings.TrimSpace(lit.PDFURI)
	if source == "" {
		if link, err := url.Parse(lit.URL); err == nil && strings.EqualFold(path.Ext(link.Path), ".pdf") {
			source = lit.URL
		}
	}
	if local := localPDFSource(source); local != "" {
		if updated, err := a.lib.AttachPDFFromPath(paper.ID, local); err == nil {
			return updated
		}
	}

	link, _ := url.Parse(source)
	if link != nil && (link.Scheme == "http" || link.Scheme == "https") && link.Host != "" && link.User == nil {
		if updated, ok := a.streamLiteraturePDF(paper.ID, link); ok {
			return updated
		}
	}

	attachKey := lit.PDFAttachKey
	if attachKey == "" && link != nil && link.Scheme == "zotero" && link.Host == "open-pdf" &&
		path.Base(path.Dir(link.Path)) == "items" {
		attachKey = path.Base(link.Path)
	}
	zoteroKey := lit.ZoteroKey
	if zoteroKey == "" {
		zoteroKey = paper.ZoteroKey
	}
	if zoteroKey != "" || attachKey != "" {
		return a.tryCopyZoteroPDFToPaper(paper, zoteroKey, attachKey)
	}
	return paper
}

func localPDFSource(source string) string {
	filename := source
	if !filepath.IsAbs(filename) {
		link, err := url.Parse(source)
		if err != nil || link.Scheme != "file" || (link.Host != "" && link.Host != "localhost") {
			return ""
		}
		filename = filepath.FromSlash(link.Path)
		if runtime.GOOS == "windows" && len(link.Path) > 2 && link.Path[0] == '/' && link.Path[2] == ':' {
			filename = filepath.FromSlash(link.Path[1:])
		}
	}
	if !filepath.IsAbs(filename) || !strings.EqualFold(filepath.Ext(filename), ".pdf") {
		return ""
	}
	if info, err := os.Stat(filename); err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		return ""
	}
	return filename
}

var sharedPDFHTTPClient = &http.Client{Timeout: 12 * time.Second}

func (a *App) streamLiteraturePDF(paperID string, link *url.URL) (models.LibraryPaper, bool) {
	const maxPDF = 128 << 20
	resp, err := sharedPDFHTTPClient.Get(link.String())
	if err != nil {
		return models.LibraryPaper{}, false
	}
	defer func() {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}()
	if resp.StatusCode != http.StatusOK || resp.ContentLength > maxPDF {
		return models.LibraryPaper{}, false
	}
	var header [5]byte
	if _, err := io.ReadFull(resp.Body, header[:]); err != nil || !bytes.Equal(header[:], []byte("%PDF-")) {
		return models.LibraryPaper{}, false
	}
	reader := io.MultiReader(bytes.NewReader(header[:]), io.LimitReader(resp.Body, maxPDF-int64(len(header))))
	updated, err := a.lib.AttachPDFStream(paperID, reader)
	if err != nil {
		return models.LibraryPaper{}, false
	}
	return updated, true
}
