package latex

import (
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"Shoko/internal/models"
	"gopkg.in/yaml.v3"
)

var auxFileExts = []string{".aux", ".log", ".out", ".toc", ".bbl", ".blg", ".fls", ".fdb_latexmk", ".synctex.gz"}

type cachedLatexMeta struct {
	info os.FileInfo
	doc  models.LatexDoc
}

type Manager struct {
	mu        sync.RWMutex
	dataDir   string
	metaCache map[string]cachedLatexMeta
}

func NewManager(dataDir string) (*Manager, error) {
	m := &Manager{
		dataDir:   dataDir,
		metaCache: make(map[string]cachedLatexMeta),
	}
	if err := os.MkdirAll(m.rootDir(), 0o755); err != nil {
		return nil, err
	}
	return m, nil
}

func (m *Manager) SetDataDir(dataDir string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.dataDir = dataDir
	m.metaCache = make(map[string]cachedLatexMeta)
	return os.MkdirAll(filepath.Join(m.dataDir, "latex"), 0o755)
}

func (m *Manager) rootDir() string {
	return filepath.Join(m.dataDir, "latex")
}

func (m *Manager) docDir(docID string) (string, error) {
	clean := filepath.Clean(docID)
	if !filepath.IsLocal(clean) || clean == "." || strings.Contains(clean, "..") || strings.Contains(clean, string(filepath.Separator)) {
		return "", fmt.Errorf("invalid latex document id")
	}
	return filepath.Join(m.rootDir(), clean), nil
}

func (m *Manager) safePath(docID, relPath string) (string, error) {
	base, err := m.docDir(docID)
	if err != nil {
		return "", err
	}
	cleanRel := filepath.Clean(strings.TrimPrefix(relPath, "/"))
	if !filepath.IsLocal(cleanRel) || cleanRel == "." || strings.HasPrefix(cleanRel, "..") {
		return "", fmt.Errorf("invalid relative file path")
	}
	full := filepath.Join(base, cleanRel)
	absBase, _ := filepath.Abs(base)
	absFull, _ := filepath.Abs(full)
	if !strings.HasPrefix(absFull, absBase+string(filepath.Separator)) && absFull != absBase {
		return "", fmt.Errorf("path escapes document workspace")
	}
	return full, nil
}

func cloneLatexDoc(d models.LatexDoc) models.LatexDoc {
	d.Tags = slices.Clone(d.Tags)
	return d
}

func sameMetaInfo(a, b os.FileInfo) bool {
	return a != nil && b != nil && os.SameFile(a, b) && a.Size() == b.Size() && a.ModTime().Equal(b.ModTime())
}

func (m *Manager) ListDocs() ([]models.LatexDoc, error) {
	m.mu.RLock()
	root := m.rootDir()
	m.mu.RUnlock()

	entries, err := os.ReadDir(root)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.LatexDoc{}, nil
		}
		return nil, err
	}
	docs := make([]models.LatexDoc, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		id := e.Name()
		metaPath := filepath.Join(root, id, ".shoko-latex.yaml")
		info, err := os.Stat(metaPath)
		if err != nil {
			continue
		}
		m.mu.RLock()
		cached, hit := m.metaCache[id]
		m.mu.RUnlock()
		if hit && sameMetaInfo(cached.info, info) {
			docs = append(docs, cloneLatexDoc(cached.doc))
			continue
		}

		data, err := os.ReadFile(metaPath)
		if err != nil {
			continue
		}
		var doc models.LatexDoc
		if err := yaml.Unmarshal(data, &doc); err != nil {
			continue
		}
		if doc.ID == "" {
			doc.ID = id
		}
		if doc.MainFile == "" {
			doc.MainFile = "main.tex"
		}
		if doc.Tags == nil {
			doc.Tags = []string{}
		}
		m.mu.Lock()
		m.metaCache[id] = cachedLatexMeta{info: info, doc: cloneLatexDoc(doc)}
		m.mu.Unlock()
		docs = append(docs, doc)
	}
	sort.Slice(docs, func(i, j int) bool {
		return docs[i].UpdatedAt > docs[j].UpdatedAt
	})
	return docs, nil
}

func (m *Manager) CreateDoc(title, template, projectSlug string, tags []string) (models.LatexDoc, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	title = strings.TrimSpace(title)
	if title == "" {
		title = "Untitled Manuscript"
	}
	if template == "" {
		template = "conference"
	}
	if tags == nil {
		tags = []string{}
	}
	now := time.Now().Format(time.RFC3339)
	id := fmt.Sprintf("tex-%d", time.Now().UnixNano()/1e6)
	dir, err := m.docDir(id)
	if err != nil {
		return models.LatexDoc{}, err
	}
	if err := os.MkdirAll(filepath.Join(dir, "figures"), 0o755); err != nil {
		return models.LatexDoc{}, err
	}

	doc := models.LatexDoc{
		ID:          id,
		ProjectSlug: strings.TrimSpace(projectSlug),
		Title:       title,
		MainFile:    "main.tex",
		Template:    template,
		Tags:        tags,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := m.writeMetaLocked(dir, doc); err != nil {
		return models.LatexDoc{}, err
	}

	mainTex, bibTex := renderTemplate(title, template)
	if err := os.WriteFile(filepath.Join(dir, "main.tex"), []byte(mainTex), 0o644); err != nil {
		return models.LatexDoc{}, err
	}
	if err := os.WriteFile(filepath.Join(dir, "references.bib"), []byte(bibTex), 0o644); err != nil {
		return models.LatexDoc{}, err
	}
	_, _ = m.createVersionLocked(id, "Initial draft", "Created from template", true, "")
	return doc, nil
}

func (m *Manager) UpdateDocMeta(docID, title, projectSlug string, tags []string) (models.LatexDoc, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	dir, err := m.docDir(docID)
	if err != nil {
		return models.LatexDoc{}, err
	}
	metaPath := filepath.Join(dir, ".shoko-latex.yaml")
	data, err := os.ReadFile(metaPath)
	if err != nil {
		return models.LatexDoc{}, err
	}
	var doc models.LatexDoc
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return models.LatexDoc{}, err
	}
	if strings.TrimSpace(title) != "" {
		doc.Title = strings.TrimSpace(title)
	}
	doc.ProjectSlug = strings.TrimSpace(projectSlug)
	if tags != nil {
		doc.Tags = tags
	} else if doc.Tags == nil {
		doc.Tags = []string{}
	}
	doc.UpdatedAt = time.Now().Format(time.RFC3339)
	return doc, m.writeMetaLocked(dir, doc)
}

func (m *Manager) DeleteDoc(docID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	dir, err := m.docDir(docID)
	if err != nil {
		return err
	}
	delete(m.metaCache, docID)
	return os.RemoveAll(dir)
}

func (m *Manager) DocDirPath(docID string) (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.docDir(docID)
}

func (m *Manager) ListFiles(docID string) ([]models.LatexFileNode, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	base, err := m.docDir(docID)
	if err != nil {
		return nil, err
	}
	nodes := make([]models.LatexFileNode, 0)
	err = filepath.WalkDir(base, func(path string, d os.DirEntry, err error) error {
		if err != nil || path == base {
			return nil
		}
		name := d.Name()
		// Hide internal metadata and TeX auxiliary files
		if strings.HasPrefix(name, ".") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		lower := strings.ToLower(name)
		if !d.IsDir() && isAuxFile(lower) {
			return nil
		}
		rel, err := filepath.Rel(base, path)
		if err != nil {
			return nil
		}
		rel = filepath.ToSlash(rel)
		var size int64
		if info, err := d.Info(); err == nil {
			size = info.Size()
		}
		nodes = append(nodes, models.LatexFileNode{
			Path:  rel,
			Name:  name,
			IsDir: d.IsDir(),
			Size:  size,
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(nodes, func(i, j int) bool {
		// Folders first (like Overleaf & VS Code), then files alphabetically
		if nodes[i].IsDir != nodes[j].IsDir {
			return nodes[i].IsDir
		}
		return strings.ToLower(nodes[i].Path) < strings.ToLower(nodes[j].Path)
	})
	return nodes, nil
}

func isAuxFile(lower string) bool {
	for _, ext := range auxFileExts {
		if strings.HasSuffix(lower, ext) {
			return true
		}
	}
	return false
}

func (m *Manager) ReadFile(docID, relPath string) (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	full, err := m.safePath(docID, relPath)
	if err != nil {
		return "", err
	}
	data, err := os.ReadFile(full)
	if err != nil {
		return "", err
	}
	return string(data), nil
}

func (m *Manager) WriteFile(docID, relPath, content string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	full, err := m.safePath(docID, relPath)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
		return err
	}
	m.touchDocLocked(docID)
	return nil
}

func (m *Manager) CreateNode(docID, relPath string, isDir bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	full, err := m.safePath(docID, relPath)
	if err != nil {
		return err
	}
	if isDir {
		return os.MkdirAll(full, 0o755)
	}
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		return err
	}
	if _, err := os.Stat(full); err == nil {
		return fmt.Errorf("file already exists: %s", relPath)
	}
	if err := os.WriteFile(full, []byte(""), 0o644); err != nil {
		return err
	}
	m.touchDocLocked(docID)
	return nil
}

func (m *Manager) DeleteNode(docID, relPath string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	full, err := m.safePath(docID, relPath)
	if err != nil {
		return err
	}
	if err := os.RemoveAll(full); err != nil {
		return err
	}
	m.touchDocLocked(docID)
	return nil
}

func (m *Manager) CopyAsset(docID, srcPath, targetSubDir string) (string, error) {
	name := filepath.Base(srcPath)
	rel := name
	if strings.TrimSpace(targetSubDir) != "" {
		rel = filepath.ToSlash(filepath.Join(targetSubDir, name))
	}
	m.mu.RLock()
	dest, err := m.safePath(docID, rel)
	m.mu.RUnlock()
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return "", err
	}
	in, err := os.Open(srcPath)
	if err != nil {
		return "", err
	}
	defer in.Close()
	out, err := os.Create(dest)
	if err != nil {
		return "", err
	}
	defer out.Close()
	if _, err := io.Copy(out, in); err != nil {
		return "", err
	}
	m.mu.Lock()
	m.touchDocLocked(docID)
	m.mu.Unlock()
	return rel, nil
}

// ServeLatex serves compiled PDFs and image assets at /local-latex/<docID>/<relPath>.
func (m *Manager) ServeLatex(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/local-latex/")
	parts := strings.SplitN(rest, "/", 2)
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		http.NotFound(w, r)
		return
	}
	m.mu.RLock()
	full, err := m.safePath(parts[0], parts[1])
	m.mu.RUnlock()
	if err != nil {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	f, err := os.Open(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	stat, err := f.Stat()
	if err != nil || stat.IsDir() {
		http.NotFound(w, r)
		return
	}
	if strings.HasSuffix(strings.ToLower(full), ".pdf") {
		w.Header().Set("Content-Type", "application/pdf")
	}
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, stat.Name(), stat.ModTime(), f)
}

// WrapAssetMiddleware serves compiled PDFs and image assets at /local-latex/<docID>/<relPath>.
func (m *Manager) WrapAssetMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/local-latex/") {
			m.ServeLatex(w, r)
			return
		}
		if next != nil {
			next.ServeHTTP(w, r)
		}
	})
}

func (m *Manager) writeMetaLocked(dir string, doc models.LatexDoc) error {
	b, err := yaml.Marshal(doc)
	if err != nil {
		return err
	}
	metaPath := filepath.Join(dir, ".shoko-latex.yaml")
	if err := os.WriteFile(metaPath, b, 0o644); err != nil {
		return err
	}
	if info, err := os.Stat(metaPath); err == nil && doc.ID != "" {
		m.metaCache[doc.ID] = cachedLatexMeta{info: info, doc: cloneLatexDoc(doc)}
	}
	return nil
}

func (m *Manager) touchDocLocked(docID string) {
	dir, err := m.docDir(docID)
	if err != nil {
		return
	}
	metaPath := filepath.Join(dir, ".shoko-latex.yaml")
	var doc models.LatexDoc
	if cached, ok := m.metaCache[docID]; ok {
		doc = cloneLatexDoc(cached.doc)
	} else {
		data, err := os.ReadFile(metaPath)
		if err != nil {
			return
		}
		if err := yaml.Unmarshal(data, &doc); err != nil {
			return
		}
		if doc.ID == "" {
			doc.ID = docID
		}
	}
	doc.UpdatedAt = time.Now().Format(time.RFC3339)
	_ = m.writeMetaLocked(dir, doc)
}

func renderTemplate(title, template string) (string, string) {
	bib := `@article{vaswani2017attention,
  title={Attention Is All You Need},
  author={Vaswani, Ashish and Shazeer, Noam and Parmar, Niki and Uszkoreit, Jakob and Jones, Llion and Gomez, Aidan N and Kaiser, Lukasz and Polosukhin, Illia},
  journal={Advances in Neural Information Processing Systems},
  year={2017}
}
`
	switch template {
	case "blank":
		return fmt.Sprintf(`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{hyperref}

\title{%s}
\author{Author Name}
\date{\today}

\begin{document}
\maketitle

\section{Introduction}
Start writing your manuscript here.

\end{document}
`, title), bib

	case "article":
		return fmt.Sprintf(`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{booktabs}
\usepackage{graphicx}
\usepackage{hyperref}

\title{\textbf{%s}}
\author{Author Name \\ \small Affiliation \\ \texttt{email@institution.edu}}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
Provide a concise summary of the research problem, proposed methodology, and key empirical findings.
\end{abstract}

\section{Introduction}
Research context and motivation \cite{vaswani2017attention}.

\section{Method}
We define the objective function as:
\begin{equation}
\mathcal{L}(\theta) = \frac{1}{N}\sum_{i=1}^{N} \ell(f_\theta(x_i), y_i) + \lambda \|\theta\|_2^2
\end{equation}

\section{Experiments}
\begin{table}[h]
\centering
\caption{Main comparison across benchmark datasets.}
\begin{tabular}{lcc}
\toprule
\textbf{Method} & \textbf{Dataset A} & \textbf{Dataset B} \\
\midrule
Baseline & 78.4 & 71.2 \\
\textbf{Ours} & \textbf{83.1} & \textbf{76.8} \\
\bottomrule
\end{tabular}
\end{table}

\section{Conclusion}
Summary of contributions and future directions.

\bibliographystyle{plain}
\bibliography{references}
\end{document}
`, title), bib

	default: // conference (two-column)
		return fmt.Sprintf(`\documentclass[10pt,twocolumn]{article}
\usepackage[margin=0.8in]{geometry}
\usepackage{amsmath,amssymb}
\usepackage{booktabs}
\usepackage{graphicx}
\usepackage{hyperref}

\title{\textbf{%s}}
\author{First Author \and Second Author \\ \small Department of Computer Science}
\date{}

\begin{document}
\maketitle

\begin{abstract}
This paper investigates a novel approach to the target research problem. Our experiments demonstrate consistent improvements over strong baselines across multiple benchmark datasets.
\end{abstract}

\section{Introduction}
Recent advances in representation learning \cite{vaswani2017attention} have significantly pushed the boundary of performance. However, key limitations remain.

\section{Related Work}
Discuss prior literature and position your contributions clearly.

\section{Methodology}
Given input $x \in \mathbb{R}^d$, our model computes:
\begin{equation}
h = \sigma(W x + b)
\end{equation}

\section{Experiments}
\begin{table}[t]
\centering
\caption{Comparison with baselines on main benchmarks.}
\begin{tabular}{lcc}
\toprule
\textbf{Model} & \textbf{F1 (\%%)} & \textbf{EM (\%%)} \\
\midrule
Baseline A & 74.2 & 62.5 \\
Baseline B & 76.8 & 65.1 \\
\textbf{Ours} & \textbf{81.4} & \textbf{70.3} \\
\bottomrule
\end{tabular}
\end{table}

\section{Conclusion}
We presented our method and verified its effectiveness experimentally.

\bibliographystyle{plain}
\bibliography{references}
\end{document}
`, title), bib
	}
}
