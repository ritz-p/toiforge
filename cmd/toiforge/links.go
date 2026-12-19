package main

import (
	"context"
	"errors"
	"github.com/ritz-p/toiforge/internal/quiz"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"slices"
	"sync"
	"time"
)

type linkResult struct {
	ETag      string `json:"etag,omitempty"`
	Modified  string `json:"last_modified,omitempty"`
	Changed   bool   `json:"changed,omitempty"`
	URL       string `json:"url"`
	Questions []int  `json:"questions"`
	Status    int    `json:"status,omitempty"`
	Result    string `json:"result"`
	Final     string `json:"final,omitempty"`
}

func allowedLink(u *url.URL) bool {
	return u != nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && (u.Port() == "" || u.Port() == "443")
}
func publicAddress(addr netip.Addr) bool {
	ip := addr.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" {
		return false
	}
	if ip.Is6() && !netip.MustParsePrefix("2000::/3").Contains(ip) {
		return false
	}
	for _, prefix := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "2001::/23", "2001:db8::/32", "2002::/16"} {
		if netip.MustParsePrefix(prefix).Contains(ip) {
			return false
		}
	}
	return true
}

// Resolve once and dial the checked address. TLS still verifies the original host.
func dialReference(ctx context.Context, network, addr string) (net.Conn, error) {
	host, port, err := net.SplitHostPort(addr)
	if err != nil || port != "443" {
		return nil, errors.New("unsupported destination")
	}
	ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, err
	}
	d := net.Dialer{Timeout: 4 * time.Second}
	for _, ip := range ips {
		if !publicAddress(ip) {
			continue
		}
		c, err := d.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return c, nil
		}
	}
	return nil, errors.New("no reachable public address")
}
func checkPage(c *http.Client, raw string) linkResult {
	out := linkResult{URL: raw, Result: "unconfirmed"}
	u, err := url.Parse(raw)
	if err != nil || !allowedLink(u) {
		out.Result = "skipped"
		return out
	}
	for _, method := range []string{"HEAD", "GET"} {
		req, err := http.NewRequest(method, raw, nil)
		if err != nil {
			return out
		}
		req.Header.Set("User-Agent", "ToiForge-ReferenceCheck/1.0")
		res, err := c.Do(req)
		if err != nil {
			return out
		}
		res.Body.Close()
		out.Status = res.StatusCode
		if last := res.Request.URL.String(); last != raw {
			out.Final = last
		}
		if res.StatusCode >= 200 && res.StatusCode < 300 {
			out.ETag = res.Header.Get("ETag")
			out.Modified = res.Header.Get("Last-Modified")
			out.Result = "ok"
			return out
		}
		if method == "HEAD" && (res.StatusCode == 405 || res.StatusCode == 501 || res.StatusCode == 404 || res.StatusCode == 410) {
			continue
		}
		if res.StatusCode == 404 || res.StatusCode == 410 {
			out.Result = "broken"
		}
		return out
	}
	return out
}
func references(bank []quiz.Problem) []linkResult {
	refs := map[string][]int{}
	for _, q := range bank {
		for _, r := range q.References {
			u, err := url.Parse(r.URL)
			if err != nil {
				continue
			}
			u.Fragment = ""
			u.RawFragment = ""
			key := u.String()
			if !slices.Contains(refs[key], q.Number) {
				refs[key] = append(refs[key], q.Number)
			}
		}
	}
	keys := []string{}
	for key := range refs {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	out := make([]linkResult, len(keys))
	tr := &http.Transport{DialContext: dialReference, MaxConnsPerHost: 1, MaxResponseHeaderBytes: 1 << 18, IdleConnTimeout: 10 * time.Second}
	defer tr.CloseIdleConnections()
	c := &http.Client{Timeout: 12 * time.Second, Transport: tr, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) > 5 || !allowedLink(req.URL) {
			return errors.New("unsupported redirect")
		}
		return nil
	}}
	hosts := map[string][]int{}
	for i, key := range keys {
		u, _ := url.Parse(key)
		hosts[u.Hostname()] = append(hosts[u.Hostname()], i)
	}
	var wg sync.WaitGroup
	slots := make(chan struct{}, 6)
	for _, indices := range hosts {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j, i := range indices {
				if j > 0 {
					time.Sleep(450 * time.Millisecond)
				}
				slots <- struct{}{}
				out[i] = checkPage(c, keys[i])
				<-slots
				out[i].Questions = refs[keys[i]]
				slices.Sort(out[i].Questions)
			}
		}()
	}
	wg.Wait()
	return out
}

func compareReferences(now, before []linkResult) {
	saved := map[string]linkResult{}
	for _, r := range before {
		if r.Result == "ok" {
			saved[r.URL] = r
		}
	}
	for i, v := range now {
		old, ok := saved[v.URL]
		if !ok || v.Result != "ok" {
			continue
		}
		now[i].Changed = old.Final != v.Final || (old.ETag != "" && v.ETag != "" && old.ETag != v.ETag) || (old.Modified != "" && v.Modified != "" && old.Modified != v.Modified)
	}
}
