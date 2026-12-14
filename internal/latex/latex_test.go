package latex

import (
	"strings"
	"testing"
)

func TestManagerCRUDAndHistory(t *testing.T) {
	dir := t.TempDir()
	mgr, err := NewManager(dir)
	if err != nil {
		t.Fatal(err)
	}

	doc, err := mgr.CreateDoc("ACL 2027 Paper", "conference", "adaptive-rag", []string{"ACL", "PhD"})
	if err != nil {
		t.Fatal(err)
	}
	if doc.ID == "" || doc.MainFile != "main.tex" || doc.ProjectSlug != "adaptive-rag" {
		t.Fatalf("unexpected doc: %+v", doc)
	}

	docs, err := mgr.ListDocs()
	if err != nil || len(docs) != 1 || len(docs[0].Tags) != 2 {
		t.Fatalf("expected 1 doc with 2 tags, got %+v (%v)", docs, err)
	}

	// Update content & create a labeled version
	if err := mgr.WriteFile(doc.ID, "main.tex", `\section{V1 Content}`); err != nil {
		t.Fatal(err)
	}
	v1, err := mgr.CreateVersion(doc.ID, "v1.0 Submission", "Camera ready", false)
	if err != nil {
		t.Fatal(err)
	}

	// Overwrite with V2 content
	if err := mgr.WriteFile(doc.ID, "main.tex", `\section{V2 Broken}`); err != nil {
		t.Fatal(err)
	}

	// Preview V1
	preview, err := mgr.PreviewVersionFile(doc.ID, v1.ID, "main.tex")
	if err != nil || !strings.Contains(preview, "V1 Content") {
		t.Fatalf("preview mismatch: %q (%v)", preview, err)
	}

	// Restore V1
	if err := mgr.RestoreVersion(doc.ID, v1.ID); err != nil {
		t.Fatal(err)
	}
	restored, err := mgr.ReadFile(doc.ID, "main.tex")
	if err != nil || restored != `\section{V1 Content}` {
		t.Fatalf("restore mismatch: %q (%v)", restored, err)
	}

	versions, err := mgr.ListVersions(doc.ID)
	if err != nil || len(versions) < 2 {
		t.Fatalf("expected multiple versions including backup, got %d (%v)", len(versions), err)
	}
	if versions[0].ID == v1.ID {
		t.Fatal("restore backup reused the ID of the version being restored")
	}
	backup, err := mgr.PreviewVersionFile(doc.ID, versions[0].ID, "main.tex")
	if err != nil || backup != `\section{V2 Broken}` {
		t.Fatalf("restore backup mismatch: %q (%v)", backup, err)
	}

	// Path traversal must be rejected
	if _, err := mgr.ReadFile(doc.ID, "../../etc/passwd"); err == nil {
		t.Fatal("expected path traversal to fail")
	}

	if err := mgr.DeleteDoc(doc.ID); err != nil {
		t.Fatal(err)
	}
	docs, _ = mgr.ListDocs()
	if len(docs) != 0 {
		t.Fatalf("expected 0 docs after delete, got %d", len(docs))
	}
}
