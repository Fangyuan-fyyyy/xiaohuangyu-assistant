import { AlertTriangle,ArrowRight,Loader2,QrCode,Zap } from 'lucide-react';
import React,{ Suspense,useEffect,useState } from 'react';
import { createPortal } from 'react-dom';
import { AccountDetail } from '../api';
import {
deleteAccount,
refreshAccountProfile,
updateAccountSettings,
updateAccountStatus,
} from '../api';
import { AccountAISettingsModal } from '../components/AccountAISettingsModal';
import AccountAutomationModal from '../components/AccountAutomationModal';
import { AccountCard } from '../components/AccountCard';
import { AccountDeleteDialog } from '../components/AccountDeleteDialog';
import { AccountQRCodeModal } from '../components/AccountQRCodeModal';
import { useAccountsData } from '../hooks';
import { useAccountQRCodeLogin } from '../qrLogin';
import { useAccountSubmodules,type AccountModalType } from '../submoduleHooks';
import type { AccountEditForm,AccountListProps } from '../types';
import { PageHeader } from '../../../../shared/ui/PageHeader';

// EditModalLoading 是编辑弹窗分片下载期间的遮罩占位，避免点击“编辑”后界面无反馈。
const EditModalLoading: React.FC = () => (
  <div className="modal-overlay-centered" role="status" aria-label="正在加载编辑弹窗">
    <Loader2 className="w-8 h-8 animate-spin text-white" />
  </div>
);

// AccountList 渲染账号列表组件，并把应用壳注入的编辑弹窗和账号→聊天跳转回调转交给账号卡片。
const AccountList: React.FC<AccountListProps> = ({ accountEditModal: AccountEditModal, onOpenChat }) => {
  // accountData 保存账号列表及其加载控制器。
  const { accounts, setAccounts, loading, loadAccounts } = useAccountsData();
  // accountSearch 保存列表过滤关键词。
  const [accountSearch, setAccountSearch] = useState('');
  // refreshingProfileId 保存正在刷新资料的账号 ID。
  const [refreshingProfileId, setRefreshingProfileId] = useState<string>('');
  // deletingAccountId 保存正在删除的账号 ID。
  const [deletingAccountId, setDeletingAccountId] = useState<string>('');
  // deleteDialogAccount 保存待确认删除的账号。
  const [deleteDialogAccount, setDeleteDialogAccount] = useState<AccountDetail | null>(null);
  // deleteError 保存删除失败提示。
  const [deleteError, setDeleteError] = useState('');
  // activeModal 保存当前打开的账号配置弹窗。
  const [activeModal, setActiveModal] = useState<AccountModalType>(null);
  // editingAccount 保存当前编辑账号。
  const [editingAccount, setEditingAccount] = useState<AccountDetail | null>(null);
  // taskAccount 保存当前打开自动化任务弹窗的账号。
  const [taskAccount, setTaskAccount] = useState<AccountDetail | null>(null);
  // paidRulesCheck 静默检查是否已配置启用中的付款后自动发货规则，防止新手扫完码漏配规则导致下单未自动发。
  const [paidRulesCheck, setPaidRulesCheck] = useState<{ loaded: boolean; enabledCount: number }>({
    loaded: false,
    enabledCount: 0,
  });
  const [enablingAutoShip, setEnablingAutoShip] = useState(false);

  useEffect(() => {
    if (accounts.length === 0) return;
    let cancelled = false;
    fetch('/api/v1/automation-rules?trigger_type=order_paid&enabled=true&page=1&page_size=5', {
      credentials: 'include',
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled || !data) return;
        const count =
          typeof data.total === 'number'
            ? data.total
            : Array.isArray(data.data)
              ? data.data.length
              : Array.isArray(data.items)
                ? data.items.length
                : Array.isArray(data)
                  ? data.length
                  : 0;
        setPaidRulesCheck({ loaded: true, enabledCount: count });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accounts.length]);

  // 编辑表单状态。
  // editForm 保存编辑弹窗中的账号草稿。
  const [editForm, setEditForm] = useState<AccountEditForm>({
    remark: '',
    cookie: '',
    auto_confirm: false,
    auto_consign: false,
    auto_bargain: false,
    auto_relist: false,
    consign_proof_mode: 'delivery',
    consign_proof_text: '',
    manual_takeover_minutes: 0,
    manual_takeover_scope: 'ai',
    reply_merge_seconds: 3,
    pause_duration: 0,
    username: '',
    login_password: '',
    show_browser: false,
    showLoginPassword: false,
    clear_password: false,
    proxy_id: '',
  });

  // accountSubmodules 集中管理编辑弹窗的长登录、通知绑定、AI 和密码登录状态。
  const accountSubmodules = useAccountSubmodules({
    editingAccount,
    setEditingAccount,
    setActiveModal,
    editForm,
    setEditForm,
    loadAccounts,
  });
  // submoduleHandlers 保存编辑弹窗子模块的状态和事件处理函数。
  const {
    longLogin,
    notifChannels,
    proxyNodes,
    selectedChannelIds,
    bindingsLoaded,
    bindingsLoading,
    bindingsLoadError,
    aiSettings,
    saving,
    passwordLoginView,
    setAiSettings,
    setBindingsDirty,
    openEditModal,
    closeEditModal,
    openAIModal,
    closeAIModal,
    loadNotificationBindings,
    toggleNotificationChannel,
    handleLongLoginToggle,
    handleSaveAISettings,
    handleSaveEdit,
    handleRestartPause,
    handlePasswordLogin,
    handleCancelPasswordLogin,
  } = accountSubmodules;

  // qrLogin 集中管理二维码弹窗状态、轮询、风控验证和异步资源收束。
  const qrLogin = useAccountQRCodeLogin({ onLoginSuccess: loadAccounts });
  // qrViewState 解构二维码弹窗向页面展示和触发操作所需的最小状态。
  const {
    showQRModal,
    qrCodeUrl,
    qrStatus,
    qrErrorMessage,
    verificationScreenshot,
    faceQrUrl,
    qrReauthTarget,
    qrFlow,
    qrProxyNodes,
    selectedProxyId,
    activeProxyLabel,
    switchQRProxy,
    startQRLogin,
    startCredentialVerification,
    closeQRModal,
  } = qrLogin;

  // handleToggle 切换账号启用状态。
  const handleToggle = async (id: string, currentStatus: boolean) => {
    await updateAccountStatus(id, !currentStatus);
    loadAccounts();
  };

  // openDeleteDialog 打开账号删除确认框。
  const openDeleteDialog = (account: AccountDetail) => {
    if (deletingAccountId) return;
    setDeleteError('');
    setDeleteDialogAccount(account);
  };

  // closeDeleteDialog 关闭账号删除确认框。
  const closeDeleteDialog = () => {
    if (deletingAccountId) return;
    setDeleteError('');
    setDeleteDialogAccount(null);
  };

  // confirmDeleteAccount 执行账号删除并刷新列表状态。
  const confirmDeleteAccount = async () => {
    // account 保存当前确认删除的账号。
    const account = deleteDialogAccount;
    if (!account || deletingAccountId) return;
    setDeletingAccountId(account.id);
    setDeleteError('');
    try {
      await deleteAccount(account.id);
      setAccounts(/* 当前回调处理集合中的单个元素。 */ current => current.filter(/* 当前回调处理集合中的单个元素。 */ item => item.id !== account.id));
      setDeleteDialogAccount(null);
    } catch (/* error 保存账号删除请求的失败原因，仅转换为界面提示。 */ error: any) {
      console.error('删除账号失败:', error);
      setDeleteError(error?.message || '删除账号失败，请稍后重试');
    } finally {
      setDeletingAccountId('');
    }
  };

  // handleRefreshProfile 刷新账号资料并同步列表。
  const handleRefreshProfile = async (account: AccountDetail) => {
    setRefreshingProfileId(account.id);
    try {
      // res 保存资料刷新接口返回值。
      const res = await refreshAccountProfile(account.id);
      if (res?.profile_error) {
        alert('资料刷新失败：' + res.profile_error);
      }
      await loadAccounts();
    } catch (/* error 保存资料刷新请求的失败原因，仅转换为界面提示。 */ error: any) {
      console.error('刷新账号资料失败:', error);
      alert(error?.message || '刷新账号资料失败，请先重新授权该账号');
    } finally {
      setRefreshingProfileId('');
    }
  };
  if (loading) return <div className="p-20 flex justify-center"><Loader2 className="w-8 h-8 text-brand animate-spin"/></div>;

  // filteredAccounts 过滤后的账号列表，负责当前功能中的对应处理。
  const filteredAccounts = accounts.filter(/* 当前回调处理集合中的单个元素。 */ account => {
    // keyword 搜索关键词。
    const keyword = accountSearch.trim().toLowerCase();
    if (!keyword) return true;
    return [
      account.id,
      account.nickname,
      account.remark,
      account.username,
      account.runtime_message,
    ].some(/* 当前回调处理用户交互或异步状态变化。 */ value => (value || '').toLowerCase().includes(keyword));
  });

  const onlineCount = accounts.filter(a => a.runtime_state === 'online' && a.enabled).length;
  const attentionCount = accounts.filter(
    a =>
      a.enabled &&
      (a.verification_pending ||
        a.runtime_state === 'auth_expired' ||
        a.runtime_state === 'verification_required' ||
        a.runtime_state === 'error' ||
        a.runtime_state === 'stopped' ||
        a.runtime_state === 'reconnecting' ||
        a.runtime_state === 'runtime_conflict')
  ).length;
  const autoDeliverCount = accounts.filter(a => a.auto_confirm).length;
  const incompleteAutoShipAccounts = accounts.filter(a => a.enabled && (!a.auto_confirm || !a.auto_consign));
  const onlineRatio = accounts.length > 0 ? Math.round((onlineCount / accounts.length) * 100) : 0;

  const handleQuickEnableAutoShip = async () => {
    const targets = incompleteAutoShipAccounts.length > 0 ? incompleteAutoShipAccounts : accounts;
    if (targets.length === 0 || enablingAutoShip) return;
    setEnablingAutoShip(true);
    try {
      await Promise.all(
        targets.map(acc =>
          updateAccountSettings(acc.id, {
            auto_confirm: true,
            auto_consign: true,
          }),
        ),
      );
      await loadAccounts();
    } catch (error: any) {
      alert(error?.message || '开启自动发货开关失败，请点卡片上的「账号设置」手动开启');
    } finally {
      setEnablingAutoShip(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6 animate-fade-in">
      <PageHeader title="账号管理" description="集中管理您的闲鱼授权店铺、在线心跳状态与自动化发货开关。">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={accountSearch}
            onChange={/* 当前回调处理用户交互或异步状态变化。 */ event => setAccountSearch(event.target.value)}
            placeholder="搜索昵称 / 备注 / 账号ID"
            className="ios-input px-3.5 py-2.5 rounded-[10px] text-sm w-full sm:w-64"
          />
          <button
            onClick={/* 当前回调处理用户交互或异步状态变化。 */ () => startQRLogin()}
            className="ios-btn-primary flex w-full items-center justify-center gap-2 px-5 py-2.5 rounded-[10px] text-sm sm:w-auto"
          >
            <QrCode className="w-4 h-4" />
            扫码添加新账号
          </button>
        </div>
      </PageHeader>

      {/* 极简实时运行状态可视化概览条 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="ios-card px-4 py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-muted">在线托管中</span>
            <span className="relative flex h-2 w-2">
              {onlineCount > 0 && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />}
              <span className={`relative inline-flex h-2 w-2 rounded-full ${onlineCount > 0 ? 'bg-emerald-500' : 'bg-neutral-300'}`} />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[22px] font-semibold tracking-tight text-ink">{onlineCount}</span>
            <span className="text-[12px] text-muted">/ {accounts.length} 个店铺</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div className="h-full rounded-full bg-emerald-500 transition-all duration-500" style={{ width: `${onlineRatio}%` }} />
          </div>
        </div>

        <div className="ios-card px-4 py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-muted">待处理 / 异常</span>
            <span className={`h-2 w-2 rounded-full ${attentionCount > 0 ? 'bg-amber-500' : 'bg-neutral-300'}`} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className={`text-[22px] font-semibold tracking-tight ${attentionCount > 0 ? 'text-amber-600' : 'text-ink'}`}>{attentionCount}</span>
            <span className="text-[12px] text-muted">{attentionCount > 0 ? '需扫码续期或验证' : '全部健康运行'}</span>
          </div>
          <p className="mt-2 text-[11.5px] text-muted truncate">只显示 ID 时点卡片右侧刷新即可同步昵称</p>
        </div>

        <div className="ios-card px-4 py-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-medium text-muted">已开启自动发货</span>
            <span className="h-2 w-2 rounded-full bg-ink" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[22px] font-semibold tracking-tight text-ink">{autoDeliverCount}</span>
            <span className="text-[12px] text-muted">个店铺实时自动履约</span>
          </div>
          <p className="mt-2 text-[11.5px] text-muted truncate">当前筛选显示 {filteredAccounts.length} / {accounts.length} 个账号</p>
        </div>
      </div>

      {/* 防漏发闭环自检条：同时核验「自动发货 + 自动确认发货」双开关与已启用的付款发货规则，一键直开零翻找 */}
      {accounts.length > 0 && (incompleteAutoShipAccounts.length > 0 || autoDeliverCount === 0 || (paidRulesCheck.loaded && paidRulesCheck.enabledCount === 0)) && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-semibold">自动秒发自检提醒：</span>
              {incompleteAutoShipAccounts.length > 0 || autoDeliverCount === 0
                ? '您已接入闲鱼号，还需同时开启「自动发货（发卡密/网盘）」与「自动确认发货（改订单已发货状态防秒退）」两个开关，点右侧即可一键双开。'
                : '账号自动发货双开关已就绪！还差最后一步：去「回复与发货」新建一条已启用的「付款后自动发货」规则绑定您的发货库存。'}
            </div>
          </div>
          <button
            type="button"
            disabled={enablingAutoShip}
            onClick={() => {
              if (incompleteAutoShipAccounts.length > 0 || autoDeliverCount === 0) {
                void handleQuickEnableAutoShip();
              } else {
                window.history.pushState({}, '', '/app/rules');
                window.dispatchEvent(new PopStateEvent('popstate'));
              }
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:opacity-60"
          >
            {enablingAutoShip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
            {incompleteAutoShipAccounts.length > 0 || autoDeliverCount === 0
              ? enablingAutoShip
                ? '正在开启…'
                : '一键开启自动秒发双开关'
              : '去配第一条发货规则'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Account Grid */}
      <div className="grid grid-cols-1 gap-6">
        {filteredAccounts.map(/* 当前回调处理集合中的单个元素。 */ account => (
          <AccountCard
            key={account.id}
            account={account}
            refreshing={refreshingProfileId === account.id}
            deleting={deletingAccountId === account.id}
            onRefreshProfile={handleRefreshProfile}
            onReauthorize={startQRLogin}
            onVerify={startCredentialVerification}
            onEdit={openEditModal}
            onAI={openAIModal}
            onTasks={setTaskAccount}
            onToggle={handleToggle}
            onDelete={openDeleteDialog}
            onOpenChat={onOpenChat}
          />
        ))}

        {accounts.length === 0 && (
            <div className="ios-card px-6 py-12 text-center sm:px-10">
                <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand text-on-accent shadow-md">
                    <QrCode className="h-8 w-8" />
                </div>
                <h3 className="text-xl font-semibold tracking-tight text-ink">欢迎使用小皇鱼助手 · 3 步开启自动托管</h3>
                <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-relaxed text-muted">
                    当前还没有接入闲鱼店铺。点击下方按钮用闲鱼 App 扫码登录，10 秒即可跑通在线聊天、自动回复与自动发货。
                </p>

                <div className="mx-auto mt-6 grid max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
                    <div className="rounded-xl border border-line bg-canvas p-3.5">
                        <div className="text-[11px] font-semibold text-muted">STEP 01</div>
                        <div className="mt-1 text-[13px] font-semibold text-ink">扫码接入闲鱼号</div>
                        <p className="mt-0.5 text-[11.5px] text-muted">闲鱼 App 扫一扫，支持多店同时挂机</p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas p-3.5">
                        <div className="text-[11px] font-semibold text-muted">STEP 02</div>
                        <div className="mt-1 text-[13px] font-semibold text-ink">配置回复与发货</div>
                        <p className="mt-0.5 text-[11.5px] text-muted">设置关键词秒回与付款自动发网盘/卡密</p>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas p-3.5">
                        <div className="text-[11px] font-semibold text-muted">STEP 03</div>
                        <div className="mt-1 text-[13px] font-semibold text-ink">绑定飞书极简提醒</div>
                        <p className="mt-0.5 text-[11.5px] text-muted">新消息与退款首行直出，手机秒看</p>
                    </div>
                </div>

                <div className="mt-7 flex justify-center">
                    <button
                        type="button"
                        onClick={() => startQRLogin()}
                        className="ios-btn-primary inline-flex items-center gap-2 rounded-[11px] px-7 py-3 text-[14px]"
                    >
                        <QrCode className="h-4 w-4" />
                        立即扫码添加第一个闲鱼账号
                    </button>
                </div>
            </div>
        )}
        {accounts.length > 0 && filteredAccounts.length === 0 && (
            <div className="ios-card p-12 text-center">
                <h3 className="text-lg font-bold text-gray-900">没有匹配的账号</h3>
                <p className="text-gray-500 mt-1">换一个关键词搜索昵称、备注或账号ID。</p>
            </div>
        )}
      </div>

      {taskAccount && createPortal(
        <AccountAutomationModal
          account={taskAccount}
          onClose={/* 当前回调处理用户交互或异步状态变化。 */ () => setTaskAccount(null)}
          onSaved={/* 当前回调处理集合中的单个元素。 */ settings => {
            setAccounts(/* 当前回调处理集合中的单个元素。 */ current => current.map(/* 当前回调处理集合中的单个元素。 */ account => account.id === taskAccount.id ? {
              ...account,
              auto_rate_enabled: settings.auto_rate_enabled,
              rate_content: settings.rate_content,
              auto_polish_enabled: settings.auto_polish_enabled,
              polish_time: settings.polish_time,
              last_rate_scan_at: settings.last_rate_scan_at,
              last_polish_date: settings.last_polish_date,
              last_polish_at: settings.last_polish_at,
            } : account));
          }}
        />,
        document.body
      )}

      {deleteDialogAccount && (
        <AccountDeleteDialog
          account={deleteDialogAccount}
          deleting={deletingAccountId === deleteDialogAccount.id}
          error={deleteError}
          onClose={closeDeleteDialog}
          onConfirm={confirmDeleteAccount}
        />
      )}

      {showQRModal && (
        <AccountQRCodeModal
          target={qrReauthTarget}
          flow={qrFlow}
          status={qrStatus}
          codeUrl={qrCodeUrl}
          errorMessage={qrErrorMessage}
          faceQrUrl={faceQrUrl}
          verificationScreenshot={verificationScreenshot}
          proxyNodes={qrProxyNodes}
          selectedProxyId={selectedProxyId}
          activeProxyLabel={activeProxyLabel}
          onSelectProxy={switchQRProxy}
          onClose={closeQRModal}
        />
      )}

      {/* 编辑账号弹窗由 accounts feature 组件负责渲染和表单交互。 */}
      {activeModal === 'edit' && editingAccount && (
        <Suspense fallback={<EditModalLoading />}>
        <AccountEditModal
          account={editingAccount}
          editForm={editForm}
          setEditForm={setEditForm}
          saving={saving}
          onClose={closeEditModal}
          onSave={handleSaveEdit}
          onRestartPause={handleRestartPause}
          longLogin={longLogin}
          onToggleLongLogin={handleLongLoginToggle}
          passwordLoginView={passwordLoginView}
          onPasswordLogin={handlePasswordLogin}
          onCancelPasswordLogin={handleCancelPasswordLogin}
          notifChannels={notifChannels}
          proxyNodes={proxyNodes}
          selectedChannelIds={selectedChannelIds}
          bindingsLoaded={bindingsLoaded}
          bindingsLoading={bindingsLoading}
          bindingsLoadError={bindingsLoadError}
          onRetryBindings={/* 当前回调处理用户交互或异步状态变化。 */ () => loadNotificationBindings(editingAccount.id)}
          onToggleChannel={toggleNotificationChannel}
          onSettingsDirty={/* 当前回调处理用户交互或异步状态变化。 */ () => setBindingsDirty(true)}
        />
        </Suspense>
      )}


      {activeModal === 'ai-settings' && editingAccount && (
        <AccountAISettingsModal
          account={editingAccount}
          settings={aiSettings}
          saving={saving}
          onChange={setAiSettings}
          onClose={closeAIModal}
          onSave={handleSaveAISettings}
        />
      )}
    </div>
  );
};

export default AccountList;
