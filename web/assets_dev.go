//go:build !embedded

package web

import (
	"io/fs"
	"os"
)

func Assets() fs.FS { return os.DirFS("web/dist") }
