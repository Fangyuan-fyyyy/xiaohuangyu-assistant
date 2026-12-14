import React, { useEffect, useState } from 'react';
import { BellRing, Check, CheckCircle2, Loader2, Send, ShieldAlert } from 'lucide-react';
import { PageHeader } from '../../../../shared/ui/PageHeader';

interface ChannelRecord {
  id: number;
  name: string;
  type: string;
  event_types?: string;
  enabled: boolean;
}

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center justify-start rounded-full p-0 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-brand/15 active:scale-95 ${
      checked ? 'bg-brand' : 'bg-neutral-200'
    }`}
  >
    <span
      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
        checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
      }`}
    />
  </button>
);

const FeishuAlertPage: React.FC = () => {
  const [channelId, setChannelId] = useState<number | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [notifyChat, setNotifyChat] = useState(true);
  const [notifyRefund, setNotifyRefund] = useState(true);
  const [notifyDelivery, setNotifyDelivery] = useState(true);
  const [accountCount, setAccountCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/v1/notifications/channels', { credentials: 'include' }).then((r) => (r.ok ? r.json() : [])),
      fetch('/api/v1/accounts/details', { credentials: 'include' }).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([rawChannels, rawAccounts]) => {
        if (!active) return;
        const list: ChannelRecord[] = Array.isArray(rawChannels)
          ? rawChannels
          : Array.isArray(rawChannels?.data)
            ? rawChannels.data
            : [];
        const feishu = list.find((c) => c.type === 'feishu' || c.type === 'lark');
        if (feishu) {
          setChannelId(feishu.id);
          setEnabled(Boolean(feishu.enabled));
          const evs = String(feishu.event_types || '');
          if (evs) {
            setNotifyChat(evs.includes('chat_message_received') || evs.includes('chat_manual_requested'));
            setNotifyRefund(evs.includes('manual_intervention_required'));
            setNotifyDelivery(evs.includes('automation_order_paid') || evs.includes('account_offline'));
          }
        }
        const accs = Array.isArray(rawAccounts)
          ? rawAccounts
          : Array.isArray(rawAccounts?.data)
            ? rawAccounts.data
            : [];
        setAccountCount(accs.length);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const trimmedUrl = webhookUrl.trim();
  const urlValid =
    trimmedUrl === '' ||
    /^https:\/\/open\.(feishu\.cn|larksuite\.com)\/open-apis\/bot\/v2\/hook\/[A-Za-z0-9-]+$/.test(trimmedUrl);

  const buildEventTypes = (): string => {
    const types: string[] = [];
    if (notifyChat) types.push('chat_message_received', 'chat_manual_requested');
    if (notifyRefund) types.push('manual_intervention_required', 'delivery_result');
    if (notifyDelivery) types.push('automation_order_paid', 'account_offline', 'security_verification');
    return types.join(',');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!channelId && !trimmedUrl) {
      setFeedback({ ok: false, text: '请先粘贴飞书群机器人的 Webhook 地址' });
      return;
    }
    if (trimmedUrl && !urlValid) {
      setFeedback({ ok: false, text: 'Webhook 地址格式不正确，请粘贴完整的飞书自定义机器人链接' });
      return;
    }

    setSaving(true);
    try {
      const eventTypes = buildEventTypes();
      let targetId = channelId;

      if (targetId) {
        const patchBody: Record<string, unknown> = {
          name: '小皇鱼飞书极简提醒',
          type: 'feishu',
          event_types: eventTypes,
          enabled,
        };
        if (trimmedUrl) {
          patchBody.config = JSON.stringify({ webhook_url: trimmedUrl, secret: secret.trim() });
        }
        const res = await fetch(`/api/v1/notifications/channels/${targetId}`, {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patchBody),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err?.message || '更新飞书提醒配置失败');
        }
      } else {
        const res = await fetch('/api/v1/notifications/channels', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: '小皇鱼飞书极简提醒',
            type: 'feishu',
            config: JSON.stringify({ webhook_url: trimmedUrl, secret: secret.trim() }),
            event_types: eventTypes,
            enabled,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.message || '创建飞书机器人渠道失败');
        }
        targetId = Number(data?.id || data?.channel?.id || data?.data?.id || 0);
        if (targetId > 0) setChannelId(targetId);
      }

      // 自动绑定当前全部闲鱼账号，省去逐个勾选
      if (targetId && targetId > 0) {
        const accRes = await fetch('/api/v1/accounts/details', { credentials: 'include' });
        if (accRes.ok) {
          const accRaw = await accRes.json();
          const accs = Array.isArray(accRaw) ? accRaw : Array.isArray(accRaw?.data) ? accRaw.data : [];
          const ids = accs.map((a: Record<string, unknown>) => String(a.id || '')).filter(Boolean);
          setAccountCount(ids.length);
          if (ids.length > 0) {
            await fetch(`/api/v1/notifications/channels/${targetId}/accounts`, {
              method: 'PUT',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ account_ids: ids }),
            });
          }
        }
      }

      setFeedback({ ok: true, text: '已保存配置并自动绑定全部闲鱼店铺！' });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : '保存失败' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!channelId) {
      setFeedback({ ok: false, text: '请先点击「一键保存」，再发送测试卡片' });
      return;
    }
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/v1/notifications/channels/${channelId}/test`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || '发送测试失败，请检查 Webhook 地址或签名密钥');
      setFeedback({ ok: true, text: '测试卡片已发出！请查看您的飞书群消息。' });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : '发送测试失败' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] space-y-6 animate-fade-in">
      <PageHeader
        title="飞书极简提醒"
        description="零 AI 依赖、纯本地事件实时推送：买家进线、退款预警与自动发货状态「首行直出重点 + 分栏留白卡片」。"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink shadow-xs">
          <span className="relative flex h-2 w-2">
            {channelId && enabled && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                channelId && enabled ? 'bg-emerald-500' : 'bg-neutral-300'
              }`}
            />
          </span>
          <span className="tabular-nums">
            {channelId && enabled
              ? `已启用 · 覆盖 ${accountCount} 个店铺`
              : channelId
                ? '已暂停推送'
                : '待配置机器人'}
          </span>
        </div>
      </PageHeader>

      {loading ? (
        <div className="flex h-60 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[1fr_370px]">
          {/* 左侧：10 秒一键配置表单 */}
          <form onSubmit={handleSave} className="ios-card space-y-6 p-6">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label className="text-[13px] font-semibold text-ink">飞书群机器人 Webhook 地址</label>
                {trimmedUrl ? (
                  urlValid ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> 格式正确
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-red-600">需以 open.feishu.cn 开头</span>
                  )
                ) : (
                  <span className="text-[11px] text-muted">
                    {channelId ? '留空表示沿用已保存的地址' : '必填'}
                  </span>
                )}
              </div>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/xxxxxxxx"
                className={`h-10 w-full rounded-[10px] border bg-canvas px-3.5 text-[13px] text-ink outline-none transition focus:bg-surface focus:ring-2 ${
                  trimmedUrl && !urlValid
                    ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                    : 'border-line focus:border-brand focus:ring-brand/10'
                }`}
              />
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                获取方式：飞书群右上角「设置」→「群机器人」→「添加自定义机器人」→ 复制 Webhook 粘贴即可。
              </p>
            </div>

            <div>
              <label className="mb-2 block text-[13px] font-semibold text-ink">
                签名校验密钥 <span className="font-normal text-muted">（可选，未开启签名校验直接留空）</span>
              </label>
              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="飞书机器人安全设置里的签名密钥"
                className="h-10 w-full rounded-[10px] border border-line bg-canvas px-3.5 text-[13px] text-ink outline-none transition focus:border-brand focus:bg-surface focus:ring-2 focus:ring-brand/10"
              />
            </div>

            <div className="border-t border-line pt-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-ink">推送哪些关键提醒</span>
                <span className="text-[11px] text-muted">拨动开关可在右侧实时预览</span>
              </div>
              <div className="space-y-2.5">
                {[
                  {
                    checked: notifyChat,
                    onChange: setNotifyChat,
                    title: '新消息进线提醒',
                    desc: '买家咨询或触发人工客服时，顶栏直接亮出买家原话',
                  },
                  {
                    checked: notifyRefund,
                    onChange: setNotifyRefund,
                    title: '退款与售后人工提醒',
                    desc: '遇到退款申请、需人工介入事件时，红色卡片第一时间置顶告警',
                  },
                  {
                    checked: notifyDelivery,
                    onChange: setNotifyDelivery,
                    title: '自动发货与账号状态',
                    desc: '付款自动发货完成、账号掉线或触发风控验证时实时通知',
                  },
                ].map((opt) => (
                  <div
                    key={opt.title}
                    onClick={() => opt.onChange(!opt.checked)}
                    className={`flex cursor-pointer items-center justify-between gap-4 rounded-[10px] border px-4 py-3 transition-all ${
                      opt.checked
                        ? 'border-neutral-300 bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                        : 'border-line bg-canvas/60 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-ink">{opt.title}</div>
                      <div className="mt-0.5 text-[11.5px] text-muted">{opt.desc}</div>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <ToggleSwitch checked={opt.checked} onChange={opt.onChange} ariaLabel={opt.title} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {feedback && (
              <div
                className={`flex items-center gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs font-medium ${
                  feedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {feedback.ok ? <Check className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div className="flex items-center gap-2.5">
                <ToggleSwitch checked={enabled} onChange={setEnabled} ariaLabel="启用飞书推送总开关" />
                <span className="text-xs font-medium text-ink">启用飞书推送总开关</span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing || !channelId}
                  className="ios-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[9px] px-3.5 text-xs disabled:opacity-40"
                >
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  发送测试卡片
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="ios-btn-primary inline-flex h-9 items-center gap-1.5 rounded-[9px] px-4 text-xs"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
                  一键保存并绑定全部账号
                </button>
              </div>
            </div>
          </form>

          {/* 右侧：1:1 实时联动飞书交互卡片预览 */}
          <aside className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted">手机飞书卡片实时预览</span>
              <span className="text-[11px] text-muted">首行即重点 · 双列留白</span>
            </div>

            {/* 预览 1：新消息进线 */}
            <div
              className={`overflow-hidden rounded-xl border border-line bg-surface shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition-all duration-200 ${
                enabled && notifyChat ? 'opacity-100' : 'opacity-40 grayscale'
              }`}
            >
              <div className="bg-blue-600 px-4 py-2.5 text-[12.5px] font-semibold text-white">
                💬 极客阿哲：请问支持 Mac 直接跑吗？
              </div>
              <div className="px-4 py-3 text-[12px]">
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <div>
                    <div className="text-[11px] font-semibold text-ink">店铺</div>
                    <div className="text-slate-600">闲鱼1号店</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ink">买家</div>
                    <div className="text-slate-600">极客阿哲</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ink">时间</div>
                    <div className="tabular-nums text-slate-600">14:22:08</div>
                  </div>
                </div>
              </div>
              <div className="border-t border-line bg-canvas/50 px-4 py-2 text-[11px] text-muted">
                小皇鱼助手 · 实时托管极简提醒
              </div>
            </div>

            {/* 预览 2：退款/人工介入预警 */}
            <div
              className={`overflow-hidden rounded-xl border border-line bg-surface shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition-all duration-200 ${
                enabled && notifyRefund ? 'opacity-100' : 'opacity-40 grayscale'
              }`}
            >
              <div className="bg-red-600 px-4 py-2.5 text-[12.5px] font-semibold text-white">
                🚨 需要人工处理 · 买家发起退款申请
              </div>
              <div className="px-4 py-3 text-[12px]">
                <p className="mb-2.5 leading-relaxed text-slate-600">
                  买家备注「拍错了想换另一个版本」，请尽快进入软件处理。
                </p>
                <div className="border-t border-line pt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
                  <div>
                    <div className="text-[11px] font-semibold text-ink">店铺</div>
                    <div className="text-slate-600">闲鱼2号店</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ink">时间</div>
                    <div className="tabular-nums text-slate-600">14:35:19</div>
                  </div>
                </div>
              </div>
              <div className="border-t border-line bg-canvas/50 px-4 py-2 text-[11px] text-muted">
                小皇鱼助手 · 实时托管极简提醒
              </div>
            </div>

            {/* 预览 3：自动发货完成 */}
            <div
              className={`overflow-hidden rounded-xl border border-line bg-surface shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition-all duration-200 ${
                enabled && notifyDelivery ? 'opacity-100' : 'opacity-40 grayscale'
              }`}
            >
              <div className="bg-emerald-600 px-4 py-2.5 text-[12.5px] font-semibold text-white">
                ✅ 付款发货成功 · 网盘资源已自动发给买家
              </div>
              <div className="px-4 py-3 text-[12px]">
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <div>
                    <div className="text-[11px] font-semibold text-ink">店铺</div>
                    <div className="text-slate-600">闲鱼1号店</div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ink">时间</div>
                    <div className="tabular-nums text-slate-600">14:40:02</div>
                  </div>
                </div>
              </div>
              <div className="border-t border-line bg-canvas/50 px-4 py-2 text-[11px] text-muted">
                小皇鱼助手 · 实时托管极简提醒
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export default FeishuAlertPage;
