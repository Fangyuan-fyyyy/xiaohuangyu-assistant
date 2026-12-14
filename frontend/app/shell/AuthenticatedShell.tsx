import React, { lazy, Suspense, useEffect, useState } from 'react';
import Sidebar from '../../shared/ui/Sidebar';
import ProFeatureDrawer, { type ProFeatureKey } from '../../shared/ui/ProFeatureDrawer';
import MobileNav from './MobileNav';
import { useThemePreference } from '../../shared/browser/useThemePreference';
import { requestChatAccount } from '../../shared/browser/chatAccountTarget';
import { useChatTitleNotification } from '../features/chat/titleNotification';
import { getHealth } from '../features/system/api';
import type { BuildInfo } from '../features/system/types';
import type { ChatDeepLink } from '../router/routes';

export interface DeliveryRuleTarget {
  cookieId: string;
  itemId: string;
  requestId: number;
}

export interface AuthenticatedShellProps {
  activeTab: string;
  isAdmin: boolean;
  collapsed: boolean;
  deliveryRuleTarget?: DeliveryRuleTarget;
  chatDeepLink?: ChatDeepLink;
  onToggleCollapsed: () => void;
  onNavigate: (tab: string) => void;
  onLogout: () => void;
  onConfigureDelivery: (target: DeliveryRuleTarget) => void;
  onDeliveryTargetHandled: () => void;
}

// 仅保留开源 4 大核心页面（物理剔除 Pro 源码，彻底防止解包白嫖）
const Chat = lazy(() => import('../features/chat/pages/Chat'));
const Rules = lazy(() => import('../features/rules/pages/Rules'));
const AutomationAuditPanel = lazy(() => import('../features/rules/components/AutomationAuditPanel'));
const CardList = lazy(() => import('../features/cards/pages/CardList'));
const CardCreateDialog = lazy(() => import('../features/cards/components/CardCreateDialog'));
const AccountList = lazy(() => import('../features/accounts/pages/AccountList'));
const AccountEditModal = lazy(() =>
  import('../features/accounts/components/AccountEditModal').then((m) => ({ default: m.AccountEditModal }))
);
const FeishuAlertPage = lazy(() => import('../features/feishu-alert/pages/FeishuAlertPage'));

const PageLoading: React.FC = () => (
  <div className="flex min-h-[24rem] items-center justify-center" role="status" aria-label="正在加载页面">
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-brand/20 border-t-brand" />
  </div>
);

export interface AppContentProps {
  activeTab: string;
  deliveryRuleTarget?: DeliveryRuleTarget;
  chatDeepLink?: ChatDeepLink;
  onDeliveryTargetHandled: () => void;
  onOpenChat: (accountID: string) => void;
}

export const AppContent: React.FC<AppContentProps> = ({
  activeTab,
  deliveryRuleTarget,
  chatDeepLink,
  onDeliveryTargetHandled,
  onOpenChat,
}) => {
  const renderPage = () => {
    switch (activeTab) {
      case 'chat':
        return <Chat initialChatLink={chatDeepLink} />;
      case 'rules':
        return (
          <Rules
            initialDeliveryTarget={deliveryRuleTarget}
            onDeliveryTargetHandled={onDeliveryTargetHandled}
            auditPanel={AutomationAuditPanel}
            cardCreateDialog={CardCreateDialog}
          />
        );
      case 'cards':
        return <CardList />;
      case 'accounts':
        return <AccountList accountEditModal={AccountEditModal} onOpenChat={onOpenChat} />;
      case 'feishu':
        return <FeishuAlertPage />;
      default:
        return <Chat initialChatLink={chatDeepLink} />;
    }
  };

  return <Suspense fallback={<PageLoading />}>{renderPage()}</Suspense>;
};

const AuthenticatedShell: React.FC<AuthenticatedShellProps> = ({
  activeTab,
  isAdmin,
  collapsed,
  deliveryRuleTarget,
  chatDeepLink,
  onToggleCollapsed,
  onNavigate,
  onLogout,
  onDeliveryTargetHandled,
}) => {
  const [buildInfo, setBuildInfo] = useState<BuildInfo>({ version: '1.0.0', commit: 'oss' });
  const [proFeature, setProFeature] = useState<ProFeatureKey | null>(null);
  const { hasUnreadChatMessage } = useChatTitleNotification();

  useEffect(() => {
    const controller = new AbortController();
    getHealth({ signal: controller.signal })
      .then((response) =>
        setBuildInfo({
          version: String(response.version || '1.0.0'),
          commit: String(response.commit || 'oss'),
        })
      )
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const { preference: themePreference, cyclePreference: cycleThemePreference } = useThemePreference();

  const handleOpenChatAccount = (accountID: string): void => {
    requestChatAccount(accountID);
    onNavigate('chat');
  };

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <div className="hidden lg:block">
        <Sidebar
          activeTab={activeTab}
          isAdmin={isAdmin}
          collapsed={collapsed}
          onToggleCollapsed={onToggleCollapsed}
          onNavigate={onNavigate}
          onOpenPro={setProFeature}
          onLogout={onLogout}
          buildInfo={buildInfo}
          hasUnreadChatMessage={hasUnreadChatMessage}
          themePreference={themePreference}
          onCycleTheme={cycleThemePreference}
        />
      </div>

      <main
        className={`h-screen min-w-0 flex-1 overflow-x-hidden overflow-y-auto scroll-smooth transition-[margin] duration-200 ml-0 ${
          collapsed ? 'lg:ml-[68px]' : 'lg:ml-[228px]'
        } ${
          activeTab === 'chat'
            ? 'p-0'
            : 'p-4 pb-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom)+1rem)] md:p-6 lg:p-8 lg:pb-10'
        }`}
      >
        <div className={`${activeTab === 'chat' ? 'h-full w-full' : 'mx-auto max-w-[1440px] lg:pb-10'}`}>
          <AppContent
            activeTab={activeTab}
            deliveryRuleTarget={deliveryRuleTarget}
            chatDeepLink={chatDeepLink}
            onDeliveryTargetHandled={onDeliveryTargetHandled}
            onOpenChat={handleOpenChatAccount}
          />
        </div>
      </main>

      <ProFeatureDrawer feature={proFeature} onClose={() => setProFeature(null)} />

      <MobileNav
        activeTab={activeTab}
        isAdmin={isAdmin}
        onNavigate={onNavigate}
        onLogout={onLogout}
        buildInfo={buildInfo}
        hasUnreadChatMessage={hasUnreadChatMessage}
        themePreference={themePreference}
        onCycleTheme={cycleThemePreference}
      />
    </div>
  );
};

export default AuthenticatedShell;
