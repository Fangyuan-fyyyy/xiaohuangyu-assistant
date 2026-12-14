import { Check, Globe, Loader2, ShieldCheck, X } from 'lucide-react';
import React from 'react';
import { createPortal } from 'react-dom';
import type { ProxyNodeItem } from '../../../../shared/http/proxies';
import type { AccountDetail } from '../api';
import { RiskVerificationPanel } from './RiskVerificationPanel';
import { SquareQRCode } from './SquareQRCode';

// AccountQRCodeModalProps 描述二维码登录弹窗的展示状态和关闭回调。
export interface AccountQRCodeModalProps {
  target: AccountDetail | null;
  status: string;
  codeUrl: string;
  errorMessage: string;
  faceQrUrl: string;
  verificationScreenshot: string;
  flow?: 'login' | 'credential';
  proxyNodes?: ProxyNodeItem[];
  selectedProxyId?: string;
  activeProxyLabel?: string;
  onSelectProxy?: (proxyId: string) => void | Promise<void>;
  onClose: () => void;
}

// AccountQRCodeModal 渲染二维码登录、登录出口代理选择、风控验证和结果状态。
export const AccountQRCodeModal: React.FC<AccountQRCodeModalProps> = ({
  target,
  status,
  codeUrl,
  errorMessage,
  faceQrUrl,
  verificationScreenshot,
  flow = 'login',
  proxyNodes = [],
  selectedProxyId = '',
  activeProxyLabel = '',
  onSelectProxy,
  onClose,
}) =>
  createPortal(
    <div className="modal-overlay-centered">
      <div className="modal-container relative" style={{ maxWidth: '28rem' }}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 w-9 h-9 flex items-center justify-center bg-gray-100 hover:bg-gray-200 rounded-full transition-colors"
          aria-label="关闭二维码登录"
        >
          <X className="w-5 h-5 text-gray-600" />
        </button>
        <div className="modal-body">
          <div className="text-center">
            <h3 className="text-2xl font-extrabold text-gray-900 mb-2">
              {flow === 'credential' ? '完成安全验证' : target ? '重新授权账号' : '扫码添加账号'}
            </h3>
            <p className="text-muted mb-5 font-medium text-sm">
              {flow === 'credential' && target
                ? `闲鱼要求为「${target.nickname || target.remark || target.id}」完成安全验证，请按下方提示操作`
                : target
                  ? `请用闲鱼 APP 扫码，为「${target.nickname || target.remark || target.id}」刷新授权`
                  : '请打开手机闲鱼 APP 扫一扫，完成账号登录'}
            </p>

            {flow === 'login' && onSelectProxy && proxyNodes.some(n => n.enabled) && (
              <div className="mb-5 text-left rounded-xl bg-canvas border border-line p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Globe className="w-3.5 h-3.5 text-muted" />
                  登录出口网络
                </label>
                <select
                  value={selectedProxyId}
                  onChange={e => void onSelectProxy(e.target.value)}
                  disabled={status === 'success'}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink focus:border-brand focus:outline-none"
                >
                  <option value="">本机直连网络</option>
                  {proxyNodes
                    .filter(n => n.enabled)
                    .map(n => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                        {n.last_exit_ip ? ` (${n.last_exit_ip}${n.city ? ` · ${n.city}` : ''})` : n.city ? ` (${n.city})` : ''}
                      </option>
                    ))}
                </select>
                {status === 'waiting' && (
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 pt-0.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    <span className="truncate">
                      当前出口：{activeProxyLabel || (selectedProxyId ? '代理节点' : '本机直连网络')}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div
              className={`w-full bg-surface-subtle rounded-xl mx-auto flex items-center justify-center overflow-hidden border-4 border-white shadow-inner mb-5 relative ${
                status === 'verification' ? 'max-w-72 min-h-64 h-auto p-2' : 'max-w-64 aspect-square'
              }`}
            >
              {status === 'loading' && <Loader2 className="w-10 h-10 text-brand animate-spin" />}
              {status === 'waiting' && <SquareQRCode src={codeUrl} alt="闲鱼登录二维码" className="p-2" />}
              {status === 'success' && (
                <div className="absolute inset-0 bg-white/95 flex flex-col items-center justify-center text-green-600 animate-fade-in">
                  <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
                    <Check className="w-8 h-8" />
                  </div>
                  <span className="font-bold text-lg">登录成功</span>
                </div>
              )}
              {status === 'error' && (
                <div className="px-5 text-center">
                  <span className="block text-red-600 font-bold">
                    {flow === 'credential' ? '安全验证未能开始' : '二维码获取失败'}
                  </span>
                  <span className="mt-2 block text-xs leading-5 text-gray-500">
                    {errorMessage || '请检查网络连接是否正常，稍后重新尝试。'}
                  </span>
                </div>
              )}
              {status === 'verification' && (
                <RiskVerificationPanel faceQrUrl={faceQrUrl} verificationScreenshot={verificationScreenshot} />
              )}
            </div>
            {status !== 'verification' && (
              <p className="text-xs text-muted font-medium bg-canvas py-2 rounded-xl">
                二维码有效期为 5 分钟，扫码后请在手机闲鱼中点击确认登录。
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
