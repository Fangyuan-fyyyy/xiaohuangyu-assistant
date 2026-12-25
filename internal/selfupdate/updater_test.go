package selfupdate

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func buildFakeReleaseZip(t *testing.T, exePayload []byte) ([]byte, string) {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, err := zw.Create("小皇鱼助手/xiaohuangyu.exe")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := w.Write(exePayload); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	raw := buf.Bytes()
	sum := sha256.Sum256(raw)
	return raw, hex.EncodeToString(sum[:])
}

func TestUpdaterCheckAndApplyWithSHA256AndRollbackSafety(t *testing.T) {
	restartPending.Store(false)
	defer restartPending.Store(false)

	fakeNewExe := append([]byte{'M', 'Z'}, bytes.Repeat([]byte("XHY130"), 400)...)
	zipBytes, zipSHA := buildFakeReleaseZip(t, fakeNewExe)

	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/releases/latest":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"tag_name": "v1.3.1",
				"html_url": srv.URL + "/tag/v1.3.1",
				"body":     "支持一键热更新",
				"assets": []map[string]any{
					{
						"name":                 "xiaohuangyu-windows-v1.3.1.zip",
						"browser_download_url": srv.URL + "/download/xiaohuangyu-windows-v1.3.1.zip",
						"size":                 len(zipBytes),
						"digest":               "sha256:" + zipSHA,
					},
				},
			})
		case "/download/xiaohuangyu-windows-v1.3.1.zip":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(zipBytes)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	tmpDir := t.TempDir()
	targetExe := filepath.Join(tmpDir, "xiaohuangyu.exe")
	oldBytes := append([]byte{'M', 'Z'}, []byte("OLD_VERSION_130")...)
	if err := os.WriteFile(targetExe, oldBytes, 0o755); err != nil {
		t.Fatal(err)
	}

	updater := &Updater{
		APIURL:        srv.URL + "/releases/latest",
		AllowedPrefix: srv.URL + "/download/",
		MirrorPrefix:  "",
		HTTPClient:    srv.Client(),
		TargetOS:      "windows",
		ExePath:       targetExe,
	}

	// 1. Check detects v1.3.1 > 1.3.0
	chk, err := updater.Check(context.Background(), "1.3.0")
	if err != nil {
		t.Fatalf("Check failed: %v", err)
	}
	if !chk.HasUpdate || !chk.CanSelfUpdate || chk.LatestVersion != "v1.3.1" || chk.AssetSHA256 != zipSHA {
		t.Fatalf("unexpected CheckResult: %+v", chk)
	}

	// 2. Apply downloads, verifies SHA-256 & MZ header, swaps exe, and leaves .old backup
	res, err := updater.Apply(context.Background(), "1.3.0")
	if err != nil {
		t.Fatalf("Apply failed: %v", err)
	}
	if !res.Success || res.TargetVersion != "v1.3.1" || !IsRestartPending() {
		t.Fatalf("unexpected ApplyResult: %+v pending=%v", res, IsRestartPending())
	}

	gotNew, err := os.ReadFile(targetExe)
	if err != nil || !bytes.Equal(gotNew, fakeNewExe) {
		t.Fatalf("expected replaced exe bytes to match fakeNewExe, err=%v", err)
	}
	gotOld, err := os.ReadFile(targetExe + ".old")
	if err != nil || !bytes.Equal(gotOld, oldBytes) {
		t.Fatalf("expected .old backup to match oldBytes, err=%v", err)
	}

	// 3. Tampered SHA-256 must be rejected without touching existing exe
	badUpdater := &Updater{
		APIURL:        srv.URL + "/releases/latest",
		AllowedPrefix: srv.URL + "/download/",
		HTTPClient:    srv.Client(),
		TargetOS:      "windows",
		ExePath:       targetExe,
	}
	zipBytes[len(zipBytes)-1] ^= 0xff // corrupt payload while keeping official SHA-256 unchanged
	if _, err := badUpdater.Apply(context.Background(), "1.3.0"); err == nil {
		t.Fatal("expected tampered zip to fail SHA-256 check")
	}
	stillGood, _ := os.ReadFile(targetExe)
	if !bytes.Equal(stillGood, fakeNewExe) {
		t.Fatal("tampered update must never overwrite current executable")
	}
}
