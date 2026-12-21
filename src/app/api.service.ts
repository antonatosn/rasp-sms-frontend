import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface UserInfo {
  id: number;
  username: string;
  role: 'admin' | 'user';
  allowed_sims: string[];
  totp_enabled?: boolean;
}

export interface ManagedUser {
  id: number;
  username: string;
  role: 'admin' | 'user';
  is_active: boolean;
  totp_enabled?: boolean;
  created_at: string;
  allowed_sims: string[];
}

export interface SecurityAuditItem {
  id: number;
  created_at: string;
  event_type: string;
  severity: 'info' | 'warn' | 'critical';
  actor_user_id: number | null;
  actor_username: string;
  client_ip: string;
  target: string;
  detail: string;
  meta: Record<string, unknown>;
}

export interface SimInfo {
  phone_id: string;
  label: string;
  color: string;
  imsi: string;
  device_path: string;
  device_present: boolean;
  symlink_target?: string | null;
  active: boolean;
  forward_enabled: boolean;
  forward_emails: string[];
  forward_sender: string;
  imei: string | null;
  net_name: string | null;
  net_code: string | null;
  signal: number | null;
  signal_dbm?: number | null;
  csq_rssi?: number | null;
  battery: number | null;
  last_seen: string | null;
  online: boolean;
  modem_state?: string;
  network_state?: string;
  sim_used?: number | null;
  sim_size?: number | null;
  unread_count: number;
  inbox_count: number;
  sent_count: number;
  service_unit?: string;
  config_installed?: boolean;
  service_enabled?: boolean;
  service_active?: string;
  service_substate?: string;
  service_pid?: number | null;
  service_started_at?: string | null;
  is_esp32?: boolean;
  esp32_node_id?: string | null;
  is_agent?: boolean;
  agent_id?: string | null;
  modem_key?: string | null;
  tty_path?: string | null;
  endpoint_label?: string | null;
  device_type?: 'none' | 'agent' | 'esp32';
  battery_mv?: number | null;
  charging?: boolean;
  usb_power?: boolean | null;
  battery_full?: boolean;
  power_source?: string;
  pmu_chip?: string;
  sim_vbat_mv?: number | null;
}

export interface Esp32NodeInfo {
  node_id: string;
  label: string;
  phone_id: string | null;
  board_revision: string;
  pmu_chip: string;
  firmware_version: string;
  mac_address: string;
  local_ip: string;
  wifi_ssid: string;
  wifi_rssi: number | null;
  free_heap: number | null;
  uptime_sec: number | null;
  battery_mv: number | null;
  battery_pct: number | null;
  charging: boolean;
  usb_power?: boolean | null;
  battery_full?: boolean;
  battery_present?: boolean | null;
  vbus_mv?: number | null;
  battery_ma?: number | null;
  sim_vbat_mv?: number | null;
  power_source?: string;
  imei: string;
  imsi: string;
  iccid: string;
  enabled: boolean;
  online: boolean;
  transport: string;
  signal: number;
  signal_dbm: number | null;
  csq_rssi: number | null;
  net_code: string;
  net_name: string;
  network_state: string;
  sim_used: number;
  sim_size: number;
  modem_state: string;
  modem_ready?: boolean;
  cpin?: string;
  creg?: number;
  gateway_ip?: string;
  subnet_mask?: string;
  dns1?: string;
  dns2?: string;
  cfg_static_ip?: string;
  cfg_gateway?: string;
  cfg_subnet?: string;
  cfg_dns1?: string;
  cfg_dns2?: string;
  ap_ip?: string;
  ws_url?: string;
  http_base?: string;
  tls_insecure?: boolean;
  has_custom_ca?: boolean;
  custom_ca_len?: number;
  has_ap_pass?: boolean;
  last_ws_error?: string;
  ntp_synced?: boolean;
  ntp_server_1?: string;
  ntp_server_2?: string;
  ntp_tz?: string;
  time_local?: string;
  time_utc?: string;
  boot_reason?: string;
  stack_hwm_bytes?: number | null;
  offline_reboots?: number;
  sms_quarantined_count?: number;
  sms_config_error?: string;
  last_power_urc?: string;
  at_fail_streak?: number;
  hard_resets?: number;
  cell_resets?: number;
  last_wdt_event?: string;
  locating?: boolean;
  locate_remaining_sec?: number;
  modem_cooldown?: boolean;
  modem_cooldown_remaining_sec?: number;
  last_seen_at: string | null;
  created_at: string | null;
}

export interface Esp32ProvisionResponse {
  ok?: boolean;
  node_id?: string;
  label?: string;
  phone_id?: string | null;
  board_revision?: string;
  node?: Esp32NodeInfo;
  api_key: string;
  config_h: string;
  firmware_config_h?: string;
}

export interface Esp32RenameResponse {
  ok: boolean;
  old_node_id: string;
  node_id: string;
  label: string;
  old_phone_id: string | null;
  phone_id: string | null;
  device_uri: string;
  pushed_to_device: boolean;
  push_error?: string | null;
}

export interface Esp32DiscoveryStep {
  method: string;
  label: string;
  status: 'found' | 'empty' | 'skipped' | 'error';
  number: string | null;
  detail: string;
  duration_ms: number;
}

export interface Esp32DiscoverNumberResponse {
  ok: boolean;
  found: boolean;
  node_id: string;
  phone_number: string | null;
  method: string | null;
  peer_phone_id: string | null;
  dial_target: string | null;
  wrote_to_sim: boolean;
  applied_rename: boolean;
  rename_result?: Record<string, unknown> | null;
  steps: Esp32DiscoveryStep[];
}

export interface ThreadSummary {
  peer: string;
  last_text: string;
  last_at: string;
  last_direction: 'in' | 'out';
  last_status: string | null;
  message_count: number;
  unread_count: number;
}

export interface TimelineMessage {
  id: number;
  part_ids?: number[];
  gammu_id?: number;
  direction: 'in' | 'out';
  phone_id: string;
  peer: string;
  text: string;
  text_sha256?: string;
  timestamp: string;
  queued_at?: string | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  carrier_delivery_at?: string | null;
  parts_total: number;
  parts_received: number;
  is_read: boolean;
  forwarded_at?: string | null;
  status: string;
  status_error?: number;
  created_by?: string;
  smsc?: string | null;
  coding?: string | null;
  transmitting?: boolean;
  optimistic?: boolean;
}

export interface AuditEvent {
  id: number;
  logged_at: string;
  sequence_position: number;
  event_type: string;
  old_status: string | null;
  new_status: string;
  tpmr: number | null;
  sending_datetime: string | null;
  carrier_delivery_datetime: string | null;
}

export interface ComplianceLogItem {
  id: number;
  gammu_id: number;
  phone_id: string;
  destination: string;
  text_decoded: string;
  text_sha256: string;
  parts_count: number;
  created_by_username: string;
  queued_at: string;
  sent_at: string | null;
  delivered_at: string | null;
  carrier_delivery_at: string | null;
  current_status: string;
  status_error: number;
  audit_trail: AuditEvent[];
}

export interface AgentEnrollmentTokenInfo {
  id: number;
  label: string;
  token_prefix: string;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  revoked: boolean;
  expired: boolean;
  exhausted: boolean;
  usable: boolean;
  created_at: string | null;
}

export interface CreateAgentTokenResponse {
  ok: boolean;
  id: number;
  label: string;
  token: string;
  token_prefix: string;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  revoked: boolean;
  created_at: string | null;
  install_command: string;
}

export interface AgentModemInfo {
  agent_id: string;
  agent_label?: string;
  agent_online?: boolean;
  modem_key: string;
  device_uri: string;
  phone_id: string | null;
  sim_label: string;
  sim_color: string;
  sim_active: boolean;
  tty_path: string;
  usb_vid: string;
  usb_pid: string;
  usb_product: string;
  usb_path: string;
  imsi: string;
  imei: string;
  iccid: string;
  msisdn: string;
  cpin: string;
  net_code: string;
  net_name: string;
  network_state: string;
  signal: number | null;
  signal_dbm: number | null;
  csq_rssi: number | null;
  sim_used: number;
  sim_size: number;
  modem_state: string;
  online: boolean;
  last_seen_at: string | null;
}

export interface AgentHostInfo {
  agent_id: string;
  label: string;
  hostname: string;
  machine_id: string;
  api_key_prefix: string;
  os: string;
  arch: string;
  agent_version: string;
  local_ip: string;
  uptime_sec: number | null;
  enabled: boolean;
  online: boolean;
  transport: string;
  modem_count: number;
  online_modem_count: number;
  modems: AgentModemInfo[];
  created_at: string | null;
  last_seen_at: string | null;
}

export interface SystemOverview {
  sims: SimInfo[];
  agents: AgentHostInfo[];
  modems: AgentModemInfo[];
}

export interface SystemLogsResponse {
  source: string;
  unit?: string;
  lines: number;
  content: string;
}

export type SimServiceAction = 'install' | 'uninstall' | 'start' | 'stop' | 'restart' | 'enable' | 'disable';

export interface AttachProfileDeviceRequest {
  device_type: 'none' | 'agent' | 'esp32';
  agent_id?: string;
  modem_key?: string;
  esp32_node_id?: string;
  create_new_node?: boolean;
  board_revision?: string;
  server_origin?: string;
  remove_empty_placeholder?: boolean;
  imsi?: string;
  keep_esp32_node?: boolean;
}

export interface AttachProfileDeviceResponse {
  ok: boolean;
  phone_id: string;
  old_device_type: 'none' | 'agent' | 'esp32';
  device_type: 'none' | 'agent' | 'esp32';
  old_device_path: string;
  device_path: string;
  agent_id?: string;
  modem_key?: string;
  esp32_node_id?: string;
  created_node?: boolean;
  imsi?: string;
  unbound_esp32_nodes?: string[];
  deleted_esp32_nodes?: string[];
  detached_previous_phone_ids?: string[];
  removed_placeholder_phone_id?: string | null;
  api_key?: string;
  api_key_prefix?: string;
  config_h?: string;
  firmware_config_h?: string;
  sim?: SimInfo;
  service?: Record<string, any>;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  me(): Promise<UserInfo> {
    return firstValueFrom(this.http.get<UserInfo>('/api/auth/me'));
  }

  login(username: string, password: string, totp_code?: string): Promise<UserInfo & { mfa_required?: boolean }> {
    const body: Record<string, string> = { username, password };
    if (totp_code && totp_code.trim()) {
      body['totp_code'] = totp_code.trim();
    }
    return firstValueFrom(this.http.post<UserInfo & { mfa_required?: boolean }>('/api/auth/login', body));
  }

  logout(): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.post<{ ok: boolean }>('/api/auth/logout', {}));
  }

  changePassword(current_password: string, new_password: string): Promise<{ ok: boolean; revoked_sessions?: number }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; revoked_sessions?: number }>('/api/auth/password', {
        current_password,
        new_password,
      })
    );
  }

  getMfaStatus(): Promise<{ enabled: boolean; backup_codes_remaining: number }> {
    return firstValueFrom(this.http.get<{ enabled: boolean; backup_codes_remaining: number }>('/api/auth/mfa/status'));
  }

  setupMfa(): Promise<{ secret: string; otpauth_uri: string; issuer: string; account: string }> {
    return firstValueFrom(
      this.http.post<{ secret: string; otpauth_uri: string; issuer: string; account: string }>('/api/auth/mfa/setup', {})
    );
  }

  enableMfa(code: string): Promise<{ ok: boolean; enabled: boolean; backup_codes: string[]; revoked_sessions?: number }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; enabled: boolean; backup_codes: string[]; revoked_sessions?: number }>(
        '/api/auth/mfa/enable',
        { code }
      )
    );
  }

  disableMfa(current_password: string, code: string): Promise<{ ok: boolean; enabled: boolean }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; enabled: boolean }>('/api/auth/mfa/disable', { current_password, code })
    );
  }

  listSims(): Promise<SimInfo[]> {
    return firstValueFrom(this.http.get<SimInfo[]>('/api/sims'));
  }

  updateSim(phoneId: string, body: Partial<SimInfo>): Promise<SimInfo> {
    return firstValueFrom(this.http.patch<SimInfo>(`/api/sims/${encodeURIComponent(phoneId)}`, body));
  }

  testForward(phoneId: string): Promise<{ ok: boolean; recipients: string[] }> {
    return firstValueFrom(this.http.post<{ ok: boolean; recipients: string[] }>(`/api/sims/${encodeURIComponent(phoneId)}/forward/test`, {}));
  }

  listThreads(phoneId: string, q = ''): Promise<ThreadSummary[]> {
    const params: Record<string, string> = {};
    if (q.trim()) params['q'] = q.trim();
    return firstValueFrom(this.http.get<ThreadSummary[]>(`/api/sims/${encodeURIComponent(phoneId)}/threads`, { params }));
  }

  getThreadMessages(phoneId: string, peer: string): Promise<TimelineMessage[]> {
    return firstValueFrom(this.http.get<TimelineMessage[]>(`/api/sims/${encodeURIComponent(phoneId)}/threads/${encodeURIComponent(peer)}`));
  }

  markThreadRead(phoneId: string, peer: string): Promise<{ ok: boolean; updated: number }> {
    return firstValueFrom(this.http.post<{ ok: boolean; updated: number }>(`/api/sims/${encodeURIComponent(phoneId)}/threads/${encodeURIComponent(peer)}/read`, {}));
  }

  markAllRead(phoneId: string): Promise<{ ok: boolean; updated: number }> {
    return firstValueFrom(this.http.post<{ ok: boolean; updated: number }>(`/api/sims/${encodeURIComponent(phoneId)}/read-all`, {}));
  }

  sendMessage(phoneId: string, to: string, text: string, gsm7Translit = true): Promise<any> {
    return firstValueFrom(
      this.http.post(`/api/sims/${encodeURIComponent(phoneId)}/messages`, {
        to,
        text,
        gsm7_translit: gsm7Translit,
      })
    );
  }

  flushSimBuffer(phoneId: string): Promise<{ ok: boolean; deleted: number; sim_used: number | null; sim_size: number | null; error?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; deleted: number; sim_used: number | null; sim_size: number | null; error?: string }>(
        `/api/sims/${encodeURIComponent(phoneId)}/flush-sim`,
        {}
      )
    );
  }

  reinitSimModem(phoneId: string): Promise<{ ok: boolean; phone_id: string; action: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; phone_id: string; action: string }>(
        `/api/sims/${encodeURIComponent(phoneId)}/reinit`,
        {}
      )
    );
  }

  hardResetSimModem(phoneId: string): Promise<{ ok: boolean; phone_id?: string; action?: string; detail?: string; error?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; phone_id?: string; action?: string; detail?: string; error?: string }>(
        `/api/sims/${encodeURIComponent(phoneId)}/hard-reset`,
        {}
      )
    );
  }

  sendSimUssd(phoneId: string, code: string): Promise<{ ok: boolean; code: string; reply?: string; response?: string; error?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; code: string; reply?: string; response?: string; error?: string }>(
        `/api/sims/${encodeURIComponent(phoneId)}/ussd`,
        { code }
      )
    );
  }

  sendSimAtCommand(phoneId: string, command: string): Promise<{ ok: boolean; command: string; response?: string; output?: string; error?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; command: string; response?: string; output?: string; error?: string }>(
        `/api/sims/${encodeURIComponent(phoneId)}/at-command`,
        { command }
      )
    );
  }

  listEsp32Nodes(): Promise<Esp32NodeInfo[]> {
    return firstValueFrom(this.http.get<Esp32NodeInfo[]>('/api/esp32/nodes'));
  }

  provisionEsp32Node(body: {
    node_id: string;
    label?: string;
    phone_id?: string | null;
    board_revision?: string;
    color?: string;
    create_sim?: boolean;
  }): Promise<Esp32ProvisionResponse> {
    return firstValueFrom(this.http.post<Esp32ProvisionResponse>('/api/esp32/nodes', body));
  }

  rotateEsp32NodeKey(nodeId: string): Promise<{ ok: boolean; node_id: string; api_key: string; config_h: string; firmware_config_h?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; node_id: string; api_key: string; config_h: string; firmware_config_h?: string }>(
        `/api/esp32/nodes/${encodeURIComponent(nodeId)}/rotate-key`,
        {}
      )
    );
  }

  deleteEsp32Node(nodeId: string, deleteSim = false): Promise<{ ok: boolean; deleted: string }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deleted: string }>(
        `/api/esp32/nodes/${encodeURIComponent(nodeId)}`,
        { params: { delete_sim: String(deleteSim) } }
      )
    );
  }

  renameEsp32Node(
    nodeId: string,
    body: {
      new_node_id?: string;
      label?: string;
      phone_id?: string;
      push_to_device?: boolean;
    }
  ): Promise<Esp32RenameResponse> {
    return firstValueFrom(
      this.http.patch<Esp32RenameResponse>(
        `/api/esp32/nodes/${encodeURIComponent(nodeId)}`,
        body
      )
    );
  }

  discoverEsp32PhoneNumber(
    nodeId: string,
    body: {
      peer_phone_id?: string | null;
      target_number?: string | null;
      ussd_code?: string | null;
      allow_ussd?: boolean;
      allow_call?: boolean;
      allow_sms?: boolean;
      apply_rename?: boolean;
      write_to_sim?: boolean;
    } = {}
  ): Promise<Esp32DiscoverNumberResponse> {
    return firstValueFrom(
      this.http.post<Esp32DiscoverNumberResponse>(
        `/api/esp32/nodes/${encodeURIComponent(nodeId)}/discover-number`,
        body
      )
    );
  }

  sendEsp32NodeCommand(
    nodeId: string,
    type: string,
    payload: Record<string, unknown> = {},
    timeout = 35
  ): Promise<Record<string, unknown>> {
    return firstValueFrom(
      this.http.post<Record<string, unknown>>(
        `/api/esp32/nodes/${encodeURIComponent(nodeId)}/command`,
        { type, payload, timeout }
      )
    );
  }

  uploadEsp32OtaBin(nodeId: string, file: File): Promise<Record<string, unknown>> {
    return firstValueFrom(
      this.http.post<Record<string, unknown>>(
        `/api/esp32/nodes/${encodeURIComponent(nodeId)}/ota-upload`,
        file,
        {
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Filename': encodeURIComponent(file.name),
          },
        }
      )
    );
  }

  getSimConsoleLogs(phoneId: string, lines = 120): Promise<{ phone_id: string; unit: string; lines: string[]; content: string }> {
    return firstValueFrom(
      this.http.get<{ phone_id: string; unit: string; lines: string[]; content: string }>(
        `/api/sims/${encodeURIComponent(phoneId)}/console-logs`,
        { params: { lines: String(lines) } }
      )
    );
  }

  deleteMessage(direction: 'in' | 'out', id: number): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.delete<{ ok: boolean }>(`/api/messages/${direction}/${id}`));
  }

  bulkDeleteMessages(inIds: number[], outIds: number[]): Promise<{ ok: boolean; deleted_in: number; deleted_out: number }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; deleted_in: number; deleted_out: number }>('/api/messages/bulk-delete', {
        in_ids: inIds,
        out_ids: outIds,
      })
    );
  }

  deleteThread(phoneId: string, peer: string): Promise<{ ok: boolean; deleted_in: number; deleted_out: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deleted_in: number; deleted_out: number }>(
        `/api/sims/${encodeURIComponent(phoneId)}/threads/${encodeURIComponent(peer)}`
      )
    );
  }

  bulkDeleteThreads(phoneId: string, peers: string[]): Promise<{ ok: boolean; deleted_in: number; deleted_out: number; threads?: number }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; deleted_in: number; deleted_out: number; threads?: number }>(
        `/api/sims/${encodeURIComponent(phoneId)}/threads-bulk-delete`,
        { peers }
      )
    );
  }

  listComplianceLogs(phoneId = '', q = ''): Promise<ComplianceLogItem[]> {
    const params: Record<string, string> = {};
    if (phoneId) params['phone_id'] = phoneId;
    if (q.trim()) params['q'] = q.trim();
    return firstValueFrom(this.http.get<ComplianceLogItem[]>('/api/compliance/logs', { params }));
  }

  listUsers(): Promise<ManagedUser[]> {
    return firstValueFrom(this.http.get<ManagedUser[]>('/api/users'));
  }

  createUser(body: { username: string; password: string; role: 'admin' | 'user'; allowed_sims: string[] }): Promise<ManagedUser> {
    return firstValueFrom(this.http.post<ManagedUser>('/api/users', body));
  }

  updateUser(id: number, body: Record<string, unknown>): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.patch<{ ok: boolean }>(`/api/users/${id}`, body));
  }

  deleteUser(id: number): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.delete<{ ok: boolean }>(`/api/users/${id}`));
  }

  resetUserMfa(id: number): Promise<{ ok: boolean; username: string }> {
    return firstValueFrom(this.http.post<{ ok: boolean; username: string }>(`/api/users/${id}/reset-mfa`, {}));
  }

  listSecurityAudit(limit = 100): Promise<{ items: SecurityAuditItem[] }> {
    return firstValueFrom(
      this.http.get<{ items: SecurityAuditItem[] }>('/api/system/security-audit', {
        params: { limit: String(limit) },
      })
    );
  }

  // System, Agents & Worker Management (Admin)
  getSystemOverview(): Promise<SystemOverview> {
    return firstValueFrom(this.http.get<SystemOverview>('/api/system/overview'));
  }

  listAgentTokens(): Promise<AgentEnrollmentTokenInfo[]> {
    return firstValueFrom(this.http.get<AgentEnrollmentTokenInfo[]>('/api/agents/tokens'));
  }

  createAgentToken(body: {
    label?: string;
    max_uses?: number | null;
    ttl_hours?: number | null;
    server_origin?: string;
  }): Promise<CreateAgentTokenResponse> {
    return firstValueFrom(this.http.post<CreateAgentTokenResponse>('/api/agents/tokens', body));
  }

  revokeAgentToken(tokenId: number): Promise<{ ok: boolean; revoked_id: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; revoked_id: number }>(`/api/agents/tokens/${encodeURIComponent(String(tokenId))}`)
    );
  }

  listAgents(): Promise<AgentHostInfo[]> {
    return firstValueFrom(this.http.get<AgentHostInfo[]>('/api/agents'));
  }

  listAgentModems(): Promise<AgentModemInfo[]> {
    return firstValueFrom(this.http.get<AgentModemInfo[]>('/api/agents/modems'));
  }

  updateAgent(agentId: string, body: { label?: string; enabled?: boolean }): Promise<{ ok: boolean; agent_id: string; label: string; enabled: boolean }> {
    return firstValueFrom(
      this.http.patch<{ ok: boolean; agent_id: string; label: string; enabled: boolean }>(
        `/api/agents/${encodeURIComponent(agentId)}`,
        body
      )
    );
  }

  rotateAgentKey(agentId: string): Promise<{ ok: boolean; agent_id: string; api_key: string; run_command: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; agent_id: string; api_key: string; run_command: string }>(
        `/api/agents/${encodeURIComponent(agentId)}/rotate-key`,
        {}
      )
    );
  }

  deleteAgent(agentId: string): Promise<{ ok: boolean; deleted: string }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deleted: string }>(`/api/agents/${encodeURIComponent(agentId)}`)
    );
  }

  scanAgent(agentId: string): Promise<{ ok: boolean; agent_id: string; modems: AgentModemInfo[] }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; agent_id: string; modems: AgentModemInfo[] }>(
        `/api/agents/${encodeURIComponent(agentId)}/scan`,
        {}
      )
    );
  }

  sendAgentModemCommand(
    agentId: string,
    modemKey: string,
    type: string,
    payload: Record<string, unknown> = {},
    timeout = 35
  ): Promise<Record<string, unknown>> {
    return firstValueFrom(
      this.http.post<Record<string, unknown>>(
        `/api/agents/${encodeURIComponent(agentId)}/modems/${encodeURIComponent(modemKey)}/command`,
        { type, payload, timeout }
      )
    );
  }

  discoverAgentModemNumber(
    agentId: string,
    modemKey: string,
    body: {
      peer_phone_id?: string | null;
      target_number?: string | null;
      ussd_code?: string | null;
      allow_ussd?: boolean;
      allow_call?: boolean;
      allow_sms?: boolean;
      write_to_sim?: boolean;
    } = {}
  ): Promise<Esp32DiscoverNumberResponse> {
    return firstValueFrom(
      this.http.post<Esp32DiscoverNumberResponse>(
        `/api/agents/${encodeURIComponent(agentId)}/modems/${encodeURIComponent(modemKey)}/discover-number`,
        body
      )
    );
  }

  createSim(body: {
    phone_id: string;
    label?: string;
    imsi?: string;
    color?: string;
    active?: boolean;
    device_type?: 'none' | 'agent' | 'esp32';
    agent_id?: string;
    modem_key?: string;
    esp32_node_id?: string;
  }): Promise<any> {
    return firstValueFrom(this.http.post('/api/system/sims', body));
  }

  deleteSim(phoneId: string): Promise<any> {
    return firstValueFrom(this.http.delete(`/api/system/sims/${encodeURIComponent(phoneId)}`));
  }

  attachProfileDevice(phoneId: string, body: AttachProfileDeviceRequest): Promise<AttachProfileDeviceResponse> {
    return firstValueFrom(
      this.http.put<AttachProfileDeviceResponse>(
        `/api/system/sims/${encodeURIComponent(phoneId)}/device`,
        body
      )
    );
  }

  renamePhoneProfile(
    phoneId: string,
    newPhoneId: string
  ): Promise<{ ok: boolean; old_phone_id: string; phone_id: string; device_path?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; old_phone_id: string; phone_id: string; device_path?: string }>(
        `/api/system/sims/${encodeURIComponent(phoneId)}/rename`,
        { new_phone_id: newPhoneId }
      )
    );
  }

  simServiceAction(phoneId: string, action: SimServiceAction): Promise<any> {
    return firstValueFrom(
      this.http.post(`/api/system/sims/${encodeURIComponent(phoneId)}/service/${action}`, {})
    );
  }

  getSystemLogs(source: string, lines = 150): Promise<SystemLogsResponse> {
    return firstValueFrom(
      this.http.get<SystemLogsResponse>('/api/system/logs', {
        params: { source, lines: String(lines) },
      })
    );
  }

  listSmsTemplates(): Promise<SmsTemplate[]> {
    return firstValueFrom(this.http.get<SmsTemplate[]>('/api/sms-templates'));
  }

  createSmsTemplate(body: {
    label: string;
    carrier?: string;
    destination?: string;
    body: string;
    sort_order?: number;
  }): Promise<SmsTemplate> {
    return firstValueFrom(this.http.post<SmsTemplate>('/api/sms-templates', body));
  }

  updateSmsTemplate(
    id: number,
    body: {
      label: string;
      carrier?: string;
      destination?: string;
      body: string;
      sort_order?: number;
    }
  ): Promise<SmsTemplate> {
    return firstValueFrom(
      this.http.put<SmsTemplate>(`/api/sms-templates/${encodeURIComponent(String(id))}`, body)
    );
  }

  deleteSmsTemplate(id: number): Promise<{ ok: boolean; deleted_id: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deleted_id: number }>(
        `/api/sms-templates/${encodeURIComponent(String(id))}`
      )
    );
  }

  getVapidPublicKey(): Promise<{ public_key: string }> {
    return firstValueFrom(this.http.get<{ public_key: string }>('/api/push/vapid-public-key'));
  }

  getPushStatus(): Promise<{ subscribed: boolean; subscription_count: number }> {
    return firstValueFrom(
      this.http.get<{ subscribed: boolean; subscription_count: number }>('/api/push/status')
    );
  }

  subscribePush(body: {
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent?: string;
  }): Promise<{ ok: boolean; id?: number | null }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; id?: number | null }>('/api/push/subscribe', body)
    );
  }

  unsubscribePush(endpoint: string): Promise<{ ok: boolean; deleted: number }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; deleted: number }>('/api/push/unsubscribe', { endpoint })
    );
  }

  sendTestPush(): Promise<{ ok: boolean; sent: number; total?: number; detail?: string }> {
    return firstValueFrom(
      this.http.post<{ ok: boolean; sent: number; total?: number; detail?: string }>(
        '/api/push/test',
        {}
      )
    );
  }

  getNotificationMeta(): Promise<NotificationMeta> {
    return firstValueFrom(this.http.get<NotificationMeta>('/api/notifications/meta'));
  }

  listNotificationChannels(): Promise<NotificationChannel[]> {
    return firstValueFrom(this.http.get<NotificationChannel[]>('/api/notifications/channels'));
  }

  createNotificationChannel(body: NotificationChannelWrite): Promise<NotificationChannel> {
    return firstValueFrom(this.http.post<NotificationChannel>('/api/notifications/channels', body));
  }

  updateNotificationChannel(
    id: number,
    body: Partial<NotificationChannelWrite> & { clear_secrets?: string[] }
  ): Promise<NotificationChannel> {
    return firstValueFrom(
      this.http.patch<NotificationChannel>(
        `/api/notifications/channels/${encodeURIComponent(String(id))}`,
        body
      )
    );
  }

  deleteNotificationChannel(id: number): Promise<{ ok: boolean; id: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; id: number }>(
        `/api/notifications/channels/${encodeURIComponent(String(id))}`
      )
    );
  }

  testNotificationChannel(
    id: number,
    body?: { event_type?: string; phone_id?: string | null; text?: string | null }
  ): Promise<NotificationTestResult> {
    return firstValueFrom(
      this.http.post<NotificationTestResult>(
        `/api/notifications/channels/${encodeURIComponent(String(id))}/test`,
        body || {}
      )
    );
  }

  startNotificationOAuth(id: number, redirectUri?: string): Promise<NotificationOAuthStart> {
    return firstValueFrom(
      this.http.post<NotificationOAuthStart>(
        `/api/notifications/channels/${encodeURIComponent(String(id))}/oauth/start`,
        redirectUri ? { redirect_uri: redirectUri } : {}
      )
    );
  }

  listNotificationDeliveries(filters?: {
    channel_id?: number | null;
    status?: string;
    event_type?: string;
    phone_id?: string;
    limit?: number;
    offset?: number;
  }): Promise<NotificationDeliveryPage> {
    const params: Record<string, string> = {};
    if (filters?.channel_id) params['channel_id'] = String(filters.channel_id);
    if (filters?.status) params['status'] = filters.status;
    if (filters?.event_type) params['event_type'] = filters.event_type;
    if (filters?.phone_id) params['phone_id'] = filters.phone_id;
    if (filters?.limit) params['limit'] = String(filters.limit);
    if (filters?.offset) params['offset'] = String(filters.offset);
    return firstValueFrom(
      this.http.get<NotificationDeliveryPage>('/api/notifications/deliveries', { params })
    );
  }

  retryNotificationDelivery(id: number): Promise<NotificationTestResult> {
    return firstValueFrom(
      this.http.post<NotificationTestResult>(
        `/api/notifications/deliveries/${encodeURIComponent(String(id))}/retry`,
        {}
      )
    );
  }

  purgeNotificationDeliveries(
    olderThanDays = 30
  ): Promise<{ ok: boolean; deleted: number; older_than_days: number }> {
    return firstValueFrom(
      this.http.delete<{ ok: boolean; deleted: number; older_than_days: number }>(
        '/api/notifications/deliveries',
        { params: { older_than_days: String(olderThanDays) } }
      )
    );
  }
}

export type NotificationChannelType =
  | 'webhook'
  | 'email_smtp'
  | 'email_gmail'
  | 'email_outlook'
  | 'telegram'
  | 'jira';

export type WebhookPreset = 'generic' | 'slack' | 'discord' | 'teams';

export interface NotificationEventOption {
  id: string;
  group: string;
  label: string;
}

export interface NotificationMeta {
  channel_types: NotificationChannelType[];
  webhook_presets: WebhookPreset[];
  events: NotificationEventOption[];
  template_variables: { name: string; description: string }[];
  secret_fields: Record<string, string[]>;
}

export interface NotificationChannel {
  id: number;
  name: string;
  channel_type: NotificationChannelType;
  enabled: boolean;
  is_default_email: boolean;
  events: string[];
  sim_filter: string[];
  sender_filter: string;
  keyword_filter: string;
  config: Record<string, any>;
  secret_fields_set: string[];
  secret_hints: Record<string, string>;
  secret_error?: string | null;
  oauth_connected: boolean;
  last_status: string;
  last_error?: string | null;
  last_sent_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface NotificationChannelWrite {
  name: string;
  channel_type: NotificationChannelType;
  enabled: boolean;
  is_default_email: boolean;
  events: string[];
  sim_filter: string[];
  sender_filter: string;
  keyword_filter: string;
  config: Record<string, any>;
  secrets?: Record<string, any>;
}

export interface NotificationTestResult {
  ok: boolean;
  delivery_id: number;
  http_status?: number | null;
  response_snippet?: string | null;
  error_message?: string | null;
}

export interface NotificationOAuthStart {
  provider: 'gmail' | 'outlook';
  authorize_url: string;
  redirect_uri: string;
}

export interface NotificationDelivery {
  id: number;
  channel_id: number;
  channel_name: string;
  channel_type: NotificationChannelType;
  event_type: string;
  phone_id?: string | null;
  status: 'pending' | 'retrying' | 'sent' | 'failed';
  attempts: number;
  max_attempts: number;
  http_status?: number | null;
  error_message?: string | null;
  response_snippet?: string | null;
  next_retry_at?: string | null;
  created_at?: string | null;
  sent_at?: string | null;
}

export interface NotificationDeliveryPage {
  total: number;
  limit: number;
  offset: number;
  items: NotificationDelivery[];
}

export interface SmsTemplate {
  id: number;
  label: string;
  carrier: string;
  destination: string;
  body: string;
  sort_order: number;
  created_at?: string | null;
  updated_at?: string | null;
}


