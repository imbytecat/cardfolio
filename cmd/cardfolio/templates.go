package main

import (
	"golang.org/x/text/language"
	"net/url"
)

type ProductRule struct {
	RuleDefinition
	Evidence string `json:"evidence"`
}
type ProductTemplate struct {
	Key     string        `json:"key"`
	Bank    string        `json:"bank"`
	Name    string        `json:"name"`
	Alias   string        `json:"alias"`
	Region  string        `json:"region"`
	Network string        `json:"network"`
	Units   []string      `json:"units"`
	Fee     *int64        `json:"fee"`
	FeeNote string        `json:"feeNote"`
	Sources [][]string    `json:"sources"`
	Checked string        `json:"checked"`
	Items   []ProductRule `json:"items"`
}

func regionOK(s string) bool {
	r, err := language.ParseRegion(s)
	return len(s) == 2 && err == nil && r.String() == s && s != "ZZ"
}
func webURL(s string) bool {
	u, err := url.Parse(s)
	return len(s) <= 1200 && err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && u.User == nil
}
func networkOK(n string) bool {
	return n == "Visa" || n == "Amex" || n == "Mastercard" || n == "UnionPay" || n == "Other"
}
func unitsOK(units []string) bool {
	if len(units) == 0 || len(units) > 31 {
		return false
	}
	seen := map[string]bool{}
	for _, u := range units {
		if !unitOK(u) || seen[u] {
			return false
		}
		seen[u] = true
	}
	return true
}
func (p ProductTemplate) valid() bool {
	if p.Sources == nil || p.Items == nil || !keyPattern.MatchString(p.Key) || !label(p.Name, 240) || !label(p.Bank, 180) || len(p.Alias) > 360 || !regionOK(p.Region) || !networkOK(p.Network) || !unitsOK(p.Units) || p.Fee != nil && !amount(*p.Fee) || len(p.FeeNote) > 600 || len(p.Items) > 300 || len(p.Sources) > 100 || p.Checked != "" && !dateOK(p.Checked) {
		return false
	}
	for _, s := range p.Sources {
		if len(s) != 2 || !label(s[0], 400) || !webURL(s[1]) {
			return false
		}
	}
	for _, r := range p.Items {
		if !r.RuleDefinition.valid(true) || len(r.Evidence) > 360 {
			return false
		}
	}
	return true
}
