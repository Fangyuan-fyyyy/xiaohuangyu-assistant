import React, { useEffect } from 'react';
import { openFeedbackDialog } from './FeedbackDialog';
import {
  BellRing,
  BookOpen,
  CheckCircle2,
  CreditCard,
  HelpCircle,
  QrCode,
  X,
  Zap,
} from 'lucide-react';

interface QuickStartDrawerProps {
  open: boolean;
  onClose: () => void;
  onNavigate?: (tab: string) => void;
}

export const QuickStartDrawer: React.FC<QuickStartDrawerProps> = ({
  open,
  onClose,
  onNavigate,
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

  const jumpTo = (tab: string) => {
    onNavigate?.(tab);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="小皇鱼助手 3 分钟上手教程"
    >
      <div
        className="flex h-full w-full max-w-[460px] flex-col border-l border-line bg-surface shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-6">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-ink" />
            <span className="text-[15px] font-semibold tracking-tight text-ink">3 分钟极速上手教程</span>
            <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              新手必看
            </span>
          </div>
          <button
            type="button"
            aria-label="关闭教程"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition hover:bg-surface-subtle hover:text-ink active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体步骤 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <p className="text-[12.5px] leading-relaxed text-muted">
            按下面 <strong className="text-ink">4 个步骤</strong> 点一遍，3 分钟就能跑通「自动接待 + 拍下秒发网盘文案 + 手机飞书提醒」，零代码、无需配置 AI。
          </p>

          {/* STEP 1 */}
          <div className="rounded-xl border border-line bg-canvas p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-on-accent">
                  1
                </span>
                <span className="text-[13.5px] font-semibold text-ink">扫码接入闲鱼账号</span>
              </div>
              <button
                type="button"
                onClick={() => jumpTo('accounts')}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-subtle"
              >
                <QrCode className="h-3 w-3" /> 去扫码
              </button>
            </div>
            <p className="text-[12px] leading-relaxed text-muted">
              在「账号管理」点击 <strong className="text-ink">扫码添加新账号</strong>，用手机闲鱼 App 扫一扫即可上线。
            </p>
            <div className="rounded-lg border border-line bg-surface px-3 py-2 text-[11.5px] text-muted">
              <strong className="text-ink">稳挂小技巧：</strong>上线后首页顶部若提示未开启开关，点一下 <strong className="text-ink">一键开启自动秒发双开关</strong>，并在「账号设置」开启 <strong className="text-ink">保存登录信息（长登录）</strong>，即可长期稳定挂机。
            </div>
          </div>

          {/* STEP 2 */}
          <div className="rounded-xl border border-line bg-canvas p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-on-accent">
                  2
                </span>
                <span className="text-[13.5px] font-semibold text-ink">写好你的自动发货文案</span>
              </div>
              <button
                type="button"
                onClick={() => jumpTo('cards')}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-subtle"
              >
                <CreditCard className="h-3 w-3" /> 去写文案
              </button>
            </div>
            <p className="text-[12px] leading-relaxed text-muted">
              很多人问「发货文案在哪写」——答案就在 <strong className="text-ink">发货库存</strong> 里！点右上角「添加发货库存」，类型选 <strong className="text-ink">文本</strong>（可无限次重复发给每位买家）：
            </p>
            {/* 微缩示意 */}
            <div className="rounded-lg border border-line bg-surface p-3 text-[11.5px] space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px] text-muted">
                <span>示例：文本类型发货库存</span>
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">无限次复用</span>
              </div>
              <div className="rounded bg-canvas px-2.5 py-2 leading-relaxed text-ink">
                感谢老板拍下！全套资料已备好👇
                <br />
                夸克网盘：https://pan.quark.cn/s/xxxx（提取码 8888）
                <br />
                有问题随时私聊，祝发财～
              </div>
            </div>
          </div>

          {/* STEP 3 */}
          <div className="rounded-xl border border-line bg-canvas p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-on-accent">
                  3
                </span>
                <span className="text-[13.5px] font-semibold text-ink">绑定「付款 3 秒自动发」与秒回</span>
              </div>
              <button
                type="button"
                onClick={() => jumpTo('rules')}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-subtle"
              >
                <Zap className="h-3 w-3" /> 去配规则
              </button>
            </div>
            <ul className="space-y-1.5 text-[12px] leading-relaxed text-muted">
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>
                  <strong className="text-ink">付款自动发货</strong>：进入「回复与发货 → 交易自动化」→ 新建规则 → 触发选 <strong className="text-ink">付款发货</strong> → 动作选中第 2 步写好的文本库存即可。
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>
                  <strong className="text-ink">首句自动接待</strong>：进入「账号默认回复」或「关键词回复」，配好买家一进线就发的欢迎/防敏话术。
                </span>
              </li>
            </ul>
          </div>

          {/* STEP 4 */}
          <div className="rounded-xl border border-line bg-canvas p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-on-accent">
                  4
                </span>
                <span className="text-[13.5px] font-semibold text-ink">10 秒绑好手机飞书提醒</span>
              </div>
              <button
                type="button"
                onClick={() => jumpTo('feishu')}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-subtle"
              >
                <BellRing className="h-3 w-3" /> 去绑定
              </button>
            </div>
            <p className="text-[12px] leading-relaxed text-muted">
              在飞书群点「群设置 → 群机器人 → 添加自定义机器人」复制 Webhook 粘贴进「飞书提醒」，点一下 <strong className="text-ink">一键保存并绑定全部账号</strong>。以后买家咨询、退款申请或账号掉线，手机飞书都会第一时间弹彩色极简卡片。
            </p>
          </div>

          {/* FAQ */}
          <div className="rounded-xl border border-line bg-surface-subtle/60 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
              <HelpCircle className="h-4 w-4 text-ink" />
              <span>新手高频 3 问</span>
            </div>
            <div className="space-y-2 text-[12px] leading-relaxed text-muted">
              <div>
                <strong className="text-ink">Q：怎么后台静默挂机、不留黑色命令框？</strong>
                <br />
                Windows 解压后直接双击 <code className="rounded bg-surface px-1 text-[11px] text-ink">小皇鱼助手.exe</code>，全程零黑框常驻右下角系统托盘（右键可勾选 <strong className="text-ink">开机自动启动</strong>）；网页关掉也不影响后台 24h 自动秒发。
              </div>
              <div>
                <strong className="text-ink">Q：以后软件出新版怎么升级，账号会丢吗？</strong>
                <br />
                绝不会丢！左上角版本号旁出现绿点 <strong className="text-ink">新版</strong> 时，点开直接按 <strong className="text-ink">一键自动更新并重启</strong> 即可自动完成升级；哪怕手动换包，只要保留 <code className="rounded bg-surface px-1 text-[11px] text-ink">data\</code> 目录就能 100% 无损继承。
              </div>
              <div>
                <strong className="text-ink">Q：需要花钱买 AI 接口吗？</strong>
                <br />
                开源版核心功能全部零 AI 依赖、0 额外费用；如需 10～50 店独立指纹浏览器防关联、对标克隆批量上品或 AI 销冠聊单，可点击 Pro 入口免费领 3 天体验。
              </div>
              <div>
                <strong className="text-ink">Q：遇到接口报错、实体商品兼容或软件 Bug 怎么办？</strong>
                <br />
                点击左下角「反馈 Bug / 联系作者」或{' '}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openFeedbackDialog({ source: '新手使用教程' });
                  }}
                  className="font-semibold text-amber-700 underline underline-offset-2 hover:text-amber-800"
                >
                  点此直接扫码联系作者
                </button>
                ，发报错截图即可快速排查修复。
              </div>
            </div>
          </div>
        </div>

        {/* 底部 */}
        <div className="shrink-0 border-t border-line bg-canvas/70 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="ios-btn-primary h-10 w-full rounded-[10px] text-[13px]"
          >
            我学会了，开始使用
          </button>
        </div>
      </div>
    </div>
  );
};

export default QuickStartDrawer;
