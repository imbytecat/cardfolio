package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestWalletSync(t *testing.T) {
	path := filepath.Join(t.TempDir(), "wallet.db")
	db, err := openDB(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s := httptest.NewServer((server{db: db}).handler())
	defer s.Close()
	client := func() *http.Client { jar, _ := cookiejar.New(nil); return &http.Client{Jar: jar} }
	phone, desktop, other := client(), client(), client()
	call := func(c *http.Client, method, route, body string, want int) map[string]json.RawMessage {
		t.Helper()
		req, err := http.NewRequest(method, s.URL+"/api/"+route, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != want {
			t.Fatalf("%s %s: got %d, want %d: %s", method, route, res.StatusCode, want, b)
		}
		var out map[string]json.RawMessage
		if err = json.Unmarshal(b, &out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	const empty = `{"cards":[],"bills":[],"benefits":[]}`
	const creds = `"email":"owner@example.com","password":"test-password"`
	const card = `{"id":"one","bank":"Test","name":"Gold","region":"US","currency":"USD","last4":"1000","network":"Visa","color":"forest","closeDay":31,"dueDay":1,"fee":0,"feeDate":"","feeNote":""}`
	const bill = `{"id":"b","cardId":"one","currency":"CNY","amount":12345,"close":"2024-02-29","due":"2024-03-01","paid":false}`
	data := `{"cards":[` + card + `],"bills":[` + bill + `],"benefits":[]}`
	call(phone, "GET", "wallet", "", 401)
	call(phone, "POST", "register", "{"+creds+"}", 200)
	call(desktop, "POST", "login", "{"+creds+"}", 200)
	request := `{"email":"owner@example.com","version":1,"data":` + data + "}"
	call(phone, "PUT", "wallet", request, 200)
	call(desktop, "PUT", "wallet", request, 409)
	response := call(desktop, "GET", "wallet", "", 200)
	if string(response["version"]) != "2" {
		t.Fatal("missing updated version")
	}
	var got Wallet
	if err := json.Unmarshal(response["data"], &got); err != nil || len(got.Bills) != 1 || got.Bills[0].Amount != 12345 {
		t.Fatal("missing synced bill")
	}
	call(other, "POST", "register", `{"email":"other@example.com","password":"test-password"}`, 200)
	if res := call(other, "GET", "wallet", "", 200); string(res["data"]) != empty {
		t.Fatal("account isolation failed")
	}
	call(phone, "PUT", "wallet", `{"email":"owner@example.com","version":2,"data":`+strings.Replace(data, `"cardId":"one"`, `"cardId":"missing"`, 1)+"}", 400)
	call(phone, "PUT", "wallet", `{"email":"owner@example.com","version":2,"data":`+strings.Replace(data, "2024-02-29", "2023-02-29", 1)+"}", 400)
	call(phone, "POST", "logout", "", 200)
	call(phone, "GET", "wallet", "", 401)
	call(desktop, "GET", "wallet", "", 200)
	second, err := openDB(path)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	var stored string
	if err = second.QueryRow("SELECT w.data FROM wallets w JOIN accounts a ON w.user_id=a.id WHERE a.email='owner@example.com'").Scan(&stored); err != nil || !strings.Contains(stored, "12345") {
		t.Fatal("wallet not persisted")
	}
}
