package zotero

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"Shoko/internal/models"

	_ "modernc.org/sqlite"
)

var sharedZoteroHTTPClient = func() *http.Client {
	transport := http.DefaultTransport
	if dt, ok := transport.(*http.Transport); ok {
		t := dt.Clone()
		t.MaxIdleConns = 32
		t.MaxIdleConnsPerHost = 16
		transport = t
	}
	return &http.Client{Timeout: 2500 * time.Millisecond, Transport: transport}
}()

// Reader connects to Zotero via the official Local HTTP API (http://localhost:23119/api)
// when Zotero is running, and automatically falls back to a safe read-only SQLite snapshot.
type Reader struct {
	apiURL string
	dbPath string
	client *http.Client

	apiMu       sync.RWMutex
	apiFailedAt time.Time
}

func NewReader(apiURL, dbPath string) *Reader {
	apiURL = strings.TrimRight(strings.TrimSpace(apiURL), "/")
	if apiURL == "" {
		apiURL = "http://localhost:23119/api"
	}
	return &Reader{
		apiURL: apiURL,
		dbPath: dbPath,
		client: sharedZoteroHTTPClient,
	}
}

func (r *Reader) isAPIMarkedDown() bool {
	r.apiMu.RLock()
	failedAt := r.apiFailedAt
	r.apiMu.RUnlock()
	return !failedAt.IsZero() && time.Since(failedAt) < 15*time.Second
}

func (r *Reader) markAPIDown() {
	r.apiMu.Lock()
	r.apiFailedAt = time.Now()
	r.apiMu.Unlock()
}

func (r *Reader) markAPIUp() {
	r.apiMu.Lock()
	r.apiFailedAt = time.Time{}
	r.apiMu.Unlock()
}

// --- Public API (Local API first, SQLite snapshot fallback) ---

func (r *Reader) CheckStatus() models.ZoteroStatus {
	if st, ok := r.checkStatusAPI(); ok {
		return st
	}
	return r.checkStatusSQLite()
}

func (r *Reader) ListCollections() ([]models.ZoteroCollection, error) {
	if cols, err := r.listCollectionsAPI(); err == nil {
		return cols, nil
	}
	return r.listCollectionsSQLite()
}

func (r *Reader) SearchItems(query string, collectionKey string, limit int) ([]models.ZoteroEntry, error) {
	if limit <= 0 || limit > 200 {
		limit = 60
	}
	if items, err := r.searchItemsAPI(query, collectionKey, limit); err == nil {
		return items, nil
	}
	return r.searchItemsSQLite(query, collectionKey, limit)
}

// GetPaperDetails resolves a paper's PDF attachment key (for zotero://open-pdf/...)
// and pulls any PDF highlights/annotations made in Zotero's built-in reader.
func (r *Reader) GetPaperDetails(zoteroKey string) (models.ZoteroPaperDetails, error) {
	if strings.TrimSpace(zoteroKey) == "" {
		return models.ZoteroPaperDetails{Annotations: []models.PaperNote{}}, fmt.Errorf("empty zotero key")
	}
	if !r.isAPIMarkedDown() {
		if details, err := r.getPaperDetailsAPI(zoteroKey); err == nil {
			r.markAPIUp()
			return details, nil
		}
		r.markAPIDown()
	}
	return r.getPaperDetailsSQLite(zoteroKey)
}

// GetPaperDetailsBatch resolves PDF attachment keys & annotations for many Zotero keys concurrently.
func (r *Reader) GetPaperDetailsBatch(keys []string) map[string]models.ZoteroPaperDetails {
	out := make(map[string]models.ZoteroPaperDetails, len(keys))
	if len(keys) == 0 {
		return out
	}
	// Probe once to avoid spamming localhost if Zotero is closed.
	if d, err := r.GetPaperDetails(keys[0]); err == nil {
		out[keys[0]] = d
	}
	if len(keys) == 1 {
		return out
	}

	workers := 6
	if len(keys)-1 < workers {
		workers = len(keys) - 1
	}
	ch := make(chan string, len(keys)-1)
	for _, k := range keys[1:] {
		ch <- k
	}
	close(ch)

	var mu sync.Mutex
	var wg sync.WaitGroup
	wg.Add(workers)
	for range workers {
		go func() {
			defer wg.Done()
			for k := range ch {
				if d, err := r.GetPaperDetails(k); err == nil {
					mu.Lock()
					out[k] = d
					mu.Unlock()
				}
			}
		}()
	}
	wg.Wait()
	return out
}

// ResolveLocalPDFPath locates the PDF file inside ~/Zotero/storage/<pdfAttachKey>/ if present on disk.
func (r *Reader) ResolveLocalPDFPath(pdfAttachKey string) string {
	pdfAttachKey = strings.TrimSpace(pdfAttachKey)
	if pdfAttachKey == "" || strings.Contains(pdfAttachKey, "..") || strings.Contains(pdfAttachKey, "/") {
		return ""
	}
	var candidateRoots []string
	if r.dbPath != "" {
		candidateRoots = append(candidateRoots, filepath.Dir(r.dbPath))
	}
	if home, err := os.UserHomeDir(); err == nil {
		candidateRoots = append(candidateRoots, filepath.Join(home, "Zotero"))
	}
	for _, root := range candidateRoots {
		dir := filepath.Join(root, "storage", pdfAttachKey)
		entries, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if !e.IsDir() && strings.HasSuffix(strings.ToLower(e.Name()), ".pdf") {
				return filepath.Join(dir, e.Name())
			}
		}
	}
	return ""
}

// FetchPDFBytesViaAPI streams the raw PDF attachment from Zotero 7 Local API (/users/0/items/<key>/file).
func (r *Reader) FetchPDFBytesViaAPI(pdfAttachKey string) ([]byte, error) {
	if strings.TrimSpace(pdfAttachKey) == "" {
		return nil, fmt.Errorf("empty attachment key")
	}
	resp, err := r.apiGet(fmt.Sprintf("/users/0/items/%s/file", url.PathEscape(pdfAttachKey)))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 150<<20))
	if err != nil {
		return nil, err
	}
	if len(data) < 5 || string(data[:4]) != "%PDF" {
		return nil, fmt.Errorf("response is not a valid PDF")
	}
	return data, nil
}

type apiChildItem struct {
	Key  string `json:"key"`
	Data struct {
		Key                 string `json:"key"`
		ItemType            string `json:"itemType"`
		ContentType         string `json:"contentType"`
		Filename            string `json:"filename"`
		Title               string `json:"title"`
		AnnotationType      string `json:"annotationType"`
		AnnotationText      string `json:"annotationText"`
		AnnotationComment   string `json:"annotationComment"`
		AnnotationPageLabel string `json:"annotationPageLabel"`
		DateAdded           string `json:"dateAdded"`
	} `json:"data"`
}

func (r *Reader) getPaperDetailsAPI(zoteroKey string) (models.ZoteroPaperDetails, error) {
	details := models.ZoteroPaperDetails{Annotations: []models.PaperNote{}}
	resp, err := r.apiGet(fmt.Sprintf("/users/0/items/%s/children?limit=100", url.PathEscape(zoteroKey)))
	if err != nil {
		return details, err
	}
	defer resp.Body.Close()

	var children []apiChildItem
	if err := json.NewDecoder(resp.Body).Decode(&children); err != nil {
		return details, err
	}

	var pdfKey string
	for _, ch := range children {
		if ch.Data.ItemType == "attachment" {
			isPDF := strings.EqualFold(ch.Data.ContentType, "application/pdf") ||
				strings.HasSuffix(strings.ToLower(ch.Data.Filename), ".pdf") ||
				strings.HasSuffix(strings.ToLower(ch.Data.Title), ".pdf")
			if isPDF {
				pdfKey = ch.Key
				if pdfKey == "" {
					pdfKey = ch.Data.Key
				}
				break
			}
		}
	}
	if pdfKey == "" {
		return details, nil
	}

	details.PDFAttachKey = pdfKey
	details.PDFURI = fmt.Sprintf("zotero://open-pdf/library/items/%s", pdfKey)

	// Fetch annotations from the PDF attachment (Zotero 7 requires itemType=annotation explicitly)
	annResp, err := r.apiGet(fmt.Sprintf("/users/0/items/%s/children?itemType=annotation&limit=200", url.PathEscape(pdfKey)))
	if err != nil {
		return details, nil
	}
	defer annResp.Body.Close()

	var anns []apiChildItem
	if err := json.NewDecoder(annResp.Body).Decode(&anns); err != nil {
		return details, nil
	}

	for _, a := range anns {
		if a.Data.ItemType != "annotation" {
			continue
		}
		text := strings.TrimSpace(a.Data.AnnotationText)
		comment := strings.TrimSpace(a.Data.AnnotationComment)
		if text == "" && comment == "" {
			continue
		}
		if text == "" {
			text = comment
			comment = ""
		}
		page := strings.TrimSpace(a.Data.AnnotationPageLabel)
		annKey := a.Key
		if annKey == "" {
			annKey = a.Data.Key
		}
		pageURI := fmt.Sprintf("%s?annotation=%s", details.PDFURI, url.QueryEscape(annKey))
		if annKey == "" && page != "" {
			pageURI = fmt.Sprintf("%s?page=%s", details.PDFURI, url.QueryEscape(page))
		}
		details.Annotations = append(details.Annotations, models.PaperNote{
			ID:         "zann-" + annKey,
			Kind:       "highlight",
			Content:    text,
			Comment:    comment,
			Page:       page,
			ZoteroKey:  annKey,
			PDFPageURI: pageURI,
			CreatedAt:  a.Data.DateAdded,
		})
	}
	return details, nil
}

func (r *Reader) getPaperDetailsSQLite(zoteroKey string) (models.ZoteroPaperDetails, error) {
	details := models.ZoteroPaperDetails{Annotations: []models.PaperNote{}}
	err := r.withSnapshotDB(func(db *sql.DB) error {
		var pdfKey string
		err := db.QueryRow(`
			SELECT ci.key
			FROM items pi
			JOIN itemAttachments ia ON ia.parentItemID = pi.itemID
			JOIN items ci ON ci.itemID = ia.itemID
			LEFT JOIN deletedItems d ON d.itemID = ci.itemID
			WHERE pi.key = ? AND d.itemID IS NULL
			  AND (ia.contentType = 'application/pdf' OR lower(ia.path) LIKE '%.pdf')
			LIMIT 1
		`, zoteroKey).Scan(&pdfKey)
		if err == nil && pdfKey != "" {
			details.PDFAttachKey = pdfKey
			details.PDFURI = fmt.Sprintf("zotero://open-pdf/library/items/%s", pdfKey)
		}
		return nil
	})
	return details, err
}

// --- Zotero 7+ Local HTTP API implementation ---

type apiCollection struct {
	Key  string `json:"key"`
	Data struct {
		Name             string `json:"name"`
		ParentCollection any    `json:"parentCollection"`
	} `json:"data"`
}

type apiCreator struct {
	FirstName   string `json:"firstName"`
	LastName    string `json:"lastName"`
	Name        string `json:"name"`
	CreatorType string `json:"creatorType"`
}

type apiTag struct {
	Tag string `json:"tag"`
}

type apiItem struct {
	Key  string `json:"key"`
	Data struct {
		Key              string       `json:"key"`
		ItemType         string       `json:"itemType"`
		Title            string       `json:"title"`
		Creators         []apiCreator `json:"creators"`
		Date             string       `json:"date"`
		PublicationTitle string       `json:"publicationTitle"`
		ProceedingsTitle string       `json:"proceedingsTitle"`
		ConferenceName   string       `json:"conferenceName"`
		BookTitle        string       `json:"bookTitle"`
		Publisher        string       `json:"publisher"`
		Volume           string       `json:"volume"`
		Pages            string       `json:"pages"`
		AbstractNote     string       `json:"abstractNote"`
		DOI              string       `json:"DOI"`
		URL              string       `json:"url"`
		Extra            string       `json:"extra"`
		Tags             []apiTag     `json:"tags"`
		Collections      []string     `json:"collections"`
	} `json:"data"`
}

func (r *Reader) apiGet(path string) (*http.Response, error) {
	req, err := http.NewRequest("GET", r.apiURL+path, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Zotero-API-Version", "3")
	resp, err := r.client.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		resp.Body.Close()
		return nil, fmt.Errorf("zotero local api status %d", resp.StatusCode)
	}
	return resp, nil
}

func (r *Reader) checkStatusAPI() (models.ZoteroStatus, bool) {
	st := models.ZoteroStatus{
		Mode:   "api",
		APIURL: r.apiURL,
		DBPath: r.dbPath,
	}
	resp, err := r.apiGet("/users/0/items/top?limit=1")
	if err != nil {
		return st, false
	}
	defer resp.Body.Close()

	if totalStr := resp.Header.Get("Total-Results"); totalStr != "" {
		if n, err := strconv.Atoi(totalStr); err == nil {
			st.ItemCount = n
		}
	}
	if cResp, err := r.apiGet("/users/0/collections?limit=1"); err == nil {
		if totalStr := cResp.Header.Get("Total-Results"); totalStr != "" {
			if n, err := strconv.Atoi(totalStr); err == nil {
				st.CollectionCount = n
			}
		}
		cResp.Body.Close()
	}
	st.Connected = true
	return st, true
}

func (r *Reader) listCollectionsAPI() ([]models.ZoteroCollection, error) {
	resp, err := r.apiGet("/users/0/collections?limit=500")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var raw []apiCollection
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}

	cols := make([]models.ZoteroCollection, 0, len(raw))
	for idx, c := range raw {
		parentKey := ""
		if pk, ok := c.Data.ParentCollection.(string); ok {
			parentKey = strings.TrimSpace(pk)
		}
		cols = append(cols, models.ZoteroCollection{
			ID:        idx + 1,
			Key:       c.Key,
			Name:      c.Data.Name,
			ParentKey: parentKey,
		})
	}
	return sortCollectionsHierarchically(cols), nil
}

func sortCollectionsHierarchically(cols []models.ZoteroCollection) []models.ZoteroCollection {
	if len(cols) == 0 {
		return []models.ZoteroCollection{}
	}
	byKey := make(map[string]models.ZoteroCollection, len(cols))
	for _, c := range cols {
		byKey[c.Key] = c
	}

	children := make(map[string][]models.ZoteroCollection)
	var roots []models.ZoteroCollection
	for _, c := range cols {
		if c.ParentKey == "" || c.ParentKey == c.Key {
			roots = append(roots, c)
		} else if _, exists := byKey[c.ParentKey]; exists {
			children[c.ParentKey] = append(children[c.ParentKey], c)
		} else {
			roots = append(roots, c)
		}
	}

	sortByName := func(list []models.ZoteroCollection) {
		sort.Slice(list, func(i, j int) bool {
			li := strings.ToLower(list[i].Name)
			lj := strings.ToLower(list[j].Name)
			if li != lj {
				return li < lj
			}
			return list[i].Key < list[j].Key
		})
	}

	sortByName(roots)
	for k := range children {
		sortByName(children[k])
	}

	ordered := make([]models.ZoteroCollection, 0, len(cols))
	visited := make(map[string]bool, len(cols))
	var walk func(node models.ZoteroCollection, depth int, prefix string)
	walk = func(node models.ZoteroCollection, depth int, prefix string) {
		if visited[node.Key] {
			return
		}
		visited[node.Key] = true
		node.Depth = depth
		if prefix == "" {
			node.FullPath = node.Name
		} else {
			node.FullPath = prefix + " / " + node.Name
		}
		ordered = append(ordered, node)
		for _, ch := range children[node.Key] {
			walk(ch, depth+1, node.FullPath)
		}
	}

	for _, root := range roots {
		walk(root, 0, "")
	}
	// Append any unvisited nodes (e.g. cyclic parents) safely
	for _, c := range cols {
		if !visited[c.Key] {
			walk(c, 0, "")
		}
	}
	return ordered
}

func (r *Reader) searchItemsAPI(query string, collectionKey string, limit int) ([]models.ZoteroEntry, error) {
	params := url.Values{}
	params.Set("limit", strconv.Itoa(limit))
	params.Set("sort", "dateModified")
	params.Set("direction", "desc")
	if q := strings.TrimSpace(query); q != "" {
		params.Set("q", q)
		params.Set("qmode", "titleCreatorYear")
	}

	endpoint := "/users/0/items/top?" + params.Encode()
	if strings.TrimSpace(collectionKey) != "" {
		endpoint = fmt.Sprintf("/users/0/collections/%s/items/top?%s", url.PathEscape(collectionKey), params.Encode())
	}

	resp, err := r.apiGet(endpoint)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var raw []apiItem
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}

	entries := make([]models.ZoteroEntry, 0, len(raw))
	for idx, it := range raw {
		d := it.Data
		if d.ItemType == "attachment" || d.ItemType == "note" || d.ItemType == "annotation" {
			continue
		}
		if strings.TrimSpace(d.Title) == "" {
			continue
		}
		venue := firstNonEmpty(d.PublicationTitle, d.ProceedingsTitle, d.ConferenceName, d.BookTitle)
		year := extractYear(d.Date)

		var authors []string
		firstLast := ""
		for _, c := range d.Creators {
			name := strings.TrimSpace(c.Name)
			if name == "" {
				name = strings.TrimSpace(strings.TrimSpace(c.FirstName) + " " + strings.TrimSpace(c.LastName))
			}
			if name != "" {
				authors = append(authors, name)
			}
			if firstLast == "" {
				if strings.TrimSpace(c.LastName) != "" {
					firstLast = strings.TrimSpace(c.LastName)
				} else if name != "" {
					parts := strings.Fields(name)
					firstLast = parts[len(parts)-1]
				}
			}
		}
		authorsStr := strings.Join(authors, ", ")
		if len(authors) > 4 {
			authorsStr = strings.Join(authors[:3], ", ") + ", et al."
		}

		tags := make([]string, 0, len(d.Tags))
		for _, t := range d.Tags {
			if t.Tag != "" {
				tags = append(tags, t.Tag)
			}
		}
		sort.Strings(tags)

		key := it.Key
		if key == "" {
			key = d.Key
		}

		entries = append(entries, models.ZoteroEntry{
			ItemID:         idx + 1,
			Key:            key,
			ItemType:       d.ItemType,
			Title:          d.Title,
			Authors:        authorsStr,
			Year:           year,
			Venue:          venue,
			Publisher:      d.Publisher,
			Volume:         d.Volume,
			Pages:          d.Pages,
			Abstract:       d.AbstractNote,
			DOI:            d.DOI,
			URL:            d.URL,
			CiteKey:        resolveCiteKey(d.Extra, firstLast, year, d.Title, key),
			ZoteroURI:      fmt.Sprintf("zotero://select/library/items/%s", key),
			Tags:           tags,
			CollectionIDs:  []int{},
			CollectionKeys: d.Collections,
		})
	}
	return entries, nil
}

// ListAllItems paginates through the entire Zotero library (supporting 500+ items)
// via Local API first, falling back to SQLite snapshot.
func (r *Reader) ListAllItems() ([]models.ZoteroEntry, error) {
	if r.apiURL != "" {
		if items, err := r.listAllItemsAPI(); err == nil {
			return items, nil
		}
	}
	return r.searchItemsSQLite("", "", 10000)
}

func parseAPIItemsPage(raw []apiItem, start int) []models.ZoteroEntry {
	out := make([]models.ZoteroEntry, 0, len(raw))
	for idx, it := range raw {
		d := it.Data
		if d.ItemType == "attachment" || d.ItemType == "note" || d.ItemType == "annotation" {
			continue
		}
		if strings.TrimSpace(d.Title) == "" {
			continue
		}
		venue := firstNonEmpty(d.PublicationTitle, d.ProceedingsTitle, d.ConferenceName, d.BookTitle)
		year := extractYear(d.Date)

		authors := make([]string, 0, len(d.Creators))
		firstLast := ""
		for _, c := range d.Creators {
			name := strings.TrimSpace(c.Name)
			if name == "" {
				name = strings.TrimSpace(strings.TrimSpace(c.FirstName) + " " + strings.TrimSpace(c.LastName))
			}
			if name != "" {
				authors = append(authors, name)
			}
			if firstLast == "" {
				if strings.TrimSpace(c.LastName) != "" {
					firstLast = strings.TrimSpace(c.LastName)
				} else if name != "" {
					parts := strings.Fields(name)
					firstLast = parts[len(parts)-1]
				}
			}
		}
		authorsStr := strings.Join(authors, ", ")
		if len(authors) > 4 {
			authorsStr = strings.Join(authors[:3], ", ") + ", et al."
		}

		tags := make([]string, 0, len(d.Tags))
		for _, t := range d.Tags {
			if t.Tag != "" {
				tags = append(tags, t.Tag)
			}
		}
		sort.Strings(tags)

		key := it.Key
		if key == "" {
			key = d.Key
		}
		out = append(out, models.ZoteroEntry{
			ItemID:         start + idx + 1,
			Key:            key,
			ItemType:       d.ItemType,
			Title:          d.Title,
			Authors:        authorsStr,
			Year:           year,
			Venue:          venue,
			Publisher:      d.Publisher,
			Volume:         d.Volume,
			Pages:          d.Pages,
			Abstract:       d.AbstractNote,
			DOI:            d.DOI,
			URL:            d.URL,
			CiteKey:        resolveCiteKey(d.Extra, firstLast, year, d.Title, key),
			ZoteroURI:      "zotero://select/library/items/" + key,
			Tags:           tags,
			CollectionIDs:  []int{},
			CollectionKeys: d.Collections,
		})
	}
	return out
}

func (r *Reader) fetchAPIItemsPage(start, pageSize int) ([]apiItem, int, error) {
	params := url.Values{}
	params.Set("limit", strconv.Itoa(pageSize))
	params.Set("start", strconv.Itoa(start))
	params.Set("sort", "dateModified")
	params.Set("direction", "desc")

	resp, err := r.apiGet("/users/0/items/top?" + params.Encode())
	if err != nil {
		return nil, 0, err
	}
	totalResults, _ := strconv.Atoi(resp.Header.Get("Total-Results"))
	var raw []apiItem
	decErr := json.NewDecoder(resp.Body).Decode(&raw)
	resp.Body.Close()
	if decErr != nil {
		return nil, totalResults, decErr
	}
	return raw, totalResults, nil
}

func (r *Reader) listAllItemsAPI() ([]models.ZoteroEntry, error) {
	const pageSize = 100
	firstRaw, totalResults, err := r.fetchAPIItemsPage(0, pageSize)
	if err != nil {
		return nil, err
	}
	if len(firstRaw) == 0 {
		return []models.ZoteroEntry{}, nil
	}
	if len(firstRaw) < pageSize {
		return parseAPIItemsPage(firstRaw, 0), nil
	}

	// If Total-Results is provided by Zotero Local API, fetch remaining pages concurrently!
	if totalResults > pageSize {
		if totalResults > 10000 {
			totalResults = 10000
		}
		numPages := (totalResults + pageSize - 1) / pageSize
		pages := make([][]models.ZoteroEntry, numPages)
		pages[0] = parseAPIItemsPage(firstRaw, 0)

		workers := 6
		if numPages-1 < workers {
			workers = numPages - 1
		}
		pageCh := make(chan int, numPages-1)
		for p := 1; p < numPages; p++ {
			pageCh <- p
		}
		close(pageCh)

		var wg sync.WaitGroup
		wg.Add(workers)
		for range workers {
			go func() {
				defer wg.Done()
				for p := range pageCh {
					start := p * pageSize
					raw, _, err := r.fetchAPIItemsPage(start, pageSize)
					if err == nil && len(raw) > 0 {
						pages[p] = parseAPIItemsPage(raw, start)
					}
				}
			}()
		}
		wg.Wait()

		all := make([]models.ZoteroEntry, 0, totalResults)
		for _, pg := range pages {
			all = append(all, pg...)
		}
		return all, nil
	}

	// Fallback: sequential pagination when Total-Results header is absent.
	all := parseAPIItemsPage(firstRaw, 0)
	for start := pageSize; start < 10000; start += pageSize {
		raw, _, err := r.fetchAPIItemsPage(start, pageSize)
		if err != nil || len(raw) == 0 {
			break
		}
		all = append(all, parseAPIItemsPage(raw, start)...)
		if len(raw) < pageSize {
			break
		}
	}
	return all, nil
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

// --- Read-Only SQLite Snapshot Fallback (mtime/size cached across calls) ---

type cachedSQLiteSnapshot struct {
	mu         sync.Mutex
	dbModNano  int64
	dbSize     int64
	walModNano int64
	walSize    int64
	tmpDir     string
	db         *sql.DB
}

var (
	sqliteSnapshotsMu sync.Mutex
	sqliteSnapshots   = make(map[string]*cachedSQLiteSnapshot)
)

func getSnapshotEntry(dbPath string) *cachedSQLiteSnapshot {
	sqliteSnapshotsMu.Lock()
	defer sqliteSnapshotsMu.Unlock()
	entry, ok := sqliteSnapshots[dbPath]
	if !ok {
		entry = &cachedSQLiteSnapshot{}
		sqliteSnapshots[dbPath] = entry
	}
	return entry
}

func (r *Reader) withSnapshotDB(fn func(db *sql.DB) error) error {
	if r.dbPath == "" {
		return fmt.Errorf("Zotero Local API (%s) unreachable and no SQLite path configured", r.apiURL)
	}
	dbInfo, err := os.Stat(r.dbPath)
	if err != nil {
		return fmt.Errorf("Zotero Local API (%s) unreachable and zotero.sqlite not found at %s", r.apiURL, r.dbPath)
	}
	var walModNano, walSize int64
	if walInfo, err := os.Stat(r.dbPath + "-wal"); err == nil {
		walModNano = walInfo.ModTime().UnixNano()
		walSize = walInfo.Size()
	}

	entry := getSnapshotEntry(r.dbPath)
	entry.mu.Lock()
	defer entry.mu.Unlock()

	if entry.db == nil ||
		entry.dbModNano != dbInfo.ModTime().UnixNano() ||
		entry.dbSize != dbInfo.Size() ||
		entry.walModNano != walModNano ||
		entry.walSize != walSize {
		// Refresh snapshot copy only when zotero.sqlite or -wal changed on disk.
		tmpDir, err := os.MkdirTemp("", "shoko-zotero-*")
		if err != nil {
			return fmt.Errorf("create temp snapshot dir: %w", err)
		}
		dstDB := filepath.Join(tmpDir, "zotero.sqlite")
		if err := copyFile(r.dbPath, dstDB); err != nil {
			_ = os.RemoveAll(tmpDir)
			return fmt.Errorf("snapshot zotero.sqlite: %w", err)
		}
		for _, suffix := range []string{"-wal", "-shm"} {
			srcSidecar := r.dbPath + suffix
			if _, err := os.Stat(srcSidecar); err == nil {
				_ = copyFile(srcSidecar, dstDB+suffix)
			}
		}
		dsn := fmt.Sprintf("file:%s?mode=ro&_busy_timeout=2000", filepath.ToSlash(dstDB))
		db, err := sql.Open("sqlite", dsn)
		if err != nil {
			_ = os.RemoveAll(tmpDir)
			return fmt.Errorf("open zotero snapshot: %w", err)
		}
		// Replace previous snapshot cleanly.
		if entry.db != nil {
			_ = entry.db.Close()
		}
		if entry.tmpDir != "" {
			_ = os.RemoveAll(entry.tmpDir)
		}
		entry.db = db
		entry.tmpDir = tmpDir
		entry.dbModNano = dbInfo.ModTime().UnixNano()
		entry.dbSize = dbInfo.Size()
		entry.walModNano = walModNano
		entry.walSize = walSize
	}

	return fn(entry.db)
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	return err
}

func (r *Reader) checkStatusSQLite() models.ZoteroStatus {
	st := models.ZoteroStatus{
		Mode:   "sqlite",
		APIURL: r.apiURL,
		DBPath: r.dbPath,
	}
	err := r.withSnapshotDB(func(db *sql.DB) error {
		var itemCount, colCount int
		err := db.QueryRow(`
			SELECT COUNT(*)
			FROM items i
			JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
			LEFT JOIN deletedItems d ON i.itemID = d.itemID
			WHERE d.itemID IS NULL
			  AND it.typeName NOT IN ('attachment', 'note', 'annotation')
		`).Scan(&itemCount)
		if err != nil {
			return err
		}
		_ = db.QueryRow(`SELECT COUNT(*) FROM collections`).Scan(&colCount)
		st.Connected = true
		st.ItemCount = itemCount
		st.CollectionCount = colCount
		return nil
	})
	if err != nil {
		st.Connected = false
		st.Error = err.Error()
	}
	return st
}

func (r *Reader) listCollectionsSQLite() ([]models.ZoteroCollection, error) {
	var cols []models.ZoteroCollection
	err := r.withSnapshotDB(func(db *sql.DB) error {
		rows, err := db.Query(`
			SELECT collectionID, key, collectionName, parentCollectionID
			FROM collections
			ORDER BY collectionName COLLATE NOCASE ASC
		`)
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var c models.ZoteroCollection
			var parent sql.NullInt64
			if err := rows.Scan(&c.ID, &c.Key, &c.Name, &parent); err != nil {
				continue
			}
			if parent.Valid {
				p := int(parent.Int64)
				c.ParentID = &p
			}
			cols = append(cols, c)
		}
		return rows.Err()
	})
	if cols == nil {
		return []models.ZoteroCollection{}, err
	}
	idToKey := make(map[int]string, len(cols))
	for _, c := range cols {
		idToKey[c.ID] = c.Key
	}
	for i := range cols {
		if cols[i].ParentID != nil {
			cols[i].ParentKey = idToKey[*cols[i].ParentID]
		}
	}
	return sortCollectionsHierarchically(cols), err
}

func (r *Reader) searchItemsSQLite(query string, collectionKey string, limit int) ([]models.ZoteroEntry, error) {
	qLower := strings.ToLower(strings.TrimSpace(query))

	var results []models.ZoteroEntry
	err := r.withSnapshotDB(func(db *sql.DB) error {
		// Resolve collectionKey -> collectionID if provided
		targetColID := 0
		if strings.TrimSpace(collectionKey) != "" {
			_ = db.QueryRow(`SELECT collectionID FROM collections WHERE key = ?`, collectionKey).Scan(&targetColID)
		}

		itemRows, err := db.Query(`
			SELECT i.itemID, i.key, it.typeName
			FROM items i
			JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
			LEFT JOIN deletedItems d ON i.itemID = d.itemID
			WHERE d.itemID IS NULL
			  AND it.typeName NOT IN ('attachment', 'note', 'annotation')
			ORDER BY i.dateModified DESC
		`)
		if err != nil {
			return err
		}
		defer itemRows.Close()

		itemsByID := make(map[int]*models.ZoteroEntry)
		var orderedIDs []int
		for itemRows.Next() {
			var id int
			var key, itemType string
			if err := itemRows.Scan(&id, &key, &itemType); err != nil {
				continue
			}
			entry := &models.ZoteroEntry{
				ItemID:        id,
				Key:           key,
				ItemType:      itemType,
				ZoteroURI:     fmt.Sprintf("zotero://select/library/items/%s", key),
				Tags:          []string{},
				CollectionIDs: []int{},
			}
			itemsByID[id] = entry
			orderedIDs = append(orderedIDs, id)
		}

		extraByID := make(map[int]string)
		fieldRows, err := db.Query(`
			SELECT id.itemID, f.fieldName, idv.value
			FROM itemData id
			JOIN fields f ON id.fieldID = f.fieldID
			JOIN itemDataValues idv ON id.valueID = idv.valueID
			WHERE f.fieldName IN ('title', 'date', 'publicationTitle', 'proceedingsTitle', 'conferenceName', 'bookTitle', 'DOI', 'url', 'extra')
		`)
		if err == nil {
			defer fieldRows.Close()
			for fieldRows.Next() {
				var itemID int
				var fieldName, val string
				if err := fieldRows.Scan(&itemID, &fieldName, &val); err != nil {
					continue
				}
				entry, ok := itemsByID[itemID]
				if !ok {
					continue
				}
				switch fieldName {
				case "title":
					entry.Title = val
				case "date":
					entry.Year = extractYear(val)
				case "publicationTitle", "proceedingsTitle", "conferenceName", "bookTitle":
					if entry.Venue == "" {
						entry.Venue = val
					}
				case "DOI":
					entry.DOI = val
				case "url":
					entry.URL = val
				case "extra":
					extraByID[itemID] = val
				}
			}
		}

		creatorsByID := make(map[int][]string)
		firstLastNameByID := make(map[int]string)
		creatorRows, err := db.Query(`
			SELECT ic.itemID, c.firstName, c.lastName
			FROM itemCreators ic
			JOIN creators c ON ic.creatorID = c.creatorID
			ORDER BY ic.itemID, ic.orderIndex ASC
		`)
		if err == nil {
			defer creatorRows.Close()
			for creatorRows.Next() {
				var itemID int
				var first, last string
				if err := creatorRows.Scan(&itemID, &first, &last); err != nil {
					continue
				}
				if _, ok := itemsByID[itemID]; !ok {
					continue
				}
				name := strings.TrimSpace(strings.TrimSpace(first) + " " + strings.TrimSpace(last))
				if name != "" {
					creatorsByID[itemID] = append(creatorsByID[itemID], name)
				}
				if _, exists := firstLastNameByID[itemID]; !exists && strings.TrimSpace(last) != "" {
					firstLastNameByID[itemID] = strings.TrimSpace(last)
				}
			}
		}

		tagRows, err := db.Query(`
			SELECT it.itemID, t.name
			FROM itemTags it
			JOIN tags t ON it.tagID = t.tagID
		`)
		if err == nil {
			defer tagRows.Close()
			for tagRows.Next() {
				var itemID int
				var tagName string
				if err := tagRows.Scan(&itemID, &tagName); err != nil {
					continue
				}
				if entry, ok := itemsByID[itemID]; ok {
					entry.Tags = append(entry.Tags, tagName)
				}
			}
		}

		colRows, err := db.Query(`SELECT itemID, collectionID FROM collectionItems`)
		if err == nil {
			defer colRows.Close()
			for colRows.Next() {
				var itemID, colID int
				if err := colRows.Scan(&itemID, &colID); err != nil {
					continue
				}
				if entry, ok := itemsByID[itemID]; ok {
					entry.CollectionIDs = append(entry.CollectionIDs, colID)
				}
			}
		}

		for _, id := range orderedIDs {
			entry := itemsByID[id]
			if entry.Title == "" {
				continue
			}
			if authors := creatorsByID[id]; len(authors) > 0 {
				if len(authors) > 4 {
					entry.Authors = strings.Join(authors[:3], ", ") + ", et al."
				} else {
					entry.Authors = strings.Join(authors, ", ")
				}
			}
			entry.CiteKey = resolveCiteKey(extraByID[id], firstLastNameByID[id], entry.Year, entry.Title, entry.Key)
			sort.Strings(entry.Tags)

			if targetColID > 0 && !containsInt(entry.CollectionIDs, targetColID) {
				continue
			}
			if qLower != "" && !matchesQuery(entry, qLower) {
				continue
			}

			results = append(results, *entry)
			if len(results) >= limit {
				break
			}
		}
		return nil
	})
	if results == nil {
		results = []models.ZoteroEntry{}
	}
	return results, err
}

var yearRegex = regexp.MustCompile(`\b(19|20)\d{2}\b`)
var citeKeyLineRegex = regexp.MustCompile(`(?im)^Citation Key:\s*([^\s]+)`)
var nonAlphaNumRegex = regexp.MustCompile(`[^a-zA-Z0-9]+`)
var zoteroStopWords = map[string]bool{
	"a": true, "an": true, "the": true, "on": true, "of": true,
	"for": true, "in": true, "towards": true, "toward": true,
}

func extractYear(raw string) string {
	return yearRegex.FindString(raw)
}

func resolveCiteKey(extra, firstAuthorLast, year, title, zoteroKey string) string {
	if extra != "" {
		if m := citeKeyLineRegex.FindStringSubmatch(extra); len(m) > 1 {
			return strings.TrimSpace(m[1])
		}
	}
	authorPart := strings.ToLower(nonAlphaNumRegex.ReplaceAllString(firstAuthorLast, ""))
	if authorPart == "" {
		authorPart = "paper"
	}
	wordPart := ""
	for _, w := range strings.Fields(title) {
		clean := strings.ToLower(nonAlphaNumRegex.ReplaceAllString(w, ""))
		if len(clean) >= 3 && !zoteroStopWords[clean] {
			wordPart = clean
			break
		}
	}
	if year == "" && wordPart == "" {
		return strings.ToLower(zoteroKey)
	}
	return authorPart + year + wordPart
}

func containsInt(slice []int, target int) bool {
	for _, v := range slice {
		if v == target {
			return true
		}
	}
	return false
}

func matchesQuery(e *models.ZoteroEntry, q string) bool {
	if strings.Contains(strings.ToLower(e.Title), q) ||
		strings.Contains(strings.ToLower(e.Authors), q) ||
		strings.Contains(strings.ToLower(e.Venue), q) ||
		strings.Contains(strings.ToLower(e.Year), q) ||
		strings.Contains(strings.ToLower(e.CiteKey), q) ||
		strings.Contains(strings.ToLower(e.DOI), q) {
		return true
	}
	for _, t := range e.Tags {
		if strings.Contains(strings.ToLower(t), q) {
			return true
		}
	}
	return false
}
