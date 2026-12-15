package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func TestOrigin(t *testing.T) {
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != "atlas.icola.cc" || r.URL.RequestURI() != "/__atlas/a/map.webp?year=2026" || r.Header.Get("Range") != "bytes=0-2" || r.Header.Get("X-Forwarded-For") != "192.0.2.1" || r.Header.Get("X-Real-IP") != "" {
			t.Errorf("unexpected upstream request %s %s %v", r.Host, r.URL, r.Header)
		}
		w.Header().Set("Cache-Control", "public, immutable")
		w.Header().Set("Content-Range", "bytes 0-2/6")
		w.WriteHeader(206)
		io.WriteString(w, "abc")
	}))
	defer origin.Close()
	u, _ := url.Parse(origin.URL)
	r := httptest.NewRequest("GET", "https://atlas.icola.cc:443/__atlas/a/map.webp?year=2026", nil)
	r.Header.Set("Range", "bytes=0-2")
	r.Header.Set("X-Forwarded-For", "fake")
	r.Header.Set("X-Real-IP", "fake")
	w := httptest.NewRecorder()
	handler(u).ServeHTTP(w, r)
	if w.Code != 206 || w.Body.String() != "abc" || w.Header().Get("Cache-Control") != "public, immutable" || w.Header().Get("X-Atlas-Transport") != "h3-bbr" {
		t.Fatal(w)
	}
}
func TestRequestLimits(t *testing.T) {
	for _, v := range []struct {
		host, method string
		status       int
	}{
		{"example.org", "GET", 421}, {"atlas.icola.cc:8000", "GET", 421}, {"atlas.icola.cc", "CONNECT", 405}, {"atlas-backup.icola.cc", "POST", 405}, {"space.colafun.xyz", "PUT", 405},
	} {
		r := httptest.NewRequest(v.method, "/", nil)
		r.Host = v.host
		w := httptest.NewRecorder()
		handler(nil).ServeHTTP(w, r)
		if w.Code != v.status {
			t.Errorf("%v: %d", v, w.Code)
		}
	}
}
