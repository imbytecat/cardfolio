package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestLinkedMembers(t *testing.T) {
	db, err := openDB(filepath.Join(t.TempDir(), "share.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	srv := httptest.NewServer(server{db: db}.handler())
	defer srv.Close()

	type session struct {
		c        *http.Client
		revision string
	}
	do := func(s *session, method, path, body string, want int) []byte {
		t.Helper()
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if method == "PUT" && path == "/api/me/wallet" {
			req.Header.Set("If-Match", s.revision)
		}
		res, err := s.c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		if res.StatusCode != want {
			t.Fatalf("%s %s: %d, want %d: %s", method, path, res.StatusCode, want, raw)
		}
		var env struct{ Revision string }
		if json.Unmarshal(raw, &env) == nil && env.Revision != "" {
			s.revision = env.Revision
		}
		return raw
	}
	register := func(email string) *session {
		jar, _ := cookiejar.New(nil)
		s := &session{c: &http.Client{Jar: jar}}
		do(s, "POST", "/api/register", `{"email":"`+email+`","password":"test-password"}`, 200)
		return s
	}
	type shared struct {
		Invites []invite
		Shared  []sharedLedger
	}
	view := func(s *session) shared {
		var out shared
		if err := json.Unmarshal(do(s, "GET", "/api/me/split/shared", "", 200), &out); err != nil {
			t.Fatal(err)
		}
		return out
	}

	owner := register("owner@example.test")
	w := sampleWallet()
	w.Expenses[0].Ref = "sms-secret"
	w.Expenses = append(w.Expenses, Expense{ID: "mine", CardID: "icbc", Name: "自己的消费", Date: "2026-11-22", From: "CNY", To: "CNY", Original: 100, Settled: 100, Rate: "1", RateDate: "2026-11-22", Source: "same"})
	do(owner, "PUT", "/api/me/wallet", `{"data":`+mustJSON(t, w)+`}`, 200)

	do(owner, "PUT", "/api/me/split/links/gf", `{"email":"owner@example.test"}`, 400)
	do(owner, "PUT", "/api/me/split/links/nobody", `{"email":"gf@example.test"}`, 404)
	do(owner, "PUT", "/api/me/split/links/gf", `{"email":"not an email"}`, 400)
	do(owner, "PUT", "/api/me/split/links/gf", `{"email":" GF@Example.test "}`, 200) // works before she registers

	stranger := register("other@example.test")
	if v := view(stranger); len(v.Invites)+len(v.Shared) != 0 {
		t.Fatal("invite leaked to another account")
	}
	do(stranger, "POST", "/api/me/split/shared/1/accept", "", 404)

	gf := register("gf@example.test")
	v := view(gf)
	if len(v.Invites) != 1 || v.Invites[0].Owner != "owner@example.test" || v.Invites[0].Person.Name != "女朋友" || len(v.Shared) != 0 {
		t.Fatalf("pending view %+v", v)
	}
	do(gf, "POST", "/api/me/split/shared/1/accept", "", 200)
	do(gf, "POST", "/api/me/split/shared/1/accept", "", 404)
	v = view(gf)
	if len(v.Invites) != 0 || len(v.Shared) != 1 {
		t.Fatalf("accepted view %+v", v)
	}
	ledger := v.Shared[0]
	if len(ledger.Expenses) != 1 || ledger.Expenses[0].ID != "e1" || ledger.Expenses[0].Ref != "" || len(ledger.Expenses[0].Shares) != 1 || len(ledger.Settlements) != 1 {
		t.Fatalf("projected ledger %+v", ledger)
	}
	if raw := string(do(gf, "GET", "/api/me/split/shared", "", 200)); strings.Contains(raw, "8888") || strings.Contains(raw, "sms-secret") || strings.Contains(raw, "自己的消费") {
		t.Fatal("member view exposes data beyond their shares")
	}
	if raw := string(do(owner, "GET", "/api/me/split/links", "", 200)); !strings.Contains(raw, `"accepted":true`) || !strings.Contains(raw, "gf@example.test") {
		t.Fatalf("owner links %s", raw)
	}

	// Removing the person from the owner's wallet ends the link.
	w.Split.People, w.Split.Settlements = []Person{}, []Settlement{}
	w.Expenses[0].Shares = nil
	do(owner, "PUT", "/api/me/wallet", `{"data":`+mustJSON(t, w)+`}`, 200)
	if v := view(gf); len(v.Shared) != 0 {
		t.Fatal("link survived removing the person")
	}
	if raw := string(do(owner, "GET", "/api/me/split/links", "", 200)); raw != "[]\n" {
		t.Fatalf("links not pruned: %s", raw)
	}

	// Either side can end a link.
	w = sampleWallet()
	do(owner, "PUT", "/api/me/wallet", `{"data":`+mustJSON(t, w)+`}`, 200)
	do(owner, "PUT", "/api/me/split/links/gf", `{"email":"gf@example.test"}`, 200)
	id := view(gf).Invites[0].ID
	do(gf, "POST", "/api/me/split/shared/"+strconv.FormatInt(id, 10)+"/accept", "", 200)
	do(stranger, "DELETE", "/api/me/split/shared/"+strconv.FormatInt(id, 10), "", 404)
	do(gf, "DELETE", "/api/me/split/shared/"+strconv.FormatInt(id, 10), "", 200)
	do(owner, "PUT", "/api/me/split/links/gf", `{"email":"gf@example.test"}`, 200)
	do(owner, "DELETE", "/api/me/split/links/gf", "", 200)
	if v := view(gf); len(v.Invites)+len(v.Shared) != 0 {
		t.Fatal("unlinked invite still visible")
	}
}
