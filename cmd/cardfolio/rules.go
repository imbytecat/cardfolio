package main

type RuleLog struct {
	ID        string `json:"id"`
	Date      string `json:"date"`
	Count     int64  `json:"count"`
	Amount    int64  `json:"amount"`
	Note      string `json:"note"`
	ExpenseID string `json:"expenseId"`
	Confirmed bool   `json:"confirmed"`
}
type RuleDefinition struct {
	LifetimeCount  int64 `json:"lifetimeCount,omitempty"`
	LifetimeAmount int64 `json:"lifetimeAmount,omitempty"`

	Name     string `json:"name"`
	Category string `json:"category"`

	Cycle    string `json:"cycle"`
	Start    string `json:"start"`
	End      string `json:"end"`
	Currency string `json:"currency"`
	Unit     string `json:"unit"`
	Count    int64  `json:"count"`
	Amount   int64  `json:"amount"`
	Logic    string `json:"logic"`
	Terms    string `json:"terms"`
	Source   string `json:"source"`
}

type Rule struct {
	RuleDefinition
	ID      string    `json:"id"`
	CardIDs []string  `json:"cardIds"`
	Logs    []RuleLog `json:"logs"`
}

func (r RuleDefinition) valid(template bool) bool {
	if !amount(r.LifetimeCount) || !amount(r.LifetimeAmount) || !label(r.Name, 480) || !label(r.Category, 80) || !label(r.Unit, 48) || !unitOK(r.Currency) || (!(template && r.Start == "") && !dateOK(r.Start)) || (r.End != "" && (!dateOK(r.End) || r.End < r.Start)) {
		return false
	}
	if (r.Cycle != "month" && r.Cycle != "year" && r.Cycle != "once") || (r.Logic != "any" && r.Logic != "all") || !amount(r.Count) || !amount(r.Amount) || len(r.Terms) > 12000 || len(r.Source) > 1200 {
		return false
	}
	return r.Source == "" || webURL(r.Source)
}
func (r Rule) valid(cards map[string]bool) bool {
	if !r.RuleDefinition.valid(false) || len(r.Logs) > 5000 {
		return false
	}
	linked := map[string]bool{}
	for _, id := range r.CardIDs {
		if !cards[id] || linked[id] {
			return false
		}
		linked[id] = true
	}
	seen := map[string]bool{}
	expenses := map[string]bool{}
	for _, l := range r.Logs {
		if !keyPattern.MatchString(l.ID) || seen[l.ID] || !dateOK(l.Date) || l.Date < r.Start || (r.End != "" && l.Date > r.End) || !amount(l.Count) || !amount(l.Amount) || len(l.Note) > 1200 {
			return false
		}
		if l.ExpenseID != "" && (!keyPattern.MatchString(l.ExpenseID) || expenses[l.ExpenseID]) {
			return false
		}
		if l.Confirmed && (l.Count != 0 || l.Amount != 0 || l.ExpenseID != "") {
			return false
		}
		seen[l.ID] = true
		expenses[l.ExpenseID] = true
	}
	return true
}
