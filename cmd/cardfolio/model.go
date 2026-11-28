package main

import (
	"bytes"
	"encoding/base64"
	"image/jpeg"
	"net/url"
	"regexp"
	"strings"
	"time"
)

type Card struct {
	Product         string   `json:"product,omitempty"`
	FeeUnknown      bool     `json:"feeUnknown,omitempty"`
	OtherCurrencies []string `json:"otherCurrencies,omitempty"`
	Image           string   `json:"image,omitempty"`
	ArtSource       string   `json:"artSource,omitempty"`
	Art             string   `json:"art,omitempty"`
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Bank            string   `json:"bank"`
	Last4           string   `json:"last4"`
	Region          string   `json:"region"`
	Currency        string   `json:"currency"`
	Network         string   `json:"network"`
	Color           string   `json:"color"`
	CloseDay        int      `json:"closeDay"`
	DueDay          int      `json:"dueDay"`
	Fee             int64    `json:"fee"`
	FeeDate         string   `json:"feeDate"`
	FeeNote         string   `json:"feeNote"`
}

type Bill struct {
	ID       string `json:"id"`
	CardID   string `json:"cardId"`
	Currency string `json:"currency"`
	Amount   int64  `json:"amount"`
	Close    string `json:"close"`
	Due      string `json:"due"`
	Paid     bool   `json:"paid"`
}

type Benefit struct {
	ID     string `json:"id"`
	CardID string `json:"cardId"`
	Name   string `json:"name"`
	Kind   string `json:"kind"`
	Total  int64  `json:"total"`
	Used   int64  `json:"used"`
	Ends   string `json:"ends"`
}

type Wallet struct {
	Templates    []ProductTemplate `json:"templates,omitempty"`
	Rules        []Rule            `json:"rules,omitempty"`
	HomeCurrency string            `json:"homeCurrency,omitempty"`
	Expenses     []Expense         `json:"expenses,omitempty"`
	Cards        []Card            `json:"cards"`
	Bills        []Bill            `json:"bills"`
	Benefits     []Benefit         `json:"benefits"`
}

var keyPattern = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")
var lastFour = regexp.MustCompile("^[0-9]{4}$")

func validArt(c Card) bool {
	if c.ArtSource != "" {
		u, err := url.Parse(c.ArtSource)
		if err != nil || len(c.ArtSource) > 350 || c.Image == "" || u.Scheme != "https" || u.Host != "cardart.cc" || u.User != nil || !strings.HasPrefix(u.Path, "/c/") {
			return false
		}
	}
	if c.Image == "" {
		return c.Art == "" || keyPattern.MatchString(c.Art)
	}
	const prefix = "data:image/jpeg;base64,"
	if c.Art != "" || len(c.Image) > 65536 || !strings.HasPrefix(c.Image, prefix) {
		return false
	}
	raw, err := base64.StdEncoding.DecodeString(c.Image[len(prefix):])
	if err != nil {
		return false
	}
	meta, err := jpeg.DecodeConfig(bytes.NewReader(raw))
	return err == nil && meta.Width > 0 && meta.Width <= 640 && meta.Height > 0 && meta.Height <= 640
}
func dateOK(s string) bool {
	t, err := time.Parse(time.DateOnly, s)
	return err == nil && t.Year() > 0
}
func label(s string, max int) bool { return strings.TrimSpace(s) != "" && len(s) <= max }

func amount(n int64) bool { return n >= 0 && n <= 99999999999 }
func (w Wallet) valid() bool {
	if len(w.Templates) > 300 || len(w.Rules) > 500 || (w.HomeCurrency != "" && !unitOK(w.HomeCurrency)) || len(w.Expenses) > 5000 || w.Cards == nil || w.Bills == nil || w.Benefits == nil || len(w.Cards) > 300 || len(w.Bills) > 5000 || len(w.Benefits) > 1500 {
		return false
	}
	seen := map[string]bool{}
	unique := func(id string) bool {
		if !keyPattern.MatchString(id) || seen[id] {
			return false
		}
		seen[id] = true
		return true
	}
	cards := map[string]bool{}
	for _, c := range w.Cards {
		if !unitsOK(append([]string{c.Currency}, c.OtherCurrencies...)) {
			return false
		}
		if (c.Product != "" && !keyPattern.MatchString(c.Product)) || (c.FeeUnknown && c.Fee != 0) || !validArt(c) || !unique(c.ID) || !label(c.Name, 240) || !label(c.Bank, 180) || (c.Last4 != "" && !lastFour.MatchString(c.Last4)) || !regionOK(c.Region) {
			return false
		}
		if !networkOK(c.Network) {
			return false
		}
		if c.Color != "forest" && c.Color != "ocean" && c.Color != "clay" {
			return false
		}
		if c.CloseDay < 0 || c.CloseDay > 31 || c.DueDay < 0 || c.DueDay > 31 || !amount(c.Fee) || (c.FeeDate != "" && !dateOK(c.FeeDate)) || len(c.FeeNote) > 600 {
			return false
		}
		cards[c.ID] = true
	}
	for _, b := range w.Bills {
		if !unique(b.ID) || !cards[b.CardID] || !unitOK(b.Currency) || !amount(b.Amount) || b.Amount == 0 || !dateOK(b.Close) || !dateOK(b.Due) || b.Due < b.Close {
			return false
		}
	}
	for _, b := range w.Benefits {
		if !unique(b.ID) || !cards[b.CardID] || !label(b.Name, 240) || (b.Kind != "count" && !unitOK(b.Kind)) || !amount(b.Total) || b.Total == 0 || b.Used < 0 || b.Used > b.Total || !dateOK(b.Ends) {
			return false
		}
	}
	for _, e := range w.Expenses {
		if !unique(e.ID) || !cards[e.CardID] || !e.valid() {
			return false
		}
	}
	for _, p := range w.Templates {
		if !strings.HasPrefix(p.Key, "user-") || !unique(p.Key) || !p.valid() {
			return false
		}
	}
	for _, r := range w.Rules {
		if !unique(r.ID) || !r.valid(cards) {
			return false
		}
	}
	return true
}
