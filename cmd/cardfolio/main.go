package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	_ "modernc.org/sqlite"
)

type server struct {
	db     *sql.DB
	secure bool
}
type account struct {
	ID      int64
	Email   string
	Version int64
	Data    json.RawMessage
}

func openDB(path string) (*sql.DB, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`PRAGMA foreign_keys=ON;
		CREATE TABLE IF NOT EXISTS accounts(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,password BLOB NOT NULL,data TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1);
		CREATE TABLE IF NOT EXISTS sessions(token BLOB PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
		CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

func reply(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func fail(w http.ResponseWriter, status int, message string) {
	reply(w, status, map[string]string{"error": message})
}
func internal(w http.ResponseWriter, err error) {
	log.Printf("database: %v", err)
	fail(w, 500, "保存失败，请稍后重试")
}
func readBody(w http.ResponseWriter, r *http.Request, out any) bool {
	t, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if t != "application/json" {
		fail(w, 415, "需要 JSON 请求")
		return false
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 24<<20))
	d.DisallowUnknownFields()
	if d.Decode(out) != nil || d.Decode(&struct{}{}) != io.EOF {
		fail(w, 400, "提交的数据格式有误")
		return false
	}
	return true
}

func sessionHash(r *http.Request) []byte {
	c, err := r.Cookie("cardfolio_session")
	if err != nil || len(c.Value) != 64 {
		return nil
	}
	hash := sha256.Sum256([]byte(c.Value))
	return hash[:]
}
func (s server) current(w http.ResponseWriter, r *http.Request) (account, bool) {
	var a account
	var raw string
	err := s.db.QueryRow(`SELECT a.id,a.email,a.version,a.data FROM accounts a JOIN sessions s ON a.id=s.user_id WHERE s.token=? AND s.expires>?`, sessionHash(r), time.Now().Unix()).Scan(&a.ID, &a.Email, &a.Version, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 401, "请登录账户")
		return a, false
	}
	if err != nil {
		internal(w, err)
		return a, false
	}
	a.Data = json.RawMessage(raw)
	return a, true
}
func envelope(w http.ResponseWriter, a account) {
	reply(w, 200, map[string]any{"email": a.Email, "version": a.Version, "data": a.Data})
}
func (s server) setCookie(w http.ResponseWriter, r *http.Request, value string, age int) {
	http.SetCookie(w, &http.Cookie{Name: "cardfolio_session", Value: value, Path: "/", MaxAge: age, HttpOnly: true, Secure: s.secure || r.TLS != nil, SameSite: http.SameSiteLaxMode})
}
func (s server) auth(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Email, Password string
		Data            *Wallet
	}
	if !readBody(w, r, &input) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(input.Email))
	addr, err := mail.ParseAddress(email)
	if err != nil || addr.Address != email || len(email) > 254 || len(input.Password) < 8 || len(input.Password) > 72 {
		fail(w, 400, "请输入有效邮箱和 8 至 72 字节的密码")
		return
	}
	var id int64
	var raw string
	var version int64
	if r.URL.Path == "/api/register" {
		if input.Data == nil || !input.Data.valid() {
			fail(w, 400, "卡包数据无效")
			return
		}
		hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
		if err != nil {
			internal(w, err)
			return
		}
		data, _ := json.Marshal(input.Data)
		raw = string(data)
		err = s.db.QueryRow("INSERT INTO accounts(email,password,data) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id,version", email, hashed, raw).Scan(&id, &version)
		if errors.Is(err, sql.ErrNoRows) {
			fail(w, 409, "该邮箱已注册")
			return
		}
		if err != nil {
			internal(w, err)
			return
		}
	} else {
		var hashed []byte
		err = s.db.QueryRow("SELECT id,password,data,version FROM accounts WHERE email=?", email).Scan(&id, &hashed, &raw, &version)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			internal(w, err)
			return
		}
		if err != nil || bcrypt.CompareHashAndPassword(hashed, []byte(input.Password)) != nil {
			fail(w, 401, "邮箱或密码错误")
			return
		}
	}
	var key [32]byte
	rand.Read(key[:])
	token := hex.EncodeToString(key[:])
	hash := sha256.Sum256([]byte(token))
	const ttl = 30 * 24 * 60 * 60
	if _, err = s.db.Exec("DELETE FROM sessions WHERE expires<=?", time.Now().Unix()); err != nil {
		internal(w, err)
		return
	}
	if _, err = s.db.Exec("INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)", hash[:], id, time.Now().Unix()+ttl); err != nil {
		internal(w, err)
		return
	}
	s.setCookie(w, r, token, ttl)
	envelope(w, account{id, email, version, json.RawMessage(raw)})
}
func (s server) save(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	var input struct {
		Email   string
		Version int64
		Data    Wallet
	}
	if !readBody(w, r, &input) {
		return
	}
	if input.Email != a.Email {
		fail(w, 409, "账户已切换，请刷新后重试")
		return
	}
	if !input.Data.valid() {
		fail(w, 400, "请检查金额、日期和关联卡片")
		return
	}
	data, _ := json.Marshal(input.Data)
	var version int64
	err := s.db.QueryRow("UPDATE accounts SET data=?,version=version+1 WHERE id=? AND version=? RETURNING version", string(data), a.ID, input.Version).Scan(&version)
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 409, "其他设备已更新卡包，请刷新后重试")
		return
	}
	if err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, map[string]int64{"version": version})
}
func (s server) handler() http.Handler {
	api := http.NewServeMux()
	api.HandleFunc("GET /api/fx", fx)
	api.HandleFunc("POST /api/register", s.auth)
	api.HandleFunc("POST /api/login", s.auth)
	api.HandleFunc("GET /api/wallet", func(w http.ResponseWriter, r *http.Request) {
		if a, ok := s.current(w, r); ok {
			envelope(w, a)
		}
	})
	api.HandleFunc("PUT /api/wallet", s.save)
	api.HandleFunc("POST /api/logout", func(w http.ResponseWriter, r *http.Request) {
		if _, err := s.db.Exec("DELETE FROM sessions WHERE token=?", sessionHash(r)); err != nil {
			internal(w, err)
			return
		}
		s.setCookie(w, r, "", -1)
		reply(w, 200, struct{}{})
	})
	mux := http.NewServeMux()
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		api.ServeHTTP(w, r)
	})
	mux.Handle("/", http.FileServer(http.Dir("web/dist")))
	return http.NewCrossOriginProtection().Handler(mux)
}
func main() {
	path := os.Getenv("CARDFOLIO_DB")
	if path == "" {
		path = "data/cardfolio.db"
	}
	db, err := openDB(path)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	addr := os.Getenv("CARDFOLIO_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	s := server{db, os.Getenv("CARDFOLIO_SECURE_COOKIE") == "1"}
	log.Printf("Cardfolio listening on %s", addr)
	httpServer := http.Server{Addr: addr, Handler: s.handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 90 * time.Second, MaxHeaderBytes: 16384}
	log.Fatal(httpServer.ListenAndServe())
}
