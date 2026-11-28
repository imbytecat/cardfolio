package main

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

// The first account becomes an administrator; administrators manage users and site settings.
// There is always at least one administrator once any account exists.

func (s server) isAdmin(id int64) bool {
	var n int
	return s.db.QueryRow("SELECT count(*) FROM admins WHERE user_id=?", id).Scan(&n) == nil && n > 0
}

// promoteFirstAccount makes the earliest account an administrator when there is none.
func promoteFirstAccount(db interface {
	Exec(string, ...any) (sql.Result, error)
}) error {
	_, err := db.Exec("INSERT INTO admins(user_id) SELECT id FROM accounts WHERE NOT EXISTS (SELECT 1 FROM admins) ORDER BY id LIMIT 1")
	return err
}

// admin wraps handlers that need an administrator session.
func (s server) admin(next func(http.ResponseWriter, *http.Request, account)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		a, ok := s.current(w, r)
		if !ok {
			return
		}
		if !s.isAdmin(a.ID) {
			fail(w, 403, "需要管理员权限")
			return
		}
		next(w, r, a)
	}
}

var started = time.Now()

// adminSystem reports what the overview page shows besides settings and users.
func (s server) adminSystem(w http.ResponseWriter, _ *http.Request, _ account) {
	var size int64
	if err := s.db.QueryRow("SELECT page_count*page_size FROM pragma_page_count(),pragma_page_size()").Scan(&size); err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, map[string]any{"version": version, "started": started.Unix(), "databaseBytes": size, "secureCookie": s.secure})
}

type adminUser struct {
	ID    int64  `json:"id"`
	Email string `json:"email"`
	Admin bool   `json:"admin"`
	Cards int    `json:"cards"`
	// LastSeen is the last sign-in within the session lifetime, or 0.
	LastSeen int64 `json:"lastSeen"`
}

func (s server) adminUsers(w http.ResponseWriter, _ *http.Request, _ account) {
	rows, err := s.db.Query(`SELECT a.id,a.email,EXISTS(SELECT 1 FROM admins d WHERE d.user_id=a.id),
	  COALESCE(json_array_length(w.data,'$.cards'),0),COALESCE((SELECT max(expires) FROM sessions s WHERE s.user_id=a.id AND s.expires>?),0)
	  FROM accounts a LEFT JOIN wallets w ON w.user_id=a.id ORDER BY a.id`, time.Now().Unix())
	if err != nil {
		internal(w, err)
		return
	}
	defer rows.Close()
	users := []adminUser{}
	for rows.Next() {
		var u adminUser
		if err = rows.Scan(&u.ID, &u.Email, &u.Admin, &u.Cards, &u.LastSeen); err != nil {
			internal(w, err)
			return
		}
		if u.LastSeen > 0 {
			u.LastSeen -= sessionTTL
		}
		users = append(users, u)
	}
	if err = rows.Err(); err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, users)
}

// createUser opens an account for someone, which matters once public registration is closed.
// With email it sends a link to set a password; otherwise the administrator gets a temporary password to pass on.
func (s server) createUser(w http.ResponseWriter, r *http.Request, a account) {
	var in struct{ Email string }
	if !readBody(w, r, &in) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !validAddress(email) {
		fail(w, 400, "请输入有效的邮箱")
		return
	}
	cfg, err := s.settings()
	if err != nil {
		internal(w, err)
		return
	}
	password := rand.Text()
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		internal(w, err)
		return
	}
	tx, err := s.db.Begin()
	if err != nil {
		internal(w, err)
		return
	}
	defer tx.Rollback()
	id, err := createAccount(tx, email, hash)
	if errors.Is(err, errTaken) {
		fail(w, 409, "该邮箱已注册")
		return
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		internal(w, err)
		return
	}
	out := struct {
		User      adminUser `json:"user"`
		Emailed   bool      `json:"emailed"`
		Password  string    `json:"password,omitempty"`
		MailError string    `json:"mailError,omitempty"`
	}{User: adminUser{ID: id, Email: email}}
	if cfg.mailReady() {
		token, err := s.issueReset(id, welcomeTTL)
		if err == nil {
			err = s.send(r.Context(), welcomeEmail(cfg.SiteURL, email, a.Email, token))
		}
		out.Emailed = err == nil
		if err != nil {
			// The account exists either way; hand over the temporary password instead.
			out.MailError = err.Error()
		}
	}
	if !out.Emailed {
		out.Password = password
	}
	reply(w, 200, out)
}

func userID(r *http.Request) int64 {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id
}

func (s server) setRole(w http.ResponseWriter, r *http.Request, _ account) {
	var in struct{ Admin bool }
	if !readBody(w, r, &in) {
		return
	}
	id := userID(r)
	var exists int
	if err := s.db.QueryRow("SELECT count(*) FROM accounts WHERE id=?", id).Scan(&exists); err != nil || exists == 0 {
		fail(w, 404, "找不到这个用户")
		return
	}
	var err error
	if in.Admin {
		_, err = s.db.Exec("INSERT INTO admins(user_id) VALUES(?) ON CONFLICT DO NOTHING", id)
	} else {
		var admins int
		if err = s.db.QueryRow("SELECT count(*) FROM admins WHERE user_id<>?", id).Scan(&admins); err == nil && admins == 0 {
			fail(w, 409, "至少要保留一位管理员")
			return
		}
		_, err = s.db.Exec("DELETE FROM admins WHERE user_id=?", id)
	}
	if err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, struct{}{})
}

// adminReset emails a reset link when email works, otherwise returns a one-time temporary password.
func (s server) adminReset(w http.ResponseWriter, r *http.Request, a account) {
	id := userID(r)
	if id == a.ID {
		fail(w, 400, "要修改自己的密码，请到“设置”里操作")
		return
	}
	var email string
	if err := s.db.QueryRow("SELECT email FROM accounts WHERE id=?", id).Scan(&email); err != nil {
		fail(w, 404, "找不到这个用户")
		return
	}
	cfg, err := s.settings()
	if err != nil {
		internal(w, err)
		return
	}
	if cfg.mailReady() {
		token, err := s.issueReset(id, resetTTL)
		if err == nil {
			err = s.send(r.Context(), resetEmail(cfg.SiteURL, email, token))
		}
		if err != nil {
			fail(w, 502, "重置邮件发送失败："+err.Error())
			return
		}
		reply(w, 200, map[string]any{"emailed": true})
		return
	}
	password, err := resetPassword(s.db, email)
	if err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, map[string]any{"emailed": false, "password": password})
}

func (s server) adminDeleteUser(w http.ResponseWriter, r *http.Request, a account) {
	id := userID(r)
	if id == a.ID {
		fail(w, 400, "要删除自己的账户，请到“设置”里操作")
		return
	}
	res, err := s.db.Exec("DELETE FROM accounts WHERE id=?", id)
	if err != nil {
		internal(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		fail(w, 404, "找不到这个用户")
		return
	}
	reply(w, 200, struct{}{})
}

// makeAdmin is the `cardfolio make-admin <email>` recovery command.
func makeAdmin(db *sql.DB, email string) error {
	email = strings.ToLower(strings.TrimSpace(email))
	var id int64
	err := db.QueryRow("SELECT id FROM accounts WHERE email=?", email).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("找不到账户 %s", email)
	}
	if err == nil {
		_, err = db.Exec("INSERT INTO admins(user_id) VALUES(?) ON CONFLICT DO NOTHING", id)
	}
	return err
}

// lastAdminWithOthers reports whether removing this account would leave other users without an administrator.
func (s server) lastAdminWithOthers(id int64) bool {
	var others, admins int
	if s.db.QueryRow("SELECT count(*) FROM accounts WHERE id<>?", id).Scan(&others) != nil || others == 0 || !s.isAdmin(id) {
		return false
	}
	return s.db.QueryRow("SELECT count(*) FROM admins WHERE user_id<>?", id).Scan(&admins) == nil && admins == 0
}
