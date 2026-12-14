import { del, get, post, put, type RequestControlOptions } from './client';

export interface ProxyBoundAccount {
  id: string;
  nickname: string;
  remark: string;
}

export interface ProxySummaryInfo {
  proxy_id: string;
  proxy_name: string;
  proxy_host: string;
  proxy_port: number;
  proxy_city: string;
  exit_ip: string;
  location: string;
  isp: string;
  latency_ms: number;
  enabled: boolean;
  check_ok: boolean;
  kill_switched: boolean;
  kill_reason?: string;
}

export interface ProxyNodeItem {
  id: string;
  name: string;
  protocol: string;
  host: string;
  port: number;
  username: string;
  has_password: boolean;
  city: string;
  enabled: boolean;
  last_exit_ip: string;
  last_location: string;
  last_isp: string;
  last_latency_ms: number;
  last_check_ok: boolean;
  last_check_err: string;
  last_check_at: number;
  bound_accounts: ProxyBoundAccount[];
  multi_account_warning: boolean;
  created_at: number;
  updated_at: number;
}

export interface ProxyProbeResult {
  ok: boolean;
  latency_ms: number;
  exit_ip: string;
  location: string;
  isp: string;
  resolved_server_ip: string;
  inferred_city: string;
  error?: string;
  checked_at: number;
}

export interface ParsedProxyFields {
  protocol: string;
  host: string;
  port: number;
  username: string;
  password: string;
}

export interface ProxyUpsertPayload {
  raw_input?: string;
  name?: string;
  protocol?: string;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  city?: string;
  enabled?: boolean;
  auto_test?: boolean;
}

export const listProxyNodes = async (options?: RequestControlOptions): Promise<ProxyNodeItem[]> => {
  const res = await get<{ items?: ProxyNodeItem[] }>('/api/v1/proxies', undefined, options);
  return Array.isArray(res?.items) ? res.items : [];
};

export const parseProxyInputText = async (rawInput: string): Promise<ParsedProxyFields> => {
  const res = await post<{ success: boolean; parsed: ParsedProxyFields }>('/api/v1/proxies/parse', { raw_input: rawInput });
  return res.parsed;
};

export const createProxyNode = async (payload: ProxyUpsertPayload): Promise<ProxyNodeItem> => {
  const res = await post<{ success: boolean; node: ProxyNodeItem }>('/api/v1/proxies', payload, { timeoutMs: 30_000 });
  return res.node;
};

export const updateProxyNode = async (id: string, payload: ProxyUpsertPayload): Promise<ProxyNodeItem> => {
  const res = await put<{ success: boolean; node: ProxyNodeItem }>(`/api/v1/proxies/${encodeURIComponent(id)}`, payload, { timeoutMs: 30_000 });
  return res.node;
};

export const deleteProxyNode = async (id: string): Promise<void> => {
  await del(`/api/v1/proxies/${encodeURIComponent(id)}`);
};

export const checkSingleProxyNode = async (id: string): Promise<{ node: ProxyNodeItem; probe: ProxyProbeResult }> => {
  const res = await post<{ success: boolean; node: ProxyNodeItem; probe: ProxyProbeResult }>(
    `/api/v1/proxies/${encodeURIComponent(id)}/check`,
    {},
    { timeoutMs: 25_000 },
  );
  return { node: res.node, probe: res.probe };
};

export const checkAllProxyNodes = async (): Promise<ProxyNodeItem[]> => {
  const res = await post<{ success: boolean; items: ProxyNodeItem[] }>('/api/v1/proxies/check-all', {}, { timeoutMs: 45_000 });
  return Array.isArray(res?.items) ? res.items : [];
};

export const bindAccountProxyNode = async (cookieId: string, proxyId: string): Promise<{ changed: boolean }> => {
  const res = await put<{ success: boolean; changed: boolean }>('/api/v1/proxies/bind', {
    cookie_id: cookieId,
    proxy_id: proxyId,
  });
  return { changed: Boolean(res?.changed) };
};
