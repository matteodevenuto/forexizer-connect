export type Platform = "mt4" | "mt5";
export type SyncMode = "scheduled" | "on_demand";
export interface Account {
  id: string; platform: Platform; login: string; server: string; reference: string | null; sync: SyncMode;
  status: "connecting" | "connected" | "login_failed" | "unavailable"; error: string | null;
  currency: string | null; balance: number | null; equity: number | null; holder_name: string | null;
  broker: string | null; leverage: number | null; account_type: "demo" | "contest" | "real" | null;
  last_synced_at: string | null; sandbox?: true;
}
export interface Trade {
  id: string; ticket: string; symbol: string; side: "buy" | "sell"; volume: number;
  open_time: string; open_price: number; close_time: string; close_price: number;
  commission: number; swap: number;
  /** Gross. Net is profit + commission + swap. */
  profit: number;
  /** The position's last levels: on MT4 at the close, on MT5 as of the last sync that saw it open. Null when none was set or unknown. */
  stop_loss: number | null; take_profit: number | null;
}
export interface Operation { id: string; ticket: string; type: "deposit" | "withdrawal"; amount: number; time: string; comment: string | null }
export interface Position {
  ticket: string; symbol: string; side: "buy" | "sell"; volume: number; open_time: string; open_price: number;
  current_price: number; stop_loss: number | null; take_profit: number | null; profit: number; swap: number;
  comment: string | null; as_of: string;
}
export interface SymbolSpec {
  symbol: string; contract_size: number; profit_currency: string | null; digits: number; point: number;
  volume_min: number | null; volume_max: number | null; volume_step: number | null; as_of: string;
}
export interface Day {
  date: string; balance_open: number; balance_close: number; equity_open: number; equity_close: number;
  equity_low: number; equity_high: number; as_of: string;
}
export interface AccountHealth {
  last_success_at: string | null;
  last_attempt_at: string | null;
  next_eligible_at: string | null;
  stale: boolean | null;
  pending: "queued" | "running" | null;
  code: string | null;
  action: "reconnect" | "wait" | "upgrade" | "none" | null;
}
export interface AccountDetail extends Account {
  health: AccountHealth;
}
export interface BrokerSummary {
  broker: string;
  symbol_count: number;
  as_of: string;
}
export interface BrokerSymbols {
  broker: string;
  data: SymbolSpec[];
}
export interface WebhookEventMeta {
  id: string;
  type: EventType;
  account_id: string | null;
  status: "delivered" | "pending" | "failed";
  attempts: number;
  created_at: string;
  delivered_at: string | null;
  replays: number;
  last_replay_at: string | null;
  expires_at: string;
}
export interface WebhookReplay {
  event_id: string;
  delivery_id: string;
  ok: boolean;
  status: number | null;
  error: string | null;
}
export interface WebhookEvent<T = unknown> {
  id: string;
  type: EventType;
  created_at: string;
  sandbox?: true;
  test?: true;
  replay?: true;
  delivery_id?: string;
  account: { id: string; reference: string | null };
  data: T;
}
export interface ConnectSession {
  sandbox?: true;
  id: string;
  /** Single-use hosted onboarding URL (returned once on creation). */
  url?: string;
  status: "open" | "completed" | "cancelled" | "revoked" | "expired";
  reference: string | null;
  platform: Platform | null;
  login: string | null;
  server: string | null;
  brand_name: string | null;
  brand_logo_url: string | null;
  sync: SyncMode | null;
  return_url: string | null;
  allowed_origin: string | null;
  account_id: string | null;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}
export interface ConnectSessionInput {
  reference?: string | null;
  platform?: Platform | null;
  login?: string | number | null;
  server?: string | null;
  brand_name?: string | null;
  brand_logo_url?: string | null;
  sync?: SyncMode | null;
  return_url?: string | null;
  allowed_origin?: string | null;
  expires_in_seconds?: number;
}
export type EventType = "account.connected" | "account.login_failed" | "trade.closed" | "operation.created" | "sync.completed" | "sync.failed";
export interface WebhookTest { type: string; status: number | null; ok: boolean; ms: number; error: string | null }

export class ConnectError extends Error {
  status: number; code: string; accountId?: string;
  /** Seconds to wait, on 429. */
  retryAfter?: number;
}
export class Connect {
  constructor(options?: { key?: string; baseUrl?: string; timeout?: number; retries?: number });
  /** password is the investor (read-only) password. The first sync starts at once. */
  connectAccount(input: { platform: Platform; login: string | number; server: string; password: string; reference?: string; sync?: SyncMode }): Promise<Account>;
  accounts(): Promise<Account[]>;
  account(id: string): Promise<AccountDetail>;
  /** Deletes the account, its stored password and its data from Connect. */
  deleteAccount(id: string): Promise<void>;
  /** Queue a sync now. At most once a minute per account. */
  sync(id: string): Promise<void>;
  /** Poll until the first sync ends. In production, use the account.connected webhook instead. */
  waitUntilConnected(id: string, options?: { timeout?: number; interval?: number; signal?: AbortSignal }): Promise<AccountDetail>;
  /** Every page, newest first. */
  trades(id: string, options?: { since?: string; limit?: number }): AsyncGenerator<Trade, void>;
  operations(id: string, options?: { since?: string; limit?: number }): AsyncGenerator<Operation, void>;
  days(id: string, options?: { since?: string; limit?: number }): AsyncGenerator<Day, void>;
  positions(id: string): Promise<Position[]>;
  symbols(id: string): Promise<SymbolSpec[]>;
  brokers(): Promise<BrokerSummary[]>;
  brokerSymbols(broker: string): Promise<BrokerSymbols>;
  webhookEvents(options?: { since?: string; limit?: number; status?: "delivered" | "pending" | "failed" }): AsyncGenerator<WebhookEventMeta, void>;
  replayWebhookEvent(id: string): Promise<WebhookReplay>;
  testWebhook(type?: EventType): Promise<WebhookTest>;
  /** Create a single-use hosted connection link so your backend never touches broker passwords. */
  createConnectSession(input?: ConnectSessionInput): Promise<ConnectSession>;
  connectSession(id: string): Promise<ConnectSession>;
  /** Revoke an unused hosted connection link. */
  revokeConnectSession(id: string): Promise<void>;
}
/** Check the Connect-Signature header against the raw request body, before parsing it. */
export function verifyWebhook(rawBody: string | Uint8Array, signature: string | null | undefined, secret: string): boolean;
/** Verify the HMAC-SHA256 signature on a hosted connection return_url redirect callback. */
export function verifyConnectCallback(
  urlOrParams: string | URL | URLSearchParams | Record<string, string | null | undefined>,
  secret: string,
  options?: { maxAgeSeconds?: number; now?: number },
): boolean;
