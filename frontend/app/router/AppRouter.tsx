import React, { useEffect, useState } from 'react';
import { readSidebarCollapsed, writeSidebarCollapsed } from '../../shared/browser/sidebarState';
import { SessionGate } from '../features/session/pages/SessionGate';
import { useSession } from '../providers/SessionProvider';
import AuthenticatedShell, { type DeliveryRuleTarget } from '../shell/AuthenticatedShell';
import { chatDeepLinkFromLocation, pathByRoute, routeFromLocation, type AppRoute, type ChatDeepLink } from './routes';

export const AppRouter: React.FC = () => {
  const { isLoggedIn, isAdmin, signOut } = useSession();
  const [activeRoute, setActiveRoute] = useState<AppRoute>(routeFromLocation);
  const [chatDeepLink, setChatDeepLink] = useState<ChatDeepLink | undefined>(chatDeepLinkFromLocation);
  const [deliveryRuleTarget, setDeliveryRuleTarget] = useState<DeliveryRuleTarget | undefined>();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);

  useEffect(() => {
    const handlePopState = (): void => {
      setActiveRoute(routeFromLocation());
      setChatDeepLink(chatDeepLinkFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (route: AppRoute): void => {
    const nextPath = pathByRoute[route] ?? pathByRoute.chat;
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (nextPath !== currentPath) window.history.pushState({}, '', nextPath);
    setActiveRoute(route);
    setChatDeepLink(undefined);
  };

  const handleShellNavigation = (tab: string): void => {
    const route = Object.prototype.hasOwnProperty.call(pathByRoute, tab) ? (tab as AppRoute) : 'chat';
    navigate(route);
  };

  const handleLogout = async (): Promise<void> => {
    try {
      await signOut();
    } catch (error) {
      console.error('退出登录失败', error);
    }
  };

  const handleToggleSidebar = (): void => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      writeSidebarCollapsed(next);
      return next;
    });
  };

  const handleConfigureDelivery = (target: DeliveryRuleTarget): void => {
    setDeliveryRuleTarget(target);
    navigate('rules');
  };

  const handleDeliveryTargetHandled = (): void => setDeliveryRuleTarget(undefined);

  if (!isLoggedIn) return <SessionGate />;

  return (
    <AuthenticatedShell
      activeTab={activeRoute}
      isAdmin={isAdmin}
      collapsed={sidebarCollapsed}
      deliveryRuleTarget={deliveryRuleTarget}
      chatDeepLink={chatDeepLink}
      onToggleCollapsed={handleToggleSidebar}
      onNavigate={handleShellNavigation}
      onLogout={handleLogout}
      onConfigureDelivery={handleConfigureDelivery}
      onDeliveryTargetHandled={handleDeliveryTargetHandled}
    />
  );
};
