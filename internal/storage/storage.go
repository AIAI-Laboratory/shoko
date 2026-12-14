package storage

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"Shoko/internal/models"

	"gopkg.in/yaml.v3"
)

var slugNonAlphaRegex = regexp.MustCompile(`[^a-z0-9]+`)

type cachedEntry[T any] struct {
	info os.FileInfo
	val  T
}

type Store struct {
	mu         sync.RWMutex
	configPath string
	config     models.AppConfig

	projectCache map[string]cachedEntry[models.Project]
	rqsCache     map[string]cachedEntry[[]models.ResearchQuestion]
	litCache     map[string]cachedEntry[[]models.LiteratureItem]
	baseCache    map[string]cachedEntry[[]models.Baseline]
	draftCache   map[string]cachedEntry[[]models.Draft]
	expCache     map[string]cachedEntry[models.Experiment]
}

func sameFileInfo(prev, cur os.FileInfo) bool {
	return prev != nil && cur != nil && os.SameFile(prev, cur) &&
		cur.Size() == prev.Size() && cur.ModTime().Equal(prev.ModTime())
}

func DefaultDataDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return "./ShokoData"
	}
	shokoDir := filepath.Join(home, "Shoko")
	if _, err := os.Stat(shokoDir); err == nil {
		return shokoDir
	}
	// Preserve existing legacy data directory if present so no user projects are lost.
	legacyDir := filepath.Join(home, "ResearchHub")
	if _, err := os.Stat(legacyDir); err == nil {
		return legacyDir
	}
	return shokoDir
}

func DefaultZoteroAPIURL() string {
	return "http://localhost:23119/api"
}

func DefaultZoteroDBPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, "Zotero", "zotero.sqlite")
}

func NewStore(dataDir string) (*Store, error) {
	if dataDir == "" {
		dataDir = DefaultDataDir()
	}
	if err := os.MkdirAll(filepath.Join(dataDir, "projects"), 0o755); err != nil {
		return nil, fmt.Errorf("create data dir: %w", err)
	}

	s := &Store{
		configPath: filepath.Join(dataDir, "config.yaml"),
		config: models.AppConfig{
			DataDir:      dataDir,
			ZoteroAPIURL: DefaultZoteroAPIURL(),
			ZoteroDBPath: DefaultZoteroDBPath(),
			Categories:   []models.Category{},
		},
		projectCache: make(map[string]cachedEntry[models.Project]),
		rqsCache:     make(map[string]cachedEntry[[]models.ResearchQuestion]),
		litCache:     make(map[string]cachedEntry[[]models.LiteratureItem]),
		baseCache:    make(map[string]cachedEntry[[]models.Baseline]),
		draftCache:   make(map[string]cachedEntry[[]models.Draft]),
		expCache:     make(map[string]cachedEntry[models.Experiment]),
	}

	if data, err := os.ReadFile(s.configPath); err == nil {
		var cfg models.AppConfig
		if err := yaml.Unmarshal(data, &cfg); err == nil {
			if cfg.DataDir != "" {
				s.config.DataDir = cfg.DataDir
			}
			if cfg.ZoteroAPIURL != "" {
				s.config.ZoteroAPIURL = cfg.ZoteroAPIURL
			}
			if cfg.ZoteroDBPath != "" {
				s.config.ZoteroDBPath = cfg.ZoteroDBPath
			}
			if cfg.WebDAVURL != "" {
				s.config.WebDAVURL = cfg.WebDAVURL
			}
			if cfg.WebDAVUsername != "" {
				s.config.WebDAVUsername = cfg.WebDAVUsername
			}
			if cfg.WebDAVPassword != "" {
				s.config.WebDAVPassword = cfg.WebDAVPassword
			}
			if cfg.Categories != nil {
				s.config.Categories = cfg.Categories
			}
		}
	} else {
		_ = s.SaveConfig(s.config)
	}

	if err := os.MkdirAll(filepath.Join(s.config.DataDir, "projects"), 0o755); err != nil {
		return nil, fmt.Errorf("create projects dir: %w", err)
	}

	return s, nil
}

func (s *Store) GetConfig() models.AppConfig {
	return s.config
}

func (s *Store) SaveConfig(cfg models.AppConfig) error {
	if cfg.DataDir == "" {
		cfg.DataDir = DefaultDataDir()
	}
	if cfg.Categories == nil {
		cfg.Categories = []models.Category{}
	}
	if err := os.MkdirAll(filepath.Join(cfg.DataDir, "projects"), 0o755); err != nil {
		return err
	}
	s.mu.Lock()
	dataDirChanged := s.config.DataDir != cfg.DataDir
	s.config = cfg
	if dataDirChanged {
		s.projectCache = make(map[string]cachedEntry[models.Project])
		s.rqsCache = make(map[string]cachedEntry[[]models.ResearchQuestion])
		s.litCache = make(map[string]cachedEntry[[]models.LiteratureItem])
		s.baseCache = make(map[string]cachedEntry[[]models.Baseline])
		s.draftCache = make(map[string]cachedEntry[[]models.Draft])
		s.expCache = make(map[string]cachedEntry[models.Experiment])
	}
	s.mu.Unlock()
	return writeYAML(s.configPath, cfg)
}

func (s *Store) projectsDir() string {
	return filepath.Join(s.config.DataDir, "projects")
}

func (s *Store) projectDir(slug string) string {
	return filepath.Join(s.projectsDir(), slug)
}

func Slugify(title string) string {
	s := strings.ToLower(strings.TrimSpace(title))
	s = slugNonAlphaRegex.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if s == "" {
		s = fmt.Sprintf("project-%d", time.Now().Unix())
	}
	if !filepath.IsLocal(s) {
		s = "project-" + s
	}
	return s
}

func ValidProjectSlug(slug string) bool {
	return slug != "." && filepath.IsLocal(slug) && !strings.Contains(slug, "..") &&
		!strings.ContainsAny(slug, `/\:`) && slug == strings.TrimRight(slug, ". ")
}

func nowISO() string {
	return time.Now().Format(time.RFC3339)
}

func writeYAML(path string, v any) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	data, err := yaml.Marshal(v)
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

func readYAML(path string, out any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return yaml.Unmarshal(data, out)
}

// --- Projects ---

func cloneProject(p models.Project) models.Project {
	p.Datasets = slices.Clone(p.Datasets)
	p.Metrics = slices.Clone(p.Metrics)
	p.QuickNotes = slices.Clone(p.QuickNotes)
	p.Deadlines = slices.Clone(p.Deadlines)
	return p
}

func cloneExperiment(e models.Experiment) models.Experiment {
	e.RQIDs = slices.Clone(e.RQIDs)
	if e.Hyperparams != nil {
		hp := make(map[string]string, len(e.Hyperparams))
		for k, v := range e.Hyperparams {
			hp[k] = v
		}
		e.Hyperparams = hp
	}
	if e.Metrics != nil {
		m := make(map[string]float64, len(e.Metrics))
		for k, v := range e.Metrics {
			m[k] = v
		}
		e.Metrics = m
	}
	return e
}

func (s *Store) loadProject(slug string) (models.Project, error) {
	pPath := filepath.Join(s.projectDir(slug), "project.yaml")
	info, err := os.Stat(pPath)
	if err != nil {
		return models.Project{}, err
	}
	s.mu.RLock()
	if c, ok := s.projectCache[slug]; ok && sameFileInfo(c.info, info) {
		p := cloneProject(c.val)
		s.mu.RUnlock()
		return p, nil
	}
	s.mu.RUnlock()

	var p models.Project
	if err := readYAML(pPath, &p); err != nil {
		return p, err
	}
	if p.Slug == "" {
		p.Slug = slug
	}
	if p.Datasets == nil {
		p.Datasets = []models.Dataset{}
	}
	if p.Metrics == nil {
		p.Metrics = []models.MetricDef{}
	}
	if p.QuickNotes == nil {
		p.QuickNotes = []models.QuickNote{}
	}
	if p.Deadlines == nil {
		p.Deadlines = []models.DeadlineItem{}
	}
	s.mu.Lock()
	s.projectCache[slug] = cachedEntry[models.Project]{info: info, val: cloneProject(p)}
	s.mu.Unlock()
	return p, nil
}

func (s *Store) ListProjects() ([]models.Project, error) {
	entries, err := os.ReadDir(s.projectsDir())
	if err != nil {
		if os.IsNotExist(err) {
			return []models.Project{}, nil
		}
		return nil, err
	}

	projects := make([]models.Project, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		p, err := s.loadProject(entry.Name())
		if err != nil {
			continue
		}
		projects = append(projects, p)
	}

	sort.Slice(projects, func(i, j int) bool {
		return projects[i].UpdatedAt > projects[j].UpdatedAt
	})
	return projects, nil
}

func (s *Store) CreateProject(p models.Project) (models.Project, error) {
	if strings.TrimSpace(p.Title) == "" {
		return p, fmt.Errorf("project title is required")
	}
	if p.Slug == "" {
		p.Slug = Slugify(p.Title)
	}
	if !ValidProjectSlug(p.Slug) {
		return p, fmt.Errorf("invalid project slug")
	}
	// Ensure unique slug
	base := p.Slug
	idx := 2
	for {
		_, err := os.Stat(s.projectDir(p.Slug))
		if os.IsNotExist(err) {
			break
		}
		if err != nil {
			return p, err
		}
		p.Slug = fmt.Sprintf("%s-%d", base, idx)
		idx++
	}

	now := nowISO()
	p.CreatedAt = now
	p.UpdatedAt = now
	if p.Status == "" {
		p.Status = "active"
	}
	if p.Datasets == nil {
		p.Datasets = []models.Dataset{}
	}
	if p.Metrics == nil {
		p.Metrics = []models.MetricDef{}
	}

	dir := s.projectDir(p.Slug)
	if err := os.MkdirAll(filepath.Join(dir, "experiments"), 0o755); err != nil {
		return p, err
	}
	if err := writeYAML(filepath.Join(dir, "project.yaml"), p); err != nil {
		return p, err
	}
	_ = writeYAML(filepath.Join(dir, "rqs.yaml"), []models.ResearchQuestion{})
	_ = writeYAML(filepath.Join(dir, "literature.yaml"), []models.LiteratureItem{})
	_ = writeYAML(filepath.Join(dir, "baselines.yaml"), []models.Baseline{})
	_ = writeYAML(filepath.Join(dir, "drafts.yaml"), []models.Draft{})
	return p, nil
}

func (s *Store) SaveProject(p models.Project) (models.Project, error) {
	if !ValidProjectSlug(p.Slug) {
		return p, fmt.Errorf("invalid project slug")
	}
	p.UpdatedAt = nowISO()
	if p.Datasets == nil {
		p.Datasets = []models.Dataset{}
	}
	if p.Metrics == nil {
		p.Metrics = []models.MetricDef{}
	}
	pPath := filepath.Join(s.projectDir(p.Slug), "project.yaml")
	if err := writeYAML(pPath, p); err != nil {
		return p, err
	}
	if info, err := os.Stat(pPath); err == nil {
		s.mu.Lock()
		s.projectCache[p.Slug] = cachedEntry[models.Project]{info: info, val: cloneProject(p)}
		s.mu.Unlock()
	}
	return p, nil
}

func (s *Store) DeleteProject(slug string) error {
	if !ValidProjectSlug(slug) {
		return fmt.Errorf("invalid project slug")
	}
	err := os.RemoveAll(s.projectDir(slug))
	s.mu.Lock()
	delete(s.projectCache, slug)
	delete(s.rqsCache, slug)
	delete(s.litCache, slug)
	delete(s.baseCache, slug)
	delete(s.draftCache, slug)
	prefix := slug + "/"
	for k := range s.expCache {
		if strings.HasPrefix(k, prefix) {
			delete(s.expCache, k)
		}
	}
	s.mu.Unlock()
	return err
}

func (s *Store) touchProject(slug string) {
	p, err := s.loadProject(slug)
	if err != nil {
		return
	}
	p.UpdatedAt = nowISO()
	pPath := filepath.Join(s.projectDir(slug), "project.yaml")
	if err := writeYAML(pPath, p); err == nil {
		if info, err := os.Stat(pPath); err == nil {
			s.mu.Lock()
			s.projectCache[slug] = cachedEntry[models.Project]{info: info, val: cloneProject(p)}
			s.mu.Unlock()
		}
	}
}

func (s *Store) loadRQs(slug string) []models.ResearchQuestion {
	path := filepath.Join(s.projectDir(slug), "rqs.yaml")
	info, err := os.Stat(path)
	if err != nil {
		return []models.ResearchQuestion{}
	}
	s.mu.RLock()
	if c, ok := s.rqsCache[slug]; ok && sameFileInfo(c.info, info) {
		out := slices.Clone(c.val)
		s.mu.RUnlock()
		return out
	}
	s.mu.RUnlock()

	var rqs []models.ResearchQuestion
	_ = readYAML(path, &rqs)
	if rqs == nil {
		rqs = []models.ResearchQuestion{}
	}
	s.mu.Lock()
	s.rqsCache[slug] = cachedEntry[[]models.ResearchQuestion]{info: info, val: slices.Clone(rqs)}
	s.mu.Unlock()
	return rqs
}

func (s *Store) LoadLiterature(slug string) ([]models.LiteratureItem, error) {
	path := filepath.Join(s.projectDir(slug), "literature.yaml")
	info, err := os.Stat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.LiteratureItem{}, nil
		}
		return nil, err
	}
	s.mu.RLock()
	if c, ok := s.litCache[slug]; ok && sameFileInfo(c.info, info) {
		out := slices.Clone(c.val)
		s.mu.RUnlock()
		return out, nil
	}
	s.mu.RUnlock()

	var lit []models.LiteratureItem
	if err := readYAML(path, &lit); err != nil {
		return []models.LiteratureItem{}, err
	}
	if lit == nil {
		lit = []models.LiteratureItem{}
	}
	s.mu.Lock()
	s.litCache[slug] = cachedEntry[[]models.LiteratureItem]{info: info, val: slices.Clone(lit)}
	s.mu.Unlock()
	return lit, nil
}

func (s *Store) loadBaselines(slug string) []models.Baseline {
	path := filepath.Join(s.projectDir(slug), "baselines.yaml")
	info, err := os.Stat(path)
	if err != nil {
		return []models.Baseline{}
	}
	s.mu.RLock()
	if c, ok := s.baseCache[slug]; ok && sameFileInfo(c.info, info) {
		out := slices.Clone(c.val)
		s.mu.RUnlock()
		return out
	}
	s.mu.RUnlock()

	var baselines []models.Baseline
	_ = readYAML(path, &baselines)
	if baselines == nil {
		baselines = []models.Baseline{}
	}
	s.mu.Lock()
	s.baseCache[slug] = cachedEntry[[]models.Baseline]{info: info, val: slices.Clone(baselines)}
	s.mu.Unlock()
	return baselines
}

func (s *Store) loadDrafts(slug string) []models.Draft {
	path := filepath.Join(s.projectDir(slug), "drafts.yaml")
	info, err := os.Stat(path)
	if err != nil {
		return []models.Draft{}
	}
	s.mu.RLock()
	if c, ok := s.draftCache[slug]; ok && sameFileInfo(c.info, info) {
		out := slices.Clone(c.val)
		s.mu.RUnlock()
		return out
	}
	s.mu.RUnlock()

	var drafts []models.Draft
	_ = readYAML(path, &drafts)
	if drafts == nil {
		drafts = []models.Draft{}
	}
	s.mu.Lock()
	s.draftCache[slug] = cachedEntry[[]models.Draft]{info: info, val: slices.Clone(drafts)}
	s.mu.Unlock()
	return drafts
}

// LoadMatrixData loads only the fields needed to compute or export the comparison matrix.
func (s *Store) LoadMatrixData(slug string) (models.Project, []models.Baseline, []models.Experiment, error) {
	proj, err := s.loadProject(slug)
	if err != nil {
		return proj, nil, nil, fmt.Errorf("read project: %w", err)
	}
	baselines := s.loadBaselines(slug)
	exps, err := s.ListExperiments(slug)
	if err != nil {
		return proj, baselines, nil, err
	}
	return proj, baselines, exps, nil
}

func (s *Store) LoadProjectBundle(slug string) (models.ProjectBundle, error) {
	var bundle models.ProjectBundle
	proj, err := s.loadProject(slug)
	if err != nil {
		return bundle, fmt.Errorf("read project: %w", err)
	}
	bundle.Project = proj
	bundle.RQs = s.loadRQs(slug)
	lit, _ := s.LoadLiterature(slug)
	if lit == nil {
		lit = []models.LiteratureItem{}
	}
	bundle.Literature = lit
	bundle.Baselines = s.loadBaselines(slug)
	bundle.Drafts = s.loadDrafts(slug)

	exps, err := s.ListExperiments(slug)
	if err != nil {
		return bundle, err
	}
	if exps == nil {
		exps = []models.Experiment{}
	}
	bundle.Experiments = exps

	return bundle, nil
}

// --- RQs, Literature, Baselines, Drafts ---

func (s *Store) SaveRQs(slug string, rqs []models.ResearchQuestion) error {
	if rqs == nil {
		rqs = []models.ResearchQuestion{}
	}
	path := filepath.Join(s.projectDir(slug), "rqs.yaml")
	if err := writeYAML(path, rqs); err != nil {
		return err
	}
	if info, err := os.Stat(path); err == nil {
		s.mu.Lock()
		s.rqsCache[slug] = cachedEntry[[]models.ResearchQuestion]{info: info, val: slices.Clone(rqs)}
		s.mu.Unlock()
	}
	s.touchProject(slug)
	return nil
}

func (s *Store) SaveLiterature(slug string, items []models.LiteratureItem) error {
	if items == nil {
		items = []models.LiteratureItem{}
	}
	path := filepath.Join(s.projectDir(slug), "literature.yaml")
	if err := writeYAML(path, items); err != nil {
		return err
	}
	if info, err := os.Stat(path); err == nil {
		s.mu.Lock()
		s.litCache[slug] = cachedEntry[[]models.LiteratureItem]{info: info, val: slices.Clone(items)}
		s.mu.Unlock()
	}
	s.touchProject(slug)
	return nil
}

func (s *Store) SaveBaselines(slug string, baselines []models.Baseline) error {
	if baselines == nil {
		baselines = []models.Baseline{}
	}
	path := filepath.Join(s.projectDir(slug), "baselines.yaml")
	if err := writeYAML(path, baselines); err != nil {
		return err
	}
	if info, err := os.Stat(path); err == nil {
		s.mu.Lock()
		s.baseCache[slug] = cachedEntry[[]models.Baseline]{info: info, val: slices.Clone(baselines)}
		s.mu.Unlock()
	}
	s.touchProject(slug)
	return nil
}

func (s *Store) SaveDrafts(slug string, drafts []models.Draft) error {
	if drafts == nil {
		drafts = []models.Draft{}
	}
	path := filepath.Join(s.projectDir(slug), "drafts.yaml")
	if err := writeYAML(path, drafts); err != nil {
		return err
	}
	if info, err := os.Stat(path); err == nil {
		s.mu.Lock()
		s.draftCache[slug] = cachedEntry[[]models.Draft]{info: info, val: slices.Clone(drafts)}
		s.mu.Unlock()
	}
	s.touchProject(slug)
	return nil
}

// --- Experiments (Markdown with YAML frontmatter) ---

func (s *Store) loadExperimentCached(slug, expDir, name string) (models.Experiment, error) {
	fullPath := filepath.Join(expDir, name)
	info, err := os.Stat(fullPath)
	if err != nil {
		return models.Experiment{}, err
	}
	cacheKey := slug + "/" + name
	s.mu.RLock()
	if c, ok := s.expCache[cacheKey]; ok && sameFileInfo(c.info, info) {
		out := cloneExperiment(c.val)
		s.mu.RUnlock()
		return out, nil
	}
	s.mu.RUnlock()

	exp, err := readExperimentMarkdown(fullPath)
	if err != nil {
		return exp, err
	}
	if exp.ID == "" {
		exp.ID = strings.TrimSuffix(name, ".md")
	}
	s.mu.Lock()
	s.expCache[cacheKey] = cachedEntry[models.Experiment]{info: info, val: cloneExperiment(exp)}
	s.mu.Unlock()
	return exp, nil
}

func (s *Store) ListExperiments(slug string) ([]models.Experiment, error) {
	expDir := filepath.Join(s.projectDir(slug), "experiments")
	entries, err := os.ReadDir(expDir)
	if err != nil {
		if os.IsNotExist(err) {
			return []models.Experiment{}, nil
		}
		return nil, err
	}

	exps := make([]models.Experiment, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".md") {
			continue
		}
		exp, err := s.loadExperimentCached(slug, expDir, entry.Name())
		if err != nil {
			continue
		}
		exps = append(exps, exp)
	}

	sort.Slice(exps, func(i, j int) bool {
		return exps[i].UpdatedAt > exps[j].UpdatedAt
	})
	return exps, nil
}

func (s *Store) SaveExperiment(slug string, exp models.Experiment) (models.Experiment, error) {
	expDir := filepath.Join(s.projectDir(slug), "experiments")
	if err := os.MkdirAll(expDir, 0o755); err != nil {
		return exp, err
	}
	now := nowISO()
	if exp.ID == "" {
		// Find next exp-NNN via directory listing without reading/parsing any markdown files.
		entries, _ := os.ReadDir(expDir)
		existing := make(map[string]struct{}, len(entries))
		mdCount := 0
		for _, e := range entries {
			if !e.IsDir() && strings.HasSuffix(e.Name(), ".md") {
				existing[e.Name()] = struct{}{}
				mdCount++
				if numStr, ok := strings.CutPrefix(strings.TrimSuffix(e.Name(), ".md"), "exp-"); ok {
					if n, err := strconv.Atoi(numStr); err == nil && n > mdCount {
						mdCount = n
					}
				}
			}
		}
		for i := mdCount + 1; ; i++ {
			candidate := fmt.Sprintf("exp-%03d", i)
			if _, taken := existing[candidate+".md"]; !taken {
				exp.ID = candidate
				break
			}
		}
	}
	if exp.CreatedAt == "" {
		exp.CreatedAt = now
	}
	exp.UpdatedAt = now
	if exp.Status == "" {
		exp.Status = "planned"
	}
	if exp.RQIDs == nil {
		exp.RQIDs = []string{}
	}
	if exp.Hyperparams == nil {
		exp.Hyperparams = map[string]string{}
	}
	if exp.Metrics == nil {
		exp.Metrics = map[string]float64{}
	}

	expPath := filepath.Join(expDir, exp.ID+".md")
	if err := writeExperimentMarkdown(expPath, exp); err != nil {
		return exp, err
	}
	if info, err := os.Stat(expPath); err == nil {
		s.mu.Lock()
		s.expCache[slug+"/"+exp.ID+".md"] = cachedEntry[models.Experiment]{info: info, val: cloneExperiment(exp)}
		s.mu.Unlock()
	}
	s.touchProject(slug)
	return exp, nil
}

func (s *Store) DeleteExperiment(slug, expID string) error {
	if expID == "" || strings.Contains(expID, "..") || strings.Contains(expID, "/") {
		return fmt.Errorf("invalid experiment id")
	}
	if err := os.Remove(filepath.Join(s.projectDir(slug), "experiments", expID+".md")); err != nil && !os.IsNotExist(err) {
		return err
	}
	s.mu.Lock()
	delete(s.expCache, slug+"/"+expID+".md")
	s.mu.Unlock()
	s.touchProject(slug)
	return nil
}

func writeExperimentMarkdown(path string, exp models.Experiment) error {
	frontmatter, err := yaml.Marshal(exp)
	if err != nil {
		return err
	}
	var buf bytes.Buffer
	buf.WriteString("---\n")
	buf.Write(frontmatter)
	buf.WriteString("---\n")
	if strings.TrimSpace(exp.Notes) != "" {
		buf.WriteString("\n")
		buf.WriteString(strings.TrimSpace(exp.Notes))
		buf.WriteString("\n")
	}
	return os.WriteFile(path, buf.Bytes(), 0o644)
}

var (
	frontmatterPrefix = []byte("---\n")
	frontmatterSep    = []byte("\n---\n")
	frontmatterEnd    = []byte("\n---")
)

func readExperimentMarkdown(path string) (models.Experiment, error) {
	var exp models.Experiment
	raw, err := os.ReadFile(path)
	if err != nil {
		return exp, err
	}
	if bytes.HasPrefix(raw, frontmatterPrefix) {
		rest := raw[4:]
		idx := bytes.Index(rest, frontmatterSep)
		if idx == -1 && bytes.HasSuffix(rest, frontmatterEnd) {
			idx = len(rest) - 4
		}
		if idx != -1 {
			fm := rest[:idx]
			if err := yaml.Unmarshal(fm, &exp); err != nil {
				return exp, err
			}
			if idx+5 <= len(rest) {
				exp.Notes = string(bytes.TrimSpace(rest[idx+5:]))
			}
		}
	}
	if exp.RQIDs == nil {
		exp.RQIDs = []string{}
	}
	if exp.Hyperparams == nil {
		exp.Hyperparams = map[string]string{}
	}
	if exp.Metrics == nil {
		exp.Metrics = map[string]float64{}
	}
	return exp, nil
}

// SeedSampleProject creates a realistic starter research project in English.
func (s *Store) SeedSampleProject() (models.Project, error) {
	now := nowISO()
	p := models.Project{
		Slug:      "adaptive-rag-compression",
		Title:     "Adaptive Context Compression for Long-Horizon RAG",
		Objective: "Reduce input context tokens by 60% for Retrieval-Augmented Generation over long documents while preserving or improving multi-hop F1 accuracy and cutting end-to-end inference latency.",
		Venue:     "ACL 2027",
		Deadline:  "2027-02-15",
		Status:    "active",
		Links: models.ProjectLinks{
			ZoteroCollection: "Adaptive-RAG",
			RepoURL:          "https://github.com/example/adaptive-rag",
		},
		Datasets: []models.Dataset{
			{ID: "hotpotqa", Name: "HotpotQA", Domain: "Multi-hop QA", SplitInfo: "7,405 dev (distractor)", URL: "https://hotpotqa.github.io/", CiteKey: "yang2018hotpotqa", Description: "2-hop Wikipedia QA with 10 candidate paragraphs per question."},
			{ID: "musique", Name: "MuSiQue", Domain: "Compositional QA", SplitInfo: "2,417 dev (2-4 hops)", URL: "https://github.com/StonyBrookNLP/musique", CiteKey: "trivedi2022musique", Description: "Harder multi-hop benchmark designed to prevent single-hop shortcuts."},
			{ID: "narrativeqa", Name: "NarrativeQA", Domain: "Long-Doc QA", SplitInfo: "3,461 test (books/scripts)", URL: "https://github.com/google-deepmind/narrativeqa", CiteKey: "kocisky2018narrativeqa", Description: "Full-length stories averaging >60k tokens."},
		},
		Metrics: []models.MetricDef{
			{ID: "f1", Name: "F1", HigherIsBetter: true, Unit: "%"},
			{ID: "latency", Name: "Latency", HigherIsBetter: false, Unit: "ms"},
		},
		QuickNotes: []models.QuickNote{
			{
				ID:        "idea-1",
				Content:   "Add a soft retention bonus for sentences containing bridge entities in the sentence gate to further lift F1 on 4-hop MuSiQue.",
				RQID:      "RQ1",
				Color:     "yellow",
				Pinned:    true,
				CreatedAt: now,
			},
			{
				ID:        "idea-2",
				Content:   "Log peak GPU memory (VRAM) alongside end-to-end latency for the efficiency table in Appendix B.",
				RQID:      "RQ2",
				Color:     "sky",
				Pinned:    false,
				CreatedAt: now,
			},
		},
		Deadlines: []models.DeadlineItem{
			{ID: "dl-1", Date: "2026-12-18", Title: "Ablation Freeze (RQ2)", Color: "blue", Note: "Finalize MiniLM-L6 vs DeBERTa-small latency ablations"},
			{ID: "dl-2", Date: "2026-12-24", Title: "Internal Draft Review", Color: "emerald", Note: "Send compiled LaTeX PDF to advisor for feedback"},
			{ID: "dl-3", Date: "2026-12-29", Title: "Abstract Submission", Color: "amber", Note: "ACL ARR Abstract due (AoE)"},
			{ID: "dl-4", Date: "2027-01-10", Title: "Full Paper Submission", Color: "red", Note: "8 pages main + unlimited references"},
		},
	}

	created, err := s.CreateProject(p)
	if err != nil {
		return created, err
	}

	_ = s.SaveRQs(created.Slug, []models.ResearchQuestion{
		{
			ID:          "RQ1",
			Title:       "Does query-adaptive context compression outperform fixed-ratio pruning on multi-hop QA?",
			Description: "Compare dynamic budget allocation against LLMLingua-2 and LongLLMLingua across 3 multi-hop and long-document benchmarks.",
			Status:      "answered",
			Conclusion:  "Adaptive compression gains +1.8 F1 on HotpotQA and +2.3 F1 on MuSiQue at the same 40% token budget.",
		},
		{
			ID:          "RQ2",
			Title:       "How does sentence-level gating impact end-to-end inference latency?",
			Description: "Measure total latency (compression + LLM prefill) to verify wall-clock speedups over full-context baselines.",
			Status:      "investigating",
			Conclusion:  "Completing lightweight encoder ablation (MiniLM-L6 vs DeBERTa-small).",
		},
	})

	_ = s.SaveLiterature(created.Slug, []models.LiteratureItem{
		{
			ID:            "lit-1",
			CiteKey:       "pan2024llmlingua2",
			Title:         "LLMLingua-2: Data Distillation for Efficient and Faithful Task-Agnostic Prompt Compression",
			Authors:       "Zhuoshi Pan, Qianhui Wu, Huiqiang Jiang, et al.",
			Year:          "2024",
			Venue:         "ACL 2024 Findings",
			Role:          "baseline",
			RQIDs:         []string{"RQ1", "RQ2"},
			Summary:       "Distills token-level prompt compression into a bidirectional encoder classifier, running 3-6x faster than perplexity-based LLMLingua.",
			Limitations:   "Fixed compression ratio often prunes critical bridge entities required for multi-hop reasoning.",
			EvidenceQuote: "Fixed compression ratio degrades multi-hop reasoning when bridge entities are pruned.",
			Notes: []models.PaperNote{
				{
					ID:        "note-sample-1",
					Kind:      "gap",
					Content:   "Token-level pruning drops bridge entities needed for 3-hop and 4-hop reasoning.",
					Page:      "6",
					RQIDs:     []string{"RQ1"},
					CreatedAt: now,
				},
				{
					ID:        "note-sample-2",
					Kind:      "idea",
					Content:   "Encoder-based scoring is 4x faster than perplexity-based LLM scoring.",
					Page:      "4",
					RQIDs:     []string{"RQ2"},
					CreatedAt: now,
				},
			},
			Tags:    []string{"prompt-compression", "token-pruning"},
			AddedAt: now,
		},
		{
			ID:            "lit-2",
			CiteKey:       "jiang2024longllmlingua",
			Title:         "LongLLMLingua: Accelerating and Enhancing LLMs in Long Context Scenarios via Prompt Compression",
			Authors:       "Huiqiang Jiang, Qianhui Wu, Xufang Luo, et al.",
			Year:          "2024",
			Venue:         "ACL 2024",
			Role:          "gap",
			RQIDs:         []string{"RQ1"},
			Summary:       "Introduces question-aware compression for long-context RAG, but relies on small-LLM perplexity scoring which incurs high latency.",
			Limitations:   "Perplexity scoring with a small LLM adds 180-250ms overhead on 8k-token contexts.",
			EvidenceQuote: "Perplexity-based scoring adds 180-250ms overhead on 8k-token contexts.",
			Notes: []models.PaperNote{
				{
					ID:        "note-sample-3",
					Kind:      "evidence",
					Content:   "Question-aware compression improves RAG F1 by +1.2 over task-agnostic pruning, but adds ~200ms latency.",
					Page:      "5",
					RQIDs:     []string{"RQ1", "RQ2"},
					CreatedAt: now,
				},
			},
			Tags:    []string{"long-context", "rag"},
			AddedAt: now,
		},
	})

	_ = s.SaveBaselines(created.Slug, []models.Baseline{
		{
			ID:    "base-full",
			Name:  "Full Context (No Compression)",
			Year:  "2024",
			Notes: "Upper-bound token budget (100% context)",
			Results: []models.BaselineResult{
				{DatasetID: "hotpotqa", MetricID: "f1", Value: 64.2, Source: "reproduced"},
				{DatasetID: "hotpotqa", MetricID: "latency", Value: 410, Source: "reproduced"},
				{DatasetID: "musique", MetricID: "f1", Value: 41.5, Source: "reproduced"},
				{DatasetID: "musique", MetricID: "latency", Value: 465, Source: "reproduced"},
				{DatasetID: "narrativeqa", MetricID: "f1", Value: 36.8, Source: "reproduced"},
				{DatasetID: "narrativeqa", MetricID: "latency", Value: 520, Source: "reproduced"},
			},
		},
		{
			ID:      "base-llmlingua2",
			Name:    "LLMLingua-2",
			PaperID: "lit-1",
			CiteKey: "pan2024llmlingua2",
			Year:    "2024",
			Results: []models.BaselineResult{
				{DatasetID: "hotpotqa", MetricID: "f1", Value: 61.9, Source: "reported"},
				{DatasetID: "hotpotqa", MetricID: "latency", Value: 215, Source: "reproduced"},
				{DatasetID: "musique", MetricID: "f1", Value: 38.4, Source: "reported"},
				{DatasetID: "musique", MetricID: "latency", Value: 230, Source: "reproduced"},
				{DatasetID: "narrativeqa", MetricID: "f1", Value: 34.9, Source: "reported"},
				{DatasetID: "narrativeqa", MetricID: "latency", Value: 260, Source: "reproduced"},
			},
		},
		{
			ID:      "base-longllmlingua",
			Name:    "LongLLMLingua",
			PaperID: "lit-2",
			CiteKey: "jiang2024longllmlingua",
			Year:    "2024",
			Results: []models.BaselineResult{
				{DatasetID: "hotpotqa", MetricID: "f1", Value: 63.1, Source: "reported"},
				{DatasetID: "hotpotqa", MetricID: "latency", Value: 340, Source: "reproduced"},
				{DatasetID: "musique", MetricID: "f1", Value: 40.2, Source: "reported"},
				{DatasetID: "musique", MetricID: "latency", Value: 375, Source: "reproduced"},
				{DatasetID: "narrativeqa", MetricID: "f1", Value: 35.6, Source: "reported"},
				{DatasetID: "narrativeqa", MetricID: "latency", Value: 410, Source: "reproduced"},
			},
		},
	})

	_, _ = s.SaveExperiment(created.Slug, models.Experiment{
		ID:         "exp-001",
		Name:       "AdaptiveGate-v2 on HotpotQA",
		Status:     "done",
		RQIDs:      []string{"RQ1", "RQ2"},
		DatasetID:  "hotpotqa",
		MethodName: "AdaptiveGate (Ours)",
		IsOurs:     true,
		Starred:    true,
		Hyperparams: map[string]string{
			"encoder":      "MiniLM-L6",
			"target_ratio": "0.40",
			"lr":           "2e-5",
			"seed":         "42",
		},
		Metrics: map[string]float64{
			"f1":      64.9,
			"latency": 195,
		},
		Takeaway: "Outperforms Full Context (+0.7 F1) by pruning distractor noise while cutting end-to-end latency by 52%.",
		Notes:    "### Observations\n- 96% of bridge entities are retained via sentence-level gating.\n- Requires zero fine-tuning of the backbone LLM.",
	})

	_, _ = s.SaveExperiment(created.Slug, models.Experiment{
		ID:         "exp-002",
		Name:       "AdaptiveGate-v2 on MuSiQue",
		Status:     "done",
		RQIDs:      []string{"RQ1"},
		DatasetID:  "musique",
		MethodName: "AdaptiveGate (Ours)",
		IsOurs:     true,
		Starred:    true,
		Hyperparams: map[string]string{
			"encoder":      "MiniLM-L6",
			"target_ratio": "0.40",
			"lr":           "2e-5",
			"seed":         "42",
		},
		Metrics: map[string]float64{
			"f1":      42.5,
			"latency": 212,
		},
		Takeaway: "Largest gains appear on 3-hop and 4-hop compositional queries compared to fixed-ratio pruning.",
		Notes:    "Run 2 additional random seeds (43, 44) to report standard deviation in the Appendix.",
	})

	_, _ = s.SaveExperiment(created.Slug, models.Experiment{
		ID:         "exp-003",
		Name:       "AdaptiveGate-v2 on NarrativeQA",
		Status:     "done",
		RQIDs:      []string{"RQ1", "RQ2"},
		DatasetID:  "narrativeqa",
		MethodName: "AdaptiveGate (Ours)",
		IsOurs:     true,
		Starred:    true,
		Hyperparams: map[string]string{
			"encoder":      "MiniLM-L6",
			"target_ratio": "0.35",
			"lr":           "2e-5",
			"seed":         "42",
		},
		Metrics: map[string]float64{
			"f1":      37.4,
			"latency": 238,
		},
		Takeaway: "Achieves both the highest F1 and lowest latency on book-length documents.",
		Notes:    "Ready to export into Table 1 in LaTeX Studio.",
	})

	_ = s.SaveDrafts(created.Slug, []models.Draft{
		{
			ID:        "draft-main",
			Title:     "ACL 2027 Main Paper",
			Kind:      "main",
			PageLimit: "8 pages",
			Status:    "drafting",
			Sections: []models.DraftSection{
				{ID: "sec-1", Name: "1. Introduction", Status: "done", RQIDs: []string{"RQ1"}, Notes: "Finalized motivation and Figure 1."},
				{ID: "sec-2", Name: "2. Related Work", Status: "writing", RQIDs: []string{"RQ1"}, Notes: "Add detailed comparison against LLMLingua-2 and LongLLMLingua."},
				{ID: "sec-3", Name: "3. Method (AdaptiveGate)", Status: "done", RQIDs: []string{"RQ1", "RQ2"}, Notes: "Completed gating formulation and complexity analysis."},
				{ID: "sec-4", Name: "4. Experiments & Analysis", Status: "writing", RQIDs: []string{"RQ1", "RQ2"}, Notes: "Inserted Table 1; pending latency ablation for RQ2."},
			},
			Todos: []models.DraftTodo{
				{ID: "todo-1", Text: "Add VRAM comparison table to Appendix B", Done: false},
				{ID: "todo-2", Text: "Export booktabs Table 1 from Results Matrix", Done: true},
			},
			Revisions: []models.DraftRevision{
				{ID: "rev-1", Label: "v0.1 Outline", Date: "2026-12-01", Note: "Finalized paper outline and two core research questions."},
				{ID: "rev-2", Label: "v0.2 Main Results", Date: "2026-12-12", Note: "Exported main benchmark comparison table to LaTeX Studio."},
			},
			UpdatedAt: now,
		},
	})

	return created, nil
}
