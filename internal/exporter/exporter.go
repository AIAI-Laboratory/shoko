package exporter

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"

	"Shoko/internal/models"
)

func CellKey(datasetID, metricID string) string {
	return datasetID + "::" + metricID
}

// BuildComparisonMatrix merges recorded Baselines and Starred Experiments into
// a unified multi-dataset benchmark table with automatic Best and Second-Best ranking.
func BuildComparisonMatrix(bundle models.ProjectBundle) models.ComparisonMatrix {
	matrix := models.ComparisonMatrix{
		Datasets: bundle.Project.Datasets,
		Metrics:  bundle.Project.Metrics,
		Rows:     []models.MatrixRow{},
	}
	if matrix.Datasets == nil {
		matrix.Datasets = []models.Dataset{}
	}
	if matrix.Metrics == nil {
		matrix.Metrics = []models.MetricDef{}
	}

	// 1. Add baseline rows
	rowByName := make(map[string]int)
	for _, b := range bundle.Baselines {
		cells := make(map[string]models.MatrixCell)
		for _, r := range b.Results {
			cells[CellKey(r.DatasetID, r.MetricID)] = models.MatrixCell{
				HasValue:     true,
				Value:        r.Value,
				Source:       r.Source,
				ExperimentID: r.ExperimentID,
			}
		}
		row := models.MatrixRow{
			ID:      b.ID,
			Name:    b.Name,
			CiteKey: b.CiteKey,
			Year:    b.Year,
			IsOurs:  b.IsOurs,
			Cells:   cells,
		}
		rowByName[strings.ToLower(strings.TrimSpace(b.Name))] = len(matrix.Rows)
		matrix.Rows = append(matrix.Rows, row)
	}

	// 2. Merge starred experiments (group by MethodName, or fallback to "Ours")
	for _, exp := range bundle.Experiments {
		if !exp.Starred || exp.DatasetID == "" {
			continue
		}
		method := strings.TrimSpace(exp.MethodName)
		if method == "" {
			if exp.IsOurs {
				method = "Ours"
			} else {
				method = exp.Name
			}
		}
		key := strings.ToLower(method)
		idx, exists := rowByName[key]
		if !exists {
			idx = len(matrix.Rows)
			rowByName[key] = idx
			matrix.Rows = append(matrix.Rows, models.MatrixRow{
				ID:     "exp-group-" + strconv.Itoa(idx),
				Name:   method,
				IsOurs: exp.IsOurs,
				Cells:  make(map[string]models.MatrixCell),
			})
		}
		if exp.IsOurs {
			matrix.Rows[idx].IsOurs = true
		}
		for metricID, val := range exp.Metrics {
			ck := CellKey(exp.DatasetID, metricID)
			matrix.Rows[idx].Cells[ck] = models.MatrixCell{
				HasValue:     true,
				Value:        val,
				Source:       "experiment",
				ExperimentID: exp.ID,
			}
		}
	}

	// Sort: Baselines first, Our methods at the bottom (paper convention)
	sort.SliceStable(matrix.Rows, func(i, j int) bool {
		if matrix.Rows[i].IsOurs != matrix.Rows[j].IsOurs {
			return !matrix.Rows[i].IsOurs
		}
		return false
	})

	// 3. Rank Best & Second-Best per (Dataset, Metric) column
	for _, ds := range matrix.Datasets {
		for _, m := range matrix.Metrics {
			ck := CellKey(ds.ID, m.ID)
			var vals []float64
			for _, row := range matrix.Rows {
				if c, ok := row.Cells[ck]; ok && c.HasValue {
					vals = append(vals, c.Value)
				}
			}
			if len(vals) == 0 {
				continue
			}
			sort.Float64s(vals)
			if m.HigherIsBetter {
				for i, j := 0, len(vals)-1; i < j; i, j = i+1, j-1 {
					vals[i], vals[j] = vals[j], vals[i]
				}
			}
			bestVal := vals[0]
			hasSecond := false
			var secondVal float64
			for _, v := range vals[1:] {
				if math.Abs(v-bestVal) > 1e-9 {
					secondVal = v
					hasSecond = true
					break
				}
			}

			for rIdx := range matrix.Rows {
				c, ok := matrix.Rows[rIdx].Cells[ck]
				if !ok || !c.HasValue {
					continue
				}
				if math.Abs(c.Value-bestVal) <= 1e-9 {
					c.IsBest = true
				} else if hasSecond && math.Abs(c.Value-secondVal) <= 1e-9 {
					c.IsSecondBest = true
				}
				matrix.Rows[rIdx].Cells[ck] = c
			}
		}
	}

	return matrix
}

func formatNumber(v float64) string {
	if math.Abs(v-math.Round(v)) < 1e-6 {
		return fmt.Sprintf("%.0f", v)
	}
	return strconv.FormatFloat(v, 'f', 2, 64)
}

var latexEscaper = strings.NewReplacer(
	`\`, `\textbackslash{}`,
	`_`, `\_`,
	`%`, `\%`,
	`&`, `\&`,
	`#`, `\#`,
)

func escapeLatex(s string) string {
	return latexEscaper.Replace(s)
}

// ExportLaTeX generates a publication-ready booktabs LaTeX table ready to paste into Overleaf.
func ExportLaTeX(projectTitle string, matrix models.ComparisonMatrix) string {
	if len(matrix.Datasets) == 0 || len(matrix.Metrics) == 0 {
		return "% Add datasets and metrics to generate a comparison table."
	}

	numMetrics := len(matrix.Metrics)
	totalCols := len(matrix.Datasets) * numMetrics
	colSpec := "l" + strings.Repeat("c", totalCols)

	var sb strings.Builder
	sb.WriteString("\\begin{table}[t]\n")
	sb.WriteString("\\centering\n")
	sb.WriteString(fmt.Sprintf("\\caption{Comparison results for %s. Best results are in \\textbf{bold} and second-best are \\underline{underlined}.}\n", escapeLatex(projectTitle)))
	sb.WriteString("\\label{tab:main-results}\n")
	sb.WriteString("\\resizebox{\\linewidth}{!}{%\n")
	sb.WriteString(fmt.Sprintf("\\begin{tabular}{%s}\n", colSpec))
	sb.WriteString("\\toprule\n")

	// Header row 1: Datasets
	sb.WriteString("\\multirow{2}{*}{\\textbf{Method}}")
	for _, ds := range matrix.Datasets {
		sb.WriteString(fmt.Sprintf(" & \\multicolumn{%d}{c}{\\textbf{%s}}", numMetrics, escapeLatex(ds.Name)))
	}
	sb.WriteString(" \\\\\n")

	// cmidrule per dataset
	colIdx := 2
	for range matrix.Datasets {
		endIdx := colIdx + numMetrics - 1
		sb.WriteString(fmt.Sprintf("\\cmidrule(lr){%d-%d} ", colIdx, endIdx))
		colIdx = endIdx + 1
	}
	sb.WriteString("\n")

	// Header row 2: Metrics
	for range matrix.Datasets {
		for _, m := range matrix.Metrics {
			arrow := "$\\downarrow$"
			if m.HigherIsBetter {
				arrow = "$\\uparrow$"
			}
			sb.WriteString(fmt.Sprintf(" & %s %s", escapeLatex(m.Name), arrow))
		}
	}
	sb.WriteString(" \\\\\n\\midrule\n")

	// Rows
	addedOursRule := false
	for i, row := range matrix.Rows {
		if row.IsOurs && !addedOursRule && i > 0 {
			sb.WriteString("\\midrule\n")
			addedOursRule = true
		}
		label := escapeLatex(row.Name)
		if row.IsOurs {
			label = fmt.Sprintf("\\textbf{%s}", label)
		} else if row.CiteKey != "" {
			label = fmt.Sprintf("%s~\\cite{%s}", label, row.CiteKey)
		}
		sb.WriteString(label)
		for _, ds := range matrix.Datasets {
			for _, m := range matrix.Metrics {
				ck := CellKey(ds.ID, m.ID)
				cell, ok := row.Cells[ck]
				if !ok || !cell.HasValue {
					sb.WriteString(" & --")
					continue
				}
				valStr := formatNumber(cell.Value)
				if cell.IsBest {
					valStr = fmt.Sprintf("\\textbf{%s}", valStr)
				} else if cell.IsSecondBest {
					valStr = fmt.Sprintf("\\underline{%s}", valStr)
				}
				sb.WriteString(" & " + valStr)
			}
		}
		sb.WriteString(" \\\\\n")
	}

	sb.WriteString("\\bottomrule\n")
	sb.WriteString("\\end{tabular}%\n")
	sb.WriteString("}\n")
	sb.WriteString("\\end{table}\n")
	return sb.String()
}

// ExportMarkdown generates a clean GitHub-flavored Markdown comparison table.
func ExportMarkdown(matrix models.ComparisonMatrix) string {
	if len(matrix.Datasets) == 0 || len(matrix.Metrics) == 0 {
		return "_Add datasets and metrics to generate a comparison table._"
	}

	var headers []string
	headers = append(headers, "Method")
	for _, ds := range matrix.Datasets {
		for _, m := range matrix.Metrics {
			arrow := "↓"
			if m.HigherIsBetter {
				arrow = "↑"
			}
			headers = append(headers, fmt.Sprintf("%s (%s %s)", ds.Name, m.Name, arrow))
		}
	}

	var sb strings.Builder
	sb.WriteString("| " + strings.Join(headers, " | ") + " |\n")
	seps := make([]string, len(headers))
	seps[0] = "---"
	for i := 1; i < len(seps); i++ {
		seps[i] = "---:"
	}
	sb.WriteString("| " + strings.Join(seps, " | ") + " |\n")

	for _, row := range matrix.Rows {
		cols := make([]string, 0, len(headers))
		name := row.Name
		if row.IsOurs {
			name = "**" + name + "**"
		} else if row.CiteKey != "" {
			name = fmt.Sprintf("%s (`%s`)", name, row.CiteKey)
		}
		cols = append(cols, name)
		for _, ds := range matrix.Datasets {
			for _, m := range matrix.Metrics {
				ck := CellKey(ds.ID, m.ID)
				cell, ok := row.Cells[ck]
				if !ok || !cell.HasValue {
					cols = append(cols, "—")
					continue
				}
				valStr := formatNumber(cell.Value)
				if cell.IsBest {
					valStr = "**" + valStr + "**"
				} else if cell.IsSecondBest {
					valStr = "_" + valStr + "_"
				}
				cols = append(cols, valStr)
			}
		}
		sb.WriteString("| " + strings.Join(cols, " | ") + " |\n")
	}
	return sb.String()
}
