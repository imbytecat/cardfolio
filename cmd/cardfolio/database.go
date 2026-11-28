package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"

	_ "modernc.org/sqlite"
)

// Version 1 separates credentials from wallet data. Existing account and session IDs remain valid.
func openDB(path string) (*sql.DB, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return nil, err
	}
	absolute, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	uri := url.URL{Scheme: "file", Path: absolute, RawQuery: "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"}
	db, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if err = migrateDB(db); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}
func migrateDB(db *sql.DB) error {
	ctx := context.Background()
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	if _, err = conn.ExecContext(ctx, "BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer conn.ExecContext(ctx, "ROLLBACK")
	var version int
	if err = conn.QueryRowContext(ctx, "PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	if version > 1 {
		return fmt.Errorf("unsupported database schema version %d", version)
	}
	if version == 0 {
		if _, err = conn.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS accounts (
     id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
     token BLOB PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
    CREATE TABLE wallets (
     user_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
     version INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL);`); err != nil {
			return err
		}
		var legacy int
		if err = conn.QueryRowContext(ctx, "SELECT count(*) FROM pragma_table_info('accounts') WHERE name IN ('data','version')").Scan(&legacy); err != nil {
			return err
		}
		if legacy == 2 {
			if _, err = conn.ExecContext(ctx, `INSERT INTO wallets(user_id,version,data) SELECT id,version,data FROM accounts;
      ALTER TABLE accounts DROP COLUMN data; ALTER TABLE accounts DROP COLUMN version;`); err != nil {
				return err
			}
		} else if legacy != 0 {
			return fmt.Errorf("incomplete legacy account schema")
		}
		if _, err = conn.ExecContext(ctx, "PRAGMA user_version=1"); err != nil {
			return err
		}
	}
	_, err = conn.ExecContext(ctx, "COMMIT")
	return err
}
