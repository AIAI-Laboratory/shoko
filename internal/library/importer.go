package library

import (
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"Shoko/internal/models"
)

var (
	arxivIDRegex  = regexp.MustCompile(`(?i)(?:arxiv[:/]|arxiv\.org/(?:abs|pdf)/)?(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?`)
	doiRegex      = regexp.MustCompile(`(?i)(10\.\d{4,9}/[-._;()/:A-Z0-9]+)`)
	nonAlphaRegex = regexp.MustCompile(`[^a-zA-Z0-9]+`)
	yearOnlyRegex = regexp.MustCompile(`\b(19|20)\d{2}\b`)
	htmlTagRegex  = regexp.MustCompile(`<[^>]+>`)
	citeStopWords = map[string]bool{
		"a": true, "an": true, "the": true, "on": true, "of": true,
		"for": true, "in": true, "with": true, "via": true, "towards": true, "toward": true,
	}
)

func GenerateCiteKey(authors, year, title string) string {
	firstAuthor := "paper"
	if strings.TrimSpace(authors) != "" {
		firstChunk := strings.Split(authors, ",")[0]
		if strings.Contains(authors, " and ") && !strings.Contains(authors, ",") {
			firstChunk = strings.Split(authors, " and ")[0]
		}
		parts := strings.Fields(strings.TrimSpace(firstChunk))
		if len(parts) > 0 {
			cand := strings.ToLower(nonAlphaRegex.ReplaceAllString(parts[len(parts)-1], ""))
			if cand != "" && cand != "al" {
				firstAuthor = cand
			}
		}
	}
	word := ""
	for _, w := range strings.Fields(title) {
		clean := strings.ToLower(nonAlphaRegex.ReplaceAllString(w, ""))
		if len(clean) >= 3 && !citeStopWords[clean] {
			word = clean
			break
		}
	}
	return firstAuthor + strings.TrimSpace(year) + word
}

// FetchByIdentifier resolves an arXiv ID/URL or DOI into a LibraryPaper and optional PDF bytes.
func FetchByIdentifier(identifier string, client *http.Client) (models.LibraryPaper, []byte, error) {
	if client == nil {
		client = &http.Client{Timeout: 25 * time.Second}
	}
	raw := strings.TrimSpace(identifier)
	if raw == "" {
		return models.LibraryPaper{}, nil, fmt.Errorf("identifier is empty")
	}

	// Check arXiv first (handle 10.48550/arXiv.XXXX.XXXXX as arXiv too!)
	if m := arxivIDRegex.FindStringSubmatch(raw); len(m) > 1 && !strings.HasPrefix(strings.ToLower(raw), "10.") || strings.Contains(strings.ToLower(raw), "arxiv") {
		if len(m) > 1 {
			return fetchArxiv(m[1], client)
		}
	}

	if m := doiRegex.FindStringSubmatch(raw); len(m) > 1 {
		doi := strings.TrimRight(m[1], ".,;)")
		return fetchDOI(doi, client)
	}

	return models.LibraryPaper{}, nil, fmt.Errorf("could not recognize an arXiv ID (e.g. 2402.12345) or DOI (e.g. 10.18653/...)")
}

type arxivFeed struct {
	Entries []struct {
		ID        string `xml:"id"`
		Published string `xml:"published"`
		Title     string `xml:"title"`
		Summary   string `xml:"summary"`
		Authors   []struct {
			Name string `xml:"name"`
		} `xml:"author"`
	} `xml:"entry"`
}

func fetchArxiv(arxivID string, client *http.Client) (models.LibraryPaper, []byte, error) {
	// Fetch metadata and PDF concurrently (~2x faster).
	pdfCh := make(chan []byte, 1)
	go func() {
		var pdfBytes []byte
		pdfReq, err := http.NewRequest("GET", "https://arxiv.org/pdf/"+arxivID+".pdf", nil)
		if err == nil {
			pdfReq.Header.Set("User-Agent", "ShokoResearchApp/1.0")
			if pdfResp, err := client.Do(pdfReq); err == nil {
				defer pdfResp.Body.Close()
				if pdfResp.StatusCode == http.StatusOK {
					if data, err := io.ReadAll(io.LimitReader(pdfResp.Body, 100<<20)); err == nil && len(data) > 4 && string(data[:4]) == "%PDF" {
						pdfBytes = data
					}
				} else {
					_, _ = io.Copy(io.Discard, pdfResp.Body)
				}
			}
		}
		pdfCh <- pdfBytes
	}()

	apiURL := "https://export.arxiv.org/api/query?id_list=" + url.QueryEscape(arxivID)
	req, err := http.NewRequest("GET", apiURL, nil)
	if err != nil {
		return models.LibraryPaper{}, nil, err
	}
	req.Header.Set("User-Agent", "ShokoResearchApp/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return models.LibraryPaper{}, nil, fmt.Errorf("query arXiv API: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return models.LibraryPaper{}, nil, err
	}

	var feed arxivFeed
	if err := xml.Unmarshal(body, &feed); err != nil || len(feed.Entries) == 0 {
		return models.LibraryPaper{}, nil, fmt.Errorf("no arXiv entry found for %s", arxivID)
	}
	entry := feed.Entries[0]
	title := collapseSpace(entry.Title)
	if title == "" || strings.EqualFold(title, "Error") {
		return models.LibraryPaper{}, nil, fmt.Errorf("arXiv ID %s not found", arxivID)
	}

	authorList := make([]string, 0, len(entry.Authors))
	for _, a := range entry.Authors {
		if n := strings.TrimSpace(a.Name); n != "" {
			authorList = append(authorList, n)
		}
	}
	authors := strings.Join(authorList, ", ")
	year := yearOnlyRegex.FindString(entry.Published)

	p := models.LibraryPaper{
		ItemType: "misc",
		Title:    title,
		Authors:  authors,
		Year:     year,
		Venue:    "arXiv:" + arxivID,
		ArxivID:  arxivID,
		DOI:      "10.48550/arXiv." + arxivID,
		URL:      "https://arxiv.org/abs/" + arxivID,
		Abstract: collapseSpace(entry.Summary),
	}
	p.CiteKey = GenerateCiteKey(p.Authors, p.Year, p.Title)
	p.BibTeX = FormatBibTeX(p)

	return p, <-pdfCh, nil
}

type crossrefResp struct {
	Message struct {
		Type           string   `json:"type"`
		Title          []string `json:"title"`
		ContainerTitle []string `json:"container-title"`
		Abstract       string   `json:"abstract"`
		URL            string   `json:"URL"`
		Author         []struct {
			Given  string `json:"given"`
			Family string `json:"family"`
			Name   string `json:"name"`
		} `json:"author"`
		Published struct {
			DateParts [][]int `json:"date-parts"`
		} `json:"published"`
		Issued struct {
			DateParts [][]int `json:"date-parts"`
		} `json:"issued"`
	} `json:"message"`
}

func fetchDOI(doi string, client *http.Client) (models.LibraryPaper, []byte, error) {
	// Fetch official BibTeX via doi.org concurrently with Crossref metadata.
	bibCh := make(chan string, 1)
	go func() {
		var out string
		bibReq, err := http.NewRequest("GET", "https://doi.org/"+doi, nil)
		if err == nil {
			bibReq.Header.Set("Accept", "application/x-bibtex")
			bibReq.Header.Set("User-Agent", "ShokoResearchApp/1.0")
			if bibResp, err := client.Do(bibReq); err == nil {
				defer bibResp.Body.Close()
				if bibResp.StatusCode == http.StatusOK {
					if rawBib, err := io.ReadAll(io.LimitReader(bibResp.Body, 1<<20)); err == nil && strings.Contains(string(rawBib), "@") {
						out = strings.TrimSpace(string(rawBib))
					}
				} else {
					_, _ = io.Copy(io.Discard, bibResp.Body)
				}
			}
		}
		bibCh <- out
	}()

	apiURL := "https://api.crossref.org/works/" + url.PathEscape(doi)
	req, err := http.NewRequest("GET", apiURL, nil)
	if err != nil {
		return models.LibraryPaper{}, nil, err
	}
	req.Header.Set("User-Agent", "ShokoResearchApp/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return models.LibraryPaper{}, nil, fmt.Errorf("query Crossref DOI: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		_, _ = io.Copy(io.Discard, resp.Body)
		return models.LibraryPaper{}, nil, fmt.Errorf("DOI %s not found (HTTP %d)", doi, resp.StatusCode)
	}

	var cr crossrefResp
	if err := json.NewDecoder(resp.Body).Decode(&cr); err != nil {
		return models.LibraryPaper{}, nil, err
	}

	msg := cr.Message
	title := ""
	if len(msg.Title) > 0 {
		title = collapseSpace(msg.Title[0])
	}
	venue := ""
	if len(msg.ContainerTitle) > 0 {
		venue = collapseSpace(msg.ContainerTitle[0])
	}
	authors := make([]string, 0, len(msg.Author))
	for _, a := range msg.Author {
		n := strings.TrimSpace(a.Name)
		if n == "" {
			n = strings.TrimSpace(strings.TrimSpace(a.Given) + " " + strings.TrimSpace(a.Family))
		}
		if n != "" {
			authors = append(authors, n)
		}
	}
	year := ""
	if len(msg.Issued.DateParts) > 0 && len(msg.Issued.DateParts[0]) > 0 {
		year = fmt.Sprintf("%d", msg.Issued.DateParts[0][0])
	} else if len(msg.Published.DateParts) > 0 && len(msg.Published.DateParts[0]) > 0 {
		year = fmt.Sprintf("%d", msg.Published.DateParts[0][0])
	}

	itemType := "article"
	if strings.Contains(msg.Type, "proceedings") {
		itemType = "inproceedings"
	} else if strings.Contains(msg.Type, "book") {
		itemType = "book"
	}

	abstract := collapseSpace(htmlTagRegex.ReplaceAllString(msg.Abstract, " "))

	p := models.LibraryPaper{
		ItemType: itemType,
		Title:    title,
		Authors:  strings.Join(authors, ", "),
		Year:     year,
		Venue:    venue,
		DOI:      doi,
		URL:      "https://doi.org/" + doi,
		Abstract: abstract,
	}
	p.CiteKey = GenerateCiteKey(p.Authors, p.Year, p.Title)

	p.BibTeX = <-bibCh
	if p.BibTeX == "" {
		p.BibTeX = FormatBibTeX(p)
	}

	return p, nil, nil
}

func collapseSpace(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

// --- BibTeX Parser & Generator ---

var bibEntryHeaderRegex = regexp.MustCompile(`(?i)@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,`)

func ParseBibTeX(input string) []models.LibraryPaper {
	var papers []models.LibraryPaper
	locs := bibEntryHeaderRegex.FindAllStringSubmatchIndex(input, -1)
	for i, loc := range locs {
		entryStart := loc[0]
		entryEnd := len(input)
		if i+1 < len(locs) {
			entryEnd = locs[i+1][0]
		}
		rawEntry := strings.TrimSpace(input[entryStart:entryEnd])
		entryType := strings.ToLower(input[loc[2]:loc[3]])
		if entryType == "comment" || entryType == "string" || entryType == "preamble" {
			continue
		}
		citeKey := strings.TrimSpace(input[loc[4]:loc[5]])
		body := input[loc[1]:entryEnd]

		fields := parseBibFields(body)
		title := cleanBibValue(fields["title"])
		if title == "" {
			continue
		}
		authors := cleanBibAuthors(cleanBibValue(fields["author"]))
		year := yearOnlyRegex.FindString(fields["year"])
		if year == "" {
			year = yearOnlyRegex.FindString(fields["date"])
		}
		venue := firstStr(
			cleanBibValue(fields["booktitle"]),
			cleanBibValue(fields["journal"]),
			cleanBibValue(fields["publisher"]),
		)

		normType := "article"
		switch entryType {
		case "inproceedings", "conference":
			normType = "inproceedings"
		case "book", "incollection":
			normType = "book"
		case "misc", "techreport", "unpublished":
			normType = "misc"
		}

		p := models.LibraryPaper{
			CiteKey:  citeKey,
			ItemType: normType,
			Title:    title,
			Authors:  authors,
			Year:     year,
			Venue:    venue,
			DOI:      cleanBibValue(fields["doi"]),
			ArxivID:  cleanBibValue(fields["eprint"]),
			URL:      cleanBibValue(fields["url"]),
			Abstract: cleanBibValue(fields["abstract"]),
			BibTeX:   rawEntry,
		}
		if p.CiteKey == "" {
			p.CiteKey = GenerateCiteKey(p.Authors, p.Year, p.Title)
		}
		papers = append(papers, p)
	}
	return papers
}

func parseBibFields(body string) map[string]string {
	out := make(map[string]string)
	i := 0
	n := len(body)
	for i < n {
		// Skip whitespace and commas
		for i < n && (body[i] == ' ' || body[i] == '\t' || body[i] == '\n' || body[i] == '\r' || body[i] == ',') {
			i++
		}
		if i >= n || body[i] == '}' {
			break
		}
		// Read key
		keyStart := i
		for i < n && body[i] != '=' && body[i] != '}' && body[i] != '\n' {
			i++
		}
		if i >= n || body[i] != '=' {
			break
		}
		key := strings.ToLower(strings.TrimSpace(body[keyStart:i]))
		i++ // skip '='
		for i < n && (body[i] == ' ' || body[i] == '\t' || body[i] == '\n' || body[i] == '\r') {
			i++
		}
		if i >= n {
			break
		}

		var val string
		if body[i] == '{' {
			depth := 0
			start := i + 1
			for i < n {
				if body[i] == '{' {
					depth++
				} else if body[i] == '}' {
					depth--
					if depth == 0 {
						val = body[start:i]
						i++
						break
					}
				}
				i++
			}
		} else if body[i] == '"' {
			i++
			start := i
			for i < n {
				if body[i] == '"' && body[i-1] != '\\' {
					val = body[start:i]
					i++
					break
				}
				i++
			}
		} else {
			start := i
			for i < n && body[i] != ',' && body[i] != '}' && body[i] != '\n' {
				i++
			}
			val = strings.TrimSpace(body[start:i])
		}
		if key != "" {
			out[key] = val
		}
	}
	return out
}

func cleanBibValue(s string) string {
	s = strings.ReplaceAll(s, "{", "")
	s = strings.ReplaceAll(s, "}", "")
	return collapseSpace(s)
}

func cleanBibAuthors(s string) string {
	if s == "" {
		return ""
	}
	parts := strings.Split(s, " and ")
	var cleaned []string
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		if strings.Contains(p, ",") {
			sub := strings.SplitN(p, ",", 2)
			p = strings.TrimSpace(sub[1]) + " " + strings.TrimSpace(sub[0])
		}
		cleaned = append(cleaned, collapseSpace(p))
	}
	return strings.Join(cleaned, ", ")
}

func firstStr(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

// FormatBibTeX builds a clean Overleaf-ready BibTeX entry for a LibraryPaper.
func FormatBibTeX(p models.LibraryPaper) string {
	citeKey := strings.TrimSpace(p.CiteKey)
	if citeKey == "" {
		citeKey = GenerateCiteKey(p.Authors, p.Year, p.Title)
	}
	if trimmedBib := strings.TrimSpace(p.BibTeX); trimmedBib != "" {
		// Ensure citekey in stored BibTeX stays synced with p.CiteKey (single-pass regex).
		if loc := bibEntryHeaderRegex.FindStringSubmatchIndex(trimmedBib); loc != nil && len(loc) >= 6 {
			var sb strings.Builder
			sb.Grow(len(trimmedBib) + len(citeKey))
			sb.WriteString(trimmedBib[:loc[0]])
			sb.WriteByte('@')
			sb.WriteString(trimmedBib[loc[2]:loc[3]])
			sb.WriteByte('{')
			sb.WriteString(citeKey)
			sb.WriteByte(',')
			sb.WriteString(trimmedBib[loc[1]:])
			return sb.String()
		}
		return trimmedBib
	}

	entryType := p.ItemType
	if entryType == "" {
		entryType = "article"
	}

	// Format authors separated by " and " for BibTeX
	bibAuthors := p.Authors
	if strings.Contains(p.Authors, ",") && !strings.Contains(p.Authors, " and ") {
		chunks := strings.Split(p.Authors, ",")
		trimmed := make([]string, 0, len(chunks))
		for _, c := range chunks {
			c = strings.TrimSpace(c)
			if c != "" && !strings.EqualFold(c, "et al.") {
				trimmed = append(trimmed, c)
			}
		}
		bibAuthors = strings.Join(trimmed, " and ")
	}

	var sb strings.Builder
	sb.Grow(128 + len(p.Title) + len(bibAuthors) + len(p.Venue))
	sb.WriteByte('@')
	sb.WriteString(entryType)
	sb.WriteByte('{')
	sb.WriteString(citeKey)
	sb.WriteString(",\n  title = {")
	sb.WriteString(p.Title)
	sb.WriteString("},\n")
	if bibAuthors != "" {
		sb.WriteString("  author = {")
		sb.WriteString(bibAuthors)
		sb.WriteString("},\n")
	}
	if p.Year != "" {
		sb.WriteString("  year = {")
		sb.WriteString(p.Year)
		sb.WriteString("},\n")
	}
	if p.Venue != "" {
		if entryType == "inproceedings" {
			sb.WriteString("  booktitle = {")
		} else {
			sb.WriteString("  journal = {")
		}
		sb.WriteString(p.Venue)
		sb.WriteString("},\n")
	}
	if p.ArxivID != "" {
		sb.WriteString("  eprint = {")
		sb.WriteString(p.ArxivID)
		sb.WriteString("},\n  archivePrefix = {arXiv},\n")
	}
	if p.DOI != "" {
		sb.WriteString("  doi = {")
		sb.WriteString(p.DOI)
		sb.WriteString("},\n")
	}
	if p.URL != "" {
		sb.WriteString("  url = {")
		sb.WriteString(p.URL)
		sb.WriteString("},\n")
	}
	sb.WriteByte('}')
	return sb.String()
}

func ExportBibTeX(papers []models.LibraryPaper) string {
	blocks := make([]string, 0, len(papers))
	for _, p := range papers {
		blocks = append(blocks, FormatBibTeX(p))
	}
	return strings.Join(blocks, "\n\n") + "\n"
}
