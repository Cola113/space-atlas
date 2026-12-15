// The browser-facing HTTP/3 endpoint is separate from the Hy2 listener.
// Nginx still owns URL mapping, cache policy, releases and the cloud API.
package main

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/sagernet/quic-go"
	"github.com/sagernet/quic-go/http3"
	bbr "github.com/sagernet/sing-quic/congestion_meta2"
)

func atlasHost(authority string) string {
	host := strings.TrimSuffix(strings.ToLower(authority), ":443")
	switch host {
	case "atlas.icola.cc", "atlas-backup.icola.cc", "space.colafun.xyz":
		return host
	}
	return ""
}

func handler(upstream *url.URL) http.Handler {
	transport := &http.Transport{
		DialContext:         (&net.Dialer{Timeout: 3 * time.Second}).DialContext,
		MaxIdleConnsPerHost: 32, MaxConnsPerHost: 128,
		IdleConnTimeout: 45 * time.Second, ResponseHeaderTimeout: 35 * time.Second,
		DisableCompression: true,
	}
	proxy := &httputil.ReverseProxy{
		Transport: transport,
		Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(upstream)
			p.Out.Host = atlasHost(p.In.Host)
			p.Out.Header.Del("X-Real-IP")
			p.SetXForwarded()
		},
		ModifyResponse: func(resp *http.Response) error {
			resp.Header.Set("X-Atlas-Transport", "h3-bbr")
			return nil
		},
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if atlasHost(r.Host) == "" {
			w.WriteHeader(http.StatusMisdirectedRequest)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		if r.ContentLength > 0 || !strings.HasPrefix(r.URL.Path, "/") {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		// Only read-only requests are supported. Do not stream a client body to Nginx.
		r.Body = http.NoBody
		r.ContentLength = 0
		proxy.ServeHTTP(w, r)
	})
}

func serve() error {
	if os.Getenv("LISTEN_FDS") != "1" || os.Getenv("LISTEN_PID") != strconv.Itoa(os.Getpid()) {
		return errors.New("expected one systemd UDP socket")
	}
	fd := os.NewFile(3, "http3")
	pc, err := net.FilePacketConn(fd)
	fd.Close()
	if err != nil {
		return err
	}
	defer pc.Close()

	dir := os.Getenv("CREDENTIALS_DIRECTORY")
	cert, err := tls.LoadX509KeyPair(filepath.Join(dir, "cert"), filepath.Join(dir, "key"))
	if err != nil {
		return fmt.Errorf("load atlas certificate: %w", err)
	}
	for _, h := range []string{"atlas.icola.cc", "atlas-backup.icola.cc", "space.colafun.xyz"} {
		if err := cert.Leaf.VerifyHostname(h); err != nil {
			return err
		}
	}
	upstream := &url.URL{Scheme: "http", Host: "127.0.0.1:8450"}
	s := http3.Server{
		TLSConfig:      &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS13},
		QUICConfig:     &quic.Config{MaxIdleTimeout: 45 * time.Second, MaxIncomingStreams: 100, DisablePathManager: true},
		Handler:        handler(upstream),
		MaxHeaderBytes: 32768,
		IdleTimeout:    40 * time.Second,
		ConnContext: func(ctx context.Context, c *quic.Conn) context.Context {
			c.SetCongestionControl(bbr.NewBbrSenderWithProfile(c.InitialPacketSize(), bbr.ProfileStandard))
			return ctx
		},
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, syscall.SIGINT)
	defer stop()
	done := make(chan error, 1)
	go func() { done <- s.Serve(pc) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		drain, cancel := context.WithTimeout(context.Background(), 12*time.Second)
		defer cancel()
		return s.Shutdown(drain)
	}
}

func main() {
	if err := serve(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
