package core

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"absensiku/internal/apperror"
	"absensiku/internal/i18n"
)

var objectIDCounter atomic.Uint32
var processRandom [5]byte

var nipCounter atomic.Uint32

func init() {
	_, _ = rand.Read(processRandom[:])
	var b [4]byte
	_, _ = rand.Read(b[:])
	objectIDCounter.Store(binary.BigEndian.Uint32(b[:]))
	_, _ = rand.Read(b[:])
	nipCounter.Store(binary.BigEndian.Uint32(b[:]) % 9000)
}

// GenerateNIP membuat Nomor Induk Pegawai 12 digit angka format YYYYMMDD + 4 digit unik (mis. 202612260001).
func GenerateNIP(now time.Time) string {
	seq := (nipCounter.Add(1) % 9000) + 1000
	return fmt.Sprintf("%s%04d", now.Format("20060102"), seq)
}

// NewObjectIDHex generates a 24-char lowercase hex string matching MongoDB ObjectId layout
// (4-byte big-endian Unix timestamp + 5-byte random + 3-byte monotonic counter),
// preserving `ORDER BY id DESC` chronological ordering without any MongoDB dependency.
func NewObjectIDHex() string {
	var b [12]byte
	binary.BigEndian.PutUint32(b[0:4], uint32(time.Now().Unix()))
	copy(b[4:9], processRandom[:])
	c := objectIDCounter.Add(1)
	b[9] = byte(c >> 16)
	b[10] = byte(c >> 8)
	b[11] = byte(c)
	return hex.EncodeToString(b[:])
}

func IsValidObjectID(s string) bool {
	if len(s) != 24 {
		return false
	}
	for i := 0; i < 24; i++ {
		c := s[i]
		isHex := (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
		if !isHex {
			return false
		}
	}
	return true
}

func ParseObjectID(id, label string) (string, error) {
	trimmed := strings.TrimSpace(id)
	if !IsValidObjectID(trimmed) {
		var arg any = label
		if strings.HasPrefix(label, "label.") {
			arg = i18n.KeyArg(label)
		}
		return "", apperror.BadRequestKey("common.invalid_id", arg)
	}
	return strings.ToLower(trimmed), nil
}
