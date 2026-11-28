package main

import (
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"regexp"
	"time"

	"golang.org/x/text/currency"
)

func unitOK(code string) bool {
	u, err := currency.ParseISO(code)
	return err == nil && u.String() == code && code != "XXX"
}
func minorScale(code string) int64 {
	u, _ := currency.ParseISO(code)
	digits, _ := currency.Standard.Rounding(u)
	scale := int64(1)
	for range digits {
		scale *= 10
	}
	return scale
}

var ratePattern = regexp.MustCompile(`^(0|[1-9][0-9]{0,9})(\.[0-9]{1,12})?$`)

type Expense struct {
	ID       string `json:"id"`
	CardID   string `json:"cardId"`
	Name     string `json:"name"`
	Date     string `json:"date"`
	From     string `json:"from"`
	To       string `json:"to"`
	Original int64  `json:"original"`
	Settled  int64  `json:"settled"`
	Rate     string `json:"rate"`
	RateDate string `json:"rateDate"`
	Source   string `json:"source"`
}

func (e Expense) valid() bool {
	if !label(e.Name, 240) || !dateOK(e.Date) || !dateOK(e.RateDate) || !unitOK(e.From) || !unitOK(e.To) || !amount(e.Original) || e.Original == 0 || !amount(e.Settled) || !ratePattern.MatchString(e.Rate) {
		return false
	}
	if e.Source != "manual" && e.Source != "Frankfurter" && e.Source != "same" {
		return false
	}
	r, ok := new(big.Rat).SetString(e.Rate)
	if !ok || r.Sign() <= 0 || (e.From == e.To && r.Cmp(big.NewRat(1, 1)) != 0) || (e.Source == "same" && e.From != e.To) {
		return false
	}
	r.Mul(r, big.NewRat(e.Original*minorScale(e.To), minorScale(e.From)))
	r.Add(r, big.NewRat(1, 2))
	rounded := new(big.Int).Quo(r.Num(), r.Denom())
	return rounded.IsInt64() && rounded.Int64() == e.Settled
}

type fxQuote struct {
	Base  string  `json:"base"`
	Quote string  `json:"quote"`
	Date  string  `json:"date"`
	Rate  float64 `json:"rate"`
}

func fx(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	base, date := q.Get("base"), q.Get("date")
	if !unitOK(base) || !dateOK(date) {
		fail(w, 400, "汇率币种或日期无效")
		return
	}
	params := url.Values{"base": {base}, "date": {date}}
	req, err := http.NewRequestWithContext(r.Context(), "GET", "https://api.frankfurter.dev/v2/rates?"+params.Encode(), nil)
	if err != nil {
		fail(w, 502, "汇率服务不可用")
		return
	}
	client := http.Client{Timeout: 8 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		fail(w, 502, "暂时无法获取参考汇率")
		return
	}
	defer res.Body.Close()
	var quotes []fxQuote
	if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&quotes) != nil {
		fail(w, 502, "该日期暂无参考汇率")
		return
	}
	out := make(map[string]fxQuote)
	for _, quote := range quotes {
		if quote.Base == base && unitOK(quote.Quote) && dateOK(quote.Date) && quote.Rate > 0 {
			out[quote.Quote] = quote
		}
	}
	w.Header().Set("Cache-Control", "private, max-age=3600")
	reply(w, 200, out)
}
