package zotero

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// WebDAVConfig holds connection details for a Zotero-compatible WebDAV server
// (e.g. Koofr, Nextcloud, InfiniCLOUD).
type WebDAVConfig struct {
	URL      string
	Username string
	Password string
}

func (c WebDAVConfig) Enabled() bool {
	return strings.TrimSpace(c.URL) != ""
}

func normalizeWebDAVBase(raw string) string {
	u := strings.TrimSpace(raw)
	if u == "" {
		return ""
	}
	if !strings.HasPrefix(u, "http://") && !strings.HasPrefix(u, "https://") {
		u = "https://" + u
	}
	return strings.TrimRight(u, "/")
}

func candidateBaseURLs(raw string) []string {
	base := normalizeWebDAVBase(raw)
	if base == "" {
		return nil
	}
	if strings.HasSuffix(strings.ToLower(base), "/zotero") {
		return []string{base}
	}
	// Zotero always stores files under a /zotero/ subdirectory on WebDAV servers.
	// Try /zotero first, then the exact base URL as fallback.
	return []string{base + "/zotero", base}
}

var sharedWebDAVClient = func() *http.Client {
	transport := http.DefaultTransport
	if dt, ok := transport.(*http.Transport); ok {
		t := dt.Clone()
		t.MaxIdleConns = 32
		t.MaxIdleConnsPerHost = 16
		transport = t
	}
	return &http.Client{Timeout: 45 * time.Second, Transport: transport}
}()

// VerifyWebDAV checks that the WebDAV server is reachable and accepts the credentials.
func VerifyWebDAV(cfg WebDAVConfig) (string, error) {
	bases := candidateBaseURLs(cfg.URL)
	if len(bases) == 0 {
		return "", fmt.Errorf("WebDAV URL is empty")
	}
	client := &http.Client{Timeout: 12 * time.Second, Transport: sharedWebDAVClient.Transport}

	var lastErr error
	for _, base := range bases {
		req, err := http.NewRequest("PROPFIND", base+"/", nil)
		if err != nil {
			lastErr = err
			continue
		}
		req.Header.Set("Depth", "0")
		if cfg.Username != "" || cfg.Password != "" {
			req.SetBasicAuth(cfg.Username, cfg.Password)
		}
		resp, err := client.Do(req)
		if err != nil {
			lastErr = err
			continue
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		resp.Body.Close()

		// 200 OK or 207 Multi-Status indicates a valid WebDAV collection
		if resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusMultiStatus {
			return fmt.Sprintf("Connected to %s/", base), nil
		}
		if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
			return "", fmt.Errorf("authentication failed (HTTP %d) — check username and password", resp.StatusCode)
		}
		lastErr = fmt.Errorf("HTTP %d from %s/", resp.StatusCode, base)
	}
	if lastErr != nil {
		return "", lastErr
	}
	return "", fmt.Errorf("could not reach WebDAV server")
}

// FetchPDFFromWebDAV downloads <attachKey>.zip from Zotero's WebDAV directory
// and extracts the PDF file inside it.
func FetchPDFFromWebDAV(cfg WebDAVConfig, attachKey string) ([]byte, error) {
	if !cfg.Enabled() || strings.TrimSpace(attachKey) == "" {
		return nil, fmt.Errorf("webdav not configured or empty attachment key")
	}
	client := sharedWebDAVClient
	bases := candidateBaseURLs(cfg.URL)

	var lastErr error
	for _, base := range bases {
		zipURL := fmt.Sprintf("%s/%s.zip", base, attachKey)
		body, status, err := webdavGet(client, zipURL, cfg.Username, cfg.Password)
		if err == nil && status >= 200 && status < 300 && len(body) > 0 {
			if pdfBytes, ok := extractPDFFromZip(body); ok {
				return pdfBytes, nil
			}
			// Some servers or tools might store raw PDF bytes directly
			if bytes.HasPrefix(body, []byte("%PDF")) {
				return body, nil
			}
			lastErr = fmt.Errorf("no PDF found inside %s.zip", attachKey)
			continue
		}
		if err != nil {
			lastErr = err
		} else {
			lastErr = fmt.Errorf("HTTP %d fetching %s", status, zipURL)
		}
	}
	if lastErr != nil {
		return nil, lastErr
	}
	return nil, fmt.Errorf("PDF %s not found on WebDAV", attachKey)
}

func webdavGet(client *http.Client, targetURL, user, pass string) ([]byte, int, error) {
	req, err := http.NewRequest("GET", targetURL, nil)
	if err != nil {
		return nil, 0, err
	}
	if user != "" || pass != "" {
		req.SetBasicAuth(user, pass)
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer func() {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, resp.StatusCode, nil
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 120<<20)) // 120MB safety cap
	return data, resp.StatusCode, err
}

func extractPDFFromZip(zipBytes []byte) ([]byte, bool) {
	zr, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil {
		return nil, false
	}
	for _, f := range zr.File {
		if f.FileInfo().IsDir() {
			continue
		}
		if strings.HasSuffix(strings.ToLower(f.Name), ".pdf") {
			rc, err := f.Open()
			if err != nil {
				continue
			}
			data, err := io.ReadAll(io.LimitReader(rc, 120<<20))
			rc.Close()
			if err == nil && len(data) > 0 {
				return data, true
			}
		}
	}
	return nil, false
}
