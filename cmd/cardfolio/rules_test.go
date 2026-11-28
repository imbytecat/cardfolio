package main

import "testing"

func TestRuleValidation(t *testing.T) {
	cards := map[string]bool{"a": true, "b": true}
	r := Rule{RuleDefinition: RuleDefinition{Name: "上海用卡年度", Category: "年费减免", Unit: "笔", Currency: "CNY", Cycle: "year", Start: "2026-04-01", Logic: "any", Count: 15, Amount: 1000000}, CardIDs: []string{"a", "b"}}
	r.Logs = []RuleLog{{ID: "one", Date: "2026-05-01", Count: 1, Amount: 1200, ExpenseID: "expense-1"}}
	if !r.valid(cards) {
		t.Fatal("valid progress rejected")
	}
	r.Logs = append(r.Logs, RuleLog{ID: "two", Date: "2026-05-01", ExpenseID: "expense-1"})
	if r.valid(cards) {
		t.Fatal("one expense counted twice")
	}
	r.Logs = r.Logs[:1]
	r.CardIDs = []string{"absent"}
	if r.valid(cards) {
		t.Fatal("invalid linked card accepted")
	}
}
