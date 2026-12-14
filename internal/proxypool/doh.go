package proxypool

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type dohEndpoint struct {
	ip         string
	serverName string
	urlTpl     string
}

var domesticDoHEndpoints = []dohEndpoint{
	{ip: "223.5.5.5:443", serverName: "dns.alidns.com", urlTpl: "https://dns.alidns.com/resolve?name=%s&type=1"},
	{ip: "223.6.6.6:443", serverName: "dns.alidns.com", urlTpl: "https://dns.alidns.com/resolve?name=%s&type=1"},
	{ip: "1.12.12.12:443", serverName: "doh.pub", urlTpl: "https://doh.pub/resolve?name=%s&type=1"},
}

type dohCacheEntry struct {
	ip        string
	expiresAt time.Time
	staleAt   time.Time
}

// DoHResolver 使用国内加密 DoH 直连解析代理服务器域名，免疫本机 Clash Fake-IP (198.18.0.0/15) 劫持。
type DoHResolver struct {
	mu    sync.Mutex
	cache map[string]dohCacheEntry
}

// DefaultDoHResolver 是进程共享的加密 DoH 解析器。
var DefaultDoHResolver = &DoHResolver{
	cache: make(map[string]dohCacheEntry),
}

// isClashFakeIP 判断是否为 Clash 等 TUN 工具常用的 RFC 2544 基准测试段 (198.18.0.0/15)。
func isClashFakeIP(ip net.IP) bool {
	ip4 := ip.To4()
	if ip4 == nil {
		return false
	}
	return ip4[0] == 198 && (ip4[1] == 18 || ip4[1] == 19)
}

// ResolveHost 将代理主机名解析为真实公网 IPv4（若输入已是字面量 IP 则直接返回）。
func (r *DoHResolver) ResolveHost(ctx context.Context, host string) (string, error) {
	host = strings.TrimSpace(host)
	if host == "" {
		return "", errors.New("代理服务器地址为空")
	}
	if parsedIP := net.ParseIP(host); parsedIP != nil {
		if isClashFakeIP(parsedIP) {
			return "", fmt.Errorf("检测到虚拟劫持 IP (%s)，拒绝连接", host)
		}
		return host, nil
	}

	key := strings.ToLower(strings.TrimSuffix(host, "."))
	now := time.Now()

	r.mu.Lock()
	cached, hasCached := r.cache[key]
	if hasCached && now.Before(cached.expiresAt) {
		r.mu.Unlock()
		return cached.ip, nil
	}
	r.mu.Unlock()

	var lastErr error
	for _, ep := range domesticDoHEndpoints {
		ipStr, ttlSec, err := queryDoHEndpoint(ctx, ep, key)
		if err != nil {
			lastErr = err
			continue
		}
		if ttlSec < 8 {
			ttlSec = 8
		}
		if ttlSec > 30 {
			ttlSec = 30
		}
		entry := dohCacheEntry{
			ip:        ipStr,
			expiresAt: time.Now().Add(time.Duration(ttlSec) * time.Second),
			staleAt:   time.Now().Add(5 * time.Minute),
		}
		r.mu.Lock()
		r.cache[key] = entry
		r.mu.Unlock()
		return ipStr, nil
	}

	if hasCached && now.Before(cached.staleAt) {
		return cached.ip, nil
	}
	if lastErr != nil {
		return "", fmt.Errorf("加密 DoH 解析代理域名 %s 失败: %w", host, lastErr)
	}
	return "", fmt.Errorf("加密 DoH 未解析到代理域名 %s 的有效 A 记录", host)
}

func queryDoHEndpoint(ctx context.Context, ep dohEndpoint, domain string) (string, int, error) {
	reqCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	dialer := &net.Dialer{Timeout: 3 * time.Second}
	transport := &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(dctx context.Context, network, _ string) (net.Conn, error) {
			return dialer.DialContext(dctx, "tcp", ep.ip)
		},
		TLSClientConfig: &tls.Config{
			ServerName: ep.serverName,
			MinVersion: tls.VersionTLS12,
		},
		TLSHandshakeTimeout: 3 * time.Second,
	}
	client := &http.Client{Transport: transport, Timeout: 4 * time.Second}
	targetURL := fmt.Sprintf(ep.urlTpl, url.QueryEscape(domain))
	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, targetURL, nil)
	if err != nil {
		return "", 0, err
	}
	req.Header.Set("Accept", "application/dns-json")

	resp, err := client.Do(req)
	if err != nil {
		return "", 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", 0, fmt.Errorf("DoH HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	if err != nil {
		return "", 0, err
	}
	var parsed struct {
		Status int `json:"Status"`
		Answer []struct {
			Type int    `json:"type"`
			TTL  int    `json:"TTL"`
			Data string `json:"data"`
		} `json:"Answer"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", 0, err
	}
	for _, ans := range parsed.Answer {
		if ans.Type != 1 {
			continue
		}
		candidate := strings.TrimSpace(ans.Data)
		ip := net.ParseIP(candidate)
		if ip == nil || ip.To4() == nil || ip.IsLoopback() || ip.IsUnspecified() || isClashFakeIP(ip) {
			continue
		}
		return ip.To4().String(), ans.TTL, nil
	}
	return "", 0, fmt.Errorf("DoH status=%d 无可用公网 IPv4", parsed.Status)
}
