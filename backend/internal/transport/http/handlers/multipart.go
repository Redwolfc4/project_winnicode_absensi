package handlers

import (
	"io"
	"mime/multipart"

	"absensiku/internal/apperror"
)

// readMultipartFile reads an uploaded multipart file up to maxBytes without loading oversized payloads.
func readMultipartFile(fh *multipart.FileHeader, maxBytes int64, tooBigKey, readErrKey string) ([]byte, error) {
	if fh.Size > maxBytes {
		return nil, apperror.BadRequestKey(tooBigKey)
	}
	f, err := fh.Open()
	if err != nil {
		return nil, apperror.BadRequestKey(readErrKey)
	}
	raw, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	_ = f.Close()
	if err != nil {
		return nil, apperror.BadRequestKey(readErrKey)
	}
	if int64(len(raw)) > maxBytes {
		return nil, apperror.BadRequestKey(tooBigKey)
	}
	return raw, nil
}
