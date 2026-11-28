package main

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"golang.org/x/crypto/bcrypt"
)

// checkPassword verifies the signed-in account's current password.
func (s server) checkPassword(w http.ResponseWriter, a account, password string) bool {
	var hash []byte
	if err := s.db.QueryRow("SELECT password FROM accounts WHERE id=?", a.ID).Scan(&hash); err != nil {
		internal(w, err)
		return false
	}
	if bcrypt.CompareHashAndPassword(hash, []byte(password)) != nil {
		fail(w, 403, "当前密码不正确")
		return false
	}
	return true
}

// changePassword sets a new password and signs out every other session.
func (s server) changePassword(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	var input struct{ Current, Next string }
	if !readBody(w, r, &input) {
		return
	}
	if len(input.Next) < 8 || len(input.Next) > 72 {
		fail(w, 400, "新密码须为 8 至 72 字节")
		return
	}
	if !s.checkPassword(w, a, input.Current) {
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(input.Next), bcrypt.DefaultCost)
	if err == nil {
		_, err = s.db.Exec("UPDATE accounts SET password=? WHERE id=?", hash, a.ID)
	}
	if err == nil {
		_, err = s.db.Exec("DELETE FROM sessions WHERE user_id=? AND token<>?", a.ID, sessionHash(r))
	}
	if err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, struct{}{})
}

// deleteAccount removes the account; its wallet, sessions, API keys and split links cascade.
func (s server) deleteAccount(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	var input struct{ Password string }
	if !readBody(w, r, &input) || !s.checkPassword(w, a, input.Password) {
		return
	}
	if _, err := s.db.Exec("DELETE FROM accounts WHERE id=?", a.ID); err != nil {
		internal(w, err)
		return
	}
	s.setCookie(w, r, "", -1)
	reply(w, 200, struct{}{})
}

// resetPassword gives an account a random temporary password and signs out its sessions.
// There is no email delivery, so the server operator runs `cardfolio reset-password <email>`.
func resetPassword(db *sql.DB, email string) (string, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	password := rand.Text()
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	var id int64
	err = db.QueryRow("UPDATE accounts SET password=? WHERE email=? RETURNING id", hash, email).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", fmt.Errorf("找不到账户 %s", email)
	}
	if err != nil {
		return "", err
	}
	_, err = db.Exec("DELETE FROM sessions WHERE user_id=?", id)
	return password, err
}
