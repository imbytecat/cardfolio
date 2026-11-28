package main

import (
	"log"
	"net/http"
	"net/mail"
	"slices"
	"strconv"
	"strings"
	"time"
)

// A person in your split ledger can be linked to another account. Once that account
// accepts, it gets a read-only view of what you charged to it and of its repayments.
// The data stays in your wallet; the member's view is projected from it on every read.

type linkState struct {
	PersonID string `json:"personId"`
	Email    string `json:"email"`
	Accepted bool   `json:"accepted"`
}

func (s server) splitLinks(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	rows, err := s.db.Query("SELECT person_id,email,member_id IS NOT NULL FROM split_links WHERE owner_id=? ORDER BY id", a.ID)
	if err != nil {
		internal(w, err)
		return
	}
	defer rows.Close()
	links := []linkState{}
	for rows.Next() {
		var l linkState
		if err = rows.Scan(&l.PersonID, &l.Email, &l.Accepted); err != nil {
			internal(w, err)
			return
		}
		links = append(links, l)
	}
	if err = rows.Err(); err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, links)
}

// inviteMember links one of your people to an account email. The invite waits for that
// account to accept, and works whether or not the email is registered yet.
func (s server) inviteMember(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	var input struct{ Email string }
	if !readBody(w, r, &input) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if addr, err := mail.ParseAddress(email); err != nil || addr.Address != email || len(email) > 254 {
		fail(w, 400, "请输入有效的邮箱")
		return
	}
	if email == a.Email {
		fail(w, 400, "不能关联自己的账号")
		return
	}
	wallet, _, err := s.loadWallet(a.ID)
	if err != nil {
		internal(w, err)
		return
	}
	person := r.PathValue("person")
	if !slices.ContainsFunc(wallet.Split.People, func(p Person) bool { return p.ID == person }) {
		fail(w, 404, "找不到这个成员")
		return
	}
	var previous string
	_ = s.db.QueryRow("SELECT email FROM split_links WHERE owner_id=? AND person_id=?", a.ID, person).Scan(&previous)
	_, err = s.db.Exec(`INSERT INTO split_links(owner_id,person_id,email,member_id,created) VALUES(?,?,?,NULL,?)
	  ON CONFLICT(owner_id,person_id) DO UPDATE SET email=excluded.email, member_id=NULL, created=excluded.created`, a.ID, person, email, time.Now().Unix())
	if err != nil {
		internal(w, err)
		return
	}
	// Only a new address gets an email, so saving the same invite again does not resend it.
	cfg, err := s.settings()
	emailed := err == nil && cfg.mailReady() && previous != email
	if emailed {
		i := slices.IndexFunc(wallet.Split.People, func(p Person) bool { return p.ID == person })
		s.sendLater(inviteEmail(cfg.SiteURL, email, a.Email, wallet.Split.People[i].Name))
	}
	reply(w, 200, struct {
		linkState
		Emailed bool `json:"emailed"`
	}{linkState{person, email, false}, emailed})
}

func (s server) unlinkMember(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	if _, err := s.db.Exec("DELETE FROM split_links WHERE owner_id=? AND person_id=?", a.ID, r.PathValue("person")); err != nil {
		internal(w, err)
		return
	}
	reply(w, 200, struct{}{})
}

// pruneLinks drops links to people that are no longer in the owner's wallet.
func (s server) pruneLinks(ownerID int64, w Wallet) {
	ids := []any{ownerID}
	for _, p := range w.Split.People {
		ids = append(ids, p.ID)
	}
	query := "DELETE FROM split_links WHERE owner_id=?"
	if len(ids) > 1 {
		query += " AND person_id NOT IN (?" + strings.Repeat(",?", len(ids)-2) + ")"
	}
	if _, err := s.db.Exec(query, ids...); err != nil {
		log.Printf("prune split links: %v", err)
	}
}

type sharedCard struct {
	ID      string `json:"id"`
	Bank    string `json:"bank"`
	Name    string `json:"name"`
	Network string `json:"network"`
}

// sharedLedger is what a linked member sees: only their own shares and repayments.
type sharedLedger struct {
	ID          int64        `json:"id"`
	Owner       string       `json:"owner"`
	Person      Person       `json:"person"`
	Cards       []sharedCard `json:"cards"`
	Expenses    []Expense    `json:"expenses"`
	Settlements []Settlement `json:"settlements"`
}

type invite struct {
	ID     int64  `json:"id"`
	Owner  string `json:"owner"`
	Person Person `json:"person"`
}

func project(w Wallet, person Person) sharedLedger {
	view := sharedLedger{Person: person, Cards: []sharedCard{}, Expenses: []Expense{}, Settlements: []Settlement{}}
	used := map[string]bool{}
	for _, e := range w.Expenses {
		i := slices.IndexFunc(e.Shares, func(s Share) bool { return s.PersonID == person.ID })
		if i < 0 {
			continue
		}
		e.Shares, e.Ref = []Share{e.Shares[i]}, ""
		view.Expenses = append(view.Expenses, e)
		used[e.CardID] = true
	}
	for _, c := range w.Cards {
		if used[c.ID] {
			view.Cards = append(view.Cards, sharedCard{c.ID, c.Bank, c.Name, c.Network})
		}
	}
	for _, s := range w.Split.Settlements {
		if s.PersonID == person.ID {
			view.Settlements = append(view.Settlements, s)
		}
	}
	return view
}

// sharedWithMe lists pending invites addressed to this account and the ledgers it has joined.
func (s server) sharedWithMe(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	rows, err := s.db.Query(`SELECT l.id,l.owner_id,o.email,l.person_id,l.member_id IS NOT NULL FROM split_links l JOIN accounts o ON o.id=l.owner_id
	  WHERE l.member_id=? OR (l.member_id IS NULL AND l.email=?) ORDER BY l.id`, a.ID, a.Email)
	if err != nil {
		internal(w, err)
		return
	}
	type link struct {
		id, owner     int64
		email, person string
		accepted      bool
	}
	var links []link
	for rows.Next() {
		var l link
		if err = rows.Scan(&l.id, &l.owner, &l.email, &l.person, &l.accepted); err != nil {
			rows.Close()
			internal(w, err)
			return
		}
		links = append(links, l)
	}
	rows.Close()
	out := struct {
		Invites []invite       `json:"invites"`
		Shared  []sharedLedger `json:"shared"`
	}{[]invite{}, []sharedLedger{}}
	for _, l := range links {
		wallet, _, err := s.loadWallet(l.owner)
		if err != nil {
			internal(w, err)
			return
		}
		i := slices.IndexFunc(wallet.Split.People, func(p Person) bool { return p.ID == l.person })
		if i < 0 {
			continue // the owner removed this person; the link is pruned on their next save
		}
		if !l.accepted {
			out.Invites = append(out.Invites, invite{l.id, l.email, wallet.Split.People[i]})
			continue
		}
		view := project(wallet, wallet.Split.People[i])
		view.ID, view.Owner = l.id, l.email
		out.Shared = append(out.Shared, view)
	}
	reply(w, 200, out)
}

func (s server) acceptInvite(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	res, err := s.db.Exec("UPDATE split_links SET member_id=? WHERE id=? AND email=? AND member_id IS NULL", a.ID, id, a.Email)
	if err != nil {
		internal(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		fail(w, 404, "邀请不存在或已失效")
		return
	}
	reply(w, 200, struct{}{})
}

// leaveShared declines an invite or stops following a ledger you joined.
func (s server) leaveShared(w http.ResponseWriter, r *http.Request) {
	a, ok := s.current(w, r)
	if !ok {
		return
	}
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	res, err := s.db.Exec("DELETE FROM split_links WHERE id=? AND (member_id=? OR (member_id IS NULL AND email=?))", id, a.ID, a.Email)
	if err != nil {
		internal(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		fail(w, 404, "找不到这条分账关联")
		return
	}
	reply(w, 200, struct{}{})
}
