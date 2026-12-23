/** AppRoute 表示小皇鱼助手开源免费版的核心业务页面（含单店单品上货与订单管理，不含 Pro 批量套版）。 */
export type AppRoute = 'chat' | 'orders' | 'items' | 'rules' | 'cards' | 'accounts' | 'feishu';

/** routeByPath 保存浏览器地址到业务路由标识的唯一映射。 */
export const routeByPath: Readonly<Record<string, AppRoute>> = {
  '/app/chat': 'chat',
  '/app/orders': 'orders',
  '/app/items': 'items',
  '/app/rules': 'rules',
  '/app/cards': 'cards',
  '/app/accounts': 'accounts',
  '/app/feishu': 'feishu',
};

/** pathByRoute 保存业务路由标识的规范 URL。 */
export const pathByRoute: Readonly<Record<AppRoute, string>> = {
  chat: '/app/chat',
  orders: '/app/orders',
  items: '/app/items',
  rules: '/app/rules',
  cards: '/app/cards',
  accounts: '/app/accounts',
  feishu: '/app/feishu',
};

/** routeFromLocation 从当前浏览器地址解析业务路由，默认进入「账号管理」便于新用户第一时间扫码接入。 */
export const routeFromLocation = (): AppRoute => routeByPath[window.location.pathname] ?? 'accounts';

export type { ChatDeepLink } from '../../shared/browser/chatDeepLink';
export { chatDeepLinkFromLocation } from '../../shared/browser/chatDeepLink';
