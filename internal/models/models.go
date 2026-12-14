package models

type Category struct {
	ID   string `json:"id" yaml:"id"`
	Name string `json:"name" yaml:"name"`
}

type AppConfig struct {
	DataDir            string     `json:"dataDir" yaml:"data_dir"`
	ZoteroAPIURL       string     `json:"zoteroApiUrl" yaml:"zotero_api_url"`
	ZoteroDBPath       string     `json:"zoteroDbPath" yaml:"zotero_db_path"`
	WebDAVURL          string     `json:"webdavUrl,omitempty" yaml:"webdav_url,omitempty"`
	WebDAVUsername     string     `json:"webdavUsername,omitempty" yaml:"webdav_username,omitempty"`
	WebDAVPassword     string     `json:"webdavPassword,omitempty" yaml:"webdav_password,omitempty"`
	SyncWebDAVURL      string     `json:"syncWebdavUrl,omitempty" yaml:"sync_webdav_url,omitempty"`
	SyncWebDAVUsername string     `json:"syncWebdavUsername,omitempty" yaml:"sync_webdav_username,omitempty"`
	SyncWebDAVPassword string     `json:"syncWebdavPassword,omitempty" yaml:"sync_webdav_password,omitempty"`
	SyncIncludePDFs    bool       `json:"syncIncludePdfs,omitempty" yaml:"sync_include_pdfs,omitempty"`
	LastSyncAt         string     `json:"lastSyncAt,omitempty" yaml:"last_sync_at,omitempty"`
	Categories         []Category `json:"categories,omitempty" yaml:"categories,omitempty"`
}

type WorkspaceSyncReport struct {
	Uploaded   int      `json:"uploaded"`
	Downloaded int      `json:"downloaded"`
	Merged     int      `json:"merged"`
	Deleted    int      `json:"deleted"`
	Skipped    int      `json:"skipped"`
	SyncedAt   string   `json:"syncedAt"`
	Warnings   []string `json:"warnings,omitempty"`
}

type ProjectLinks struct {
	OverleafURL      string `json:"overleafUrl" yaml:"overleaf_url,omitempty"`
	ZoteroCollection string `json:"zoteroCollection" yaml:"zotero_collection,omitempty"`
	RepoURL          string `json:"repoUrl" yaml:"repo_url,omitempty"`
	DataURL          string `json:"dataUrl" yaml:"data_url,omitempty"`
}

type Dataset struct {
	ID          string `json:"id" yaml:"id"`
	Name        string `json:"name" yaml:"name"`
	Domain      string `json:"domain" yaml:"domain,omitempty"`
	SplitInfo   string `json:"splitInfo" yaml:"split_info,omitempty"`
	URL         string `json:"url" yaml:"url,omitempty"`
	LocalPath   string `json:"localPath" yaml:"local_path,omitempty"`
	CiteKey     string `json:"citeKey" yaml:"cite_key,omitempty"`
	Description string `json:"description" yaml:"description,omitempty"`
}

type MetricDef struct {
	ID             string `json:"id" yaml:"id"`
	Name           string `json:"name" yaml:"name"`
	HigherIsBetter bool   `json:"higherIsBetter" yaml:"higher_is_better"`
	Unit           string `json:"unit" yaml:"unit,omitempty"`
}

type QuickNote struct {
	ID        string `json:"id" yaml:"id"`
	Content   string `json:"content" yaml:"content"`
	RQID      string `json:"rqId,omitempty" yaml:"rq_id,omitempty"`
	Color     string `json:"color,omitempty" yaml:"color,omitempty"` // yellow | sky | sage | rose
	Pinned    bool   `json:"pinned,omitempty" yaml:"pinned,omitempty"`
	CreatedAt string `json:"createdAt" yaml:"created_at"`
}

type DeadlineItem struct {
	ID    string `json:"id" yaml:"id"`
	Date  string `json:"date" yaml:"date"`   // YYYY-MM-DD
	Title string `json:"title" yaml:"title"`
	Color string `json:"color" yaml:"color"` // red | amber | blue | emerald
	Note  string `json:"note,omitempty" yaml:"note,omitempty"`
}

type Project struct {
	Slug       string         `json:"slug" yaml:"slug"`
	CategoryID string         `json:"categoryId,omitempty" yaml:"category_id,omitempty"`
	Title      string         `json:"title" yaml:"title"`
	Objective  string         `json:"objective" yaml:"objective"`
	Venue      string         `json:"venue" yaml:"venue,omitempty"`
	Deadline   string         `json:"deadline" yaml:"deadline,omitempty"`
	Status     string         `json:"status" yaml:"status"` // active, drafting, submitted, archived
	Links      ProjectLinks   `json:"links" yaml:"links"`
	Datasets   []Dataset      `json:"datasets" yaml:"datasets"`
	Metrics    []MetricDef    `json:"metrics" yaml:"metrics"`
	QuickNotes []QuickNote    `json:"quickNotes,omitempty" yaml:"quick_notes,omitempty"`
	Deadlines  []DeadlineItem `json:"deadlines,omitempty" yaml:"deadlines,omitempty"`
	CreatedAt  string         `json:"createdAt" yaml:"created_at"`
	UpdatedAt  string         `json:"updatedAt" yaml:"updated_at"`
}

type ResearchQuestion struct {
	ID          string `json:"id" yaml:"id"`
	Title       string `json:"title" yaml:"title"`
	Description string `json:"description" yaml:"description,omitempty"`
	Status      string `json:"status" yaml:"status"` // open, investigating, answered
	Conclusion  string `json:"conclusion" yaml:"conclusion,omitempty"`
}

type PaperNote struct {
	ID         string   `json:"id" yaml:"id"`
	Kind       string   `json:"kind" yaml:"kind"` // idea | evidence | gap | thought | highlight
	Content    string   `json:"content" yaml:"content"`
	Comment    string   `json:"comment" yaml:"comment,omitempty"`
	Page       string   `json:"page" yaml:"page,omitempty"`
	RQIDs      []string `json:"rqIds" yaml:"rq_ids,omitempty"`
	ZoteroKey  string   `json:"zoteroKey" yaml:"zotero_key,omitempty"`
	PDFPageURI string   `json:"pdfPageUri" yaml:"pdf_page_uri,omitempty"`
	CreatedAt  string   `json:"createdAt" yaml:"created_at,omitempty"`
}

type LiteratureItem struct {
	ID             string      `json:"id" yaml:"id"`
	LibraryPaperID string      `json:"libraryPaperId,omitempty" yaml:"library_paper_id,omitempty"`
	ZoteroKey      string      `json:"zoteroKey" yaml:"zotero_key,omitempty"`
	PDFAttachKey  string      `json:"pdfAttachKey" yaml:"pdf_attach_key,omitempty"`
	PDFURI        string      `json:"pdfUri" yaml:"pdf_uri,omitempty"`
	CiteKey       string      `json:"citeKey" yaml:"cite_key"`
	Title         string      `json:"title" yaml:"title"`
	Authors       string      `json:"authors" yaml:"authors"`
	Year          string      `json:"year" yaml:"year"`
	Venue         string      `json:"venue" yaml:"venue,omitempty"`
	DOI           string      `json:"doi" yaml:"doi,omitempty"`
	URL           string      `json:"url" yaml:"url,omitempty"`
	ZoteroURI     string      `json:"zoteroUri" yaml:"zotero_uri,omitempty"`
	Role          string      `json:"role" yaml:"role"` // motivation, gap, baseline, method, dataset
	RQIDs         []string    `json:"rqIds" yaml:"rq_ids,omitempty"`
	Summary       string      `json:"summary" yaml:"summary,omitempty"`
	Limitations   string      `json:"limitations" yaml:"limitations,omitempty"`
	EvidenceQuote string      `json:"evidenceQuote" yaml:"evidence_quote,omitempty"`
	Notes         []PaperNote `json:"notes" yaml:"notes,omitempty"`
	Tags          []string    `json:"tags" yaml:"tags,omitempty"`
	AddedAt       string      `json:"addedAt" yaml:"added_at"`
}

type BaselineResult struct {
	DatasetID    string  `json:"datasetId" yaml:"dataset_id"`
	MetricID     string  `json:"metricId" yaml:"metric_id"`
	Value        float64 `json:"value" yaml:"value"`
	Source       string  `json:"source" yaml:"source"` // reported, reproduced, experiment
	ExperimentID string  `json:"experimentId" yaml:"experiment_id,omitempty"`
}

type Baseline struct {
	ID      string           `json:"id" yaml:"id"`
	Name    string           `json:"name" yaml:"name"`
	PaperID string           `json:"paperId" yaml:"paper_id,omitempty"`
	CiteKey string           `json:"citeKey" yaml:"cite_key,omitempty"`
	Year    string           `json:"year" yaml:"year,omitempty"`
	IsOurs  bool             `json:"isOurs" yaml:"is_ours,omitempty"`
	Notes   string           `json:"notes" yaml:"notes,omitempty"`
	Results []BaselineResult `json:"results" yaml:"results,omitempty"`
}

type Experiment struct {
	ID          string             `json:"id" yaml:"id"`
	Name        string             `json:"name" yaml:"name"`
	Status      string             `json:"status" yaml:"status"` // planned, running, done, abandoned
	RQIDs       []string           `json:"rqIds" yaml:"rq_ids,omitempty"`
	DatasetID   string             `json:"datasetId" yaml:"dataset_id,omitempty"`
	MethodName  string             `json:"methodName" yaml:"method_name,omitempty"`
	IsOurs      bool               `json:"isOurs" yaml:"is_ours"`
	Starred     bool               `json:"starred" yaml:"starred"`
	Hyperparams map[string]string  `json:"hyperparams" yaml:"hyperparams,omitempty"`
	Metrics     map[string]float64 `json:"metrics" yaml:"metrics,omitempty"`
	Takeaway    string             `json:"takeaway" yaml:"takeaway,omitempty"`
	Notes       string             `json:"notes" yaml:"-"`
	CreatedAt   string             `json:"createdAt" yaml:"created_at"`
	UpdatedAt   string             `json:"updatedAt" yaml:"updated_at"`
}

type DraftSection struct {
	ID     string   `json:"id" yaml:"id"`
	Name   string   `json:"name" yaml:"name"`
	Status string   `json:"status" yaml:"status"` // todo, writing, done
	RQIDs  []string `json:"rqIds" yaml:"rq_ids,omitempty"`
	Assets string   `json:"assets,omitempty" yaml:"assets,omitempty"` // e.g. "Fig 1, Table 1"
	Notes  string   `json:"notes" yaml:"notes,omitempty"`
}

type DraftTodo struct {
	ID        string `json:"id" yaml:"id"`
	Text      string `json:"text" yaml:"text"`
	Done      bool   `json:"done" yaml:"done"`
	CreatedAt string `json:"createdAt,omitempty" yaml:"created_at,omitempty"`
}

type DraftRevision struct {
	ID    string `json:"id" yaml:"id"`
	Label string `json:"label" yaml:"label"`
	Date  string `json:"date" yaml:"date"`
	Note  string `json:"note" yaml:"note"`
}

type Draft struct {
	ID          string          `json:"id" yaml:"id"`
	Title       string          `json:"title" yaml:"title"`
	Kind        string          `json:"kind" yaml:"kind"` // main, appendix, rebuttal, slides
	OverleafURL string          `json:"overleafUrl" yaml:"overleaf_url,omitempty"`
	PageLimit   string          `json:"pageLimit,omitempty" yaml:"page_limit,omitempty"`
	Status      string          `json:"status" yaml:"status"` // outlining, drafting, review, submitted, rebuttal
	Sections    []DraftSection  `json:"sections" yaml:"sections,omitempty"`
	Todos       []DraftTodo     `json:"todos,omitempty" yaml:"todos,omitempty"`
	Revisions   []DraftRevision `json:"revisions" yaml:"revisions,omitempty"`
	UpdatedAt   string          `json:"updatedAt" yaml:"updated_at"`
}

type ProjectBundle struct {
	Project     Project            `json:"project"`
	RQs         []ResearchQuestion `json:"rqs"`
	Literature  []LiteratureItem   `json:"literature"`
	Baselines   []Baseline         `json:"baselines"`
	Experiments []Experiment       `json:"experiments"`
	Drafts      []Draft            `json:"drafts"`
	Matrix      *ComparisonMatrix  `json:"matrix,omitempty" yaml:"-"`
}

// Comparison Matrix types (computed)

type MatrixCell struct {
	HasValue     bool    `json:"hasValue"`
	Value        float64 `json:"value"`
	Source       string  `json:"source,omitempty"`       // reported, reproduced, experiment
	ExperimentID string  `json:"experimentId,omitempty"` // if pulled from experiment
	IsBest       bool    `json:"isBest"`
	IsSecondBest bool    `json:"isSecondBest"`
}

type MatrixRow struct {
	ID      string                `json:"id"`
	Name    string                `json:"name"`
	CiteKey string                `json:"citeKey,omitempty"`
	Year    string                `json:"year,omitempty"`
	IsOurs  bool                  `json:"isOurs"`
	Cells   map[string]MatrixCell `json:"cells"` // key: "<datasetId>::<metricId>"
}

type ComparisonMatrix struct {
	Datasets []Dataset   `json:"datasets"`
	Metrics  []MetricDef `json:"metrics"`
	Rows     []MatrixRow `json:"rows"`
}

// Zotero read-only types

type ZoteroCollection struct {
	ID        int    `json:"id"`
	Key       string `json:"key"`
	Name      string `json:"name"`
	ParentID  *int   `json:"parentId,omitempty"`
	ParentKey string `json:"parentKey,omitempty"`
	Depth     int    `json:"depth"`
	FullPath  string `json:"fullPath,omitempty"`
}

type ZoteroEntry struct {
	ItemID         int      `json:"itemId"`
	Key            string   `json:"key"`
	PDFAttachKey   string   `json:"pdfAttachKey,omitempty"`
	PDFURI         string   `json:"pdfUri,omitempty"`
	ItemType       string   `json:"itemType"`
	Title          string   `json:"title"`
	Authors        string   `json:"authors"`
	Year           string   `json:"year"`
	Venue          string   `json:"venue"`
	Publisher      string   `json:"publisher,omitempty"`
	Volume         string   `json:"volume,omitempty"`
	Pages          string   `json:"pages,omitempty"`
	Abstract       string   `json:"abstract,omitempty"`
	DOI            string   `json:"doi"`
	URL            string   `json:"url"`
	CiteKey        string   `json:"citeKey"`
	ZoteroURI      string   `json:"zoteroUri"`
	Tags           []string `json:"tags"`
	CollectionIDs  []int    `json:"collectionIds"`
	CollectionKeys []string `json:"collectionKeys,omitempty"`
}

type ZoteroSyncReport struct {
	CollectionsSynced int `json:"collectionsSynced"`
	PapersAdded       int `json:"papersAdded"`
	PapersUpdated     int `json:"papersUpdated"`
	PDFsAttached      int `json:"pdfsAttached"`
	TotalPapers       int `json:"totalPapers"`
}

type ZoteroPaperDetails struct {
	PDFAttachKey string      `json:"pdfAttachKey,omitempty"`
	PDFURI       string      `json:"pdfUri,omitempty"`
	Annotations  []PaperNote `json:"annotations"`
}

type ZoteroStatus struct {
	Connected       bool   `json:"connected"`
	Mode            string `json:"mode,omitempty"` // api | sqlite
	APIURL          string `json:"apiUrl,omitempty"`
	DBPath          string `json:"dbPath"`
	ItemCount       int    `json:"itemCount"`
	CollectionCount int    `json:"collectionCount"`
	Error           string `json:"error,omitempty"`
}

// --- Global Library & In-App PDF Annotator Models ---

type HighlightRect struct {
	X float64 `json:"x" yaml:"x"`
	Y float64 `json:"y" yaml:"y"`
	W float64 `json:"w" yaml:"w"`
	H float64 `json:"h" yaml:"h"`
}

type LibraryHighlight struct {
	ID        string          `json:"id" yaml:"id"`
	Page      int             `json:"page" yaml:"page"`
	Text      string          `json:"text" yaml:"text"`
	Comment   string          `json:"comment,omitempty" yaml:"comment,omitempty"`
	Color     string          `json:"color" yaml:"color"` // yellow | sky | emerald | rose
	Kind      string          `json:"kind" yaml:"kind"`   // highlight | idea | evidence | gap | thought
	Rects     []HighlightRect `json:"rects,omitempty" yaml:"rects,omitempty"`
	CreatedAt string          `json:"createdAt" yaml:"created_at"`
}

type LibraryFolder struct {
	ID       string `json:"id" yaml:"id"`
	Name     string `json:"name" yaml:"name"`
	ParentID string `json:"parentId,omitempty" yaml:"parent_id,omitempty"`
}

type LibraryPaper struct {
	ID          string   `json:"id" yaml:"id"`
	FolderID    string   `json:"folderId,omitempty" yaml:"folder_id,omitempty"`
	CiteKey     string   `json:"citeKey" yaml:"cite_key"`
	ItemType    string   `json:"itemType" yaml:"item_type"` // article | inproceedings | misc | book
	Title       string   `json:"title" yaml:"title"`
	Authors     string   `json:"authors" yaml:"authors"`
	Year        string   `json:"year" yaml:"year"`
	Venue       string   `json:"venue,omitempty" yaml:"venue,omitempty"`
	Publisher   string   `json:"publisher,omitempty" yaml:"publisher,omitempty"`
	Volume      string   `json:"volume,omitempty" yaml:"volume,omitempty"`
	Issue       string   `json:"issue,omitempty" yaml:"issue,omitempty"`
	Pages       string   `json:"pages,omitempty" yaml:"pages,omitempty"`
	ISSN        string   `json:"issn,omitempty" yaml:"issn,omitempty"`
	Language    string   `json:"language,omitempty" yaml:"language,omitempty"`
	DOI         string   `json:"doi,omitempty" yaml:"doi,omitempty"`
	ArxivID     string   `json:"arxivId,omitempty" yaml:"arxiv_id,omitempty"`
	URL         string   `json:"url,omitempty" yaml:"url,omitempty"`
	Abstract    string   `json:"abstract,omitempty" yaml:"abstract,omitempty"`
	Summary     string   `json:"summary,omitempty" yaml:"summary,omitempty"`
	Limitations string   `json:"limitations,omitempty" yaml:"limitations,omitempty"`
	BibTeX      string   `json:"bibtex,omitempty" yaml:"bibtex,omitempty"`
	PDFFile     string   `json:"pdfFile,omitempty" yaml:"pdf_file,omitempty"`
	ZoteroKey   string   `json:"zoteroKey,omitempty" yaml:"zotero_key,omitempty"`
	Tags        []string `json:"tags,omitempty" yaml:"tags,omitempty"`
	AddedAt     string   `json:"addedAt" yaml:"added_at"`
	UpdatedAt   string   `json:"updatedAt" yaml:"updated_at"`
}

type LibraryIndex struct {
	Folders []LibraryFolder `json:"folders" yaml:"folders"`
	Papers  []LibraryPaper  `json:"papers" yaml:"papers"`
}

// --- Built-in Overleaf-Style LaTeX Workspace Models ---

type LatexDoc struct {
	ID          string   `json:"id" yaml:"id"`
	ProjectSlug string   `json:"projectSlug,omitempty" yaml:"project_slug,omitempty"`
	Title       string   `json:"title" yaml:"title"`
	MainFile    string   `json:"mainFile" yaml:"main_file"`
	Template    string   `json:"template,omitempty" yaml:"template,omitempty"`
	Tags        []string `json:"tags,omitempty" yaml:"tags,omitempty"`
	CreatedAt   string   `json:"createdAt" yaml:"created_at"`
	UpdatedAt   string   `json:"updatedAt" yaml:"updated_at"`
}

type LatexVersion struct {
	ID        string   `json:"id" yaml:"id"`
	Label     string   `json:"label" yaml:"label"`
	Note      string   `json:"note,omitempty" yaml:"note,omitempty"`
	Auto      bool     `json:"auto,omitempty" yaml:"auto,omitempty"`
	Hash      string   `json:"hash,omitempty" yaml:"hash,omitempty"`
	Files     []string `json:"files" yaml:"files"`
	CreatedAt string   `json:"createdAt" yaml:"created_at"`
}

type LatexFileNode struct {
	Path  string `json:"path"`  // relative to doc root, e.g. "main.tex" or "sections/intro.tex"
	Name  string `json:"name"`  // basename
	IsDir bool   `json:"isDir"`
	Size  int64  `json:"size"`
}

type LatexCompileResult struct {
	OK         bool   `json:"ok"`
	PDFFile    string `json:"pdfFile,omitempty"` // relative path e.g. "main.pdf"
	Log        string `json:"log"`
	Engine     string `json:"engine"`
	DurationMs int64  `json:"durationMs"`
}
