import React, { useEffect } from 'react';
import { ArrowUpRight, CheckCircle2, Download, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { UpdateCheckState } from '../browser/useUpdateCheck';

interface UpdateDialogProps {
  open: boolean;
  currentVersion: string;
  updateState: UpdateCheckState;
  onClose: () => void;
}

export const UpdateDialog: React.FC<UpdateDialogProps> = ({
  open,
  currentVersion,
  updateState,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="版本与无痛升级"
    >
      <div
        className="w-full max-w-[440px] overflow-hidden rounded-2xl border border-line bg-surface shadow-modal"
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
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {updateState.hasUpdate ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-emerald-800">
                <Download className="h-4 w-4" />
                <span>发现新版本 {updateState.latestVersion}</span>
              </div>
              {updateState.releaseNotes && (
                <p className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-emerald-900/80">
                  {updateState.releaseNotes}
                </p>
              )}
              <a
                href={updateState.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-btn-primary mt-3 inline-flex items-center gap-1.5 rounded-[9px] px-4 py-2 text-xs"
              >
                前往下载新版
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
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

          {/* 5 秒无痛覆盖升级说明 */}
          <div className="rounded-xl border border-line bg-canvas/60 p-4">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-ink" />
              <span>5 秒无痛升级（账号与配置 100% 不丢失）</span>
            </div>
            <ol className="mt-2 space-y-1.5 pl-4 text-[12px] leading-relaxed text-muted list-decimal">
              <li>先关闭正在运行的黑色控制台窗口；</li>
              <li>将新版压缩包里的 <code className="rounded bg-surface-subtle px-1 py-0.5 text-[11px] text-ink">xiaohuangyu.exe</code> 覆盖替换原文件；</li>
              <li>切勿删除 <code className="rounded bg-surface-subtle px-1 py-0.5 text-[11px] text-ink">data\</code> 文件夹，重新双击启动即可无缝继承全部闲鱼号、规则与飞书提醒。</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
