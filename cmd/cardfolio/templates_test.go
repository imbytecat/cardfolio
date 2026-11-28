package main

import (
	"encoding/json"
	"os"
	"testing"
)

func TestProductLibraryUsesPersonalTemplateSchema(t *testing.T) {
	raw, err := os.ReadFile("../../web/src/data/benefit-guide.json")
	if err != nil {
		t.Fatal(err)
	}
	var products []ProductTemplate
	if err = json.Unmarshal(raw, &products); err != nil {
		t.Fatal(err)
	}
	if len(products) < 8 {
		t.Fatal("missing researched products")
	}
	for _, p := range products {
		if !p.valid() {
			t.Fatalf("invalid product %s", p.Key)
		}
	}
	p := products[0]
	p.Key = "user-private"
	w := Wallet{Cards: []Card{}, Bills: []Bill{}, Benefits: []Benefit{}, Templates: []ProductTemplate{p}}
	if !w.valid() {
		t.Fatal("private copy rejected")
	}
	w.Templates[0].Units = []string{"JPY", "JPY"}
	if w.valid() {
		t.Fatal("duplicate settlement currency accepted")
	}
}
