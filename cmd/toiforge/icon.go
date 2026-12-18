package main

import (
	"bytes"
	"errors"
	"image/png"
	"io"
	"os"
	"path/filepath"
)

func readIcon(dir, name string) ([]byte, error) {
	const maxSize = 4 << 20
	if !filepath.IsLocal(name) {
		return nil, errors.New("設定ディレクトリ内の相対パスを指定してください")
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	info, err := root.Stat(name)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > maxSize {
		return nil, errors.New("4 MiB 以内の通常ファイルを指定してください")
	}
	file, err := root.Open(name)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxSize+1))
	if err != nil {
		return nil, err
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	if len(data) > maxSize || cfg.Width > 4096 || cfg.Height > 4096 {
		return nil, errors.New("PNG のサイズが上限を超えています")
	}
	if _, err := png.Decode(bytes.NewReader(data)); err != nil {
		return nil, err
	}
	return data, nil
}
