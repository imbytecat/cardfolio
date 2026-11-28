package web

import (
	_ "embed"
	"encoding/json"
)

//go:embed src/data/currencies.json
var currencyTable []byte

// Currencies maps each active ISO 4217 code to its minor-unit digits.
// The web client imports the same file, so both sides round amounts identically.
func Currencies() map[string]int {
	var table map[string]int
	if err := json.Unmarshal(currencyTable, &table); err != nil {
		panic(err)
	}
	return table
}
