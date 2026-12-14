package proxypool

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"xianyu-go/internal/db"
)

type accountCtxKey struct{}
type proxyCtxKey struct{}

// ErrProxyKillSwitch 表示账号已绑定独立代理节点，但节点离线/停用/不存在，触发硬熔断拒绝回退本机网络。
var ErrProxyKillSwitch = errors.New("代理硬熔断保护")

// KillSwitchError 携带人性化熔断原因说明。
type KillSwitchError struct {
	AccountID string
	ProxyID   string
	Reason    string
}

func (e *KillSwitchError) Error() string {
	if e == nil {
		return ErrProxyKillSwitch.Error()
	}
	return fmt.Sprintf("%s: %s", ErrProxyKillSwitch.Error(), e.Reason)
}

func (e *KillSwitchError) Unwrap() error {
	return ErrProxyKillSwitch
}

// WithAccountID 在请求上下文显式标记所属闲鱼账号 ID。
func WithAccountID(ctx context.Context, accountID string) context.Context {
	accountID = strings.TrimSpace(accountID)
	if ctx == nil || accountID == "" {
		return ctx
	}
	return context.WithValue(ctx, accountCtxKey{}, accountID)
}

// AccountIDFromContext 读取上下文中的闲鱼账号 ID。
func AccountIDFromContext(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	v, _ := ctx.Value(accountCtxKey{}).(string)
	return strings.TrimSpace(v)
}

// WithProxyID 在请求上下文显式指定本次调用走哪条代理池节点（例如扫码登录弹窗选中的代理）。
func WithProxyID(ctx context.Context, proxyID string) context.Context {
	proxyID = strings.TrimSpace(proxyID)
	if ctx == nil || proxyID == "" {
		return ctx
	}
	return context.WithValue(ctx, proxyCtxKey{}, proxyID)
}

// ProxyIDFromContext 读取上下文中显式指定的代理节点 ID。
func ProxyIDFromContext(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	v, _ := ctx.Value(proxyCtxKey{}).(string)
	return strings.TrimSpace(v)
}

// AccountProxySummary 是供账号列表卡片展示的非敏感代理绑定快照。
type AccountProxySummary struct {
	ProxyID      string `json:"proxy_id"`
	ProxyName    string `json:"proxy_name"`
	ProxyHost    string `json:"proxy_host"`
	ProxyPort    int    `json:"proxy_port"`
	ProxyCity    string `json:"proxy_city"`
	ExitIP       string `json:"exit_ip"`
	Location     string `json:"location"`
	ISP          string `json:"isp"`
	LatencyMS    int    `json:"latency_ms"`
	Enabled      bool   `json:"enabled"`
	CheckOK      bool   `json:"check_ok"`
	KillSwitched bool   `json:"kill_switched"`
	KillReason   string `json:"kill_reason,omitempty"`
}

type nodeRuntimeEntry struct {
	model     db.ProxyNode
	transport *http.Transport
	bridge    *LoopbackBridge
}

// Router 是进程级单号代理路由器，统一管理 HTTP/MTOP、WebSocket、扫码与 Chromium 滑块出口。
type Router struct {
	mu              sync.RWMutex
	initialized     bool
	nodes           map[string]*nodeRuntimeEntry
	accountBindings map[string]string // cookieID -> proxyID
}

var globalRouter = &Router{
	nodes:           make(map[string]*nodeRuntimeEntry),
	accountBindings: make(map[string]string),
}

// DefaultRouter 返回全局共享的单号代理路由器。
func DefaultRouter() *Router {
	return globalRouter
}

// ReloadFromStore 从数据库同步全部代理池节点与账号绑定关系。
func (r *Router) ReloadFromStore(ctx context.Context, store *db.Store) error {
	if r == nil || store == nil || store.Proxies == nil {
		return nil
	}
	nodes, err := store.Proxies.ListAll(ctx)
	if err != nil {
		return err
	}
	bindings, err := store.Proxies.ListAccountBindings(ctx)
	if err != nil {
		return err
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	newNodes := make(map[string]*nodeRuntimeEntry, len(nodes))
	for _, n := range nodes {
		old, hasOld := r.nodes[n.ID]
		if hasOld && sameDialParams(old.model, n) {
			old.model = n
			newNodes[n.ID] = old
			delete(r.nodes, n.ID)
			continue
		}
		newNodes[n.ID] = &nodeRuntimeEntry{
			model:     n,
			transport: r.newNodeTransport(n.ID),
		}
	}
	for _, stale := range r.nodes {
		if stale.transport != nil {
			stale.transport.CloseIdleConnections()
		}
		if stale.bridge != nil {
			stale.bridge.Close()
		}
	}
	r.nodes = newNodes

	newBindings := make(map[string]string, len(bindings))
	for _, b := range bindings {
		if pid := strings.TrimSpace(b.ProxyID); pid != "" {
			newBindings[b.CookieID] = pid
		}
	}
	r.accountBindings = newBindings
	r.initialized = true
	return nil
}

// CloseAll 关闭路由器持有的所有本地回环桥接器与空闲连接。
func (r *Router) CloseAll() {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, entry := range r.nodes {
		if entry.transport != nil {
			entry.transport.CloseIdleConnections()
		}
		if entry.bridge != nil {
			entry.bridge.Close()
			entry.bridge = nil
		}
	}
}

func sameDialParams(a, b db.ProxyNode) bool {
	return a.Protocol == b.Protocol &&
		strings.EqualFold(a.Host, b.Host) &&
		a.Port == b.Port &&
		a.Username == b.Username &&
		a.Password == b.Password &&
		a.Enabled == b.Enabled
}

func toNodeConfig(m db.ProxyNode) NodeConfig {
	return NodeConfig{
		ID:       m.ID,
		Name:     m.Name,
		Protocol: m.Protocol,
		Host:     m.Host,
		Port:     m.Port,
		Username: m.Username,
		Password: m.Password,
		City:     m.City,
		Enabled:  m.Enabled,
	}
}

func (r *Router) newNodeTransport(proxyID string) *http.Transport {
	return &http.Transport{
		ForceAttemptHTTP2:     false,
		MaxIdleConns:          32,
		MaxIdleConnsPerHost:   8,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   12 * time.Second,
		ResponseHeaderTimeout: 30 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			cfg, killErr := r.resolveActiveNode(proxyID, "")
			if killErr != nil {
				return nil, killErr
			}
			conn, _, err := DialNodeContext(ctx, cfg, network, addr)
			if err != nil {
				return nil, &KillSwitchError{
					ProxyID: proxyID,
					Reason:  fmt.Sprintf("节点「%s」连接失败 (%v)，已熔断阻断直连", cfg.Name, err),
				}
			}
			return conn, nil
		},
	}
}

func (r *Router) resolveActiveNode(proxyID, accountID string) (NodeConfig, error) {
	r.mu.RLock()
	entry, exists := r.nodes[proxyID]
	var model db.ProxyNode
	if exists {
		model = entry.model
	}
	r.mu.RUnlock()

	if !exists {
		return NodeConfig{}, &KillSwitchError{
			AccountID: accountID,
			ProxyID:   proxyID,
			Reason:    fmt.Sprintf("绑定的代理节点 (%s) 已不存在，触发防泄漏熔断", proxyID),
		}
	}
	if !model.Enabled {
		return NodeConfig{}, &KillSwitchError{
			AccountID: accountID,
			ProxyID:   proxyID,
			Reason:    fmt.Sprintf("代理节点「%s」已停用，触发防泄漏熔断", model.Name),
		}
	}
	return toNodeConfig(model), nil
}

// SetAccountBinding 在内存中即时同步单个账号的代理绑定。
func (r *Router) SetAccountBinding(cookieID, proxyID string) {
	if r == nil {
		return
	}
	cookieID = strings.TrimSpace(cookieID)
	proxyID = strings.TrimSpace(proxyID)
	if cookieID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if proxyID == "" {
		delete(r.accountBindings, cookieID)
	} else {
		r.accountBindings[cookieID] = proxyID
	}
}

// ProxyIDForAccount 查询某账号当前绑定的代理节点 ID（空串代表本机直连）。
func (r *Router) ProxyIDForAccount(cookieID string) string {
	if r == nil {
		return ""
	}
	cookieID = strings.TrimSpace(cookieID)
	if cookieID == "" {
		return ""
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.accountBindings[cookieID]
}

// SummaryForAccount 返回账号卡片展示所需的代理摘要与熔断状态。
func (r *Router) SummaryForAccount(cookieID string) AccountProxySummary {
	if r == nil {
		return AccountProxySummary{}
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	pid := strings.TrimSpace(r.accountBindings[strings.TrimSpace(cookieID)])
	if pid == "" {
		return AccountProxySummary{}
	}
	entry, ok := r.nodes[pid]
	if !ok {
		return AccountProxySummary{
			ProxyID:      pid,
			KillSwitched: true,
			KillReason:   "原绑定代理节点已被移除，已触发熔断保护",
		}
	}
	m := entry.model
	city := m.City
	if city == "" {
		city = InferCityName(m.LastLocation)
	}
	out := AccountProxySummary{
		ProxyID:   m.ID,
		ProxyName: m.Name,
		ProxyHost: m.Host,
		ProxyPort: m.Port,
		ProxyCity: city,
		ExitIP:    m.LastExitIP,
		Location:  m.LastLocation,
		ISP:       m.LastISP,
		LatencyMS: m.LastLatencyMS,
		Enabled:   m.Enabled,
		CheckOK:   m.LastCheckOK,
	}
	if !m.Enabled {
		out.KillSwitched = true
		out.KillReason = "代理节点处于停用状态，已熔断阻断联网"
	} else if m.LastCheckAt > 0 && !m.LastCheckOK {
		out.KillSwitched = true
		out.KillReason = m.LastCheckErr
	}
	return out
}

// DefaultCityLocation 返回某账号绑定代理对应的默认闲鱼发布城市（若为直连或未匹配则返回 false）。
func (r *Router) DefaultCityLocation(cookieID string) (CityLocation, bool) {
	if r == nil {
		return CityLocation{}, false
	}
	r.mu.RLock()
	pid := strings.TrimSpace(r.accountBindings[strings.TrimSpace(cookieID)])
	var cityText, locText string
	if pid != "" {
		if entry, ok := r.nodes[pid]; ok {
			cityText = entry.model.City
			locText = entry.model.LastLocation
		}
	}
	r.mu.RUnlock()
	if loc, ok := ResolveCityLocation(cityText); ok {
		return loc, true
	}
	return ResolveCityLocation(locText)
}

// BrowserProxyServer 为 Chromium 返回本地免密回环 SOCKS5 地址；直连账号返回 ("", nil)，熔断账号返回错误。
func (r *Router) BrowserProxyServer(cookieID string) (string, error) {
	if r == nil {
		return "", nil
	}
	pid := r.ProxyIDForAccount(cookieID)
	if pid == "" {
		return "", nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	entry, ok := r.nodes[pid]
	if !ok {
		return "", &KillSwitchError{AccountID: cookieID, ProxyID: pid, Reason: "绑定代理节点不存在，浏览器拒绝启动"}
	}
	if !entry.model.Enabled {
		return "", &KillSwitchError{AccountID: cookieID, ProxyID: pid, Reason: fmt.Sprintf("代理节点「%s」已停用，浏览器拒绝启动", entry.model.Name)}
	}
	if entry.bridge == nil {
		targetPID := pid
		br, err := startLoopbackBridge(func() (NodeConfig, bool) {
			r.mu.RLock()
			defer r.mu.RUnlock()
			e, exists := r.nodes[targetPID]
			if !exists {
				return NodeConfig{}, false
			}
			return toNodeConfig(e.model), true
		})
		if err != nil {
			return "", fmt.Errorf("启动浏览器代理回环桥失败: %w", err)
		}
		entry.bridge = br
	}
	return entry.bridge.URL(), nil
}

// WebSocketHTTPClient 为闲鱼 IM WebSocket 握手返回专属 HTTPClient（直连账号返回 nil 保持默认）。
func (r *Router) WebSocketHTTPClient(ctx context.Context, cookieStr string) *http.Client {
	if r == nil {
		return nil
	}
	pid, accID := r.resolveTargetProxyID(ctx, cookieStr)
	if pid == "" {
		return nil
	}
	return &http.Client{
		Transport: roundTripperFunc(func(req *http.Request) (*http.Response, error) {
			return r.roundTripViaProxy(req, pid, accID)
		}),
	}
}

func (r *Router) resolveTargetProxyID(ctx context.Context, cookieHeader string) (proxyID, accountID string) {
	if explicitPID := ProxyIDFromContext(ctx); explicitPID != "" {
		return explicitPID, AccountIDFromContext(ctx)
	}
	accID := AccountIDFromContext(ctx)
	if accID == "" && cookieHeader != "" {
		accID = extractUNBFromCookieHeader(cookieHeader)
	}
	if accID == "" {
		return "", ""
	}
	return r.ProxyIDForAccount(accID), accID
}

func (r *Router) roundTripViaProxy(req *http.Request, proxyID, accountID string) (*http.Response, error) {
	r.mu.RLock()
	entry, exists := r.nodes[proxyID]
	var tr *http.Transport
	var enabled bool
	var name string
	if exists {
		tr = entry.transport
		enabled = entry.model.Enabled
		name = entry.model.Name
	}
	r.mu.RUnlock()

	if !exists {
		return nil, &KillSwitchError{
			AccountID: accountID,
			ProxyID:   proxyID,
			Reason:    fmt.Sprintf("绑定代理节点 (%s) 不存在，触发防泄漏熔断", proxyID),
		}
	}
	if !enabled || tr == nil {
		return nil, &KillSwitchError{
			AccountID: accountID,
			ProxyID:   proxyID,
			Reason:    fmt.Sprintf("代理节点「%s」已停用，触发防泄漏熔断", name),
		}
	}
	return tr.RoundTrip(req)
}

// WrapRoundTripper 包装任意底层 RoundTripper，按上下文或请求 Cookie 自动分流到账号绑定的独立代理。
func (r *Router) WrapRoundTripper(base http.RoundTripper) http.RoundTripper {
	if base == nil {
		base = http.DefaultTransport
	}
	if _, already := base.(*routedRoundTripper); already {
		return base
	}
	return &routedRoundTripper{router: r, base: base}
}

type routedRoundTripper struct {
	router *Router
	base   http.RoundTripper
}

func (rt *routedRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if rt.router == nil {
		return rt.base.RoundTrip(req)
	}
	pid, accID := rt.router.resolveTargetProxyID(req.Context(), req.Header.Get("Cookie"))
	if pid == "" {
		return rt.base.RoundTrip(req)
	}
	return rt.router.roundTripViaProxy(req, pid, accID)
}

type roundTripperFunc func(*http.Request) (*http.Response, error)

func (f roundTripperFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func extractUNBFromCookieHeader(header string) string {
	for _, part := range strings.Split(header, ";") {
		kv := strings.TrimSpace(part)
		if strings.HasPrefix(kv, "unb=") {
			val := strings.TrimSpace(strings.TrimPrefix(kv, "unb="))
			if val != "" {
				return val
			}
		}
	}
	return ""
}
