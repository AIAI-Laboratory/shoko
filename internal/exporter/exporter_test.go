package exporter

import (
	"strings"
	"testing"

	"Shoko/internal/models"
)

func TestBuildComparisonMatrixAndLaTeX(t *testing.T) {
	bundle := models.ProjectBundle{
		Project: models.Project{
			Title: "Test Benchmark",
			Datasets: []models.Dataset{
				{ID: "d1", Name: "HotpotQA"},
			},
			Metrics: []models.MetricDef{
				{ID: "f1", Name: "F1", HigherIsBetter: true},
				{ID: "lat", Name: "Latency", HigherIsBetter: false},
			},
		},
		Baselines: []models.Baseline{
			{
				ID:      "b1",
				Name:    "BaselineA",
				CiteKey: "alice2024a",
				Results: []models.BaselineResult{
					{DatasetID: "d1", MetricID: "f1", Value: 60.0, Source: "reported"},
					{DatasetID: "d1", MetricID: "lat", Value: 200, Source: "reported"},
				},
			},
			{
				ID:      "b2",
				Name:    "BaselineB",
				CiteKey: "bob2024b",
				Results: []models.BaselineResult{
					{DatasetID: "d1", MetricID: "f1", Value: 63.5, Source: "reported"},
					{DatasetID: "d1", MetricID: "lat", Value: 300, Source: "reported"},
				},
			},
		},
		Experiments: []models.Experiment{
			{
				ID:         "exp-001",
				Name:       "Run 1",
				DatasetID:  "d1",
				MethodName: "Ours",
				IsOurs:     true,
				Starred:    true,
				Metrics:    map[string]float64{"f1": 65.2, "lat": 180},
			},
		},
	}

	matrix := BuildComparisonMatrix(bundle)
	if len(matrix.Rows) != 3 {
		t.Fatalf("expected 3 rows, got %d", len(matrix.Rows))
	}

	// Ours should be last and best on both F1 (higher) and Latency (lower)
	ours := matrix.Rows[2]
	if !ours.IsOurs {
		t.Fatalf("expected Ours row at bottom")
	}
	if !ours.Cells[CellKey("d1", "f1")].IsBest {
		t.Fatalf("expected Ours F1 to be best")
	}
	if !ours.Cells[CellKey("d1", "lat")].IsBest {
		t.Fatalf("expected Ours Latency to be best (lower is better)")
	}
	if !matrix.Rows[1].Cells[CellKey("d1", "f1")].IsSecondBest {
		t.Fatalf("expected BaselineB F1 to be second best")
	}
	if !matrix.Rows[0].Cells[CellKey("d1", "lat")].IsSecondBest {
		t.Fatalf("expected BaselineA Latency to be second best")
	}

	latex := ExportLaTeX(bundle.Project.Title, matrix)
	for _, needle := range []string{
		`\toprule`,
		`\textbf{65.20}`,
		`\underline{63.50}`,
		`\cite{alice2024a}`,
		`\textbf{Ours}`,
		`\bottomrule`,
	} {
		if !strings.Contains(latex, needle) {
			t.Errorf("expected LaTeX output to contain %q, got:\n%s", needle, latex)
		}
	}
}
