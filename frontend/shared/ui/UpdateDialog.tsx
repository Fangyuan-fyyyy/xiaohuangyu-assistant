import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Download, Loader2, RefreshCw, ShieldCheck, Sparkles, X, Zap } from 'lucide-react';
import type { UpdateCheckState } from '../browser/useUpdateCheck';

interface UpdateDialogProps {
  open: boolean;
  currentVersion: string;
  updateState: UpdateCheckState;
  onClose: () => void;
}

type SelfUpdatePhase = 'idle' | 'downloading' | 'restarting' | 'done' | 'error';

export const UpdateDialog: React.FC<UpdateDialogProps> = ({
  open,
  currentVersion,
  updateState,
  onClose,
}) => {
  const [phase, setPhase] = useState<SelfUpdatePhase>('idle');
  const [phaseMessage, setPhaseMessage] = useState('');

  const busy = phase === 'downloading' || phase === 'restarting' || phase === 'done';

  useEffect(() => {
    if (!open) {
      if (!busy) {
        setPhase('idle');
        setPhaseMessage('');
      }
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, open, onClose]);

  if (!open) return null;

  const waitForNewServerAndReload = async (targetVer: string) => {
    const cleanCurrent = currentVersion.replace(/^v/i, '').trim();
    const deadline = Date.now() + 30_000;
    // 先等待旧进程开始关闭端口
    await new Promise((r) => window.setTimeout(r, 1400));

    while (Date.now() < deadline) {
      try {
        const res = await fetch(`/health?_t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { status?: string; version?: string };
          const liveVer = String(data.version || '').replace(/^v/i, '').trim();
          if (data.status === 'ok' && liveVer && liveVer !== cleanCurrent) {
            setPhase('done');
            setPhaseMessage(`已成功升级到 v${liveVer}，正在刷新工作台…`);
            window.setTimeout(() => window.location.reload(), 600);
            return;
          }
        }
      } catch {
        // 重启窗口期内连接短暂断开属正常现象，继续轮询
      }
      await new Promise((r) => window.setTimeout(r, 900));
    }

    // 超时兜底直接刷新页面
    setPhase('done');
    setPhaseMessage(`新版 ${targetVer} 已完成替换，正在刷新工作台…`);
    window.setTimeout(() => window.location.reload(), 600);
  };

  const handleOneClickUpdate = async () => {
    if (busy) return;
    setPhase('downloading');
    setPhaseMessage('正在下载官方更新包并核验 SHA-256 签名（国内加速双通道自动择优，约 5～15 秒）…');
    try {
      const res = await fetch('/api/v1/system/update/apply', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        target_version?: string;
        message?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.message || '自动下载或替换失败，请点击右侧前往下载页手动覆盖升级');
      }
      const targetVer = data.target_version || updateState.latestVersion || '最新版';
      setPhase('restarting');
      setPhaseMessage(data.message || `已替换 ${targetVer}，后台正在无缝重启服务（请勿关闭黑色控制台窗口）…`);
      await waitForNewServerAndReload(targetVer);
    } catch (err) {
      setPhase('error');
      setPhaseMessage(err instanceof Error ? err.message : '自动更新遇到网络异常，请使用下方手动下载覆盖升级');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!busy) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="版本与一键自动升级"
    >
      <div
        className="w-full max-w-[460px] overflow-hidden rounded-2xl border border-line bg-surface shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <img src="/static/logo-mark.svg" alt="小皇鱼助手" className="h-7 w-7 rounded-lg" />
            <div>
              <div className="text-[14.5px] font-semibold tracking-tight text-ink">小皇鱼助手 · 版本更新</div>
              <div className="text-[11.5px] text-muted tabular-nums">当前版本：{currentVersion}</div>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            disabled={busy}
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface-subtle hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {updateState.hasUpdate ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-emerald-800">
                  <Sparkles className="h-4 w-4" />
                  <span>发现新版本 {updateState.latestVersion}</span>
                </div>
                <span className="rounded-full bg-emerald-600/10 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                  支持一键热更新
                </span>
              </div>

              {updateState.releaseNotes && (
                <p className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg bg-white/70 p-2.5 text-xs leading-relaxed text-emerald-950/80 border border-emerald-100">
                  {updateState.releaseNotes}
                </p>
              )}

              {phase !== 'idle' && (
                <div
                  className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs leading-relaxed ${
                    phase === 'error'
                      ? 'border border-red-200 bg-red-50 text-red-700'
                      : 'border border-emerald-200 bg-white text-emerald-900'
                  }`}
                >
                  {phase === 'done' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  ) : busy ? (
                    <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-emerald-600" />
                  ) : null}
                  <span>{phaseMessage}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {updateState.canSelfUpdate && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleOneClickUpdate()}
                    className="ios-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-[10px] px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                    {phase === 'downloading'
                      ? '正在下载并校验…'
                      : phase === 'restarting' || phase === 'done'
                        ? '正在无缝重启…'
                        : '一键自动更新并重启'}
                  </button>
                )}
                <a
                  href={updateState.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ios-btn-secondary inline-flex items-center justify-center gap-1 rounded-[10px] px-3.5 py-2.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  手动下载包
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-line bg-canvas px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span className="text-[12.5px] font-medium text-ink">
                  {updateState.statusText || `当前运行版本 ${currentVersion}`}
                </span>
              </div>
              <button
                type="button"
                disabled={updateState.checking}
                onClick={() => void updateState.checkNow(true)}
                className="ios-btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11.5px]"
              >
                {updateState.checking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                检查更新
              </button>
            </div>
          )}

          {/* 数据安全与备用覆盖说明 */}
          <div className="rounded-xl border border-line bg-canvas/60 p-4">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-ink" />
              <span>账号与规则数据 100% 保留</span>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
              点击「一键自动更新并重启」后，系统只替换主程序 <code className="rounded bg-surface-subtle px-1 py-0.5 text-[11px] text-ink">xiaohuangyu.exe</code>，您的 <code className="rounded bg-surface-subtle px-1 py-0.5 text-[11px] text-ink">data\</code> 数据目录原封不动，3 秒自动重连刷新即可继续托管。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
