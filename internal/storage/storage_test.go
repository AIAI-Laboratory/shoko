package storage

import (
	"os"
	"path/filepath"
	"testing"

	"Shoko/internal/models"
)

func TestStoreCRUDAndMarkdownExperiments(t *testing.T) {
	tmpDir := t.TempDir()
	store, err := NewStore(tmpDir)
	if err != nil {
		t.Fatalf("NewStore failed: %v", err)
	}

	proj, err := store.CreateProject(models.Project{
		Title:     "Graph Neural Compression",
		Objective: "Reduce inference latency by 40%.",
		Venue:     "NeurIPS 2026",
		Datasets:  []models.Dataset{{ID: "cora", Name: "Cora"}},
		Metrics:   []models.MetricDef{{ID: "acc", Name: "Acc", HigherIsBetter: true}},
	})
	if err != nil {
		t.Fatalf("CreateProject failed: %v", err)
	}
	if proj.Slug != "graph-neural-compression" {
		t.Fatalf("unexpected slug: %s", proj.Slug)
	}

	if err := store.SaveRQs(proj.Slug, []models.ResearchQuestion{
		{ID: "RQ1", Title: "Does pruning preserve accuracy?", Status: "investigating"},
	}); err != nil {
		t.Fatalf("SaveRQs failed: %v", err)
	}

	exp, err := store.SaveExperiment(proj.Slug, models.Experiment{
		Name:        "Prune 50% Cora",
		Status:      "done",
		RQIDs:       []string{"RQ1"},
		DatasetID:   "cora",
		MethodName:  "Ours",
		IsOurs:      true,
		Starred:     true,
		Hyperparams: map[string]string{"lr": "1e-3", "ratio": "0.5"},
		Metrics:     map[string]float64{"acc": 84.2},
		Takeaway:    "Matches baseline at half the params.",
		Notes:       "## Detailed Notes\n- Seed 42 converged in 40 epochs.",
	})
	if err != nil {
		t.Fatalf("SaveExperiment failed: %v", err)
	}
	if exp.ID != "exp-001" {
		t.Fatalf("expected exp-001, got %s", exp.ID)
	}

	// Verify Markdown file exists on disk
	mdPath := filepath.Join(tmpDir, "projects", proj.Slug, "experiments", "exp-001.md")
	if _, err := os.Stat(mdPath); err != nil {
		t.Fatalf("expected experiment markdown file at %s: %v", mdPath, err)
	}

	bundle, err := store.LoadProjectBundle(proj.Slug)
	if err != nil {
		t.Fatalf("LoadProjectBundle failed: %v", err)
	}
	if len(bundle.RQs) != 1 || bundle.RQs[0].ID != "RQ1" {
		t.Fatalf("expected 1 RQ, got %+v", bundle.RQs)
	}
	if len(bundle.Experiments) != 1 {
		t.Fatalf("expected 1 experiment, got %d", len(bundle.Experiments))
	}
	gotExp := bundle.Experiments[0]
	if gotExp.Metrics["acc"] != 84.2 || gotExp.Hyperparams["lr"] != "1e-3" {
		t.Fatalf("experiment frontmatter mismatch: %+v", gotExp)
	}
	if gotExp.Notes != "## Detailed Notes\n- Seed 42 converged in 40 epochs." {
		t.Fatalf("experiment markdown body mismatch: %q", gotExp.Notes)
	}
}
