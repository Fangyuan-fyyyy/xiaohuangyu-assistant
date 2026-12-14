import { useCallback, useEffect, useState } from 'react';
import { BRAND_CONFIG } from '../config/brand';

export interface UpdateCheckState {
  checking: boolean;
  hasUpdate: boolean;
  latestVersion: string;
  releaseUrl: string;
  releaseNotes: string;
  statusText: string;
  checkNow: (manual?: boolean) => Promise<void>;
}

const parseSemver = (raw: string): [number, number, number] | null => {
  const m = String(raw || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

const isNewerVersion = (current: string, candidate: string): boolean => {
  const a = parseSemver(current);
  const b = parseSemver(candidate);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (b[i] > a[i]) return true;
    if (b[i] < a[i]) return false;
  }
  return false;
};

/**
 * 静默检查 GitHub Releases 最新版本：
 * - 启动 3 秒后后台静默检查一次，失败/离线/仓库尚未公开时零报错不打扰；
 * - 支持用户点击版本号手动触发检查并展示清晰反馈。
 */
export function useUpdateCheck(currentVersion: string): UpdateCheckState {
  const [checking, setChecking] = useState(false);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [latestVersion, setLatestVersion] = useState('');
  const [releaseUrl, setReleaseUrl] = useState(BRAND_CONFIG.releasesUrl);
  const [releaseNotes, setReleaseNotes] = useState('');
  const [statusText, setStatusText] = useState('');

  const checkNow = useCallback(
    async (manual = false): Promise<void> => {
      setChecking(true);
      if (manual) setStatusText('正在检查最新版本…');
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(BRAND_CONFIG.latestReleaseApiUrl, {
          headers: { Accept: 'application/vnd.github+json' },
          signal: controller.signal,
        });
        if (!res.ok) {
          if (manual) setStatusText('当前已是最新版本（暂未检测到更高发行版）');
          return;
        }
        const data = (await res.json()) as { tag_name?: string; html_url?: string; body?: string };
        const tag = String(data.tag_name || '').trim();
        if (!tag) {
          if (manual) setStatusText('当前已是最新版本');
          return;
        }
        setLatestVersion(tag.startsWith('v') ? tag : `v${tag}`);
        if (data.html_url) setReleaseUrl(data.html_url);
        if (data.body) setReleaseNotes(data.body.slice(0, 600));

        if (isNewerVersion(currentVersion, tag)) {
          setHasUpdate(true);
          setStatusText(`发现新版本 ${tag.startsWith('v') ? tag : `v${tag}`}`);
        } else {
          setHasUpdate(false);
          if (manual) setStatusText(`当前已是最新版本（${currentVersion.startsWith('v') ? currentVersion : `v${currentVersion}`}）`);
        }
      } catch {
        if (manual) setStatusText('检查更新暂不可用（请确认网络可访问 GitHub）');
      } finally {
        window.clearTimeout(timer);
        setChecking(false);
      }
    },
    [currentVersion],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkNow(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [checkNow]);

  return { checking, hasUpdate, latestVersion, releaseUrl, releaseNotes, statusText, checkNow };
}
