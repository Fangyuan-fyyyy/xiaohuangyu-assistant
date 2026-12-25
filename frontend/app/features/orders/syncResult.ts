import type { OrderRefreshResponse } from './models';

/** 判断报错是否为普通个人号未开通闲鱼鱼小铺/卖家工作台导致的 merchant.sold.get 无权限。 */
export const isNonMerchantOrderSyncError = (raw?: string): boolean => {
  if (!raw) return false;
  return raw.includes('PERMISSION_EXCEPTION') || raw.includes('无权限访问');
};

export const friendlyNonMerchantSyncTip = (accountLabel?: string): string =>
  `${accountLabel ? `${accountLabel}：` : ''}该闲鱼号未开通「鱼小铺 / 卖家工作台」，闲鱼官方暂不支持批量拉取历史旧订单。\n\n✅ 完全不影响正常使用：在线聊天、自动回复与付款自动秒发货均走实时消息通道（无需鱼小铺）。只要保持软件运行，后续新产生的订单都会自动实时显示在列表中并正常发货！`;

/** 将 result 转成同步完成提示；失败以结构化标记和计数为准，成功保留原消息并追加恢复修正统计。 */
export const formatOrderSyncResult = (result: OrderRefreshResponse): string => {
  // restored、reassigned 是互不重复的恢复和错绑修正数；兼容历史调用方缺少统计的结果。
  const restored = result.summary?.restored ?? 0, reassigned = result.summary?.reassigned ?? 0;
  // recovery 是实际发生恢复或修正时才附加的说明，零统计不改变原成功文案。
  const recovery = restored > 0 || reassigned > 0 ? `恢复 ${restored} 单，修正 ${reassigned} 单` : '';
  // failed 是结构化失败数量，独立于旧后端可能不准确的 partial_failure 和 message。
  const failed = result.summary?.failed ?? 0;
  if (!result.partial_failure && failed === 0) return [result.message, recovery].filter(Boolean).join('\n');

  const failedItems = result.results.filter(item => !item.success);
  if (
    failedItems.length > 0 &&
    failedItems.every(item => isNonMerchantOrderSyncError(item.error) || isNonMerchantOrderSyncError(item.message))
  ) {
    const ids = failedItems.map(item => item.cookie_id).filter(Boolean).join('、');
    return friendlyNonMerchantSyncTip(ids ? `账号 ${ids}` : undefined);
  }

  // lines 首行固定显示未完成，不使用旧后端可能误报成功的顶层文案。
  const lines = [failed > 0 ? `订单同步未完成（失败 ${failed} 项）` : '订单同步未完成'];
  if (recovery) lines.push(recovery);
  // item 是当前失败账号或订单；成功结果不混入失败诊断。
  for (const /* item 是当前需要判断成功或展示失败原因的账号或订单结果。 */ item of result.results) {
    if (item.success) continue;
    // identity 按明细可用字段标识账号和订单，账号级失败不虚构订单号。
    const identity = [item.cookie_id ? `账号 ${item.cookie_id}` : '', item.order_id ? `订单 ${item.order_id}` : ''].filter(Boolean).join('，');
    if (isNonMerchantOrderSyncError(item.error) || isNonMerchantOrderSyncError(item.message)) {
      lines.push(`${identity ? `${identity}：` : ''}未开通闲鱼鱼小铺，不支持拉取历史旧单（不影响后续新订单实时接收与自动发货）`);
      continue;
    }
    // detail 同时保留技术错误与操作说明；完全相同的文案只展示一次，并明确标出失败原因。
    const detail = [item.error ? `失败原因：${item.error}` : '', item.message !== item.error ? item.message : ''].filter(Boolean).join('；');
    lines.push(`${identity ? `${identity}：` : ''}${detail || '未提供失败原因'}`);
  }
  return lines.join('\n');
};
