package server

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"sync"

	"github.com/go-chi/chi/v5"

	"xianyu-go/internal/auth"
	"xianyu-go/internal/db"
	"xianyu-go/internal/proxypool"
)

// ProxyBoundAccountDTO 是代理池卡片展示的已绑定账号精简摘要。
type ProxyBoundAccountDTO struct {
	ID       string `json:"id"`
	Nickname string `json:"nickname"`
	Remark   string `json:"remark"`
}

// ProxyNodeDTO 是对外返回的代理池节点视图（密码脱敏为 has_password）。
type ProxyNodeDTO struct {
	ID            string                 `json:"id"`
	Name          string                 `json:"name"`
	Protocol      string                 `json:"protocol"`
	Host          string                 `json:"host"`
	Port          int                    `json:"port"`
	Username      string                 `json:"username"`
	HasPassword   bool                   `json:"has_password"`
	City          string                 `json:"city"`
	Enabled       bool                   `json:"enabled"`
	LastExitIP    string                 `json:"last_exit_ip"`
	LastLocation  string                 `json:"last_location"`
	LastISP       string                 `json:"last_isp"`
	LastLatencyMS int                    `json:"last_latency_ms"`
	LastCheckOK   bool                   `json:"last_check_ok"`
	LastCheckErr  string                 `json:"last_check_err"`
	LastCheckAt   int64                  `json:"last_check_at"`
	BoundAccounts []ProxyBoundAccountDTO `json:"bound_accounts"`
	MultiWarning  bool                   `json:"multi_account_warning"`
	CreatedAt     int64                  `json:"created_at"`
	UpdatedAt     int64                  `json:"updated_at"`
}

type proxyCreateOrUpdateRequest struct {
	RawInput string  `json:"raw_input"`
	Name     string  `json:"name"`
	Protocol string  `json:"protocol"`
	Host     string  `json:"host"`
	Port     int     `json:"port"`
	Username string  `json:"username"`
	Password *string `json:"password"`
	City     string  `json:"city"`
	Enabled  *bool   `json:"enabled"`
	AutoTest *bool   `json:"auto_test"`
}

type proxyParseRequest struct {
	RawInput string `json:"raw_input"`
}

type proxyBindRequest struct {
	CookieID string `json:"cookie_id"`
	ProxyID  string `json:"proxy_id"`
}

// ProxyPoolPort 定义 Server 访问代理池数据库与路由同步的窄接口。
type ProxyPoolPort interface {
	ListForUser(ctx context.Context, userID int64) ([]ProxyNodeDTO, error)
	Create(ctx context.Context, userID int64, req proxyCreateOrUpdateRequest) (ProxyNodeDTO, error)
	Update(ctx context.Context, userID int64, id string, req proxyCreateOrUpdateRequest) (ProxyNodeDTO, error)
	Delete(ctx context.Context, userID int64, id string) error
	CheckOne(ctx context.Context, userID int64, id string) (ProxyNodeDTO, proxypool.ProbeResult, error)
	CheckAll(ctx context.Context, userID int64) ([]ProxyNodeDTO, error)
	BindAccount(ctx context.Context, userID int64, cookieID, proxyID string) (bool, error)
	GetOwnedNodeSummary(ctx context.Context, userID int64, proxyID string) (ProxyNodeDTO, error)
}

// StoreProxyPoolService 基于 *db.Store 实现 ProxyPoolPort。
type StoreProxyPoolService struct {
	Store *db.Store
}

// NewStoreProxyPoolService 创建代理池服务实例。
func NewStoreProxyPoolService(store *db.Store) *StoreProxyPoolService {
	return &StoreProxyPoolService{Store: store}
}

func (svc *StoreProxyPoolService) toDTOs(ctx context.Context, userID int64, nodes []db.ProxyNode) ([]ProxyNodeDTO, error) {
	bindings, err := svc.Store.Proxies.ListAccountBindings(ctx)
	if err != nil {
		return nil, err
	}
	boundMap := make(map[string][]ProxyBoundAccountDTO)
	for _, b := range bindings {
		if b.UserID != userID || strings.TrimSpace(b.ProxyID) == "" {
			continue
		}
		boundMap[b.ProxyID] = append(boundMap[b.ProxyID], ProxyBoundAccountDTO{
			ID:       b.CookieID,
			Nickname: b.Nickname,
			Remark:   b.Remark,
		})
	}
	out := make([]ProxyNodeDTO, 0, len(nodes))
	for _, n := range nodes {
		accs := boundMap[n.ID]
		if accs == nil {
			accs = []ProxyBoundAccountDTO{}
		}
		city := n.City
		if city == "" {
			city = proxypool.InferCityName(n.LastLocation)
		}
		out = append(out, ProxyNodeDTO{
			ID:            n.ID,
			Name:          n.Name,
			Protocol:      n.Protocol,
			Host:          n.Host,
			Port:          n.Port,
			Username:      n.Username,
			HasPassword:   n.Password != "",
			City:          city,
			Enabled:       n.Enabled,
			LastExitIP:    n.LastExitIP,
			LastLocation:  n.LastLocation,
			LastISP:       n.LastISP,
			LastLatencyMS: n.LastLatencyMS,
			LastCheckOK:   n.LastCheckOK,
			LastCheckErr:  n.LastCheckErr,
			LastCheckAt:   n.LastCheckAt,
			BoundAccounts: accs,
			MultiWarning:  len(accs) > 1,
			CreatedAt:     n.CreatedAt,
			UpdatedAt:     n.UpdatedAt,
		})
	}
	return out, nil
}

// ListForUser 列出当前用户的代理池与各节点账号绑定统计。
func (svc *StoreProxyPoolService) ListForUser(ctx context.Context, userID int64) ([]ProxyNodeDTO, error) {
	nodes, err := svc.Store.Proxies.ListByUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	return svc.toDTOs(ctx, userID, nodes)
}

// GetOwnedNodeSummary 查询单条归属代理节点的非敏感展示摘要。
func (svc *StoreProxyPoolService) GetOwnedNodeSummary(ctx context.Context, userID int64, proxyID string) (ProxyNodeDTO, error) {
	n, err := svc.Store.Proxies.GetOwned(ctx, userID, proxyID)
	if err != nil {
		return ProxyNodeDTO{}, err
	}
	list, err := svc.toDTOs(ctx, userID, []db.ProxyNode{n})
	if err != nil || len(list) == 0 {
		return ProxyNodeDTO{}, err
	}
	return list[0], nil
}

// Create 创建一条代理池节点并可选自动测速验真。
func (svc *StoreProxyPoolService) Create(ctx context.Context, userID int64, req proxyCreateOrUpdateRequest) (ProxyNodeDTO, error) {
	proto := strings.TrimSpace(req.Protocol)
	host := strings.TrimSpace(req.Host)
	port := req.Port
	username := strings.TrimSpace(req.Username)
	password := ""
	if req.Password != nil {
		password = *req.Password
	}
	if strings.TrimSpace(req.RawInput) != "" {
		parsed, err := proxypool.ParseProxyInput(req.RawInput)
		if err != nil {
			return ProxyNodeDTO{}, err
		}
		proto = parsed.Protocol
		host = parsed.Host
		port = parsed.Port
		username = parsed.Username
		password = parsed.Password
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		if strings.TrimSpace(req.City) != "" {
			name = strings.TrimSpace(req.City) + "独享节点"
		} else {
			name = host
		}
	}
	created, err := svc.Store.Proxies.Create(ctx, db.ProxyNode{
		UserID:   userID,
		Name:     name,
		Protocol: proto,
		Host:     host,
		Port:     port,
		Username: username,
		Password: password,
		City:     strings.TrimSpace(req.City),
		Enabled:  enabled,
	})
	if err != nil {
		return ProxyNodeDTO{}, err
	}
	_ = proxypool.DefaultRouter().ReloadFromStore(ctx, svc.Store)

	autoTest := true
	if req.AutoTest != nil {
		autoTest = *req.AutoTest
	}
	if autoTest {
		dto, _, cErr := svc.CheckOne(ctx, userID, created.ID)
		if cErr == nil {
			return dto, nil
		}
	}
	return svc.GetOwnedNodeSummary(ctx, userID, created.ID)
}

// Update 更新代理池节点并同步运行时路由表。
func (svc *StoreProxyPoolService) Update(ctx context.Context, userID int64, id string, req proxyCreateOrUpdateRequest) (ProxyNodeDTO, error) {
	if strings.TrimSpace(req.RawInput) != "" {
		parsed, err := proxypool.ParseProxyInput(req.RawInput)
		if err != nil {
			return ProxyNodeDTO{}, err
		}
		req.Protocol = parsed.Protocol
		req.Host = parsed.Host
		req.Port = parsed.Port
		req.Username = parsed.Username
		p := parsed.Password
		req.Password = &p
	}
	existing, err := svc.Store.Proxies.GetOwned(ctx, userID, id)
	if err != nil {
		return ProxyNodeDTO{}, err
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = existing.Name
	}
	proto := strings.TrimSpace(req.Protocol)
	if proto == "" {
		proto = existing.Protocol
	}
	host := strings.TrimSpace(req.Host)
	if host == "" {
		host = existing.Host
	}
	port := req.Port
	if port <= 0 {
		port = existing.Port
	}
	enabled := existing.Enabled
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	_, err = svc.Store.Proxies.Update(ctx, userID, id, name, proto, host, port, req.Username, req.Password, req.City, enabled)
	if err != nil {
		return ProxyNodeDTO{}, err
	}
	_ = proxypool.DefaultRouter().ReloadFromStore(ctx, svc.Store)
	if req.AutoTest != nil && *req.AutoTest {
		dto, _, cErr := svc.CheckOne(ctx, userID, id)
		if cErr == nil {
			return dto, nil
		}
	}
	return svc.GetOwnedNodeSummary(ctx, userID, id)
}

// Delete 删除未被账号占用的代理节点。
func (svc *StoreProxyPoolService) Delete(ctx context.Context, userID int64, id string) error {
	if err := svc.Store.Proxies.DeleteOwned(ctx, userID, id); err != nil {
		return err
	}
	return proxypool.DefaultRouter().ReloadFromStore(ctx, svc.Store)
}

// CheckOne 穿透检测单条代理节点的真实出口 IP、运营商归属地与延迟，并在未填城市时自动补全城市。
func (svc *StoreProxyPoolService) CheckOne(ctx context.Context, userID int64, id string) (ProxyNodeDTO, proxypool.ProbeResult, error) {
	node, err := svc.Store.Proxies.GetOwned(ctx, userID, id)
	if err != nil {
		return ProxyNodeDTO{}, proxypool.ProbeResult{}, err
	}
	probe := proxypool.ProbeNode(ctx, proxypool.NodeConfig{
		ID:       node.ID,
		Name:     node.Name,
		Protocol: node.Protocol,
		Host:     node.Host,
		Port:     node.Port,
		Username: node.Username,
		Password: node.Password,
		City:     node.City,
		Enabled:  true,
	})
	_ = svc.Store.Proxies.UpdateCheckResult(ctx, id, probe.OK, probe.LatencyMS, probe.ExitIP, probe.Location, probe.ISP, probe.Error, probe.CheckedAt)
	if probe.OK && strings.TrimSpace(node.City) == "" && probe.InferredCity != "" {
		_, _ = svc.Store.Proxies.Update(ctx, userID, id, node.Name, node.Protocol, node.Host, node.Port, node.Username, nil, probe.InferredCity, node.Enabled)
	}
	_ = proxypool.DefaultRouter().ReloadFromStore(ctx, svc.Store)
	dto, dErr := svc.GetOwnedNodeSummary(ctx, userID, id)
	return dto, probe, dErr
}

// CheckAll 并发检测当前用户的全部代理节点。
func (svc *StoreProxyPoolService) CheckAll(ctx context.Context, userID int64) ([]ProxyNodeDTO, error) {
	nodes, err := svc.Store.Proxies.ListByUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	var wg sync.WaitGroup
	sem := make(chan struct{}, 5)
	for _, n := range nodes {
		n := n
		wg.Add(1)
		go func() {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			_, _, _ = svc.CheckOne(ctx, userID, n.ID)
		}()
	}
	wg.Wait()
	return svc.ListForUser(ctx, userID)
}

// BindAccount 更新某闲鱼账号的绑定代理节点；返回 changed 表示绑定关系是否发生变更。
func (svc *StoreProxyPoolService) BindAccount(ctx context.Context, userID int64, cookieID, proxyID string) (bool, error) {
	cookieID = strings.TrimSpace(cookieID)
	proxyID = strings.TrimSpace(proxyID)
	prevID, err := svc.Store.Proxies.GetAccountProxyID(ctx, cookieID)
	if err != nil && !errors.Is(err, db.ErrNotFound) {
		return false, err
	}
	if err := svc.Store.Proxies.SetAccountProxy(ctx, userID, cookieID, proxyID); err != nil {
		return false, err
	}
	proxypool.DefaultRouter().SetAccountBinding(cookieID, proxyID)
	_ = proxypool.DefaultRouter().ReloadFromStore(ctx, svc.Store)
	return prevID != proxyID, nil
}

// mountVersionedProxyRoutes 挂载 `/api/v1/proxies` 代理池管理接口。
func (s *Server) mountVersionedProxyRoutes(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(s.Auth.Middleware)
		r.Use(auth.RequireAuth)
		r.Get("/api/v1/proxies", s.listProxies)
		r.Post("/api/v1/proxies/parse", s.parseProxyText)
		r.Post("/api/v1/proxies", s.createProxy)
		r.Post("/api/v1/proxies/check-all", s.checkAllProxies)
		r.Put("/api/v1/proxies/bind", s.bindAccountProxy)
		r.Put("/api/v1/proxies/{id}", s.updateProxy)
		r.Delete("/api/v1/proxies/{id}", s.deleteProxy)
		r.Post("/api/v1/proxies/{id}/check", s.checkSingleProxy)
	})
}

func (s *Server) listProxies(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeJSON(w, http.StatusOK, map[string]any{"items": []ProxyNodeDTO{}})
		return
	}
	sess := auth.SessionFromContext(r.Context())
	items, err := s.proxyPool.ListForUser(r.Context(), sess.UserID)
	if err != nil {
		writeInternalErrRequest(w, r, http.StatusInternalServerError, "读取代理池列表失败", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) parseProxyText(w http.ResponseWriter, r *http.Request) {
	var req proxyParseRequest
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	parsed, err := proxypool.ParseProxyInput(req.RawInput)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true, "parsed": parsed})
}

func (s *Server) createProxy(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeErr(w, http.StatusServiceUnavailable, "代理池服务未初始化")
		return
	}
	var req proxyCreateOrUpdateRequest
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	sess := auth.SessionFromContext(r.Context())
	node, err := s.proxyPool.Create(r.Context(), sess.UserID, req)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true, "node": node})
}

func (s *Server) updateProxy(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeErr(w, http.StatusServiceUnavailable, "代理池服务未初始化")
		return
	}
	id := chi.URLParam(r, "id")
	var req proxyCreateOrUpdateRequest
	if err := decodeJSON(r, &req); err != nil {
		writeErr(w, http.StatusBadRequest, "请求格式错误")
		return
	}
	sess := auth.SessionFromContext(r.Context())
	node, err := s.proxyPool.Update(r.Context(), sess.UserID, id, req)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) || errors.Is(err, db.ErrForbidden) {
			writeErr(w, http.StatusNotFound, "代理节点不存在")
			return
		}
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true, "node": node})
}

func (s *Server) deleteProxy(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeErr(w, http.StatusServiceUnavailable, "代理池服务未初始化")
		return
	}
	id := chi.URLParam(r, "id")
	sess := auth.SessionFromContext(r.Context())
	if err := s.proxyPool.Delete(r.Context(), sess.UserID, id); err != nil {
		if errors.Is(err, db.ErrNotFound) || errors.Is(err, db.ErrForbidden) {
			writeErr(w, http.StatusNotFound, "代理节点不存在")
			return
		}
		writeErr(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true})
}

func (s *Server) checkSingleProxy(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeErr(w, http.StatusServiceUnavailable, "代理池服务未初始化")
		return
	}
	id := chi.URLParam(r, "id")
	sess := auth.SessionFromContext(r.Context())
	node, probe, err := s.proxyPool.CheckOne(r.Context(), sess.UserID, id)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) || errors.Is(err, db.ErrForbidden) {
			writeErr(w, http.StatusNotFound, "代理节点不存在")
			return
		}
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": probe.OK, "node": node, "probe": probe})
}

func (s *Server) checkAllProxies(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeErr(w, http.StatusServiceUnavailable, "代理池服务未初始化")
		return
	}
	sess := auth.SessionFromContext(r.Context())
	items, err := s.proxyPool.CheckAll(r.Context(), sess.UserID)
	if err != nil {
		writeInternalErrRequest(w, r, http.StatusInternalServerError, "批量检测代理失败", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true, "items": items})
}

func (s *Server) bindAccountProxy(w http.ResponseWriter, r *http.Request) {
	if s.proxyPool == nil {
		writeErr(w, http.StatusServiceUnavailable, "代理池服务未初始化")
		return
	}
	var req proxyBindRequest
	if err := decodeJSON(r, &req); err != nil || strings.TrimSpace(req.CookieID) == "" {
		writeErr(w, http.StatusBadRequest, "缺少 cookie_id")
		return
	}
	sess := auth.SessionFromContext(r.Context())
	changed, err := s.proxyPool.BindAccount(r.Context(), sess.UserID, req.CookieID, req.ProxyID)
	if err != nil {
		if errors.Is(err, db.ErrNotFound) || errors.Is(err, db.ErrForbidden) {
			writeErr(w, http.StatusForbidden, "无权操作该账号或代理节点")
			return
		}
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if changed {
		if rt := s.accountRuntimeApplication(); rt != nil {
			_ = rt.Restart(r.Context(), strings.TrimSpace(req.CookieID))
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"success": true, "changed": changed})
}
