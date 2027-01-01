import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bot,
  Check,
  Compass,
  Layers,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

export type ProFeatureKey =
  | 'pro-ai-sales'
  | 'pro-multi-shop'
  | 'pro-market-radar'
  | 'pro-publish'
  | 'pro-analytics';

interface ProFeatureDrawerProps {
  feature: ProFeatureKey | null;
  onClose: () => void;
}

interface ProSpec {
  badge: string;
  title: string;
  subtitle: string;
  whatItMeans: string;
  bullets: { label: string; detail: string }[];
  icon: typeof Bot;
}

const PRO_SPECS: Record<ProFeatureKey, ProSpec> = {
  'pro-ai-sales': {
    badge: '7×24h 无人值守成交',
    title: 'AI 销冠智能客服',
    subtitle: '不止机械关键词回复，像金牌老手一样读懂上下文、议价促单、丝滑成交',
    whatItMeans:
      '开源版的「关键词回复」适合固定问答；Pro 版「AI 销冠客服」能结合商品详情与买家上下文理解真实意图，遇到砍价、犹豫、追问效果时主动安抚并引导拍单，半夜也能自动把询盘聊成订单。',
    bullets: [
      { label: '上下文意图理解', detail: '自动结合当前咨询的商品卖点与历史对话回复，告别答非所问的机器人感' },
      { label: '智能议价与异议化解', detail: '遇到「能便宜吗 / 怕不会用 / 发什么」自动套用高转化销冠话术促单' },
      { label: '多模型自由接入', detail: '支持接入主流大模型与自定义知识库，回复风格可调成亲和、干练或高客单顾问' },
      { label: '真人接管无缝静默', detail: '你一旦手动插话回复，AI 自动闭嘴静默指定时长，绝不和真人抢话打架' },
    ],
    icon: Bot,
  },
  'pro-multi-shop': {
    badge: '内置独立指纹浏览器 · 1～50 店物理隔离',
    title: '多店异地防关联托管（内置独立指纹浏览器）',
    subtitle: '免装外部指纹浏览器！单店独享城市静态 IP + 掉线毫秒级熔断，一台电脑稳控 10～50 个闲鱼店铺',
    whatItMeans:
      '一个人同时挂多个闲鱼号，最怕全部挤在同一根宽带 IP 上触发风控限流、甚至一个号违规连坐整批号。Pro 版直接内置一店一 IP 独立指纹浏览器与掉线防泄漏熔断，让每家店都像在不同城市的独立设备上安全运行。',
    bullets: [
      { label: '内置一店一 IP 独立指纹浏览器', detail: '开箱自带隔离浏览器内核，无需额外购买或配置外部指纹浏览器' },
      { label: '单号独享城市静态 IP', detail: '扫码登录、日常聊天心跳、商品上传与自动发货 100% 锁定同一城市出口' },
      { label: '毫秒级防泄漏熔断', detail: '代理节点异常掉线时立即熔断暂停，绝不偷偷回退本机 IP 导致串号关联' },
      { label: '同 IP 错峰护盘 + 手机随时看店', detail: '多店自动错峰擦亮与排班发品，配合手机看店随时掌控各店在线与询单状态' },
    ],
    icon: ShieldCheck,
  },
  'pro-market-radar': {
    badge: '免二次扫码直进 · 批量投流与风控诊断',
    title: '超强擦亮多店投流管控 & AI 投流军师',
    subtitle: '内置独立指纹窗口自动注入在线 Cookie，免二次扫码直进闲鱼 PC 投流后台，实时汇总曝光花费与余额预警',
    whatItMeans:
      '多店同时投超强擦亮时，最烦反复找客户扫码、环境串号和每天手动核对各店曝光花费。Pro/Max 版一键免扫码直进投放后台，静默回流曝光、点击率、咨询成本与余额，四象限一眼标出空烧品与赢家品。',
    bullets: [
      { label: '免二次扫码直进投流后台', detail: '直接复用在线闲鱼号登录态注入隔离指纹窗口，告别隔天掉线反复扫码' },
      { label: '曝光 / 花费 / 余额实时预警', detail: '集中监控各店推广花费、点击率与账户余额，余额不足自动高亮提醒' },
      { label: '跨店批量投流与四象限诊断（Max）', detail: '一眼识别高点击赢家链与空烧 0 咨询废计划，支持晚高峰叠投与预算回调' },
      { label: 'AI 投流知识库顾问（Max 预告）', detail: '基于一线实盘赛马策略库自动输出加减出价处方，告别盲目烧钱' },
    ],
    icon: Compass,
  },
  'pro-publish': {
    badge: '单链接克隆 · 14 类云端敏词库 · 多店定时上品',
    title: '对标单链接克隆 & 10 店批量自动上品',
    subtitle: '免费版支持手动单品上货；Pro 解锁对标链接一键克隆入库 + 14 类云端实时高危敏词拦截 + 多店防重定时铺品',
    whatItMeans:
      '开源免费版支持单店手动单品上货；当你开始规模化测品或多店铺货时，Pro 版支持粘贴对标链接一键克隆图文进素材库、自动微调主图防平台原图判重、一屏绑定自动发货话术，并按安全间隔定时推送到 1～10 家店铺。',
    bullets: [
      { label: '对标链接一键克隆与素材库', detail: '快速提取图文沉淀为可复用模板，自动做跨店轻量防查重处理' },
      { label: '14 大类云端实时高危敏词护栏', detail: '云端动态同步最新境外 AI 词、版权高危词与隐形限流词，发前红黄绿灯排雷' },
      { label: '一屏绑定发货 + 定时错峰自动上品', detail: '上品同时一键绑好自动发货库存，按店铺错峰队列安全自动发布' },
      { label: '官方合规类目精准锁定', detail: '防止系统预测歪到「闲置/其他」导致超强擦亮拒审，大幅提升过审率' },
    ],
    icon: Layers,
  },
  'pro-analytics': {
    badge: '全店商品 · 订单复盘',
    title: '多店经营数据与订单大盘',
    subtitle: '跨店聚合实时订单流水与曝光转化漏斗，一眼揪出赚钱爆款与无效陪跑链',
    whatItMeans:
      '挂了几个号每天忙得团团转，却不知道到底哪个品在赚钱、哪个店转化最高、哪些链接白占坑位。Pro 版把所有店铺的订单营收、咨询转化与单品曝光汇总在一张大盘里，用真实数据指导你保爆款、清废链。',
    bullets: [
      { label: '全店订单与流水汇总', detail: '跨多店铺实时聚合已付款、自动发货、退款与净成交额，经营账目清清楚楚' },
      { label: '曝光 → 成交转化漏斗', detail: '追踪每个链接从曝光、想要、进线咨询到下单成交的全链路转化率，精准找爆款' },
      { label: '自动识别陪跑废链', detail: '智能标出 15 天无流量/低转化链接，提醒保留高权重爆款、分批清理无效商品' },
      { label: '一键导出复盘报表', detail: '自动生成日/周/月多店经营复盘简报，支持团队协作与代运营向客户直观交付成果' },
    ],
    icon: BarChart3,
  },
};

/** 为每个 Pro 模块渲染高定微缩可视化预览，让用户一眼感知专业价值。 */
const ProVisualPreview: React.FC<{ feature: ProFeatureKey }> = ({ feature }) => {
  if (feature === 'pro-ai-sales') {
    return (
      <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-ink">AI 销冠实时聊单预览</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            响应 1.2s · 意向度 92%
          </span>
        </div>
        <div className="space-y-2 text-[11.5px]">
          <div className="w-[82%] rounded-xl rounded-bl-sm border border-line bg-surface px-3 py-2 text-slate-600">
            你好，电脑小白能自己装起来吗？还能不能便宜点？
          </div>
          <div className="ml-auto w-[88%] rounded-xl rounded-br-sm bg-brand px-3 py-2 text-on-accent">
            完全可以老板！绿色版解压双击就能用，附带 3 分钟实操教程。当前已是活动底价，现在拍下 3 秒自动秒发全套资料，有问题随时全额退～
          </div>
        </div>
      </div>
    );
  }

  if (feature === 'pro-multi-shop') {
    const lanes = [
      { shop: '上海徐汇店', ip: '180.163.xx.185', city: '上海电信独享', ok: true },
      { shop: '广州天河店', ip: '113.108.xx.92', city: '广州独享静态', ok: true },
      { shop: '杭州滨江店', ip: '122.224.xx.41', city: '杭州独享静态', ok: true },
    ];
    return (
      <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-ink">多店独立 IP 物理隔离通道</span>
          <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            防泄漏熔断 · 已守护
          </span>
        </div>
        <div className="space-y-1.5">
          {lanes.map((lane) => (
            <div
              key={lane.shop}
              className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2 text-[11.5px]"
            >
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="font-semibold text-ink">{lane.shop}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted tabular-nums">
                <span>{lane.city}</span>
                <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink">{lane.ip}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (feature === 'pro-market-radar') {
    const campaigns = [
      { shop: '浦东主力店 · 飞书效率模板', cost: '¥18.6', cpa: '¥0.78/咨询', tag: '赢家放量', ok: true },
      { shop: '广州天河店 · 运营实操SOP', cost: '¥12.4', cpa: '¥0.95/咨询', tag: '健康在投', ok: true },
      { shop: '徐汇二店 · 旧版陪跑链接', cost: '¥9.2', cpa: '0 咨询预警', tag: '建议止损', ok: false },
    ];
    return (
      <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-ink">超强擦亮跨店投流看盘 & 四象限诊断</span>
          <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            免二次扫码直进
          </span>
        </div>
        <div className="space-y-1.5">
          {campaigns.map((c) => (
            <div key={c.shop} className="flex items-center justify-between rounded-lg border border-line bg-surface px-3 py-2 text-[11.5px]">
              <div className="min-w-0 pr-2">
                <div className="truncate font-semibold text-ink">{c.shop}</div>
                <div className="mt-0.5 text-[10.5px] text-muted tabular-nums">今日花费 {c.cost} · {c.cpa}</div>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  c.ok ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/15 text-amber-800'
                }`}
              >
                {c.tag}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (feature === 'pro-publish') {
    return (
      <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-ink">AI 批量裂变发品流水线</span>
          <span className="text-[10.5px] font-semibold text-ink tabular-nums">12 / 15 条已上架</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface border border-line">
          <div className="h-full w-4/5 rounded-full bg-brand" />
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-[10.5px]">
          <div className="rounded-lg border border-line bg-surface py-1.5">
            <div className="font-semibold text-ink">类目锁定</div>
            <div className="text-emerald-600">100% 合规</div>
          </div>
          <div className="rounded-lg border border-line bg-surface py-1.5">
            <div className="font-semibold text-ink">跨店防重</div>
            <div className="text-muted">主图+文案微调</div>
          </div>
          <div className="rounded-lg border border-line bg-surface py-1.5">
            <div className="font-semibold text-ink">自动绑发货</div>
            <div className="text-muted">上架即生效</div>
          </div>
        </div>
      </div>
    );
  }

  // pro-analytics
  return (
    <div className="rounded-xl border border-line bg-canvas p-3.5 space-y-2.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-ink">多店近 7 日转化与营收概览</span>
        <span className="text-[10.5px] font-semibold text-emerald-700 tabular-nums">环比 +38.4%</span>
      </div>
      <div className="grid grid-cols-3 gap-2 tabular-nums">
        <div className="rounded-lg border border-line bg-surface p-2">
          <div className="text-[10px] text-muted">总曝光</div>
          <div className="mt-0.5 text-[14px] font-semibold text-ink">48,920</div>
        </div>
        <div className="rounded-lg border border-line bg-surface p-2">
          <div className="text-[10px] text-muted">进线咨询</div>
          <div className="mt-0.5 text-[14px] font-semibold text-ink">612</div>
        </div>
        <div className="rounded-lg border border-line bg-surface p-2">
          <div className="text-[10px] text-muted">自动成单</div>
          <div className="mt-0.5 text-[14px] font-semibold text-emerald-600">189 单</div>
        </div>
      </div>
      <div className="flex items-end gap-1.5 h-10 px-1 pt-1">
        {[38, 52, 46, 68, 74, 88, 100].map((h, i) => (
          <div key={i} className="flex-1 rounded-t bg-brand/85" style={{ height: `${h}%` }} />
        ))}
      </div>
    </div>
  );
};

const ProFeatureDrawer: React.FC<ProFeatureDrawerProps> = ({ feature, onClose }) => {
  const [showContactQR, setShowContactQR] = useState(false);

  useEffect(() => {
    setShowContactQR(false);
  }, [feature]);

  useEffect(() => {
    if (!feature) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [feature, onClose]);

  if (!feature) return null;

  const spec = PRO_SPECS[feature];
  const HeaderIcon = spec.icon;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${spec.title} Pro 扩展`}
    >
      <div
        className="flex h-full w-full max-w-[460px] flex-col border-l border-line bg-surface shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-6">
          <div className="flex items-center gap-2">
            {showContactQR ? (
              <button
                type="button"
                onClick={() => setShowContactQR(false)}
                className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-ink transition hover:text-muted"
              >
                <ArrowLeft className="h-4 w-4" />
                返回查看功能详情
              </button>
            ) : (
              <>
                <HeaderIcon className="h-4 w-4 text-ink" />
                <span className="text-[15px] font-semibold tracking-tight text-ink">{spec.title}</span>
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                  PRO
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            aria-label="关闭抽屉"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition hover:bg-surface-subtle hover:text-ink active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体内容 */}
        {showContactQR ? (
          <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-8 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11.5px] font-semibold text-amber-700">
              <Sparkles className="h-3.5 w-3.5" />
              小皇鱼 Pro 完整版 · 1v1 交付
            </span>
            <h3 className="mt-3 text-[19px] font-semibold tracking-tight text-ink">
              微信扫码添加，获取 Pro 完整版
            </h3>
            <p className="mt-1.5 text-[12.5px] text-muted">
              添加时请备注 <strong className="rounded bg-canvas px-1.5 py-0.5 text-ink">小皇鱼Pro</strong>，优先通过并发送安装包
            </p>

            <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-white p-3 shadow-md">
              <img
                src="/static/pro-wechat-qr.png"
                alt="微信扫码添加获取小皇鱼 Pro 完整版"
                className="h-64 w-52 object-contain"
              />
            </div>

            <div className="mt-6 w-full max-w-[340px] space-y-2 rounded-xl border border-line bg-canvas p-4 text-left text-[12px] text-muted">
              <div className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>可先领 <strong className="text-ink">3 天 10 店 Pro 免费体验卡</strong>，早鸟仅 ¥39/月 · ¥299/年</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>100% 无损继承当前免费版已登闲鱼号与规则；到期不续费自动回退 1 店免费，绝不锁数据</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>内置一店一 IP 独立指纹浏览器 + 14 类云端敏词库 + 批量铺品</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                <Sparkles className="h-3 w-3" />
                {spec.badge}
              </span>
              <h3 className="mt-2.5 text-[18px] font-semibold leading-snug tracking-tight text-ink">
                {spec.subtitle}
              </h3>
            </div>

            {/* 专属可视化效果预览卡 */}
            <ProVisualPreview feature={feature} />

            {/* 白话解读：这个功能到底代表什么 */}
            <div className="rounded-xl border border-line bg-surface-subtle/60 p-4">
              <div className="text-[12px] font-semibold text-ink">这个功能能帮你解决什么？</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{spec.whatItMeans}</p>
            </div>

            {/* 4 条硬核收益 */}
            <div className="space-y-3">
              <div className="text-[12px] font-semibold text-muted">Pro 完整版核心能力</div>
              {spec.bullets.map((item) => (
                <div key={item.label} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand text-on-accent">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                  <div className="text-[12.5px] leading-relaxed">
                    <span className="font-semibold text-ink">{item.label}：</span>
                    <span className="text-muted">{item.detail}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* 开源版 vs Pro 完整版边界说明 */}
            <div className="rounded-xl border border-line bg-canvas p-4 text-[12px] leading-relaxed text-muted">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-ink">支持免费领 3 天 Pro 体验 · 到期无损回退 1 店免费</span>
                <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700">早鸟 ¥39/月</span>
              </div>
              <p className="mt-1.5">
                升级 Pro（10 店 · 早鸟 ¥39/月 · ¥299/年）或 Max（50 店全域投流大盘 + 双 AI 旗舰 · 早鸟 ¥79/月）可 <strong className="text-ink">100% 无损继承现有全部账号与规则</strong>；即使体验到期不续费，也会自动回退 1 店永久免费档，绝不锁死本地数据。
              </p>
            </div>
          </div>
        )}

        {/* 底部转化栏 */}
        <div className="shrink-0 space-y-2 border-t border-line bg-canvas/70 px-6 py-4">
          {showContactQR ? (
            <button
              type="button"
              onClick={onClose}
              className="ios-btn-secondary h-10 w-full rounded-[10px] text-[13px]"
            >
              我已扫码，关闭窗口
            </button>
          ) : (
            <>
              <div className="flex items-center justify-between text-[11.5px] text-muted">
                <span>免费领 3 天 10 店体验 · 原有数据 100% 无损继承</span>
                <span className="font-semibold text-ink">早鸟 ¥39/月起</span>
              </div>
              <button
                type="button"
                onClick={() => setShowContactQR(true)}
                className="ios-btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] text-[13px]"
              >
                <MessageCircle className="h-4 w-4" />
                扫码领 3 天 Pro 免费体验 / 获取完整版
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProFeatureDrawer;
