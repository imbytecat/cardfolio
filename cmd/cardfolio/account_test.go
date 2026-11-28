package main

import (
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestPasswordAndDeletion(t *testing.T) {
	db, err := openDB(filepath.Join(t.TempDir(), "account.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := httptest.NewServer(server{db: db}.handler())
	defer srv.Close()
	client := func() *http.Client { jar, _ := cookiejar.New(nil); return &http.Client{Jar: jar} }
	call := func(c *http.Client, path, body string, want int) {
		t.Helper()
		method := "POST"
		if body == "" {
			method = "GET"
		}
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		res, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		raw, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode != want {
			t.Fatalf("%s %s: %d, want %d: %s", method, path, res.StatusCode, want, raw)
		}
	}
	const creds = `{"email":"me@example.test","password":"old-password"}`
	laptop, phone := client(), client()
	call(laptop, "/api/register", creds, 200)
	call(phone, "/api/login", creds, 200)

	call(laptop, "/api/me/password", `{"current":"wrong-password","next":"new-password"}`, 403)
	call(laptop, "/api/me/password", `{"current":"old-password","next":"short"}`, 400)
	call(laptop, "/api/me/password", `{"current":"old-password","next":"new-password"}`, 200)
	call(laptop, "/api/me/wallet", "", 200) // this session stays signed in
	call(phone, "/api/me/wallet", "", 401)  // other sessions are signed out
	call(phone, "/api/login", creds, 401)
	call(phone, "/api/login", `{"email":"me@example.test","password":"new-password"}`, 200)

	// A linked member's view disappears with the owner's account.
	other := client()
	call(other, "/api/register", `{"email":"gf@example.test","password":"gf-password"}`, 200)
	if _, err = db.Exec("INSERT INTO split_links(owner_id,person_id,email,member_id,created) VALUES(1,'gf','gf@example.test',2,0)"); err != nil {
		t.Fatal(err)
	}
	call(laptop, "/api/me/delete", `{"password":"old-password"}`, 403)
	call(laptop, "/api/me/delete", `{"password":"new-password"}`, 409) // the only administrator cannot leave others behind
	call(laptop, "/api/admin/users/2/role", `{"admin":true}`, 200)
	call(laptop, "/api/me/delete", `{"password":"new-password"}`, 200)
	call(laptop, "/api/me/wallet", "", 401)
	call(phone, "/api/me/wallet", "", 401)
	call(phone, "/api/login", `{"email":"me@example.test","password":"new-password"}`, 401)
	var rows int
	for _, table := range []string{"wallets", "sessions", "split_links"} {
		if err = db.QueryRow("SELECT count(*) FROM " + table + " WHERE " + map[string]string{"wallets": "user_id", "sessions": "user_id", "split_links": "owner_id"}[table] + "=1").Scan(&rows); err != nil || rows != 0 {
			t.Fatalf("%s rows left after deletion: %d %v", table, rows, err)
		}
	}
	call(laptop, "/api/register", creds, 200) // the email can be registered again
}

func TestResetPassword(t *testing.T) {
	db, err := openDB(filepath.Join(t.TempDir(), "reset.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := httptest.NewServer(server{db: db}.handler())
	defer srv.Close()
	jar, _ := cookiejar.New(nil)
	c := &http.Client{Jar: jar}
	post := func(path, body string) int {
		res, err := c.Post(srv.URL+path, "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	if post("/api/register", `{"email":"me@example.test","password":"forgotten"}`) != 200 {
		t.Fatal("register")
	}
	if _, err = resetPassword(db, "nobody@example.test"); err == nil {
		t.Fatal("unknown account reset")
	}
	temp, err := resetPassword(db, " ME@example.test ")
	if err != nil || len(temp) < 8 {
		t.Fatalf("reset: %q %v", temp, err)
	}
	if res, _ := c.Get(srv.URL + "/api/me/wallet"); res.StatusCode != 401 {
		t.Fatal("old session survived the reset")
	}
	if post("/api/login", `{"email":"me@example.test","password":"forgotten"}`) != 401 || post("/api/login", `{"email":"me@example.test","password":"`+temp+`"}`) != 200 {
		t.Fatal("temporary password does not replace the old one")
	}
}
