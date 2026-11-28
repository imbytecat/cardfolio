package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// testSite runs a server on a fresh database. Mail goes to the returned channel.
func testSite(t *testing.T) (call func(c *http.Client, method, path, body string, want int) []byte, sent chan Message) {
	t.Helper()
	db, err := openDB(filepath.Join(t.TempDir(), "site.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	sent = make(chan Message, 8)
	s := server{db: db, deliver: func(_ context.Context, _ MailSettings, m Message) error { sent <- m; return nil }}
	srv := httptest.NewServer(s.handler())
	t.Cleanup(srv.Close)
	revisions := map[*http.Client]string{}
	call = func(c *http.Client, method, path, body string, want int) []byte {
		t.Helper()
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if method == "PUT" && path == "/api/me/wallet" {
			req.Header.Set("If-Match", revisions[c])
		}
		res, err := c.Do(req)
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
			revisions[c] = env.Revision
		}
		return raw
	}
	return call, sent
}

func browser() *http.Client { jar, _ := cookiejar.New(nil); return &http.Client{Jar: jar} }

func decode[T any](t *testing.T, raw []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatalf("decode %s: %v", raw, err)
	}
	return v
}

func receive(t *testing.T, sent chan Message) Message {
	t.Helper()
	select {
	case m := <-sent:
		return m
	case <-time.After(5 * time.Second):
		t.Fatal("no email was sent")
		return Message{}
	}
}

func quiet(t *testing.T, sent chan Message) {
	t.Helper()
	select {
	case m := <-sent:
		t.Fatalf("unexpected email to %s: %s", m.To, m.Subject)
	case <-time.After(150 * time.Millisecond):
	}
}

func resetToken(t *testing.T, m Message) string {
	t.Helper()
	_, rest, ok := strings.Cut(m.Text, "https://cards.example.test/reset/")
	if !ok || !strings.Contains(m.HTML, "/reset/") {
		t.Fatalf("no reset link in %q", m.Text)
	}
	return strings.TrimSpace(rest)
}

const smtpSettings = `{"siteURL":"https://cards.example.test/","registration":%t,"mail":{"provider":"smtp","from":"noreply@example.test","fromName":"卡簿","smtpHost":"smtp.example.test","smtpPort":465,"smtpUser":"mailer","smtpPassword":%q,"smtpSecurity":"tls","cfAccount":"","cfToken":""}}`

func settingsBody(registration bool, password string) string {
	return fmt.Sprintf(smtpSettings, registration, password)
}

func TestAdministrators(t *testing.T) {
	call, sent := testSite(t)
	owner, member, anon := browser(), browser(), browser()
	type me struct{ Admin bool }
	if !decode[me](t, call(owner, "POST", "/api/register", `{"email":"owner@example.test","password":"owner-password"}`, 200)).Admin {
		t.Fatal("the first account is not an administrator")
	}
	if decode[me](t, call(member, "POST", "/api/register", `{"email":"member@example.test","password":"member-password"}`, 200)).Admin {
		t.Fatal("the second account became an administrator")
	}
	for _, path := range []string{"/api/admin/users", "/api/admin/settings"} {
		call(member, "GET", path, "", 403)
		call(anon, "GET", path, "", 401)
	}
	call(member, "PUT", "/api/admin/settings", settingsBody(false, "x"), 403)
	if users := decode[[]adminUser](t, call(owner, "GET", "/api/admin/users", "", 200)); len(users) != 2 || !users[0].Admin || users[1].Admin || users[1].Email != "member@example.test" {
		t.Fatalf("users %+v", users)
	}
	call(member, "GET", "/api/admin/system", "", 403)
	system := decode[struct {
		Version       string
		Started       int64
		DatabaseBytes int64
		SecureCookie  bool
	}](t, call(owner, "GET", "/api/admin/system", "", 200))
	if system.Version != "dev" || system.Started == 0 || system.DatabaseBytes <= 0 || system.SecureCookie {
		t.Fatalf("system %+v", system)
	}

	// Administrators open accounts directly; without email the new account gets a temporary password.
	call(member, "POST", "/api/admin/users", `{"email":"new@example.test"}`, 403)
	call(owner, "POST", "/api/admin/users", `{"email":"not-an-email"}`, 400)
	call(owner, "POST", "/api/admin/users", `{"email":"Member@example.test"}`, 409)
	created := decode[struct {
		User     adminUser
		Emailed  bool
		Password string
	}](t, call(owner, "POST", "/api/admin/users", `{"email":" New@Example.test "}`, 200))
	if created.Emailed || len(created.Password) < 8 || created.User.Email != "new@example.test" || created.User.Admin {
		t.Fatalf("created %+v", created)
	}
	users := decode[[]adminUser](t, call(owner, "GET", "/api/admin/users", "", 200))
	if len(users) != 3 || users[2].LastSeen != 0 || time.Since(time.Unix(users[0].LastSeen, 0)) > time.Minute {
		t.Fatalf("last sign-in %+v", users)
	}
	call(browser(), "POST", "/api/login", `{"email":"new@example.test","password":"`+created.Password+`"}`, 200)
	if users = decode[[]adminUser](t, call(owner, "GET", "/api/admin/users", "", 200)); users[2].LastSeen == 0 {
		t.Fatal("sign-in not recorded")
	}
	call(owner, "DELETE", "/api/admin/users/3", "", 200)

	// There is always an administrator left.
	call(owner, "POST", "/api/admin/users/1/role", `{"admin":false}`, 409)
	call(owner, "POST", "/api/me/delete", `{"password":"owner-password"}`, 409)
	call(owner, "POST", "/api/admin/users/9/role", `{"admin":true}`, 404)
	call(owner, "POST", "/api/admin/users/2/role", `{"admin":true}`, 200)
	if !decode[me](t, call(member, "GET", "/api/me/wallet", "", 200)).Admin {
		t.Fatal("promotion did not take effect")
	}
	call(member, "POST", "/api/admin/users/1/role", `{"admin":false}`, 200)
	call(owner, "GET", "/api/admin/users", "", 403)
	call(member, "POST", "/api/admin/users/2/role", `{"admin":false}`, 409)

	// Without email, an administrator reset hands out a temporary password.
	call(member, "POST", "/api/admin/users/2/reset", "", 400)
	temp := decode[struct {
		Emailed  bool
		Password string
	}](t, call(member, "POST", "/api/admin/users/1/reset", "", 200))
	if temp.Emailed || len(temp.Password) < 8 {
		t.Fatalf("reset without email %+v", temp)
	}
	call(owner, "GET", "/api/me/wallet", "", 401)
	call(anon, "POST", "/api/login", `{"email":"owner@example.test","password":"owner-password"}`, 401)
	call(owner, "POST", "/api/login", `{"email":"owner@example.test","password":"`+temp.Password+`"}`, 200)
	call(anon, "POST", "/api/password/forgot", `{"email":"owner@example.test"}`, 503)
	call(member, "POST", "/api/admin/mail/test", "", 400)
	quiet(t, sent)

	call(member, "DELETE", "/api/admin/users/2", "", 400)
	call(member, "DELETE", "/api/admin/users/1", "", 200)
	call(member, "DELETE", "/api/admin/users/1", "", 404)
	call(owner, "GET", "/api/me/wallet", "", 401)
	call(member, "POST", "/api/me/delete", `{"password":"member-password"}`, 200) // the last account may leave
	if !decode[me](t, call(owner, "POST", "/api/register", `{"email":"next@example.test","password":"next-password"}`, 200)).Admin {
		t.Fatal("the next first account is not an administrator")
	}
}

func TestSettingsAndEmail(t *testing.T) {
	call, sent := testSite(t)
	admin, member, anon := browser(), browser(), browser()
	call(admin, "POST", "/api/register", `{"email":"admin@example.test","password":"admin-password"}`, 200)
	call(member, "POST", "/api/register", `{"email":"member@example.test","password":"member-password"}`, 200)
	type config struct{ Registration, Mail bool }
	if c := decode[config](t, call(anon, "GET", "/api/config", "", 200)); !c.Registration || c.Mail {
		t.Fatalf("default config %+v", c)
	}
	defaults := decode[settingsView](t, call(admin, "GET", "/api/admin/settings", "", 200))
	if !defaults.Registration || defaults.Mail.SMTPPort != 465 || defaults.Mail.SMTPSecurity != "tls" || defaults.MailReady {
		t.Fatalf("default settings %+v", defaults)
	}

	for name, body := range map[string]string{
		"site url scheme":        strings.Replace(settingsBody(true, "secret"), "https://cards.example.test/", "ftp://cards.example.test", 1),
		"site url query":         strings.Replace(settingsBody(true, "secret"), "https://cards.example.test/", "https://cards.example.test/?next=evil", 1),
		"mail needs a site url":  strings.Replace(settingsBody(true, "secret"), "https://cards.example.test/", "", 1),
		"bad sender":             strings.Replace(settingsBody(true, "secret"), "noreply@example.test", "noreply", 1),
		"bad port":               strings.Replace(settingsBody(true, "secret"), `"smtpPort":465`, `"smtpPort":0`, 1),
		"bad security":           strings.Replace(settingsBody(true, "secret"), `"smtpSecurity":"tls"`, `"smtpSecurity":"ssl"`, 1),
		"plaintext password":     strings.Replace(settingsBody(true, "secret"), `"smtpSecurity":"tls"`, `"smtpSecurity":"none"`, 1),
		"unknown provider":       strings.Replace(settingsBody(true, "secret"), `"provider":"smtp"`, `"provider":"sendgrid"`, 1),
		"cloudflare account":     strings.Replace(strings.Replace(settingsBody(true, ""), `"provider":"smtp"`, `"provider":"cloudflare"`, 1), `"cfAccount":""`, `"cfAccount":"123"`, 1),
		"cloudflare needs token": strings.Replace(strings.Replace(settingsBody(true, ""), `"provider":"smtp"`, `"provider":"cloudflare"`, 1), `"cfAccount":""`, `"cfAccount":"`+strings.Repeat("a", 32)+`"`, 1),
	} {
		t.Run(name, func(t *testing.T) { call(admin, "PUT", "/api/admin/settings", body, 400) })
	}

	saved := call(admin, "PUT", "/api/admin/settings", settingsBody(false, "hunter2-secret"), 200)
	if strings.Contains(string(saved), "hunter2") {
		t.Fatal("the SMTP password was sent back")
	}
	view := decode[settingsView](t, saved)
	if view.SiteURL != "https://cards.example.test" || view.Registration || !view.SMTPPasswordSet || !view.MailReady || view.Mail.FromName != "卡簿" {
		t.Fatalf("saved settings %+v", view)
	}
	// Saving the form again without the password keeps it.
	call(admin, "PUT", "/api/admin/settings", settingsBody(false, ""), 200)
	raw := call(admin, "GET", "/api/admin/settings", "", 200)
	if v := decode[settingsView](t, raw); !v.SMTPPasswordSet || strings.Contains(string(raw), "hunter2") {
		t.Fatalf("password lost or leaked: %s", raw)
	}
	if c := decode[config](t, call(anon, "GET", "/api/config", "", 200)); c.Registration || !c.Mail {
		t.Fatalf("config %+v", c)
	}

	call(admin, "POST", "/api/admin/mail/test", "", 200)
	if m := receive(t, sent); m.To != "admin@example.test" || !strings.Contains(m.Subject, "测试") {
		t.Fatalf("test email %+v", m)
	}

	// Registration is closed, except for emails with a pending split invite.
	call(anon, "POST", "/api/register", `{"email":"stranger@example.test","password":"stranger-password"}`, 403)
	call(admin, "PUT", "/api/me/wallet", `{"data":`+mustJSON(t, sampleWallet())+`}`, 200)
	if raw := call(admin, "PUT", "/api/me/split/links/gf", `{"email":"gf@example.test"}`, 200); !strings.Contains(string(raw), `"emailed":true`) {
		t.Fatalf("invite %s", raw)
	}
	invite := receive(t, sent)
	if invite.To != "gf@example.test" || !strings.Contains(invite.Subject, "admin@example.test") || !strings.Contains(invite.Text, "女朋友") || !strings.Contains(invite.Text, "https://cards.example.test") {
		t.Fatalf("invite email %+v", invite)
	}
	if raw := call(admin, "PUT", "/api/me/split/links/gf", `{"email":"gf@example.test"}`, 200); !strings.Contains(string(raw), `"emailed":false`) {
		t.Fatalf("repeated invite %s", raw)
	}
	quiet(t, sent)
	call(browser(), "POST", "/api/register", `{"email":"gf@example.test","password":"gf-password"}`, 200)

	// Forgotten passwords: same answer for every address, one email per minute per account.
	call(anon, "POST", "/api/password/forgot", `{"email":" Member@Example.test "}`, 200)
	token := resetToken(t, receive(t, sent))
	call(anon, "POST", "/api/password/forgot", `{"email":"member@example.test"}`, 200)
	call(anon, "POST", "/api/password/forgot", `{"email":"nobody@example.test"}`, 200)
	quiet(t, sent)

	call(anon, "POST", "/api/password/reset", `{"token":"`+token+`","password":"short"}`, 400)
	call(anon, "POST", "/api/password/reset", `{"token":"not-a-token","password":"member-new-password"}`, 400)
	if got := decode[struct{ Email string }](t, call(anon, "POST", "/api/password/reset", `{"token":"`+token+`","password":"member-new-password"}`, 200)); got.Email != "member@example.test" {
		t.Fatalf("reset signed in as %q", got.Email)
	}
	call(anon, "GET", "/api/me/wallet", "", 200)
	call(member, "GET", "/api/me/wallet", "", 401) // other sessions are signed out
	call(browser(), "POST", "/api/password/reset", `{"token":"`+token+`","password":"another-password"}`, 400)
	call(browser(), "POST", "/api/login", `{"email":"member@example.test","password":"member-new-password"}`, 200)

	// A new account gets a three-day link to set its password; asking for a reset right away still works.
	created := decode[struct {
		Emailed  bool
		Password string
	}](t, call(admin, "POST", "/api/admin/users", `{"email":"new@example.test"}`, 200))
	if !created.Emailed || created.Password != "" {
		t.Fatalf("created with email %+v", created)
	}
	welcome := receive(t, sent)
	if welcome.To != "new@example.test" || !strings.Contains(welcome.Text, "admin@example.test") || !strings.Contains(welcome.Text, "3 天") {
		t.Fatalf("welcome email %+v", welcome)
	}
	first := resetToken(t, welcome)
	call(anon, "POST", "/api/password/forgot", `{"email":"new@example.test"}`, 200)
	second := resetToken(t, receive(t, sent))
	call(browser(), "POST", "/api/password/reset", `{"token":"`+first+`","password":"new-user-password"}`, 400) // replaced by the newer link
	call(browser(), "POST", "/api/password/reset", `{"token":"`+second+`","password":"new-user-password"}`, 200)

	// With email, an administrator reset sends a link instead of showing a password.
	if raw := call(admin, "POST", "/api/admin/users/2/reset", "", 200); !strings.Contains(string(raw), `"emailed":true`) || strings.Contains(string(raw), "password") {
		t.Fatalf("admin reset %s", raw)
	}
	if m := receive(t, sent); m.To != "member@example.test" || resetToken(t, m) == token {
		t.Fatalf("admin reset email %+v", m)
	}
}
