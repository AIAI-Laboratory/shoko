package main

import (
	"fmt"
	"strconv"
	"strings"
	"testing"

	"Shoko/internal/models"
	"Shoko/internal/storage"
)

func BenchmarkLibrary(b *testing.B) {
	store, err := storage.NewStore(b.TempDir())
	if err != nil {
		b.Fatal(err)
	}
	app := NewApp()
	app.store = store
	app.ensureStore()
	idx := models.LibraryIndex{Papers: make([]models.LibraryPaper, 1000)}
	for i := range idx.Papers {
		idx.Papers[i] = models.LibraryPaper{
			ID: strconv.Itoa(i), CiteKey: fmt.Sprintf("ref%d", i),
			Title: fmt.Sprintf("Sample study %d", i), Authors: "James Smith, Ann Nguyen",
			Year: "2025", Tags: []string{"graphs", "physics"},
			Abstract: strings.Repeat("Synthetic experiment results and discussion. ", 8),
		}
	}
	reset := func(b *testing.B) {
		if err := app.lib.SaveIndex(idx); err != nil {
			b.Fatal(err)
		}
		if _, err := app.GetPaperBibTeX("999"); err != nil {
			b.Fatal(err)
		}
	}
	b.Run("WarmLookup", func(b *testing.B) {
		reset(b)
		i := 0
		for b.Loop() {
			if _, err := app.GetPaperBibTeX(idx.Papers[i].ID); err != nil {
				b.Fatal(err)
			}
			i = (i + 1) % len(idx.Papers)
		}
	})
	b.Run("Import160", func(b *testing.B) {
		var input strings.Builder
		for i := range 160 {
			fmt.Fprintf(&input, "@article{new%d, title={A paper %d}, author={Smith, James}, year={2025}}\n", i, i)
		}
		for b.Loop() {
			// Restore the same library so every iteration imports new entries.
			b.StopTimer()
			reset(b)
			b.StartTimer()
			if n, err := app.ImportBibTeXToLibrary(input.String(), "test"); err != nil || n != 160 {
				b.Fatalf("imported %d entries, err=%v", n, err)
			}
		}
	})
}
