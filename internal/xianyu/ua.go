package xianyu

import (
	"net/http"
	"strings"
	"sync"
)

// BrowserFingerprint is populated from Playwright's bundled Chromium at
// runtime. It is the sole source for browser-identifying HTTP headers.
// BrowserFingerprint 用于本次流程后续判断的浏览器Fingerprint
type BrowserFingerprint struct {
	UserAgent string
	SecChUA   string
	Platform  string
	Mobile    string
}

// browserFingerprint 用于本次流程后续判断的浏览器Fingerprint
var browserFingerprint struct {
	sync.RWMutex
	value BrowserFingerprint
}

// SetBrowserFingerprint 设置浏览器Fingerprint。
func SetBrowserFingerprint(value BrowserFingerprint) {
	value.UserAgent = strings.TrimSpace(value.UserAgent)
	value.SecChUA = strings.TrimSpace(value.SecChUA)
	value.Platform = strings.TrimSpace(value.Platform)
	value.Mobile = strings.TrimSpace(value.Mobile)
	browserFingerprint.Lock()
	browserFingerprint.value = value
	browserFingerprint.Unlock()
}

// defaultDesktopFingerprint 在 -no-browser 轻量化绿色版下提供真实稳定的 Windows Chrome 桌面指纹，
// 避免 mtop 与 WebSocket /reg 握手发送空 UA 或 Go-http-client 导致“消息凭证被拒绝”。
var defaultDesktopFingerprint = BrowserFingerprint{
	UserAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
	SecChUA:   `"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"`,
	Platform:  "Windows",
	Mobile:    "?0",
}

// CurrentBrowserFingerprint 返回当前生效的浏览器指纹；若未初始化 Chromium，则自动回退到内置桌面 Chrome 指纹。
func CurrentBrowserFingerprint() BrowserFingerprint {
	browserFingerprint.RLock()
	fp := browserFingerprint.value
	browserFingerprint.RUnlock()
	if fp.UserAgent == "" {
		return defaultDesktopFingerprint
	}
	return fp
}

// ApplyBrowserFingerprint applies only headers observed from Chromium. Before
// browser initialization it intentionally adds no synthetic browser identity.
// ApplyBrowserFingerprint 封装Apply浏览器Fingerprint业务协调。
func ApplyBrowserFingerprint(h http.Header) {
	// fp 用于本次流程后续判断的fp
	fp := CurrentBrowserFingerprint()
	if fp.UserAgent != "" {
		h.Set("user-agent", fp.UserAgent)
	}
	if fp.SecChUA != "" {
		h.Set("sec-ch-ua", fp.SecChUA)
	}
	if fp.Platform != "" {
		h.Set("sec-ch-ua-platform", `"`+strings.ReplaceAll(fp.Platform, `"`, ``)+`"`)
	}
	if fp.Mobile != "" {
		h.Set("sec-ch-ua-mobile", fp.Mobile)
	}
}
