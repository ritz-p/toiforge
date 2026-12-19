package main

import (
	"io"
	"net/http"
	"net/netip"
	"strings"
	"testing"
)

type responses func(*http.Request) (*http.Response, error)

func (f responses) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestLinkCheck(t *testing.T) {
	for _, s := range []string{"10.0.0.1", "169.254.169.254", "127.0.0.1", "::1", "::ffff:192.168.1.1", "fd00::1", "100.64.1.2"} {
		if publicAddress(netip.MustParseAddr(s)) {
			t.Fatal(s)
		}
	}
	for code, want := range map[int]string{200: "ok", 403: "unconfirmed", 404: "broken", 410: "broken", 429: "unconfirmed", 500: "unconfirmed"} {
		c := &http.Client{Transport: responses(func(r *http.Request) (*http.Response, error) {
			status := code
			if r.Method == "HEAD" {
				status = 405
			}
			return &http.Response{Request: r, StatusCode: status, Body: io.NopCloser(strings.NewReader(""))}, nil
		})}
		if got := checkPage(c, "https://docs.example/page"); got.Result != want {
			t.Fatal(got)
		}
		if got := checkPage(c, "http://docs.example/"); got.Result != "skipped" {
			t.Fatal(got)
		}
	}
}
