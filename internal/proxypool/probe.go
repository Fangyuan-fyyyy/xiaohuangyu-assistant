package proxypool

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// ProbeResult 描述一次代理节点连通测速与真实出口归属地验真结果。
type ProbeResult struct {
	OK               bool   `json:"ok"`
	LatencyMS        int    `json:"latency_ms"`
	ExitIP           string `json:"exit_ip"`
	Location         string `json:"location"`
	ISP              string `json:"isp"`
	ResolvedServerIP string `json:"resolved_server_ip"`
	InferredCity     string `json:"inferred_city"`
	Error            string `json:"error,omitempty"`
	CheckedAt        int64  `json:"checked_at"`
}

var ipipRegex = regexp.MustCompile(`当前\s*IP[：:]\s*([0-9a-fA-F.:]+)\s+来自于[：:]\s*(.+)`)

// ProbeNode 通过代理节点发起真实国内公网探测，返回出口 IP、省市归属地、运营商与往返延迟。
func ProbeNode(ctx context.Context, node NodeConfig) ProbeResult {
	nowUnix := time.Now().UTC().Unix()
	probeCtx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()

	var resolvedIP string
	tr := &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(dctx context.Context, network, addr string) (net.Conn, error) {
			conn, srvIP, err := DialNodeContext(dctx, node, network, addr)
			if srvIP != "" {
				resolvedIP = srvIP
			}
			return conn, err
		},
		TLSHandshakeTimeout:   8 * time.Second,
		ResponseHeaderTimeout: 8 * time.Second,
	}
	client := &http.Client{Transport: tr, Timeout: 10 * time.Second}

	start := time.Now()
	exitIP, loc, isp, err := probeViaIPIP(probeCtx, client)
	latency := int(time.Since(start).Milliseconds())
	if err != nil {
		start = time.Now()
		exitIP, loc, isp, err = probeViaPing0(probeCtx, client)
		latency = int(time.Since(start).Milliseconds())
	}
	if err != nil {
		return ProbeResult{
			OK:               false,
			ResolvedServerIP: resolvedIP,
			Error:            err.Error(),
			CheckedAt:        nowUnix,
		}
	}
	if latency <= 0 {
		latency = 1
	}
	inferredCity := InferCityName(loc)
	return ProbeResult{
		OK:               true,
		LatencyMS:        latency,
		ExitIP:           exitIP,
		Location:         loc,
		ISP:              isp,
		ResolvedServerIP: resolvedIP,
		InferredCity:     inferredCity,
		CheckedAt:        nowUnix,
	}
}

func probeViaIPIP(ctx context.Context, client *http.Client) (ip, location, isp string, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://myip.ipip.net", nil)
	if err != nil {
		return "", "", "", err
	}
	req.Header.Set("User-Agent", "curl/8.5.0")
	resp, err := client.Do(req)
	if err != nil {
		return "", "", "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", "", "", fmt.Errorf("ipip.net HTTP %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return "", "", "", err
	}
	line := strings.TrimSpace(string(raw))
	m := ipipRegex.FindStringSubmatch(line)
	if len(m) != 3 {
		return "", "", "", fmt.Errorf("无法解析归属地响应: %s", line)
	}
	ip = strings.TrimSpace(m[1])
	fields := strings.Fields(m[2])
	if len(fields) >= 2 {
		ispCandidate := fields[len(fields)-1]
		if strings.ContainsAny(ispCandidate, "电信联通移动铁通广电宽带教育") || strings.Contains(strings.ToUpper(ispCandidate), "AS") {
			isp = ispCandidate
			location = strings.Join(dedupAdjacent(fields[:len(fields)-1]), " ")
		} else {
			location = strings.Join(dedupAdjacent(fields), " ")
		}
	} else {
		location = strings.TrimSpace(m[2])
	}
	return ip, location, isp, nil
}

func probeViaPing0(ctx context.Context, client *http.Client) (ip, location, isp string, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://ping0.cc/geo", nil)
	if err != nil {
		return "", "", "", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0")
	resp, err := client.Do(req)
	if err != nil {
		return "", "", "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", "", "", fmt.Errorf("ping0.cc HTTP %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return "", "", "", err
	}
	lines := strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n")
	var clean []string
	for _, l := range lines {
		t := strings.TrimSpace(l)
		if t != "" {
			clean = append(clean, t)
		}
	}
	if len(clean) == 0 || net.ParseIP(clean[0]) == nil {
		return "", "", "", fmt.Errorf("备用探测响应异常")
	}
	ip = clean[0]
	if len(clean) >= 2 {
		location = clean[1]
	}
	if len(clean) >= 3 {
		isp = clean[len(clean)-1]
	}
	return ip, location, isp, nil
}

func dedupAdjacent(items []string) []string {
	var out []string
	for _, it := range items {
		if len(out) == 0 || out[len(out)-1] != it {
			out = append(out, it)
		}
	}
	return out
}
