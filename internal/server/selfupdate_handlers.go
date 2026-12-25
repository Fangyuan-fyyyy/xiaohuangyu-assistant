package server

import (
	"context"
	"net/http"
	"time"

	"xianyu-go/internal/selfupdate"
	appversion "xianyu-go/internal/version"
)

// systemUpdateCheck 查询官方 GitHub 最新发行版并返回是否支持一键应用内热更新。
func (s *Server) systemUpdateCheck(w http.ResponseWriter, r *http.Request) {
	result, err := selfupdate.DefaultUpdater().Check(r.Context(), appversion.Version)
	if err != nil {
		writeErrCode(w, http.StatusBadGateway, "update_check_failed", err.Error(), "")
		return
	}
	writeJSON(w, http.StatusOK, result)
}

// systemUpdateApply 下载、校验并原地热替换新版可执行文件，随后在响应写出后触发优雅重启。
func (s *Server) systemUpdateApply(w http.ResponseWriter, r *http.Request) {
	result, err := selfupdate.DefaultUpdater().Apply(r.Context(), appversion.Version)
	if err != nil {
		writeErrCode(w, http.StatusBadGateway, "update_apply_failed", err.Error(), "")
		return
	}
	writeJSON(w, http.StatusOK, result)

	// 留出 350ms 确保 HTTP 200 JSON 完整刷回前端浏览器，随后触发 HTTP 与后台组件优雅收束。
	time.AfterFunc(350*time.Millisecond, func() {
		stopCtx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		if stopErr := s.Stop(stopCtx); stopErr != nil && s.Logger != nil {
			s.Logger.Warn("热更新关闭 HTTP 服务未完全排空", "err", stopErr)
		}
	})
}
