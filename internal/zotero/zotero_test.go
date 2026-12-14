package zotero

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"
)

type roundTripFunc func(req *http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return f(req)
}

func TestZoteroLocalHTTPAPI(t *testing.T) {
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/users/0/collections":
			w.Header().Set("Total-Results", "1")
			w.Write([]byte(`[{"key":"COL1","data":{"name":"LLM Core"}}]`))
		case "/api/users/0/items/top", "/api/users/0/collections/COL1/items/top":
			w.Header().Set("Total-Results", "1")
			w.Write([]byte(`[{
				"key":"ABCD1234",
				"data":{
					"key":"ABCD1234",
					"itemType":"conferencePaper",
					"title":"Attention Is All You Need",
					"creators":[{"firstName":"Ashish","lastName":"Vaswani"}],
					"date":"2017-06-12",
					"proceedingsTitle":"NeurIPS 2017",
					"extra":"Citation Key: vaswani2017attention",
					"tags":[{"tag":"transformer"}]
				}
			}]`))
		case "/api/users/0/items/ABCD1234/children":
			w.Write([]byte(`[{"key":"PDFKEY99","data":{"key":"PDFKEY99","itemType":"attachment","contentType":"application/pdf","filename":"attention.pdf"}}]`))
		case "/api/users/0/items/PDFKEY99/children":
			w.Write([]byte(`[{"key":"ANN1","data":{"key":"ANN1","itemType":"annotation","annotationType":"highlight","annotationText":"Self-attention replaces recurrence.","annotationComment":"Key motivation for RQ1","annotationPageLabel":"2"}}]`))
		default:
			http.NotFound(w, r)
		}
	})

	reader := NewReader("http://localhost:23119/api", "")
	reader.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)
			return rec.Result(), nil
		}),
	}
	st := reader.CheckStatus()
	if !st.Connected || st.Mode != "api" || st.ItemCount != 1 || st.CollectionCount != 1 {
		t.Fatalf("unexpected api status: %+v", st)
	}

	cols, err := reader.ListCollections()
	if err != nil || len(cols) != 1 || cols[0].Key != "COL1" {
		t.Fatalf("unexpected collections: %+v, err=%v", cols, err)
	}

	items, err := reader.SearchItems("attention", "COL1", 20)
	if err != nil || len(items) != 1 {
		t.Fatalf("unexpected items: %+v, err=%v", items, err)
	}
	if items[0].CiteKey != "vaswani2017attention" || items[0].ZoteroURI != "zotero://select/library/items/ABCD1234" {
		t.Fatalf("unexpected item fields: %+v", items[0])
	}

	details, err := reader.GetPaperDetails("ABCD1234")
	if err != nil {
		t.Fatalf("GetPaperDetails failed: %v", err)
	}
	if details.PDFAttachKey != "PDFKEY99" || details.PDFURI != "zotero://open-pdf/library/items/PDFKEY99" {
		t.Fatalf("unexpected pdf details: %+v", details)
	}
	if len(details.Annotations) != 1 || details.Annotations[0].Page != "2" || details.Annotations[0].Comment != "Key motivation for RQ1" {
		t.Fatalf("unexpected annotations: %+v", details.Annotations)
	}
}

func TestZoteroSQLiteFallback(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "zotero.sqlite")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open mock zotero db: %v", err)
	}
	schema := `
		CREATE TABLE itemTypes (itemTypeID INTEGER PRIMARY KEY, typeName TEXT);
		CREATE TABLE items (itemID INTEGER PRIMARY KEY, itemTypeID INTEGER, key TEXT, dateModified TEXT);
		CREATE TABLE deletedItems (itemID INTEGER PRIMARY KEY);
		CREATE TABLE fields (fieldID INTEGER PRIMARY KEY, fieldName TEXT);
		CREATE TABLE itemDataValues (valueID INTEGER PRIMARY KEY, value TEXT);
		CREATE TABLE itemData (itemID INTEGER, fieldID INTEGER, valueID INTEGER);
		CREATE TABLE creators (creatorID INTEGER PRIMARY KEY, firstName TEXT, lastName TEXT);
		CREATE TABLE itemCreators (itemID INTEGER, creatorID INTEGER, orderIndex INTEGER);
		CREATE TABLE tags (tagID INTEGER PRIMARY KEY, name TEXT);
		CREATE TABLE itemTags (itemID INTEGER, tagID INTEGER);
		CREATE TABLE collections (collectionID INTEGER PRIMARY KEY, key TEXT, collectionName TEXT, parentCollectionID INTEGER);
		CREATE TABLE collectionItems (collectionID INTEGER, itemID INTEGER);

		INSERT INTO itemTypes VALUES (1, 'conferencePaper'), (2, 'attachment');
		INSERT INTO items VALUES (10, 1, 'ABCD1234', '2026-01-01'), (11, 2, 'ATT999', '2026-01-01');
		INSERT INTO fields VALUES (1, 'title'), (2, 'date'), (3, 'proceedingsTitle'), (4, 'extra');
		INSERT INTO itemDataValues VALUES
			(1, 'Attention Is All You Need'),
			(2, '2017-06-12'),
			(3, 'NeurIPS 2017'),
			(4, 'Citation Key: vaswani2017attention');
		INSERT INTO itemData VALUES (10, 1, 1), (10, 2, 2), (10, 3, 3), (10, 4, 4);
		INSERT INTO creators VALUES (1, 'Ashish', 'Vaswani'), (2, 'Noam', 'Shazeer');
		INSERT INTO itemCreators VALUES (10, 1, 0), (10, 2, 1);
		INSERT INTO tags VALUES (1, 'transformer');
		INSERT INTO itemTags VALUES (10, 1);
		INSERT INTO collections VALUES (1, 'COL1', 'LLM Core', NULL);
		INSERT INTO collectionItems VALUES (1, 10);
	`
	if _, err := db.Exec(schema); err != nil {
		t.Fatalf("seed mock zotero schema: %v", err)
	}
	db.Close()

	// Point API URL to an unreachable port to trigger SQLite fallback
	reader := NewReader("http://127.0.0.1:1", dbPath)
	st := reader.CheckStatus()
	if !st.Connected || st.Mode != "sqlite" || st.ItemCount != 1 || st.CollectionCount != 1 {
		t.Fatalf("unexpected zotero sqlite status: %+v", st)
	}

	items, err := reader.SearchItems("attention", "COL1", 20)
	if err != nil {
		t.Fatalf("SearchItems failed: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("expected 1 item, got %d", len(items))
	}
	got := items[0]
	if got.CiteKey != "vaswani2017attention" || got.Year != "2017" || got.ZoteroURI != "zotero://select/library/items/ABCD1234" {
		t.Fatalf("unexpected zotero item: %+v", got)
	}
}
