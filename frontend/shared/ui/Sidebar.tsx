import React, { useState } from 'react';
import ThemeToggle from './ThemeToggle';
import type { ThemePreference } from '../browser/themePreference';
import { useUpdateCheck } from '../browser/useUpdateCheck';
import type { ProFeatureKey } from './ProFeatureDrawer';
import { UpdateDialog } from './UpdateDialog';
import {
  BarChart3,
  BellRing,
  BookOpen,
  Bot,
  Bug,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Flame,
  Layers,
  LogOut,
  MessageSquare,
  PackagePlus,
  ShieldCheck,
  ShoppingBag,
  Users,
  Zap,
} from 'lucide-react';
import { QuickStartDrawer } from './QuickStartDrawer';
import { openFeedbackDialog } from './FeedbackDialog';

export interface SidebarBuildInfo {
  version: string;
  commit: string;
}

interface SidebarProps {
  activeTab: string;
  isAdmin?: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onNavigate: (tab: string) => void;
  onOpenPro?: (feature: ProFeatureKey) => void;
  onLogout: () => void;
  buildInfo: SidebarBuildInfo;
  hasUnreadChatMessage?: boolean;
  themePreference?: ThemePreference;
  onCycleTheme?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  collapsed,
  onToggleCollapsed,
  onNavigate,
  onOpenPro,
  onLogout,
  buildInfo,
  hasUnreadChatMessage = false,
  themePreference,
  onCycleTheme,
}) => {
  // 开源核心 7 大刚需（与 Pro 免费档 100% 对齐：单店单品上货 + 订单 + 聊天 + 回复发货 + 卡密 + 飞书）
  const coreItems = [
    { id: 'accounts', icon: Users, label: '账号管理' },
    { id: 'chat', icon: MessageSquare, label: '在线聊天' },
    { id: 'orders', icon: ShoppingBag, label: '订单管理' },
    { id: 'items', icon: PackagePlus, label: '单品上货' },
    { id: 'rules', icon: Zap, label: '回复与发货' },
    { id: 'cards', icon: CreditCard, label: '发货库存' },
    { id: 'feishu', icon: BellRing, label: '飞书提醒' },
  ];

  // Pro 效率扩展 5 大商业钩子（开源版物理不含 Pro 源码，点击滑出高定可视化说明抽屉）
  const proItems: { id: ProFeatureKey; icon: typeof Bot; label: string }[] = [
    { id: 'pro-analytics', icon: BarChart3, label: '全域数据大盘' },
    { id: 'pro-publish', icon: Layers, label: '模板批量套版' },
    { id: 'pro-market-radar', icon: Flame, label: '超强擦亮投流' },
    { id: 'pro-multi-shop', icon: ShieldCheck, label: '多店防关联' },
    { id: 'pro-ai-sales', icon: Bot, label: 'AI 销冠与看店' },
  ];

  const displayVersion = /^\d+\.\d+(\.\d+)?$/.test(buildInfo.version)
    ? `v${buildInfo.version}`
    : 'v1.0.0';
  const [updateOpen, setUpdateOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const updateState = useUpdateCheck(displayVersion);

  return (
    <>
    <aside
      className={`fixed inset-y-0 left-0 z-20 flex flex-col border-r border-line bg-surface-subtle transition-[width] duration-200 ${
        collapsed ? 'w-[68px]' : 'w-[228px]'
      }`}
    >
      <div
        className={`flex h-16 items-center border-b border-line ${
          collapsed ? 'justify-center px-2' : 'gap-2.5 px-4'
        }`}
      >
        <img
          src="/static/logo-mark.svg"
          alt="小皇鱼助手"
          className="h-[38px] w-[38px] shrink-0 rounded-[10px] shadow-sm"
        />
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[14.5px] font-semibold tracking-tight text-ink">
              小皇鱼助手
            </div>
            <button
              type="button"
              onClick={() => setUpdateOpen(true)}
              title="点击检查更新与查看无痛升级说明"
              className="mt-0.5 inline-flex items-center gap-1.5 rounded text-[11px] font-medium text-muted transition hover:text-ink"
            >
              <span className="tabular-nums">开源版 · {displayVersion}</span>
              {updateState.hasUpdate && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  新版
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      <nav
        className={`flex-1 overflow-y-auto py-3 ${collapsed ? 'space-y-1.5 px-2' : 'space-y-0.5 px-2.5'}`}
        aria-label="主导航"
      >
        {!collapsed && (
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-muted">
            开源核心
          </div>
        )}

        {coreItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? item.label : undefined}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
              className={`group relative flex w-full items-center rounded-[9px] transition-all duration-150 ease-out active:scale-[0.98] ${
                collapsed ? 'h-11 justify-center' : 'h-9 gap-2.5 px-2.5'
              } ${
                active
                  ? 'bg-surface text-ink font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-line'
                  : 'text-slate-600 hover:bg-neutral-200/60 hover:text-ink'
              }`}
            >
              {active && !collapsed && (
                <span
                  className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-ink transition-all"
                  aria-hidden="true"
                />
              )}
              <span className="relative flex shrink-0 items-center justify-center">
                <Icon
                  className={`${collapsed ? 'h-[21px] w-[21px]' : 'h-[17px] w-[17px]'} ${
                    active ? 'text-ink' : 'text-slate-500 group-hover:text-ink'
                  }`}
                  strokeWidth={active ? 2 : 1.8}
                />
                {item.id === 'chat' && hasUnreadChatMessage && (
                  <span
                    className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-surface-subtle bg-red-500"
                    role="status"
                    aria-label="在线聊天有未读消息"
                  />
                )}
              </span>
              {!collapsed && <span className="truncate text-[13px]">{item.label}</span>}
            </button>
          );
        })}

        <div className="mx-2 my-3 h-px bg-line" />
        {!collapsed && (
          <div className="px-2.5 pb-1.5 text-[11px] font-medium text-muted">
            Pro 效率扩展
          </div>
        )}

        {proItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? `${item.label} (Pro)` : undefined}
              aria-label={item.label}
              onClick={() => onOpenPro?.(item.id)}
              className={`group relative flex w-full items-center rounded-[9px] text-slate-600 transition-all duration-150 hover:bg-neutral-200/60 hover:text-ink ${
                collapsed ? 'h-11 justify-center' : 'h-9 gap-2.5 px-2.5'
              }`}
            >
              <span className="relative flex shrink-0 items-center justify-center">
                <Icon
                  className={`${collapsed ? 'h-[21px] w-[21px]' : 'h-[17px] w-[17px]'} text-slate-500 group-hover:text-ink`}
                  strokeWidth={1.8}
                />
                {collapsed && (
                  <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />
                )}
              </span>
              {!collapsed && (
                <>
                  <span className="truncate text-[13px]">{item.label}</span>
                  <span className="ml-auto rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600">
                    PRO
                  </span>
                </>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-line p-2">
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          title={collapsed ? '3 分钟上手教程' : undefined}
          aria-label="3 分钟上手教程"
          className={`flex w-full items-center rounded-[9px] text-ink transition-colors hover:bg-neutral-200/60 active:scale-[0.98] ${
            collapsed ? 'h-10 justify-center' : 'h-9 gap-2.5 px-2.5'
          }`}
        >
          <BookOpen className={collapsed ? 'h-[19px] w-[19px]' : 'h-[17px] w-[17px]'} />
          {!collapsed && <span className="text-[12.5px] font-semibold">新手使用教程</span>}
        </button>
        <button
          type="button"
          onClick={() => openFeedbackDialog({ source: '侧边栏常驻反馈入口' })}
          title={collapsed ? '反馈 Bug / 联系作者' : undefined}
          aria-label="反馈 Bug / 联系作者"
          className={`flex w-full items-center rounded-[9px] text-amber-700 transition-colors hover:bg-amber-50 active:scale-[0.98] ${
            collapsed ? 'h-10 justify-center' : 'h-9 gap-2.5 px-2.5'
          }`}
        >
          <Bug className={collapsed ? 'h-[19px] w-[19px]' : 'h-[17px] w-[17px]'} />
          {!collapsed && <span className="text-[12.5px] font-semibold">反馈 Bug / 联系作者</span>}
        </button>
        {themePreference && onCycleTheme && (
          <ThemeToggle
            preference={themePreference}
            onCycle={onCycleTheme}
            compact={collapsed}
            className={`flex w-full items-center rounded-[9px] text-slate-500 transition-colors hover:bg-neutral-200/60 hover:text-ink ${
              collapsed ? 'h-10 justify-center' : 'h-9 gap-2.5 px-2.5 text-[12.5px]'
            }`}
          />
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          title={collapsed ? '展开侧边栏' : '收起为图标轨'}
          aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}
          className={`flex w-full items-center rounded-[9px] text-slate-500 transition-colors hover:bg-neutral-200/60 hover:text-ink ${
            collapsed ? 'h-10 justify-center' : 'h-9 gap-2.5 px-2.5'
          }`}
        >
          {collapsed ? <ChevronRight className="h-[19px] w-[19px]" /> : <ChevronLeft className="h-[17px] w-[17px]" />}
          {!collapsed && <span className="text-[12.5px] font-medium">收起为图标轨</span>}
        </button>
        <button
          type="button"
          onClick={onLogout}
          title={collapsed ? '退出登录' : undefined}
          aria-label="退出登录"
          className={`flex w-full items-center rounded-[9px] text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 ${
            collapsed ? 'h-10 justify-center' : 'h-9 gap-2.5 px-2.5'
          }`}
        >
          <LogOut className={collapsed ? 'h-[19px] w-[19px]' : 'h-[17px] w-[17px]'} />
          {!collapsed && <span className="text-[12.5px] font-medium">退出登录</span>}
        </button>
      </div>
    </aside>
    <UpdateDialog
      open={updateOpen}
      currentVersion={displayVersion}
      updateState={updateState}
      onClose={() => setUpdateOpen(false)}
    />
    <QuickStartDrawer
      open={guideOpen}
      onClose={() => setGuideOpen(false)}
      onNavigate={onNavigate}
    />
    </>
  );
};

export default Sidebar;
