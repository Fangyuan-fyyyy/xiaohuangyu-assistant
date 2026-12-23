import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bug, Check, Copy, MessageCircle, RefreshCw, X } from 'lucide-react';

export interface FeedbackContextPayload {
  source?: string;
  detail?: string;
}

const FEEDBACK_EVENT = 'xiaohuangyu:open-feedback';

/** 全局唤起「遇到报错 / Bug 反馈 · 联系作者」二维码弹窗，任意页面或报错提示处均可一键调用。 */
export const openFeedbackDialog = (payload?: FeedbackContextPayload): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<FeedbackContextPayload>(FEEDBACK_EVENT, { detail: payload || {} }));
};

interface FeedbackDialogProps {
  version?: string;
}

export const FeedbackDialog: React.FC<FeedbackDialogProps> = ({ version = '1.2.0' }) => {
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<FeedbackContextPayload>({});
  const [copied, setCopied] = useState(false);

  const displayVersion = /^\d+\.\d+(\.\d+)?$/.test(version) ? `v${version}` : version || 'v1.2.0';

  useEffect(() => {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<FeedbackContextPayload>;
      setContext(customEvent.detail || {});
      setCopied(false);
      setOpen(true);
    };
    window.addEventListener(FEEDBACK_EVENT, handler);
    return () => window.removeEventListener(FEEDBACK_EVENT, handler);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const feedbackTemplate = [
    `【小皇鱼助手反馈】`,
    `版本：开源版 ${displayVersion}`,
    context.source ? `页面：${context.source}` : '',
    context.detail ? `报错：${context.detail}` : '现象：（请补充操作步骤或附截图）',
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(feedbackTemplate);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // 忽略剪贴板权限受限
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="遇到报错 / Bug 反馈 · 联系作者"
    >
      <div
        className="w-full max-w-[420px] overflow-hidden rounded-2xl border border-line bg-surface shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700">
              <Bug className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[14.5px] font-semibold tracking-tight text-ink">
                遇到报错 / Bug 反馈
              </div>
              <div className="text-[11px] text-muted">开源版 {displayVersion} · 联系作者直连排查</div>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭反馈弹窗"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex flex-col items-center px-6 py-5 text-center">
          <p className="text-[12.5px] leading-relaxed text-muted">
            使用中遇到<strong className="text-ink">接口报错、实体发品/订单异常、或任何产品 Bug</strong>，
            直接微信扫码联系作者，发一张报错截图即可帮你快速定位修复。
          </p>

          {(context.source || context.detail) && (
            <div className="mt-3 w-full rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-left text-[11.5px] text-amber-900">
              {context.source && <div className="font-semibold">触发位置：{context.source}</div>}
              {context.detail && (
                <div className="mt-1 break-all font-mono text-[11px] text-amber-800/90">
                  {context.detail}
                </div>
              )}
            </div>
          )}

          <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-white p-2.5 shadow-sm">
            <img
              src="/static/pro-wechat-qr.png"
              alt="微信扫码联系小皇鱼助手作者（方圆）"
              className="h-56 w-48 object-contain"
            />
          </div>

          <p className="mt-3 text-[12px] text-muted">
            微信扫码添加作者（方圆），请备注{' '}
            <strong className="rounded bg-canvas px-1.5 py-0.5 text-ink">小皇鱼反馈</strong>
          </p>

          <div className="mt-4 flex w-full gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="ios-btn-secondary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[12.5px]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制反馈模板' : '复制反馈信息模板'}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ios-btn-primary inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[12.5px]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              我已扫码，关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface AppErrorBoundaryProps {
  version?: string;
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/** 全局页面异常兜底：发生意外渲染崩溃时展示友好恢复页 + 作者微信二维码，杜绝白屏。 */
export class AppErrorBoundary extends React.Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '页面渲染发生未知异常',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[小皇鱼助手] 页面异常:', error);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    const ver = this.props.version ? `v${this.props.version.replace(/^v/, '')}` : 'v1.2.0';
    return (
      <div className="mx-auto my-10 max-w-lg rounded-2xl border border-line bg-surface p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="mt-3 text-lg font-bold text-ink">当前页面遇到了一个意外错误</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted">
          你的账号和规则数据不受影响。请点击下方刷新重试；若反复出现，请微信扫码联系作者（备注「小皇鱼反馈」）并附上以下报错信息：
        </p>
        <div className="mt-3 rounded-xl border border-red-100 bg-red-50/60 px-3 py-2 text-left font-mono text-[11px] break-all text-red-700">
          [{ver}] {this.state.errorMessage}
        </div>
        <div className="mt-4 inline-block overflow-hidden rounded-2xl border border-line bg-white p-2 shadow-xs">
          <img
            src="/static/pro-wechat-qr.png"
            alt="微信扫码联系作者修复 Bug"
            className="h-44 w-40 object-contain"
          />
        </div>
        <div className="mt-4 flex justify-center gap-2.5">
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            className="ios-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[10px] px-4 text-xs"
          >
            尝试恢复
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="ios-btn-primary inline-flex h-9 items-center gap-1.5 rounded-[10px] px-4 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            刷新页面
          </button>
        </div>
      </div>
    );
  }
}
