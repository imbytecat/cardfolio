package main

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLegacyWalletMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	old, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = old.Exec(`CREATE TABLE accounts(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,password BLOB NOT NULL,data TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE sessions(token BLOB PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);`)
	if err != nil {
		t.Fatal(err)
	}
	const token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	hashed := sha256.Sum256([]byte(token))
	payloads := []string{`{"cards":[],"bills":[],"benefits":[],"homeCurrency":"CAD"}`, `{"cards":[],"bills":[],"benefits":[],"homeCurrency":"JPY"}`}
	for i, payload := range payloads {
		_, err = old.Exec("INSERT INTO accounts VALUES(?,?,?,?,?)", i+5, []string{"a@example.test", "b@example.test"}[i], []byte("existing-password-hash"), payload, i+3)
		if err != nil {
			t.Fatal(err)
		}
	}
	if _, err = old.Exec("INSERT INTO sessions VALUES(?,?,?)", hashed[:], 6, time.Now().Add(time.Hour).Unix()); err != nil {
		t.Fatal(err)
	}
	old.Close()
	for range 2 {
		db, err := openDB(path)
		if err != nil {
			t.Fatal(err)
		}
		for i, want := range payloads {
			var data string
			var ver int
			if err = db.QueryRow("SELECT data,version FROM wallets WHERE user_id=?", i+5).Scan(&data, &ver); err != nil || data != want || ver != i+3 {
				t.Fatalf("migration lost wallet for account %d", i+5)
			}
		}
		var oldCols int
		if err = db.QueryRow("SELECT count(*) FROM pragma_table_info('accounts') WHERE name IN ('version','data')").Scan(&oldCols); err != nil || oldCols != 0 {
			t.Fatal("legacy wallet columns still present")
		}
		req := httptest.NewRequest("GET", "/api/me/wallet", nil)
		req.AddCookie(&http.Cookie{Name: "cardfolio_session", Value: token})
		res := httptest.NewRecorder()
		server{db: db}.handler().ServeHTTP(res, req)
		if res.Code != 200 || !strings.Contains(res.Body.String(), "JPY") || strings.Contains(res.Body.String(), "CAD") {
			t.Fatal("existing session did not retain its original wallet")
		}
		db.Close()
	}
}

func TestCurrentUserWallet(t *testing.T) {
	db, err := openDB(filepath.Join(t.TempDir(), "scope.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	handler := server{db: db, secure: true}.handler()
	call := func(method, path, body, tag string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, "https://example.test/api/"+path, bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			req.AddCookie(cookie)
		}
		if tag != "" {
			req.Header.Set("If-Match", tag)
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != want {
			t.Fatalf("%s %s: %d, wanted %d: %s", method, path, res.Code, want, res.Body.String())
		}
		return res
	}
	const a = `{"email":"alice@example.test","password":"test-password"}`
	const b = `{"email":"bob@example.test","password":"test-password"}`
	const data = `{"data":{"cards":[],"benefits":[],"bills":[],"homeCurrency":"EUR"}}`
	call("GET", "me/wallet", "", "", nil, 401)
	call("PUT", "me/wallet", data, "", nil, 401)
	call("GET", "fx", "", "", nil, 401)
	ar := call("POST", "register", a, "", nil, 200)
	br := call("POST", "register", b, "", nil, 200)
	ac, bc := ar.Result().Cookies()[0], br.Result().Cookies()[0]
	if !ac.Secure || !ac.HttpOnly || ac.SameSite != http.SameSiteLaxMode {
		t.Fatal("invalid session cookie")
	}
	at, bt := ar.Header().Get("ETag"), br.Header().Get("ETag")
	call("PUT", "me/wallet", data, "", ac, 428)
	call("PUT", "me/wallet", data, at, bc, 409)
	call("PUT", "me/wallet", data, bt, ac, 409)
	call("PUT", "me/wallet", data, at, ac, 200)
	call("PUT", "me/wallet", data, at, ac, 409)
	if !strings.Contains(call("GET", "me/wallet", "", "", ac, 200).Body.String(), "EUR") {
		t.Fatal("missing own change")
	}
	var other struct{ Data Wallet }
	if err = json.Unmarshal(call("GET", "me/wallet", "", "", bc, 200).Body.Bytes(), &other); err != nil || other.Data.HomeCurrency == "EUR" {
		t.Fatal("wallet isolation failed")
	}
	switched := call("POST", "login", b, "", ac, 200).Result().Cookies()[0]
	call("GET", "me/wallet", "", "", ac, 401)
	call("PUT", "me/wallet", data, at, switched, 409)
	call("POST", "logout", "", "", switched, 200)
	call("GET", "me/wallet", "", "", switched, 401)
	call("GET", "me/wallet", "", "", bc, 200)
}

func TestAuthRateLimit(t *testing.T) {
	h := server{}.handler()
	for i := 0; i < 31; i++ {
		path := "/api/login"
		if i%2 == 1 {
			path = "/api/register"
		}
		req := httptest.NewRequest("POST", path, strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		h.ServeHTTP(res, req)
		if i < 30 && res.Code != 400 || i == 30 && res.Code != 429 {
			t.Fatalf("attempt %d: %d", i, res.Code)
		}
	}
}
