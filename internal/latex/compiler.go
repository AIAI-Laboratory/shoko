package latex

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"Shoko/internal/models"
)

// DetectEngine locates the best available LaTeX compiler on macOS
// (Tectonic first, then latexmk/pdflatex/xelatex).
func DetectEngine() (string, string) {
	candidates := []struct {
		name  string
		paths []string
	}{
		{"tectonic", []string{"/opt/homebrew/bin/tectonic", "/usr/local/bin/tectonic"}},
		{"latexmk", []string{"/Library/TeX/texbin/latexmk", "/opt/homebrew/bin/latexmk", "/usr/local/bin/latexmk"}},
		{"pdflatex", []string{"/Library/TeX/texbin/pdflatex", "/opt/homebrew/bin/pdflatex", "/usr/local/bin/pdflatex"}},
		{"xelatex", []string{"/Library/TeX/texbin/xelatex", "/opt/homebrew/bin/xelatex", "/usr/local/bin/xelatex"}},
	}
	for _, c := range candidates {
		if p, err := exec.LookPath(c.name); err == nil && p != "" {
			return c.name, p
		}
		for _, p := range c.paths {
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return c.name, p
			}
		}
	}
	return "", ""
}

// Compile compiles mainFile inside docID's workspace into a PDF using Tectonic (or fallback TeX engine).
func (m *Manager) Compile(docID, mainFile string) (models.LatexCompileResult, error) {
	start := time.Now()
	if strings.TrimSpace(mainFile) == "" {
		mainFile = "main.tex"
	}
	dir, err := m.DocDirPath(docID)
	if err != nil {
		return models.LatexCompileResult{OK: false, Log: err.Error()}, err
	}
	if _, err := m.safePath(docID, mainFile); err != nil {
		return models.LatexCompileResult{OK: false, Log: err.Error()}, err
	}

	engineName, engineBin := DetectEngine()
	if engineBin == "" {
		msg := "No LaTeX compiler found. Install Tectonic (`brew install tectonic`) or MacTeX."
		return models.LatexCompileResult{
			OK:         false,
			Log:        msg,
			Engine:     "none",
			DurationMs: time.Since(start).Milliseconds(),
		}, nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()

	var out bytes.Buffer
	var runErr error

	if engineName == "tectonic" {
		// Fast path: run completely offline against local Tectonic cache (< 0.6s, zero network overhead).
		fastCmd := exec.CommandContext(ctx, engineBin, "--only-cached", "--keep-logs", mainFile)
		fastCmd.Dir = dir
		fastCmd.Env = append(os.Environ(), "PATH=/opt/homebrew/bin:/usr/local/bin:/Library/TeX/texbin:/usr/bin:/bin")
		fastCmd.Stdout = &out
		fastCmd.Stderr = &out
		runErr = fastCmd.Run()

		// If offline pass failed because a new package needs downloading, fall back to online Tectonic once.
		if runErr != nil {
			outStr := out.String()
			needsDownload := strings.Contains(outStr, "not available") ||
				strings.Contains(outStr, "cannot download") ||
				strings.Contains(outStr, "only-cached") ||
				strings.Contains(outStr, "offline") ||
				strings.Contains(outStr, "not found") ||
				strings.Contains(outStr, "Unable to load")
			if needsDownload {
				out.Reset()
				onlineCmd := exec.CommandContext(ctx, engineBin, "--keep-logs", mainFile)
				onlineCmd.Dir = dir
				onlineCmd.Env = append(os.Environ(), "PATH=/opt/homebrew/bin:/usr/local/bin:/Library/TeX/texbin:/usr/bin:/bin")
				onlineCmd.Stdout = &out
				onlineCmd.Stderr = &out
				runErr = onlineCmd.Run()
			}
		}
	} else {
		var cmd *exec.Cmd
		switch engineName {
		case "latexmk":
			cmd = exec.CommandContext(ctx, engineBin, "-pdf", "-interaction=nonstopmode", "-halt-on-error", mainFile)
		default:
			cmd = exec.CommandContext(ctx, engineBin, "-interaction=nonstopmode", "-halt-on-error", mainFile)
		}
		cmd.Dir = dir
		cmd.Env = append(os.Environ(), "PATH=/opt/homebrew/bin:/usr/local/bin:/Library/TeX/texbin:/usr/bin:/bin")
		cmd.Stdout = &out
		cmd.Stderr = &out
		runErr = cmd.Run()
	}
	elapsed := time.Since(start).Milliseconds()

	pdfRel := strings.TrimSuffix(mainFile, filepath.Ext(mainFile)) + ".pdf"
	pdfFull := filepath.Join(dir, pdfRel)
	_, statErr := os.Stat(pdfFull)

	logStr := strings.TrimSpace(out.String())
	if runErr != nil {
		if logStr == "" {
			logStr = runErr.Error()
		}
		return models.LatexCompileResult{
			OK:         false,
			PDFFile:    "",
			Log:        logStr,
			Engine:     engineName,
			DurationMs: elapsed,
		}, nil
	}
	if statErr != nil {
		return models.LatexCompileResult{
			OK:         false,
			Log:        fmt.Sprintf("Compilation finished but %s was not generated.\n\n%s", pdfRel, logStr),
			Engine:     engineName,
			DurationMs: elapsed,
		}, nil
	}

	// Auto-save a history checkpoint on every successful compile (deduplicated by content hash)
	_, _ = m.CreateVersion(docID, "Compiled PDF", "", true)

	return models.LatexCompileResult{
		OK:         true,
		PDFFile:    filepath.ToSlash(pdfRel),
		Log:        logStr,
		Engine:     engineName,
		DurationMs: elapsed,
	}, nil
}
