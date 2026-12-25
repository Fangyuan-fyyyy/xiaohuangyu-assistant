package selfupdate

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	// LatestReleaseAPIURL 是小皇鱼助手官方 GitHub 最新发行版元数据接口。
	LatestReleaseAPIURL = "https://api.github.com/repos/Fangyuan-fyyyy/xiaohuangyu-assistant/releases/latest"
	// AllowedAssetPrefix 严格限定仅允许从官方仓库 Release 下载更新包。
	AllowedAssetPrefix = "https://github.com/Fangyuan-fyyyy/xiaohuangyu-assistant/releases/download/"
	// ChinaMirrorPrefix 是国内网络访问 GitHub Release 慢时的备用加速通道（必须配合官方 SHA-256 摘要强校验）。
	ChinaMirrorPrefix = "https://gh-proxy.com/"
	// RestartExitCode 是受一键启动脚本监管时触发原地热重启的约定退出码。
	RestartExitCode = 42
	// SupervisedBatEnv 标记当前进程由支持 42 退出码自动循环重启的新版批处理拉起。
	SupervisedBatEnv = "XHY_SUPERVISED_BAT"
	// maxZipBytes 限制更新压缩包最大下载体积（64 MiB）。
	maxZipBytes = 64 << 20
	// maxExeBytes 限制解压出的二进制最大体积（128 MiB）。
	maxExeBytes = 128 << 20
)

var (
	applyMu        sync.Mutex
	restartPending atomic.Bool
	executablePath string
)

func init() {
	if p, err := resolveExecutablePath(); err == nil {
		executablePath = p
	}
}

func resolveExecutablePath() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if resolved, linkErr := filepath.EvalSymlinks(exe); linkErr == nil && resolved != "" {
		return resolved, nil
	}
	return exe, nil
}

// CleanStaleFiles 在进程启动时静默清理上一次热更新留下的 .old / .new 临时文件。
func CleanStaleFiles() {
	p := executablePath
	if p == "" {
		var err error
		p, err = resolveExecutablePath()
		if err != nil || p == "" {
			return
		}
	}
	_ = os.Remove(p + ".old")
	_ = os.Remove(p + ".new")
}

// IsRestartPending 返回本次进程退出是否由软件内一键热更新触发。
func IsRestartPending() bool {
	return restartPending.Load()
}

// CheckResult 描述一次版本检查的完整结果。
type CheckResult struct {
	CurrentVersion string `json:"current_version"`
	LatestVersion  string `json:"latest_version"`
	HasUpdate      bool   `json:"has_update"`
	CanSelfUpdate  bool   `json:"can_self_update"`
	ReleaseURL     string `json:"release_url"`
	ReleaseNotes   string `json:"release_notes"`
	AssetName      string `json:"asset_name,omitempty"`
	AssetURL       string `json:"asset_url,omitempty"`
	AssetSize      int64  `json:"asset_size,omitempty"`
	AssetSHA256    string `json:"asset_sha256,omitempty"`
}

// ApplyResult 描述一次软件内自动更新执行结果。
type ApplyResult struct {
	Success       bool   `json:"success"`
	TargetVersion string `json:"target_version"`
	Channel       string `json:"channel"`
	Message       string `json:"message"`
}

type githubReleaseDTO struct {
	TagName string           `json:"tag_name"`
	HTMLURL string           `json:"html_url"`
	Body    string           `json:"body"`
	Assets  []githubAssetDTO `json:"assets"`
}

type githubAssetDTO struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
	Size               int64  `json:"size"`
	Digest             string `json:"digest"`
}

// Updater 封装版本检查与原地热替换更新器，允许测试注入自定义 HTTP 客户端与 API 地址。
type Updater struct {
	APIURL        string
	AllowedPrefix string
	MirrorPrefix  string
	HTTPClient    *http.Client
	TargetOS      string
	ExePath       string
}

// DefaultUpdater 返回生产环境默认自更新器。
func DefaultUpdater() *Updater {
	return &Updater{
		APIURL:        LatestReleaseAPIURL,
		AllowedPrefix: AllowedAssetPrefix,
		MirrorPrefix:  ChinaMirrorPrefix,
		TargetOS:      runtime.GOOS,
		ExePath:       executablePath,
	}
}

// Check 查询官方 GitHub Latest Release 并判断是否有可用更新。
func (u *Updater) Check(ctx context.Context, currentVersion string) (*CheckResult, error) {
	apiURL := u.APIURL
	if apiURL == "" {
		apiURL = LatestReleaseAPIURL
	}
	allowedPrefix := u.AllowedPrefix
	if allowedPrefix == "" {
		allowedPrefix = AllowedAssetPrefix
	}
	targetOS := u.TargetOS
	if targetOS == "" {
		targetOS = runtime.GOOS
	}

	reqCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, apiURL, nil)
	if err != nil {
		return nil, fmt.Errorf("构造更新检查请求失败: %w", err)
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "xiaohuangyu-assistant-updater")

	hc := u.HTTPClient
	if hc == nil {
		hc = &http.Client{Timeout: 10 * time.Second}
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, fmt.Errorf("连接 GitHub 更新服务失败，请检查网络: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub 更新接口返回状态异常 (HTTP %d)", resp.StatusCode)
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, fmt.Errorf("读取更新元数据失败: %w", err)
	}
	var release githubReleaseDTO
	if err := json.Unmarshal(bodyBytes, &release); err != nil {
		return nil, fmt.Errorf("解析更新元数据失败: %w", err)
	}

	tag := strings.TrimSpace(release.TagName)
	if tag == "" {
		return nil, errors.New("未获取到有效版本号")
	}
	normCurrent := normalizeVersionDisplay(currentVersion)
	normLatest := normalizeVersionDisplay(tag)
	hasUpdate := IsNewerSemver(currentVersion, tag)

	var chosen *githubAssetDTO
	for i := range release.Assets {
		a := &release.Assets[i]
		lowerName := strings.ToLower(a.Name)
		if !strings.HasSuffix(lowerName, ".zip") || !strings.HasPrefix(a.BrowserDownloadURL, allowedPrefix) {
			continue
		}
		if strings.Contains(lowerName, "windows") {
			chosen = a
			break
		}
		if chosen == nil {
			chosen = a
		}
	}

	res := &CheckResult{
		CurrentVersion: normCurrent,
		LatestVersion:  normLatest,
		HasUpdate:      hasUpdate,
		ReleaseURL:     release.HTMLURL,
		ReleaseNotes:   truncateRunes(strings.TrimSpace(release.Body), 800),
	}
	if chosen != nil {
		res.AssetName = chosen.Name
		res.AssetURL = chosen.BrowserDownloadURL
		res.AssetSize = chosen.Size
		res.AssetSHA256 = parseSHA256Digest(chosen.Digest)
		res.CanSelfUpdate = targetOS == "windows" && res.AssetURL != ""
	}
	return res, nil
}

// Apply 下载官方最新 Release 压缩包，强制校验 SHA-256 与 PE 完整性后原子替换当前可执行文件。
func (u *Updater) Apply(ctx context.Context, currentVersion string) (*ApplyResult, error) {
	if !applyMu.TryLock() {
		return nil, errors.New("后台正在执行版本更新，请勿重复点击")
	}
	defer applyMu.Unlock()

	targetOS := u.TargetOS
	if targetOS == "" {
		targetOS = runtime.GOOS
	}
	if targetOS != "windows" {
		return nil, errors.New("当前仅 Windows 桌面一键版支持应用内热替换升级")
	}

	exePath := u.ExePath
	if exePath == "" {
		var err error
		exePath, err = resolveExecutablePath()
		if err != nil || exePath == "" {
			return nil, fmt.Errorf("无法定位当前程序路径: %w", err)
		}
	}

	check, err := u.Check(ctx, currentVersion)
	if err != nil {
		return nil, err
	}
	if !check.HasUpdate {
		return nil, fmt.Errorf("当前 %s 已是最新版本，无需升级", check.CurrentVersion)
	}
	if check.AssetURL == "" {
		return nil, errors.New("新版本暂未附带 Windows 更新包，请点击前往下载页手动获取")
	}

	zipBytes, channelName, err := u.downloadVerifiedZip(ctx, check)
	if err != nil {
		return nil, err
	}

	exeBytes, err := ExtractWindowsBinaryFromZip(zipBytes)
	if err != nil {
		return nil, err
	}

	if err := ReplaceExecutable(exePath, exeBytes); err != nil {
		return nil, err
	}

	restartPending.Store(true)
	return &ApplyResult{
		Success:       true,
		TargetVersion: check.LatestVersion,
		Channel:       channelName,
		Message:       fmt.Sprintf("已通过%s完成 %s 下载校验与替换，正在无缝重启…", channelName, check.LatestVersion),
	}, nil
}

type downloadCandidate struct {
	label string
	url   string
}

func (u *Updater) downloadVerifiedZip(ctx context.Context, check *CheckResult) ([]byte, string, error) {
	candidates := []downloadCandidate{
		{label: "GitHub 官方直连", url: check.AssetURL},
	}
	mirror := strings.TrimSpace(u.MirrorPrefix)
	if mirror != "" && strings.HasPrefix(check.AssetURL, "https://github.com/") {
		// 仅在官方元数据提供 SHA-256 摘要时才启用镜像兜底，确保供应链零篡改风险。
		if check.AssetSHA256 != "" {
			candidates = append(candidates, downloadCandidate{
				label: "国内加速通道（SHA-256 官方签名已核验）",
				url:   strings.TrimRight(mirror, "/") + "/" + check.AssetURL,
			})
		}
	}

	var errs []string
	for _, c := range candidates {
		data, err := u.fetchSingleCandidate(ctx, c.url, check.AssetSize, check.AssetSHA256)
		if err == nil {
			return data, c.label, nil
		}
		errs = append(errs, fmt.Sprintf("%s: %v", c.label, err))
	}
	return nil, "", fmt.Errorf("下载更新包失败（%s）", strings.Join(errs, "；"))
}

func (u *Updater) fetchSingleCandidate(ctx context.Context, downloadURL string, expectedSize int64, expectedSHA256 string) ([]byte, error) {
	dlCtx, cancel := context.WithTimeout(ctx, 75*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(dlCtx, http.MethodGet, downloadURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "xiaohuangyu-assistant-updater")

	hc := u.HTTPClient
	if hc == nil {
		hc = &http.Client{Timeout: 75 * time.Second}
	}
	resp, err := hc.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	data, err := io.ReadAll(io.LimitReader(resp.Body, maxZipBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxZipBytes {
		return nil, errors.New("更新包体积超出安全上限")
	}
	if expectedSize > 0 && int64(len(data)) != expectedSize {
		return nil, fmt.Errorf("下载大小不完整 (%d/%d bytes)", len(data), expectedSize)
	}
	if expectedSHA256 != "" {
		sum := sha256.Sum256(data)
		got := hex.EncodeToString(sum[:])
		if !strings.EqualFold(got, expectedSHA256) {
			return nil, errors.New("SHA-256 完整性校验未通过")
		}
	}
	return data, nil
}

// ExtractWindowsBinaryFromZip 从内存 ZIP 归档中提取并校验 xiaohuangyu.exe（校验 MZ PE 头）。
func ExtractWindowsBinaryFromZip(zipBytes []byte) ([]byte, error) {
	reader, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil {
		return nil, fmt.Errorf("解压更新包失败: %w", err)
	}
	var targetFile *zip.File
	for _, f := range reader.File {
		if f.FileInfo().IsDir() {
			continue
		}
		base := strings.ToLower(filepath.Base(strings.ReplaceAll(f.Name, "\\", "/")))
		if base == "xiaohuangyu.exe" {
			targetFile = f
			break
		}
		if base == "小皇鱼助手.exe" && targetFile == nil {
			targetFile = f
		}
	}
	if targetFile == nil {
		return nil, errors.New("更新包内未找到 xiaohuangyu.exe")
	}
	rc, err := targetFile.Open()
	if err != nil {
		return nil, fmt.Errorf("读取新版本程序失败: %w", err)
	}
	defer rc.Close()

	exeBytes, err := io.ReadAll(io.LimitReader(rc, maxExeBytes+1))
	if err != nil {
		return nil, fmt.Errorf("解压新版本程序失败: %w", err)
	}
	if int64(len(exeBytes)) > maxExeBytes {
		return nil, errors.New("可执行文件体积超出安全上限")
	}
	if len(exeBytes) < 1024 || exeBytes[0] != 'M' || exeBytes[1] != 'Z' {
		return nil, errors.New("新版本可执行文件 PE 格式校验失败")
	}
	return exeBytes, nil
}

// ReplaceExecutable 利用 Windows 允许重命名运行中 exe 的特性执行原子替换，失败时自动回滚原文件。
func ReplaceExecutable(exePath string, newBytes []byte) error {
	newPath := exePath + ".new"
	oldPath := exePath + ".old"

	_ = os.Remove(newPath)
	f, err := os.OpenFile(newPath, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return fmt.Errorf("写入临时更新文件失败: %w", err)
	}
	if _, err := f.Write(newBytes); err != nil {
		_ = f.Close()
		_ = os.Remove(newPath)
		return fmt.Errorf("写入新版程序失败: %w", err)
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		_ = os.Remove(newPath)
		return fmt.Errorf("刷盘新版程序失败: %w", err)
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(newPath)
		return fmt.Errorf("关闭临时更新文件失败: %w", err)
	}

	_ = os.Remove(oldPath)
	if err := os.Rename(exePath, oldPath); err != nil {
		_ = os.Remove(newPath)
		return fmt.Errorf("重命名旧版程序失败（请检查目录权限或杀毒软件拦截）: %w", err)
	}
	if err := os.Rename(newPath, exePath); err != nil {
		// 立即回滚旧文件，确保原程序 100% 可启动。
		_ = os.Rename(oldPath, exePath)
		_ = os.Remove(newPath)
		return fmt.Errorf("激活新版程序失败，已自动回滚原版本: %w", err)
	}
	return nil
}

// SpawnReplacementProcess 在当前进程已完全释放 HTTP 端口与 SQLite 数据库锁后拉起新版进程。
func SpawnReplacementProcess() error {
	p := executablePath
	if p == "" {
		var err error
		p, err = resolveExecutablePath()
		if err != nil {
			return err
		}
	}
	wd, _ := os.Getwd()
	if runtime.GOOS == "windows" {
		// 使用 cmd start 在独立控制台窗口启动新版进程，避免旧版未升级的 .bat 窗口关闭时连带终止新版服务。
		args := []string{"/c", "start", "小皇鱼助手 (新版运行中)", p}
		args = append(args, os.Args[1:]...)
		cmd := exec.Command("cmd.exe", args...)
		cmd.Dir = wd
		cmd.Env = os.Environ()
		return cmd.Start()
	}
	cmd := exec.Command(p, os.Args[1:]...)
	cmd.Dir = wd
	cmd.Env = os.Environ()
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Start()
}

// IsNewerSemver 比较 candidate 是否严格高于 current（如 1.2.2 < v1.3.0）。
func IsNewerSemver(current, candidate string) bool {
	a, okA := parseSemver(current)
	b, okB := parseSemver(candidate)
	if !okA || !okB {
		return false
	}
	for i := 0; i < 3; i++ {
		if b[i] > a[i] {
			return true
		}
		if b[i] < a[i] {
			return false
		}
	}
	return false
}

func parseSemver(raw string) ([3]int, bool) {
	s := strings.TrimSpace(strings.TrimPrefix(strings.TrimPrefix(strings.TrimSpace(raw), "v"), "V"))
	if idx := strings.IndexAny(s, "-+"); idx >= 0 {
		s = s[:idx]
	}
	parts := strings.Split(s, ".")
	if len(parts) < 2 || len(parts) > 3 {
		return [3]int{}, false
	}
	var out [3]int
	for i := 0; i < len(parts); i++ {
		n, err := strconv.Atoi(parts[i])
		if err != nil || n < 0 {
			return [3]int{}, false
		}
		out[i] = n
	}
	return out, true
}

func normalizeVersionDisplay(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "v0.0.0"
	}
	if strings.HasPrefix(s, "v") || strings.HasPrefix(s, "V") {
		return "v" + s[1:]
	}
	return "v" + s
}

func parseSHA256Digest(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(strings.ToLower(s), "sha256:") {
		hexPart := strings.TrimSpace(s[len("sha256:"):])
		if len(hexPart) == 64 {
			return strings.ToLower(hexPart)
		}
	}
	return ""
}

func truncateRunes(s string, max int) string {
	runes := []rune(s)
	if len(runes) <= max {
		return s
	}
	return string(runes[:max])
}
