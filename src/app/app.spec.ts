import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { App } from './app';
import { ApiService, SimInfo, TimelineMessage, ManagedUser } from './api.service';

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  onmessage: ((ev: { data: string }) => any) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }
}

describe('App Component & SMS Telemetry Logic', () => {
  beforeAll(() => {
    try {
      TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // already initialized
    }
  });
  let app: App;
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;

  const sampleSim: SimInfo = {
    phone_id: '1000000001',
    label: 'SIM 1',
    color: '#10b981',
    imsi: '001010000000001',
    device_path: 'agent://rpi-01/001010000000001',
    device_present: true,
    symlink_target: '/dev/ttyUSB0',
    is_agent: true,
    agent_id: 'rpi-01',
    modem_key: '001010000000001',
    tty_path: '/dev/ttyUSB0',
    endpoint_label: 'rpi-01 · /dev/ttyUSB0',
    device_type: 'agent',
    service_unit: 'agent@rpi-01',
    active: true,
    forward_enabled: true,
    forward_emails: ['test@example.com'],
    forward_sender: 'sms@example.com',
    imei: '860000000000001',
    net_name: 'VODAFONE',
    net_code: '23415',
    signal: 85,
    signal_dbm: -63,
    csq_rssi: 25,
    battery: 100,
    last_seen: '2026-10-18T12:00:00Z',
    online: true,
    modem_state: 'Idle',
    network_state: 'Registered (Home)',
    sim_used: 3,
    sim_size: 30,
    unread_count: 1,
    inbox_count: 10,
    sent_count: 5,
    service_active: 'active',
    service_substate: 'running',
  };

  const sampleAgentModem = {
    agent_id: 'rpi-01',
    agent_label: 'Pi Rack 1',
    agent_online: true,
    modem_key: '001010000000001',
    device_uri: 'agent://rpi-01/001010000000001',
    phone_id: '1000000001',
    sim_label: 'SIM 1',
    sim_color: '#10b981',
    sim_active: true,
    tty_path: '/dev/ttyUSB0',
    usb_vid: '1a86',
    usb_pid: '7523',
    usb_product: 'CH340',
    usb_path: '1-1.2',
    imsi: '001010000000001',
    imei: '860000000000001',
    iccid: '8930010000000000001',
    msisdn: '+306980000001',
    cpin: 'READY',
    net_code: '23415',
    net_name: 'VODAFONE',
    network_state: 'Registered (Home)',
    signal: 85,
    signal_dbm: -63,
    csq_rssi: 25,
    sim_used: 3,
    sim_size: 30,
    modem_state: 'Idle',
    online: true,
    last_seen_at: '2026-10-18T12:00:00Z',
  };

  const sampleAgentHost = {
    agent_id: 'rpi-01',
    label: 'Pi Rack 1',
    hostname: 'rpi-01.local',
    machine_id: 'abc123',
    api_key_prefix: 'agt_1234',
    os: 'linux',
    arch: 'arm64',
    agent_version: '1.0.0',
    local_ip: '192.168.1.40',
    uptime_sec: 1200,
    enabled: true,
    online: true,
    transport: 'ws',
    modem_count: 1,
    online_modem_count: 1,
    modems: [sampleAgentModem],
    created_at: '2026-10-18T10:00:00Z',
    last_seen_at: '2026-10-18T12:00:00Z',
  };

  beforeEach(() => {
    MockEventSource.instances = [];
    (globalThis as any).EventSource = MockEventSource;

    apiMock = {
      me: vi.fn().mockResolvedValue({ id: 1, username: 'admin', role: 'admin', allowed_sims: [] }),
      login: vi.fn().mockResolvedValue({ id: 1, username: 'admin', role: 'admin', allowed_sims: [] }),
      logout: vi.fn().mockResolvedValue({ ok: true }),
      changePassword: vi.fn().mockResolvedValue({ ok: true }),
      listSims: vi.fn().mockResolvedValue([sampleSim]),
      updateSim: vi.fn().mockResolvedValue(sampleSim),
      testForward: vi.fn().mockResolvedValue({ ok: true, recipients: ['test@example.com'] }),
      listThreads: vi.fn().mockResolvedValue([
        {
          peer: '+447700900001',
          last_text: 'Hello',
          last_at: '2026-10-18T12:00:00Z',
          last_direction: 'in',
          last_status: null,
          message_count: 2,
          unread_count: 1,
        },
      ]),
      getThreadMessages: vi.fn().mockResolvedValue([
        {
          id: 10,
          direction: 'in',
          phone_id: '1000000001',
          peer: '+447700900001',
          text: 'Hello',
          timestamp: '2026-10-18T12:00:00Z',
          parts_total: 1,
          parts_received: 1,
          is_read: true,
          status: 'Received',
        },
      ]),
      markThreadRead: vi.fn().mockResolvedValue({ ok: true, updated: 1 }),
      markAllRead: vi.fn().mockResolvedValue({ ok: true, updated: 3 }),
      sendMessage: vi.fn().mockResolvedValue({ ok: true, destination: '+447700900001', id: 99 }),
      flushSimBuffer: vi.fn().mockResolvedValue({ ok: true, deleted: 2, sim_used: 0, sim_size: 30 }),
      reinitSimModem: vi.fn().mockResolvedValue({ ok: true, phone_id: '1000000001', action: 'reinit' }),
      getSimConsoleLogs: vi.fn().mockResolvedValue({
        phone_id: '1000000001',
        unit: 'libgammu@1000000001',
        lines: ['AT+CMGS', 'OK'],
        content: 'AT+CMGS\nOK',
      }),
      deleteMessage: vi.fn().mockResolvedValue({ ok: true }),
      bulkDeleteMessages: vi.fn().mockResolvedValue({ ok: true, deleted_in: 1, deleted_out: 1 }),
      deleteThread: vi.fn().mockResolvedValue({ ok: true, deleted_in: 2, deleted_out: 1 }),
      bulkDeleteThreads: vi.fn().mockResolvedValue({ ok: true, deleted_in: 4, deleted_out: 2 }),
      listComplianceLogs: vi.fn().mockResolvedValue([]),
      listUsers: vi.fn().mockResolvedValue([
        { id: 1, username: 'admin', role: 'admin', is_active: true, created_at: '2026-10-18', allowed_sims: [] },
      ]),
      createUser: vi.fn().mockResolvedValue({ id: 2, username: 'user1', role: 'user', is_active: true, created_at: '2026-10-18', allowed_sims: [] }),
      updateUser: vi.fn().mockResolvedValue({ ok: true }),
      deleteUser: vi.fn().mockResolvedValue({ ok: true }),
      getMfaStatus: vi.fn().mockResolvedValue({ enabled: false, backup_codes_remaining: 0 }),
      setupMfa: vi.fn().mockResolvedValue({
        secret: 'JBSWY3DPEHPK3PXP',
        otpauth_uri: 'otpauth://totp/RaspSMS:admin?secret=JBSWY3DPEHPK3PXP&issuer=RaspSMS',
        issuer: 'RaspSMS',
        account: 'admin',
      }),
      enableMfa: vi.fn().mockResolvedValue({ ok: true, enabled: true, backup_codes: ['ABCD-1234', 'EFGH-5678'] }),
      disableMfa: vi.fn().mockResolvedValue({ ok: true, enabled: false }),
      resetUserMfa: vi.fn().mockResolvedValue({ ok: true, username: 'testuser' }),
      listSecurityAudit: vi.fn().mockResolvedValue({ items: [] }),
      getSystemOverview: vi.fn().mockResolvedValue({
        sims: [sampleSim],
        agents: [sampleAgentHost],
        modems: [sampleAgentModem],
      }),
      listAgentTokens: vi.fn().mockResolvedValue([
        {
          id: 1,
          label: 'Pi Rack Token',
          token_prefix: 'agt_enroll_aa',
          max_uses: 5,
          uses_count: 1,
          expires_at: null,
          revoked: false,
          expired: false,
          exhausted: false,
          usable: true,
          created_at: '2026-10-18T10:00:00Z',
        },
      ]),
      createAgentToken: vi.fn().mockResolvedValue({
        ok: true,
        id: 2,
        label: 'Pi Rack 2',
        token: 'agt_enroll_secret',
        token_prefix: 'agt_enroll_se',
        max_uses: 5,
        uses_count: 0,
        expires_at: null,
        revoked: false,
        created_at: '2026-10-18T12:00:00Z',
        install_command: 'rasp-sms-agent --server http://localhost --enroll-token agt_enroll_secret',
      }),
      revokeAgentToken: vi.fn().mockResolvedValue({ ok: true, revoked_id: 1 }),
      listAgents: vi.fn().mockResolvedValue([sampleAgentHost]),
      listAgentModems: vi.fn().mockResolvedValue([sampleAgentModem]),
      updateAgent: vi.fn().mockResolvedValue({ ok: true, agent_id: 'rpi-01', label: 'Pi Rack 1', enabled: true }),
      rotateAgentKey: vi.fn().mockResolvedValue({
        ok: true,
        agent_id: 'rpi-01',
        api_key: 'agt_new_key',
        run_command: 'rasp-sms-agent --server http://localhost --agent-id rpi-01 --api-key agt_new_key',
      }),
      deleteAgent: vi.fn().mockResolvedValue({ ok: true, deleted: 'rpi-01' }),
      scanAgent: vi.fn().mockResolvedValue({ ok: true, agent_id: 'rpi-01', modems: [sampleAgentModem] }),
      sendAgentModemCommand: vi.fn().mockResolvedValue({ ok: true, response: 'OK' }),
      discoverAgentModemNumber: vi.fn().mockResolvedValue({
        ok: true,
        found: true,
        node_id: 'rpi-01/001010000000001',
        phone_number: '+306980000001',
        method: 'cnum',
        peer_phone_id: null,
        dial_target: null,
        wrote_to_sim: false,
        applied_rename: false,
        steps: [{ method: 'cnum', label: '1. SIM Own Number (AT+CNUM)', status: 'found', number: '+306980000001', detail: '+CNUM', duration_ms: 40 }],
      }),
      createSim: vi.fn().mockResolvedValue({ ok: true }),
      deleteSim: vi.fn().mockResolvedValue({ ok: true }),
      renamePhoneProfile: vi.fn().mockResolvedValue({
        ok: true,
        old_phone_id: '1000000001',
        phone_id: '6989999999',
        device_type: 'agent',
        device_path: 'agent://rpi-01/001010000000001',
      }),
      attachProfileDevice: vi.fn().mockResolvedValue({
        ok: true,
        phone_id: '1000000001',
        old_device_type: 'agent',
        device_type: 'esp32',
        old_device_path: 'agent://rpi-01/001010000000001',
        device_path: 'esp32://tcall-node-01',
        esp32_node_id: 'tcall-node-01',
        removed_placeholder_phone_id: 'tcall-node-01',
      }),
      simServiceAction: vi.fn().mockResolvedValue({ service_active: 'active', service_substate: 'running' }),
      getSystemLogs: vi.fn().mockResolvedValue({ source: 'all', lines: 150, content: 'Log line 1' }),
      listSmsTemplates: vi.fn().mockResolvedValue([
        { id: 1, label: 'T-Mobile Balance', carrier: 'T-Mobile', destination: '150', body: 'BAL', sort_order: 10 },
        { id: 2, label: 'Vodafone Balance', carrier: 'VODAFONE', destination: '1252', body: 'Y', sort_order: 20 },
      ]),
      createSmsTemplate: vi.fn().mockResolvedValue({
        id: 3,
        label: 'Custom Tpl',
        carrier: '',
        destination: '13830',
        body: 'INFO',
        sort_order: 50,
      }),
      updateSmsTemplate: vi.fn().mockResolvedValue({
        id: 2,
        label: 'Vodafone Balance Updated',
        carrier: 'VODAFONE',
        destination: '1252',
        body: 'BAL',
        sort_order: 20,
      }),
      deleteSmsTemplate: vi.fn().mockResolvedValue({ ok: true, id: 1 }),
      getVapidPublicKey: vi.fn().mockResolvedValue({ public_key: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' }),
      getPushStatus: vi.fn().mockResolvedValue({ subscribed: false, subscription_count: 0 }),
      subscribePush: vi.fn().mockResolvedValue({ ok: true, id: 1 }),
      unsubscribePush: vi.fn().mockResolvedValue({ ok: true, deleted: 1 }),
      sendTestPush: vi.fn().mockResolvedValue({ ok: true, sent: 1, total: 1 }),
      hardResetSimModem: vi.fn().mockResolvedValue({ ok: true, phone_id: '1000000001', action: 'hard-reset', detail: 'GPIO PWKEY/RST' }),
      sendSimUssd: vi.fn().mockResolvedValue({ ok: true, phone_id: '1000000001', code: '*110#', response: 'Balance: 12.50 EUR' }),
      sendSimAtCommand: vi.fn().mockResolvedValue({ ok: true, phone_id: '1000000001', command: 'AT+CSQ', response: '+CSQ: 24,0\r\nOK' }),
      listEsp32Nodes: vi.fn().mockResolvedValue([
        {
          node_id: 'tcall-node-01',
          phone_id: '1000000001',
          label: 'Remote T-Call #1',
          board: 'lilygo-t-call-v1.4',
          fw_version: '1.0.0',
          ip_address: '192.168.1.50',
          wifi_rssi: -62,
          free_heap: 215000,
          uptime_sec: 3600,
          active: true,
          last_seen: '2026-10-18T12:00:00Z',
          created_at: '2026-10-18T10:00:00Z',
          connected: true,
          ws_connected: true,
          imsi: '001010000000001',
          imei: '860000000000001',
          net_name: 'VODAFONE',
          signal: 85,
          signal_dbm: -63,
          battery_mv: 4120,
          battery_pct: 92,
        },
      ]),
      provisionEsp32Node: vi.fn().mockResolvedValue({
        ok: true,
        node_id: 'tcall-01',
        phone_id: '1000000010',
        label: 'Remote SIM #1',
        board: 'lilygo-t-call-v1.4',
        api_key: 'secret-token-xyz',
        device_path: 'esp32://tcall-01',
        config_h: '#define NODE_ID "tcall-01"\n#define NODE_API_KEY "secret-token-xyz"',
        firmware_config_h: '#define NODE_ID "tcall-01"\n#define NODE_API_KEY "secret-token-xyz"',
      }),
      rotateEsp32NodeKey: vi.fn().mockResolvedValue({
        ok: true,
        node_id: 'tcall-node-01',
        api_key: 'rotated-key-999',
        config_h: '#define NODE_ID "tcall-node-01"\n#define NODE_API_KEY "rotated-key-999"',
        firmware_config_h: '#define NODE_ID "tcall-node-01"\n#define NODE_API_KEY "rotated-key-999"',
      }),
      deleteEsp32Node: vi.fn().mockResolvedValue({ ok: true, deleted: 'tcall-node-01' }),
      renameEsp32Node: vi.fn().mockResolvedValue({
        ok: true,
        old_node_id: 'tcall-node-01',
        node_id: 'tcall-roof',
        label: 'Roof Relay',
        old_phone_id: 'tcall-node-01',
        phone_id: '6981234567',
        device_uri: 'esp32://tcall-roof',
        pushed_to_device: true,
      }),
      discoverEsp32PhoneNumber: vi.fn().mockResolvedValue({
        ok: true,
        found: true,
        node_id: 'tcall-node-01',
        phone_number: '+306981234567',
        method: 'missed_call',
        peer_phone_id: '1000000001',
        dial_target: '+301000000001',
        wrote_to_sim: false,
        applied_rename: false,
        steps: [
          { method: 'cnum', label: '1. SIM Own Number (AT+CNUM)', status: 'empty', number: null, detail: 'OK', duration_ms: 80 },
          { method: 'missed_call', label: '4. Missed Call Loopback', status: 'found', number: '+306981234567', detail: 'Captured +CLIP', duration_ms: 2100 },
        ],
      }),
      sendEsp32NodeCommand: vi.fn().mockResolvedValue({ ok: true, reply: 'OK' }),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: ApiService, useValue: apiMock }],
    });

    app = TestBed.runInInjectionContext(() => new App());
  });


  afterEach(() => {
    app.ngOnDestroy();
    vi.restoreAllMocks();
  });

  it('validates colors, signal bars, tooltips, and SIM storage percentages', () => {
    expect(app.toValidHex(null)).toBe('#3b82f6');
    expect(app.toValidHex('#10B981')).toBe('#10b981');
    expect(app.toValidHex('#abc')).toBe('#aabbcc');
    expect(app.toValidHex('invalid')).toBe('#3b82f6');

    expect(app.signalBars(null)).toBe(0);
    expect(app.signalBars(0)).toBe(0);
    expect(app.signalBars(10)).toBe(1);
    expect(app.signalBars(30)).toBe(2);
    expect(app.signalBars(50)).toBe(3);
    expect(app.signalBars(70)).toBe(4);
    expect(app.signalBars(90)).toBe(5);

    expect(app.signalTooltip({ ...sampleSim, active: false })).toContain('Inactive');
    expect(app.signalTooltip({ ...sampleSim, online: false })).toContain('Disconnected');
    expect(app.signalTooltip(sampleSim)).toContain('-63 dBm');

    expect(app.simStoragePct(sampleSim)).toBe(10);
    expect(app.simStoragePct({ ...sampleSim, sim_used: 40, sim_size: 30 })).toBe(100);
  });

  it('calculates GSM-7, homoglyph transliteration, extended chars, and UCS-2 SMS segments', () => {
    app.composeText.set('');
    expect(app.smsStats().encoding).toBe('GSM-7');
    expect(app.smsStats().length).toBe(0);

    // Extended text with gsm7TranslitMode=true transliterates to 7-bit GSM-7
    app.gsm7TranslitMode.set(true);
    app.composeText.set('Καλημέρα σας €');
    const translitGsm = app.smsStats();
    expect(translitGsm.encoding).toBe('GSM-7');
    expect(translitGsm.transliterated).toBe(true);
    expect(translitGsm.effectiveText).toContain('KAΛHMEPA');

    // Long GSM-7 (>160 chars)
    app.composeText.set('A'.repeat(200));
    expect(app.smsStats().parts).toBe(2);
    expect(app.smsStats().limitTotal).toBe(306);

    // UCS-2 single and multipart when gsm7TranslitMode=false or emoji
    app.gsm7TranslitMode.set(false);
    app.composeText.set('Καλημέρα');
    expect(app.smsStats().encoding).toBe('UCS-2');
    expect(app.smsStats().parts).toBe(1);

    app.composeText.set('Καλημέρα '.repeat(10));
    expect(app.smsStats().encoding).toBe('UCS-2');
    expect(app.smsStats().parts).toBe(2);

    // convertComposeToGsm7 strips non-GSM characters and converts extended chars
    app.composeText.set('Καλημέρα 🚀!');
    app.convertComposeToGsm7();
    expect(app.composeText()).toBe('KAΛHMEPA !');
  });

  it('computes alphanumeric peer detection, bubble metadata, TX/delivery durations, and time formatting', () => {
    app.selectedPeer.set('');
    expect(app.isAlphanumericPeer()).toBe(false);
    app.selectedPeer.set('+44 770-090-0001');
    expect(app.isAlphanumericPeer()).toBe(false);
    app.selectedPeer.set('Vodafone');
    expect(app.isAlphanumericPeer()).toBe(true);

    const msg: TimelineMessage = {
      id: 5,
      direction: 'out',
      phone_id: '1000000001',
      peer: '+447700900001',
      text: 'Test',
      timestamp: '2026-10-18T12:00:00Z',
      queued_at: '2026-10-18T12:00:00.000Z',
      sent_at: '2026-10-18T12:00:03.500Z',
      delivered_at: '2026-10-18T12:00:08.000Z',
      parts_total: 1,
      parts_received: 1,
      is_read: true,
      status: 'DeliveryOK',
    };

    expect(app.isBubbleMetaOpen(msg)).toBe(false);
    app.toggleBubbleMeta(msg);
    expect(app.isBubbleMetaOpen(msg)).toBe(true);
    app.toggleBubbleMeta(msg);
    expect(app.isBubbleMetaOpen(msg)).toBe(false);

    expect(app.calcTxDuration(msg)).toBe('3.5s');
    expect(app.calcDeliveryDuration(msg)).toBe('4.5s');
    expect(app.calcTxDuration({ ...msg, sent_at: null })).toBeNull();
    expect(app.calcDeliveryDuration({ ...msg, delivered_at: null })).toBeNull();

    expect(app.formatTime(null)).toBe('');
    expect(app.formatTime('invalid-date')).toBe('invalid-date');
    expect(app.formatTime('2026-10-18T12:00:00Z')).toContain('2026');
    expect(app.formatTime('2026-10-18T12:00:00Z')).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

    const now = new Date(2026, 9, 18, 15, 0, 0);
    expect(app.formatShortTime(null, now)).toBe('');
    expect(app.formatShortTime('nope', now)).toBe('nope');
    expect(app.formatShortTime(new Date(2026, 9, 18, 9, 5).toISOString(), now)).toBe('09:05');
    expect(app.formatShortTime(new Date(2026, 2, 7, 9, 5).toISOString(), now)).toBe('03-07');
    expect(app.formatShortTime(new Date(2025, 11, 31, 9, 5).toISOString(), now)).toBe('2025-12-31');
  });

  it('handles hardware drawer, AT log classification, SIM flush, and modem re-init', async () => {
    app.selectedSimId.set('1000000001');
    expect(app.atLogClass('ERROR: CMS 500')).toBe('err');
    expect(app.atLogClass('>> AT+CMGS')).toBe('tx');
    expect(app.atLogClass('<< Sent PDU')).toBe('rx');
    expect(app.atLogClass('normal info')).toBe('');

    await app.toggleHwDrawer();
    expect(app.hwDrawerOpen()).toBe(true);
    expect(app.hwConsoleLines()).toEqual(['AT+CMGS', 'OK']);

    await app.flushSim('1000000001');
    expect(apiMock['flushSimBuffer']).toHaveBeenCalledWith('1000000001');
    expect(app.toastMessage()).toContain('Flushed SIM');

    apiMock['flushSimBuffer'].mockResolvedValueOnce({ ok: false, deleted: 0, error: 'Busy' });
    await app.flushSim('1000000001');
    expect(app.toastMessage()).toContain('SIM flush warning: Busy');

    await app.reinitModem('1000000001');
    expect(apiMock['reinitSimModem']).toHaveBeenCalledWith('1000000001');
    expect(app.toastMessage()).toContain('Re-initializing SIM800');
  });

  it('bootstraps on ngOnInit, handles theme switching, login/logout, and SSE events', async () => {
    localStorage.setItem('raspsms_theme', 'light');
    await app.ngOnInit();
    expect(app.theme()).toBe('light');
    expect(app.user()?.username).toBe('admin');
    expect(app.selectedSimId()).toBe('1000000001');
    expect( app.currentSim()?.phone_id).toBe('1000000001');

    app.toggleTheme();
    expect(app.theme()).toBe('dark');

    // Test SSE events on active MockEventSource
    const es = MockEventSource.instances[0];
    expect(es).toBeDefined();

    await es.onmessage?.({
      data: JSON.stringify({ type: 'modem_log', phone_id: '1000000001', line: 'AT+CSQ' }),
    });
    expect(app.hwConsoleLines()).toContain('AT+CSQ');

    app.timeline.set([
      {
        id: -1,
        direction: 'out',
        phone_id: '1000000001',
        peer: '+447700900001',
        text: 'Queued',
        timestamp: '2026-10-18T12:00:00Z',
        parts_total: 1,
        parts_received: 1,
        is_read: true,
        status: 'Queued',
        optimistic: true,
      },
    ]);
    await es.onmessage?.({
      data: JSON.stringify({ type: 'outbound_transmitting', phone_id: '1000000001', outbound_id: -1 }),
    });
    expect(app.timeline()[0].transmitting).toBe(true);

    app.selectedPeer.set('+447700900001');
    app.activeTab.set('compliance');
    await es.onmessage?.({
      data: JSON.stringify({ type: 'inbox_new', phone_id: '1000000001', sender: '+447700900001' }),
    });
    expect(app.toastMessage()).toContain('New SMS on 1000000001');

    await es.onmessage?.({
      data: JSON.stringify({
        type: 'sent_status',
        phone_id: '1000000001',
        status: 'DeliveryOK',
        destination: '+447700900001',
      }),
    });
    expect(app.toastMessage()).toContain('SMS delivered');

    await es.onmessage?.({
      data: JSON.stringify({
        type: 'sent_status',
        phone_id: '1000000001',
        status: 'SendingError',
        destination: '+447700900001',
      }),
    });
    expect(app.toastMessage()).toContain('SMS failed');

    // Logout & Login
    await app.doLogout();
    expect(app.user()).toBeNull();

    app.loginUsername = 'admin';
    app.loginPassword = 'secret';
    await app.doLogin();
    expect(app.user()?.username).toBe('admin');

    // Failed login
    apiMock['login'].mockRejectedValueOnce({ error: { detail: 'Bad password' } });
    await app.doLogin();
    expect(app.loginError()).toBe('Bad password');
  });

  it('manages threads, sending SMS, retrying, single/bulk message delete, and single/bulk thread delete', async () => {
    await app.ngOnInit();
    await app.selectSim('1000000001');
    await app.selectThread('+447700900001');
    expect(app.selectedPeer()).toBe('+447700900001');
    expect(app.timeline().length).toBe(1);

    app.onThreadSearchChange('cosm');
    app.clearThreadSearch();
    expect(app.threadSearch).toBe('');

    await app.markSimAllRead();
    expect(apiMock['markAllRead']).toHaveBeenCalledWith('1000000001');

    // Start new conversation & send SMS
    app.startNewConversation();
    expect(app.composingNew()).toBe(true);
    await app.sendCurrentSms(); // empty -> toast error
    expect(app.toastMessage()).toContain('required');

    app.newRecipient = '+447700900001';
    app.composeText.set('Test message');
    await app.sendCurrentSms();
    expect(apiMock['sendMessage']).toHaveBeenCalledWith('1000000001', '+447700900001', 'Test message', true);

    // Failed send marks optimistic message as SendingError
    apiMock['sendMessage'].mockRejectedValueOnce({ error: { detail: 'Modem offline' } });
    app.composeText.set('Will fail');
    await app.sendCurrentSms();
    expect(app.toastMessage()).toBe('Modem offline');

    // Retry message
    await app.retryMessage(app.timeline()[0]);
    expect(apiMock['sendMessage']).toHaveBeenCalled();

    // Delete single message (optimistic, multipart in, normal)
    const optMsg: TimelineMessage = { ...app.timeline()[0], id: -99, optimistic: true };
    app.timeline.set([optMsg]);
    await app.deleteMsg(optMsg);
    expect(app.timeline().length).toBe(0);

    const multiMsg: TimelineMessage = { ...optMsg, id: 20, optimistic: false, direction: 'in', part_ids: [20, 21] };
    await app.deleteMsg(multiMsg);
    expect(apiMock['bulkDeleteMessages']).toHaveBeenCalledWith([20, 21], []);

    const normalMsg: TimelineMessage = { ...optMsg, id: 22, optimistic: false, direction: 'out' };
    await app.deleteMsg(normalMsg);
    expect(apiMock['deleteMessage']).toHaveBeenCalledWith('out', 22);

    // Bulk message selection & deletion
    app.timeline.set([
      { ...normalMsg, id: 101, direction: 'in', part_ids: [101, 102] },
      { ...normalMsg, id: 103, direction: 'out' },
    ]);
    app.toggleMsgSelectMode();
    expect(app.msgSelectMode()).toBe(true);
    app.toggleMsgSelection(app.timeline()[0]);
    expect(app.isMsgSelected(app.timeline()[0])).toBe(true);
    app.selectAllMessages();
    expect(app.selectedMsgKeys().length).toBe(2);

    vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    await app.deleteSelectedMessages();
    expect(apiMock['bulkDeleteMessages']).toHaveBeenCalledWith([101, 102], [103]);

    // Thread selection & deletion
    app.toggleThreadSelectMode();
    app.toggleThreadSelection('+447700900001');
    expect(app.isThreadSelected('+447700900001')).toBe(true);
    app.selectAllThreads();
    app.selectAllThreads(); // re-selects all
    await app.deleteSelectedThreads();
    expect(apiMock['bulkDeleteThreads']).toHaveBeenCalledWith('1000000001', ['+447700900001']);

    app.selectedPeer.set('+447700900001');
    await app.deleteCurrentThread();
    expect(apiMock['deleteThread']).toHaveBeenCalledWith('1000000001', '+447700900001');
  });

  it('handles tabs, compliance search, SIM settings, system/udev controls, and user management', async () => {
    await app.ngOnInit();

    await app.switchTab('compliance');
    app.onComplianceSearchChange('test');
    app.clearComplianceSearch();
    expect(apiMock['listComplianceLogs']).toHaveBeenCalled();

    await app.switchTab('settings');
    expect(app.splitEmails('a@b.com, c@d.com , ')).toEqual(['a@b.com', 'c@d.com']);
    await app.saveSimSettings(sampleSim);
    expect(apiMock['updateSim']).toHaveBeenCalled();
    await app.sendTestEmail(sampleSim);
    expect(apiMock['testForward']).toHaveBeenCalledWith('1000000001');

    // System tab & segmented sub-tabs (Go Agents | ESP32 Nodes | Logs)
    await app.switchTab('system');
    expect(apiMock['getSystemOverview']).toHaveBeenCalled();
    expect(app.systemTab()).toBe('agents');
    expect(app.agents().length).toBe(1);
    expect(app.agentModems().length).toBe(1);
    expect(app.agentProfileSims().length).toBe(1);

    // Go Agent enrollment tokens, scan, key rotation, discovery, logs, and deletion
    app.showCreateAgentToken.set(true);
    app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(app.showCreateAgentToken()).toBe(false);

    app.newAgentTokenLabel = 'Pi Rack 2';
    await app.createEnrollmentToken();
    expect(apiMock['createAgentToken']).toHaveBeenCalled();
    expect(app.generatedAgentCmd()).toContain('agt_enroll_secret');
    await app.copyGeneratedAgentCmd();
    await app.revokeEnrollmentToken(1);
    expect(apiMock['revokeAgentToken']).toHaveBeenCalledWith(1);

    await app.scanAgentHost('rpi-01');
    expect(apiMock['scanAgent']).toHaveBeenCalledWith('rpi-01');

    await app.rotateAgentApiKey('rpi-01');
    expect(apiMock['rotateAgentKey']).toHaveBeenCalledWith('rpi-01');
    expect(app.generatedAgentCmd()).toContain('agt_new_key');

    await app.runDiscoverAgentModemNumber(sampleAgentModem);
    expect(apiMock['discoverAgentModemNumber']).toHaveBeenCalledWith('rpi-01', '001010000000001', expect.any(Object));
    expect(app.agentDiscoverResult()?.phone_number).toBe('+306980000001');

    await app.runSimServiceAction('1000000001', 'restart');
    expect(apiMock['simServiceAction']).toHaveBeenCalledWith('1000000001', 'restart');

    await app.openAgentLogs('rpi-01');
    expect(app.systemTab()).toBe('logs');
    expect(app.logSource).toBe('agent:rpi-01');

    await app.openSimLogs('1000000001');
    expect(app.systemTab()).toBe('logs');
    expect(app.logSource).toBe('sim:1000000001');

    await app.setSystemTab('esp32');
    app.showProvisionEsp32.set(true);
    app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(app.showProvisionEsp32()).toBe(false);

    vi.spyOn(globalThis, 'confirm').mockReturnValueOnce(true);
    await app.removeAgentHost(sampleAgentHost);
    expect(apiMock['deleteAgent']).toHaveBeenCalledWith('rpi-01');

    // SSE agent_status event triggers refresh
    const es = MockEventSource.instances[0];
    await es.onmessage?.({ data: JSON.stringify({ type: 'agent_status', agent_id: 'rpi-01', online: true }) });
    expect(apiMock['listAgents']).toHaveBeenCalled();

    // Users tab
    await app.switchTab('users');
    app.toggleNewUserSim('1000000001');
    expect(app.newUserSims()).toEqual(['1000000001']);
    app.toggleNewUserSim('1000000001');
    expect(app.newUserSims()).toEqual([]);

    await app.createNewUser(); // invalid short password
    app.newUserUsername = 'alice';
    app.newUserPassword = 'password123';
    await app.createNewUser();
    expect(apiMock['createUser']).toHaveBeenCalled();

    const u: ManagedUser = {
      id: 2,
      username: 'alice',
      role: 'user',
      is_active: true,
      created_at: '2026-10-18',
      allowed_sims: [],
    };
    await app.toggleManagedUserSim(u, '1000000001');
    expect(apiMock['updateUser']).toHaveBeenCalledWith(2, { allowed_sims: ['1000000001'] });

    await app.removeUser(u);
    expect(apiMock['deleteUser']).toHaveBeenCalledWith(2);

    app.curPass = 'oldpass';
    app.newPass = 'newpass123';
    await app.updateOwnPassword();
    expect(apiMock['changePassword']).toHaveBeenCalledWith('oldpass', 'newpass123');
  });

  it('manages Premade / Carrier Quick SMS templates, carrier sorting, filling, and 1-click sending', async () => {
    await app.ngOnInit();
    // sampleSim has net_name: 'VODAFONE', so Vodafone template (id: 2) should sort before T-Mobile (id: 1)
    const sorted = app.sortedSmsTemplates();
    expect(sorted.length).toBe(2);
    expect(sorted[0].carrier).toBe('VODAFONE');
    expect(app.isTemplateCarrierMatch(sorted[0])).toBe(true);
    expect(app.isTemplateCarrierMatch(sorted[1])).toBe(false);

    // Open & close modal
    app.openPremadeModal();
    expect(app.showPremadeModal()).toBe(true);
    app.closePremadeModal();
    expect(app.showPremadeModal()).toBe(false);

    // Create template (validation + success)
    await app.saveSmsTemplate();
    expect(app.toastMessage()).toContain('required');

    app.tplLabel = 'Custom Balance';
    app.tplCarrier = 'VODAFONE';
    app.tplDestination = '1252';
    app.tplBody = 'Y';
    app.tplSortOrder = 15;
    await app.saveSmsTemplate();
    expect(apiMock['createSmsTemplate']).toHaveBeenCalledWith({
      label: 'Custom Balance',
      carrier: 'VODAFONE',
      destination: '1252',
      body: 'Y',
      sort_order: 15,
    });

    // Edit existing template
    app.startEditTemplate(sorted[0]);
    expect(app.editingTemplateId()).toBe(2);
    app.tplBody = 'BAL';
    await app.saveSmsTemplate();
    expect(apiMock['updateSmsTemplate']).toHaveBeenCalledWith(2, {
      label: 'Vodafone Balance',
      carrier: 'VODAFONE',
      destination: '1252',
      body: 'BAL',
      sort_order: 20,
    });

    // Delete template
    vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    app.startEditTemplate(sorted[1]);
    await app.removeSmsTemplate(sorted[1]);
    expect(apiMock['deleteSmsTemplate']).toHaveBeenCalledWith(1);
    expect(app.editingTemplateId()).toBeNull();

    // Fill template with destination and without destination
    app.selectedPeer.set('');
    app.composingNew.set(false);
    app.fillPremadeTemplate(sorted[0], true);
    expect(app.composeText()).toBe('Y');
    expect(app.composingNew()).toBe(true);
    expect(app.newRecipient).toBe('1252');

    app.selectedPeer.set('');
    app.composingNew.set(false);
    app.fillPremadeTemplate({ id: 9, label: 'Generic', carrier: '', destination: '', body: 'Hello', sort_order: 99 });
    expect(app.composingNew()).toBe(true);
    expect(app.composeText()).toBe('Hello');

    // 1-click send premade template (missing destination vs valid shortcode destination)
    app.selectedPeer.set('');
    app.composingNew.set(false);
    app.newRecipient = '';
    await app.sendPremadeTemplateNow(
      { id: 9, label: 'Generic', carrier: '', destination: '', body: 'Hello', sort_order: 99 },
      true
    );
    expect(app.toastMessage()).toContain('Please enter a recipient number');

    apiMock['sendMessage'].mockResolvedValueOnce({ ok: true, destination: '1252', id: 100 });
    await app.sendPremadeTemplateNow(sorted[0], true);
    expect(apiMock['sendMessage']).toHaveBeenCalledWith('1000000001', '1252', 'Y', true);
    expect(app.selectedPeer()).toBe('1252');

    // Mobile back navigation (closeMobileChat)
    app.composingNew.set(true);
    app.closeMobileChat();
    expect(app.composingNew()).toBe(false);
    expect(app.selectedPeer()).toBe('');
  });

  it('handles Google Messages Menu Drawer, avatars, Contact Picker, PWA install, and Web Push notifications', async () => {
    localStorage.setItem(
      'raspsms_contacts',
      JSON.stringify({ '+447700900001': 'John Doe' })
    );
    await app.ngOnInit();


    // Contact name resolution & phone-number detection (monospace rendering)
    expect(app.displayPeerName('+447700900001')).toBe('John Doe');
    expect(app.displayPeerName('Vodafone')).toBe('Vodafone');
    expect(app.isPhoneLike('+447700900001')).toBe(true);
    expect(app.isPhoneLike('1252')).toBe(true);
    expect(app.isPhoneLike('+44 7700-900 001')).toBe(true);
    expect(app.isPhoneLike('Vodafone')).toBe(false);
    expect(app.isPhoneLike('')).toBe(false);
    expect(app.isPhoneLike(null)).toBe(false);

    // Slide-out Menu Drawer navigation & technical telemetry toggle
    app.menuOpen.set(true);
    await app.switchTabFromMenu('settings');
    expect(app.menuOpen()).toBe(false);
    expect(app.activeTab()).toBe('settings');

    app.menuOpen.set(true);
    app.openPremadeFromMenu();
    expect(app.menuOpen()).toBe(false);
    expect(app.showPremadeModal()).toBe(true);
    app.closePremadeModal();

    app.menuOpen.set(true);
    await app.openHwDrawerFromMenu();
    expect(app.menuOpen()).toBe(false);
    expect(app.activeTab()).toBe('messages');
    expect(app.hwDrawerOpen()).toBe(true);

    expect(app.showTechnicalInfo()).toBe(false);
    app.toggleShowTechnicalInfo();
    expect(app.showTechnicalInfo()).toBe(true);
    expect(localStorage.getItem('raspsms_show_tech')).toBe('1');
    app.toggleShowTechnicalInfo();
    expect(app.showTechnicalInfo()).toBe(false);

    // URL-safe Base64 to Uint8Array conversion for VAPID applicationServerKey
    const vapidBytes = app.urlBase64ToUint8Array('AQIDBA');
    expect(Array.from(vapidBytes)).toEqual([1, 2, 3, 4]);

    // Deep-link opening from push notification click
    await app.openFromNotification('1000000001', '+447700900001');
    expect(app.activeTab()).toBe('messages');
    expect(app.selectedSimId()).toBe('1000000001');
    expect(app.selectedPeer()).toBe('+447700900001');

    // PWA beforeinstallprompt & installPwa()
    let promptCalled = false;
    (app as any).deferredInstallPrompt = {
      prompt: () => {
        promptCalled = true;
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    };
    app.canInstallPwa.set(true);
    await app.installPwa();
    expect(promptCalled).toBe(true);
    expect(app.canInstallPwa()).toBe(false);

    // Android Contact Picker API integration
    (navigator as any).contacts = {
      select: vi.fn().mockResolvedValue([{ name: ['Maria K'], tel: ['+44 770-090-0222'] }]),
    };
    await app.pickContactForRecipient();
    expect(app.newRecipient).toBe('+447700900222');
    expect(app.displayPeerName('+447700900222')).toBe('Maria K');

    // Web Push subscribe & unsubscribe flow
    app.pushSupported.set(false);
    await app.togglePushSubscription();
    expect(app.toastMessage()).toContain('Web Push requires HTTPS');

    const fakeSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1',
      toJSON: () => ({ keys: { p256dh: 'p256dh-val', auth: 'auth-val' } }),
      unsubscribe: vi.fn().mockResolvedValue(true),
    };
    const fakePushManager = {
      getSubscription: vi.fn().mockResolvedValue(null),
      subscribe: vi.fn().mockResolvedValue(fakeSub),
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: fakePushManager }) },
    });
    app.pushSupported.set(true);
    await app.togglePushSubscription();
    expect(apiMock['subscribePush']).toHaveBeenCalled();
    expect(app.pushSubscribed()).toBe(true);

    fakePushManager.getSubscription.mockResolvedValueOnce(fakeSub);
    await app.togglePushSubscription();
    expect(apiMock['unsubscribePush']).toHaveBeenCalledWith('https://fcm.googleapis.com/fcm/send/sub-1');
    expect(app.pushSubscribed()).toBe(false);

    // Web Push test notification
    await app.sendTestPushNotification();
    expect(apiMock['sendTestPush']).toHaveBeenCalled();
    expect(app.toastMessage()).toContain('Sent test notification');

    apiMock['sendTestPush'].mockResolvedValueOnce({ ok: false, sent: 0, detail: 'No subs' });
    await app.sendTestPushNotification();
    expect(app.toastMessage()).toContain('No subs');

    // Push belongs to the login: registered again after a login or a password change, removed at logout
    fakePushManager.getSubscription.mockResolvedValue(null);
    apiMock['subscribePush'].mockClear();
    await app.refreshPushStatus();
    expect(apiMock['subscribePush']).not.toHaveBeenCalled();
    expect(app.pushSubscribed()).toBe(false);

    fakePushManager.getSubscription.mockResolvedValue(fakeSub);
    await app.refreshPushStatus();
    expect(apiMock['subscribePush']).toHaveBeenCalledTimes(1);
    expect(app.pushSubscribed()).toBe(true);

    await app.updateOwnPassword();
    await vi.waitFor(() => expect(apiMock['subscribePush']).toHaveBeenCalledTimes(2));

    apiMock['unsubscribePush'].mockClear();
    await app.doLogout();
    expect(apiMock['unsubscribePush']).toHaveBeenCalledWith(fakeSub.endpoint);
    expect(app.pushSubscribed()).toBe(false);
  });

  it('reconnects after an error answer and shows the login page when the login has ended', async () => {
    await app.ngOnInit();
    vi.useFakeTimers();
    try {
      const all = MockEventSource.instances as any[];
      const fail = async (readyState: number) => {
        Object.assign(all[all.length - 1], { readyState }).onerror();
        await vi.advanceTimersByTimeAsync(5000);
      };
      const count = all.length;

      // Broken connection: the browser reconnects by itself
      await fail(0);
      expect(all.length).toBe(count);

      // 502 while the backend restarts: connect again and load what was missed
      await fail(2);
      expect(all.length).toBe(count + 1);
      apiMock['listThreads'].mockClear();
      all[count].onopen();
      await vi.advanceTimersByTimeAsync(0);
      expect(apiMock['listThreads']).toHaveBeenCalledTimes(1);

      // 401: the login has ended
      apiMock['me'].mockRejectedValueOnce({ status: 401 });
      await fail(2);
      expect(all.length).toBe(count + 1);
      expect(app.user()).toBeNull();
      expect(app.loginError()).toContain('Your login has ended');
    } finally {
      vi.useRealTimers();
    }
  });

  it('handles LILYGO T-Call ESP32 nodes, USSD dialer, raw AT commands, hard reset, and ESP32 SSE events', async () => {
    await app.ngOnInit();
    app.selectedSimId.set('1000000001');

    // Hardware console: hard reset, USSD, and raw AT command
    await app.hardResetModem('1000000001');
    expect(apiMock['hardResetSimModem']).toHaveBeenCalledWith('1000000001');
    expect(app.toastMessage()).toContain('Hard reset triggered on 1000000001');

    app.ussdCodeInput = '*110#';
    await app.runUssdCommand('1000000001');
    expect(apiMock['sendSimUssd']).toHaveBeenCalledWith('1000000001', '*110#');
    expect(app.hwCommandOutput()).toContain('Balance: 12.50 EUR');

    app.rawAtInput = 'AT+CSQ';
    await app.runRawAtCommand('1000000001');
    expect(apiMock['sendSimAtCommand']).toHaveBeenCalledWith('1000000001', 'AT+CSQ');
    expect(app.hwCommandOutput()).toContain('+CSQ: 24,0');

    // System tab loads ESP32 nodes
    await app.switchTab('system');
    expect(apiMock['listEsp32Nodes']).toHaveBeenCalled();
    expect(app.esp32Nodes().length).toBe(1);
    expect(app.esp32Nodes()[0].node_id).toBe('tcall-node-01');

    // Provision ESP32 node (missing fields validation + success)
    await app.provisionNewEsp32Node();
    expect(app.toastMessage()).toContain('required');

    app.newEsp32NodeId = 'tcall-01';
    app.newEsp32Label = 'Remote SIM #1';
    await app.provisionNewEsp32Node();
    expect(apiMock['provisionEsp32Node']).toHaveBeenCalled();
    expect(app.esp32GeneratedConfigH()).toContain('#define NODE_ID "tcall-01"');

    // Copy config.h snippet
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    await app.copyEsp32ConfigH();
    expect(app.toastMessage()).toContain('Copied firmware config.h');

    // Rotate ESP32 API key and delete node
    await app.rotateEsp32Key('tcall-node-01');
    expect(apiMock['rotateEsp32NodeKey']).toHaveBeenCalledWith('tcall-node-01');
    expect(app.esp32GeneratedConfigH()).toContain('rotated-key-999');

    // Rename & Phone Number Discovery workflow
    app.openRenameEsp32Panel(app.esp32Nodes()[0]);
    app.renameEsp32Label = 'Roof Relay';
    app.renameEsp32NewNodeId = 'tcall-roof';
    app.renameEsp32PhoneId = '6981234567';
    await app.submitRenameEsp32Node();
    expect(apiMock['renameEsp32Node']).toHaveBeenCalledWith('tcall-node-01', {
      new_node_id: 'tcall-roof',
      label: 'Roof Relay',
      phone_id: '6981234567',
      push_to_device: true,
    });

    app.openDiscoverEsp32Panel(app.esp32Nodes()[0]);
    await app.runDiscoverEsp32Number();
    expect(apiMock['discoverEsp32PhoneNumber']).toHaveBeenCalledWith('tcall-node-01', expect.objectContaining({
      allow_ussd: true,
      allow_call: true,
      allow_sms: true,
    }));
    expect(app.discoverResult()?.phone_number).toBe('+306981234567');
    await app.applyDiscoveredNumberToNode(app.esp32Nodes()[0], '+306981234567');
    expect(apiMock['renameEsp32Node']).toHaveBeenCalledWith('tcall-node-01', expect.objectContaining({
      phone_id: '6981234567',
    }));

    vi.spyOn(globalThis, 'confirm').mockReturnValue(true);
    await app.removeEsp32Node(app.esp32Nodes()[0], false);
    expect(apiMock['deleteEsp32Node']).toHaveBeenCalledWith('tcall-node-01', false);

    await app.removeEsp32Node(app.esp32Nodes()[0]);
    expect(apiMock['deleteEsp32Node']).toHaveBeenCalledWith('tcall-node-01', true);

    await app.deleteSimWorker(app.sims()[0]);
    expect(apiMock['deleteSim']).toHaveBeenCalledWith(app.sims()[0].phone_id);

    // SSE events for ESP32 status, telemetry, and call_ring
    const es = MockEventSource.instances[0];
    await es.onmessage?.({
      data: JSON.stringify({ type: 'esp32_status', node_id: 'tcall-node-01', online: true }),
    });
    await es.onmessage?.({
      data: JSON.stringify({ type: 'esp32_telemetry', node_id: 'tcall-node-01' }),
    });

    await es.onmessage?.({
      data: JSON.stringify({ type: 'call_ring', phone_id: '1000000001', caller: '+447700900001' }),
    });
    expect(app.toastMessage()).toContain('Incoming call');
    expect(app.toastMessage()).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  describe('log table, inspection drawers and console helpers', () => {
    const logRow = (id: number, status: string, extra: Record<string, unknown> = {}) => ({
      id,
      gammu_id: id + 100,
      phone_id: '1000000001',
      destination: '+447700900001',
      text_decoded: `msg ${id}`,
      text_sha256: 'a'.repeat(64),
      parts_count: 1,
      created_by_username: 'admin',
      queued_at: '2026-10-18T12:00:00Z',
      sent_at: null,
      delivered_at: null,
      carrier_delivery_at: null,
      current_status: status,
      status_error: 0,
      audit_trail: [],
      ...extra,
    });

    beforeEach(async () => {
      apiMock['listComplianceLogs'].mockResolvedValue([
        logRow(1, 'DeliveryOK', { delivered_at: '2026-10-18T12:00:08Z' }),
        logRow(2, 'SendingOK'),
        logRow(3, 'DeliveryPending'),
        logRow(4, 'Queued'),
        logRow(5, 'SendingError'),
        logRow(6, 'SomethingElse'),
      ]);
      await app.switchTab('compliance');
    });

    it('buckets statuses, counts them and filters the table client-side', () => {
      expect(app.complianceStatusCounts()).toEqual({ all: 6, delivered: 1, sent: 2, queued: 1, failed: 1 });
      expect(app.filteredComplianceLogs().length).toBe(6);

      app.complianceStatusFilter.set('sent');
      expect(app.filteredComplianceLogs().map((r) => r.id)).toEqual([2, 3]);
      app.complianceStatusFilter.set('failed');
      expect(app.filteredComplianceLogs().map((r) => r.id)).toEqual([5]);
      app.complianceStatusFilter.set('all');

      expect(app.statusTone('DeliveryOK')).toBe('tone-ok');
      expect(app.statusTone('DeliveryPending')).toBe('tone-info');
      expect(app.statusTone('Queued')).toBe('tone-warn');
      expect(app.statusTone('Error')).toBe('tone-err');
      expect(app.statusTone('Received')).toBe('tone-off');
      expect(app.statusTone(null)).toBe('tone-off');
      expect(app.isFailedStatus('DeliveryFailed')).toBe(true);
      expect(app.isFailedStatus('DeliveryOK')).toBe(false);
    });

    it('opens, steps through and closes the log inspection drawer', () => {
      expect(app.inspectedLog()).toBeNull();
      app.inspectLog(app.filteredComplianceLogs()[1]);
      expect(app.inspectedLog()?.id).toBe(2);
      expect(app.deliveredAt(app.complianceLogs()[0])).toBe('2026-10-18T12:00:08Z');
      expect(app.deliveredAt(app.inspectedLog()!)).toBeNull();

      expect(app.canStepLog(-1)).toBe(true);
      expect(app.stepInspectedLog(1)).toBe(true);
      expect(app.inspectedLogId()).toBe(3);

      // Keyboard navigation (ignored while typing in inputs)
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      expect(app.inspectedLogId()).toBe(4);
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'k' }));
      expect(app.inspectedLogId()).toBe(3);
      const input = document.createElement('input');
      const typingEvent = new KeyboardEvent('keydown', { key: 'ArrowDown' });
      Object.defineProperty(typingEvent, 'target', { value: input });
      app.onGlobalKeydown(typingEvent);
      expect(app.inspectedLogId()).toBe(3);

      // Filtering hides the inspected row -> stepping restarts from the edges
      app.complianceStatusFilter.set('failed');
      expect(app.canStepLog(1)).toBe(true);
      expect(app.stepInspectedLog(1)).toBe(true);
      expect(app.inspectedLogId()).toBe(5);
      expect(app.canStepLog(1)).toBe(false);
      expect(app.stepInspectedLog(1)).toBe(false);

      // Clicking the selected row toggles the drawer, Esc closes it
      app.inspectLog(app.inspectedLog()!);
      expect(app.inspectedLog()).toBeNull();
      app.inspectLog(app.filteredComplianceLogs()[0]);
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(app.inspectedLog()).toBeNull();

      app.complianceStatusFilter.set('queued');
      app.complianceLogs.set([]);
      expect(app.canStepLog(1)).toBe(false);
      expect(app.stepInspectedLog(-1)).toBe(false);
    });

    it('formats elapsed durations between timestamps', () => {
      expect(app.elapsed(null, '2026-10-18T12:00:00Z')).toBeNull();
      expect(app.elapsed('2026-10-18T12:00:05Z', '2026-10-18T12:00:00Z')).toBeNull();
      expect(app.elapsed('2026-10-18T12:00:00Z', '2026-10-18T12:00:04.5Z')).toBe('4.5s');
      expect(app.elapsed('2026-10-18T12:00:00Z', '2026-10-18T12:02:03Z')).toBe('2m 03s');
      expect(app.elapsed('2026-10-18T12:00:00Z', '2026-10-18T14:05:00Z')).toBe('2h 05m');
    });

    it('drives the messages inspector drawer and SIM helpers', async () => {
      await app.ngOnInit();
      await app.selectThread('+447700900001');
      const msg = app.timeline()[0];

      app.inspectMessage(msg);
      expect(app.hwDrawerOpen()).toBe(true);
      expect(app.inspectorTab()).toBe('message');
      expect(app.inspectedMsg()?.id).toBe(msg.id);
      expect(app.isInspected(msg)).toBe(true);

      app.activeTab.set('messages');
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(app.hwDrawerOpen()).toBe(false);
      expect(app.inspectedMsg()).toBeNull();
      expect(app.isInspected(msg)).toBe(false);

      // Esc with nothing open is a no-op
      const ev = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
      app.onGlobalKeydown(ev);
      expect(ev.defaultPrevented).toBe(false);

      const sim = app.sims()[0];
      expect(app.simTone(sim)).toBe('tone-ok');
      expect(app.simTone({ ...sim, online: false })).toBe('tone-err');
      expect(app.simTone({ ...sim, active: false })).toBe('tone-off');
      expect(app.simStateCode(sim)).toBe('ONLINE');
      expect(app.simStateCode({ ...sim, online: false })).toBe('OFFLINE');
      expect(app.simStateCode({ ...sim, active: false })).toBe('OFF');
      expect(app.serviceTone(sim)).toBe('tone-ok');
      expect(app.serviceTone({ ...sim, service_active: 'activating' })).toBe('tone-warn');
      expect(app.serviceTone({ ...sim, service_active: 'failed' })).toBe('tone-err');
      expect(app.serviceTone({ ...sim, service_active: 'inactive' })).toBe('tone-off');
      expect(app.signalSummary(sim)).toBe('-63 dBm · CSQ 25/31 · 85%');
      expect(app.signalSummary({ ...sim, online: false })).toBe('offline');
      expect(app.powerLabel({ power_source: 'LiPo', charging: false, usb_power: true })).toBe('LiPo');
      expect(app.powerLabel({ charging: true })).toBe('USB (charging)');
      expect(app.powerLabel({ usb_power: false })).toBe('Battery');
      expect(app.powerLabel({})).toBe('USB');
      expect(app.totalUnread()).toBe(1);
      expect(app.onlineSimCount()).toBe(1);
    });

    it('routes sidebar SIM selection by active view and closes overlays with Esc', async () => {
      await app.selectSimFromNav('1000000001');
      expect(app.complianceSimFilter).toBe('1000000001');
      expect(apiMock['listComplianceLogs']).toHaveBeenLastCalledWith('1000000001', '');

      app.activeTab.set('settings');
      app.menuOpen.set(true);
      await app.selectSimFromNav('1000000001');
      expect(app.menuOpen()).toBe(false);
      expect(app.activeTab()).toBe('messages');
      expect(app.selectedSimId()).toBe('1000000001');

      app.openPremadeModal();
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(app.showPremadeModal()).toBe(false);

      app.menuOpen.set(true);
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(app.menuOpen()).toBe(false);
    });

    it('copies values to the clipboard with feedback', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      await app.copyText('abc', 'SHA-256');
      expect(writeText).toHaveBeenCalledWith('abc');
      expect(app.toastMessage()).toBe('Copied SHA-256');

      writeText.mockRejectedValueOnce(new Error('denied'));
      await app.copyText('abc', 'SHA-256');
      expect(app.toastMessage()).toBe('Could not copy SHA-256');
    });

    it('manages phone number profiles (create, edit, rename, attach Go Agent/ESP32, detach, delete) via Profile Drawer', async () => {
      await app.ngOnInit();
      const agentSim = app.sims()[0];
      expect(app.profileDeviceType(agentSim)).toBe('agent');
      expect(app.profileDeviceType({ is_esp32: false, device_path: 'esp32://tcall-01' })).toBe('esp32');
      expect(app.profileDeviceType({ is_esp32: false, device_path: 'agent://rpi-01/imsi1' })).toBe('agent');
      expect(app.profileDeviceType({ is_esp32: false, device_path: '' })).toBe('none');
      expect(app.profileDeviceType(null)).toBe('none');
      expect(app.simStateCode({ ...agentSim, device_path: '', is_esp32: false, is_agent: false, device_type: 'none' })).toBe('NO DEVICE');
      expect(app.simTone({ ...agentSim, device_path: '', is_esp32: false, is_agent: false, device_type: 'none' })).toBe('tone-off');

      // Switch to Profiles tab -> loads sims, esp32 nodes, agent modems
      await app.switchTab('profiles');
      expect(app.activeTab()).toBe('profiles');
      expect(apiMock['listEsp32Nodes']).toHaveBeenCalled();
      expect(apiMock['listAgents']).toHaveBeenCalled();

      // Create new profile (validation + detached creation + forwarding)
      await app.openNewProfileDrawer();
      expect(app.profileDrawerMode()).toBe('create');
      expect(app.profileDrawerOpen()).toBe(true);
      await app.saveProfileDrawer();
      expect(app.toastMessage()).toContain('Phone number is required');

      app.profileFormPhoneId = '6980000001';
      app.profileFormLabel = 'Spare Number';
      app.profileFormForwardEmails = 'ops@example.com';
      app.profileFormDeviceType = 'none';
      await app.saveProfileDrawer();
      expect(apiMock['createSim']).toHaveBeenCalledWith(
        expect.objectContaining({ phone_id: '6980000001', label: 'Spare Number', device_type: 'none' })
      );
      expect(apiMock['updateSim']).toHaveBeenCalledWith(
        '6980000001',
        expect.objectContaining({ forward_emails: ['ops@example.com'] })
      );
      expect(app.profileDrawerOpen()).toBe(false);

      // Open Attach device from Messages -> switches to Profiles and opens drawer
      app.activeTab.set('messages');
      await app.openAttachDevicePanel(agentSim);
      expect(app.activeTab()).toBe('profiles');
      expect(app.profileDrawerMode()).toBe('edit');
      expect(app.editingProfileSim()?.phone_id).toBe('1000000001');
      expect(app.profileFormDeviceType).toBe('agent');

      // Test sendTestEmail saves live drawer fields first
      app.profileFormForwardEmails = 'alerts@example.com';
      await app.sendTestEmail(agentSim);
      expect(apiMock['updateSim']).toHaveBeenCalledWith(
        '1000000001',
        expect.objectContaining({ forward_emails: ['alerts@example.com'] })
      );
      expect(apiMock['testForward']).toHaveBeenCalledWith('1000000001');

      // Switch to ESP32 target via segmented control
      app.setProfileFormDeviceType('esp32');
      expect(app.profileFormEsp32Mode).toBe('existing');
      expect(app.profileFormEsp32NodeId).toBe('tcall-node-01');
      expect(app.selectedProfileFormEsp32Node()?.node_id).toBe('tcall-node-01');

      // Escape closes profile drawer
      app.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(app.profileDrawerOpen()).toBe(false);

      // Attach from ESP32 node row -> opens Profiles drawer pre-filled with that node, rename + save
      await app.openAttachFromEsp32Node(app.esp32Nodes()[0]);
      expect(app.activeTab()).toBe('profiles');
      expect(app.profileFormDeviceType).toBe('esp32');
      expect(app.profileFormEsp32NodeId).toBe('tcall-node-01');
      app.profileFormPhoneId = '6989999999';
      await app.saveProfileDrawer();
      expect(apiMock['renamePhoneProfile']).toHaveBeenCalledWith('1000000001', '6989999999');
      expect(apiMock['attachProfileDevice']).toHaveBeenCalledWith(
        '6989999999',
        expect.objectContaining({
          device_type: 'esp32',
          esp32_node_id: 'tcall-node-01',
          create_new_node: false,
          remove_empty_placeholder: true,
        })
      );
      expect(app.toastMessage()).toContain('Renamed 1000000001 → 6989999999');
      expect(app.profileDrawerOpen()).toBe(false);

      // Provision new ESP32 node inline -> displays generated config.h
      apiMock['attachProfileDevice'].mockResolvedValueOnce({
        ok: true,
        phone_id: '1000000001',
        old_device_type: 'agent',
        device_type: 'esp32',
        old_device_path: 'agent://rpi-01/001010000000001',
        device_path: 'esp32://tcall-fresh',
        created_node: true,
        config_h: '#define TCALL_NODE_ID "tcall-fresh"',
      });
      await app.openProfileDrawer(agentSim, { deviceType: 'esp32' });
      app.profileFormEsp32Mode = 'new';
      app.profileFormEsp32NodeId = '';
      await app.saveProfileDrawer();
      expect(app.toastMessage()).toContain('Node ID');

      app.profileFormEsp32NodeId = 'tcall-fresh';
      await app.saveProfileDrawer();
      expect(app.esp32GeneratedConfigH()).toContain('tcall-fresh');

      // Attach exported Go Agent modem from agent modems table
      const espSim: SimInfo = {
        ...agentSim,
        is_esp32: true,
        is_agent: false,
        device_type: 'esp32',
        device_path: 'esp32://tcall-node-01',
        esp32_node_id: 'tcall-node-01',
      };
      app.sims.set([espSim]);
      const secondModem = {
        ...sampleAgentModem,
        agent_id: 'rpi-02',
        modem_key: '202051234567890',
        device_uri: 'agent://rpi-02/202051234567890',
        tty_path: '/dev/ttyUSB1',
        imsi: '202051234567890',
        phone_id: null,
      };
      app.agentModems.set([sampleAgentModem, secondModem]);

      apiMock['attachProfileDevice'].mockResolvedValueOnce({
        ok: true,
        phone_id: '1000000001',
        old_device_type: 'esp32',
        device_type: 'agent',
        old_device_path: 'esp32://tcall-node-01',
        device_path: 'agent://rpi-02/202051234567890',
        unbound_esp32_nodes: ['tcall-node-01'],
      });
      await app.openAttachFromAgentModem(sampleAgentModem);
      expect(app.profileFormDeviceType).toBe('agent');
      expect(app.profileFormAgentId).toBe('rpi-01');
      expect(app.profileFormModemKey).toBe('001010000000001');
      app.pickAgentModemForProfile('rpi-02::202051234567890');
      expect(app.profileFormAgentId).toBe('rpi-02');
      expect(app.profileFormModemKey).toBe('202051234567890');
      expect(app.profileFormImsi).toBe('202051234567890');

      await app.saveProfileDrawer();
      expect(apiMock['attachProfileDevice']).toHaveBeenLastCalledWith(
        '1000000001',
        expect.objectContaining({
          device_type: 'agent',
          agent_id: 'rpi-02',
          modem_key: '202051234567890',
          keep_esp32_node: true,
        })
      );
      expect(app.toastMessage()).toContain('attached AGENT');

      // Detach device via drawer 'none' mode
      apiMock['attachProfileDevice'].mockResolvedValueOnce({
        ok: true,
        phone_id: '1000000001',
        old_device_type: 'esp32',
        device_type: 'none',
        old_device_path: 'esp32://tcall-node-01',
        device_path: '',
        unbound_esp32_nodes: ['tcall-node-01'],
      });
      await app.openProfileDrawer(espSim);
      app.setProfileFormDeviceType('none');
      await app.saveProfileDrawer();
      expect(apiMock['attachProfileDevice']).toHaveBeenLastCalledWith('1000000001', {
        device_type: 'none',
        keep_esp32_node: true,
      });
      expect(app.toastMessage()).toContain('detached device');

      // Delete open profile closes drawer
      await app.openProfileDrawer(espSim);
      vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
      await app.deleteSimWorker(espSim);
      expect(app.profileDrawerOpen()).toBe(false);

      // Attach from ESP32 / Go Agent when no profiles exist opens New Profile drawer pre-filled
      apiMock['listSims'].mockResolvedValueOnce([]);
      app.sims.set([]);
      await app.openAttachFromEsp32Node(app.esp32Nodes()[0]);
      expect(app.profileDrawerMode()).toBe('create');
      expect(app.profileFormDeviceType).toBe('esp32');
      expect(app.profileFormEsp32NodeId).toBe('tcall-node-01');

      apiMock['listSims'].mockResolvedValueOnce([]);
      app.sims.set([]);
      await app.openAttachFromAgentModem(secondModem);
      expect(app.profileDrawerMode()).toBe('create');
      expect(app.profileFormDeviceType).toBe('agent');
      expect(app.profileFormAgentId).toBe('rpi-02');
      expect(app.profileFormModemKey).toBe('202051234567890');

      // Locate / Blink LED command on ESP32 node (start & stop)
      const espNode = { ...app.esp32Nodes()[0], online: true, locating: false };
      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        locating: true,
        report: 'Blinking onboard LED (GPIO 13) for 20s',
      });
      await app.locateEsp32Node(espNode);
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenLastCalledWith(
        espNode.node_id,
        'locate_blink',
        { duration_sec: 20 },
        15
      );
      expect(app.toastMessage()).toContain('Blinking onboard LED');

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        locating: false,
        report: 'Locate LED blink stopped.',
      });
      await app.locateEsp32Node({ ...espNode, locating: true });
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenLastCalledWith(
        espNode.node_id,
        'locate_blink',
        { duration_sec: 0 },
        15
      );

      // Top-level ESP32 commands (hard_reset, reboot_esp32, flush_sim) must NOT be wrapped inside 'diag'
      app.activeEsp32NodeId.set(espNode.node_id);

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'hard_reset',
        result: { type: 'cmd_result', ok: true },
      });
      await app.runEsp32Diag('hard_reset');
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenLastCalledWith(
        espNode.node_id,
        'hard_reset',
        {},
        65
      );
      expect(app.esp32CtrlOutput()).toContain('Modem Ready: YES');

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'flush_sim',
        result: { type: 'cmd_result', ok: true, deleted: 3, sim_used: 0, sim_size: 35 },
      });
      await app.runEsp32Diag('flush_sim');
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenLastCalledWith(
        espNode.node_id,
        'flush_sim',
        {},
        65
      );
      expect(app.esp32CtrlOutput()).toContain('Deleted: 3');

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'reboot_esp32',
        result: { type: 'cmd_result', ok: true },
      });
      await app.runEsp32Diag('reboot_esp32');
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenLastCalledWith(
        espNode.node_id,
        'reboot_esp32',
        {},
        65
      );
      expect(app.esp32CtrlOutput()).toContain('Reboot acknowledged');

      // Standard diag & Wi-Fi scan / AT unwrap backend { ok, result: {...} } envelope
      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'diag',
        result: { type: 'cmd_result', ok: true, action: 'full_diag', report: '=== FULL DIAG ===' },
      });
      await app.runEsp32Diag('full_diag');
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenLastCalledWith(
        espNode.node_id,
        'diag',
        { action: 'full_diag', target: app.esp32NetTarget.trim() },
        65
      );
      expect(app.esp32CtrlOutput()).toBe('=== FULL DIAG ===');

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'wifi_scan',
        result: { type: 'cmd_result', ok: true, networks: [{ ssid: 'LabWiFi', rssi: -52 }] },
      });
      await app.scanEsp32Wifi();
      expect(app.esp32ScannedNetworks().length).toBe(1);
      expect(app.esp32CtrlOutput()).toContain('LabWiFi (-52 dBm)');

      app.esp32AtInput = 'AT+BAD';
      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'at',
        result: { type: 'cmd_result', ok: false, response: 'ERROR' },
      });
      await app.runEsp32AtCommand();
      expect(app.esp32CtrlOutput()).toContain('[Result: ERROR]');

      // 2FA TOTP login challenge & setup/enable/disable flow
      apiMock['login'].mockResolvedValueOnce({ mfa_required: true, username: 'admin' });
      app.loginUsername = 'admin';
      app.loginPassword = 'strongpassword123';
      await app.doLogin();
      expect(app.loginMfaRequired()).toBe(true);

      app.loginTotpCode = '123456';
      apiMock['login'].mockResolvedValueOnce({ id: 1, username: 'admin', role: 'admin', totp_enabled: true });
      await app.doLogin();
      expect(apiMock['login']).toHaveBeenLastCalledWith('admin', 'strongpassword123', '123456');
      expect(app.loginMfaRequired()).toBe(false);

      await app.startMfaSetup();
      expect(app.mfaSetupData()?.secret).toBe('JBSWY3DPEHPK3PXP');
      app.mfaVerifyCode = '654321';
      await app.confirmEnableMfa();
      expect(app.mfaEnabled()).toBe(true);
      expect(app.mfaNewBackupCodes().length).toBe(2);

      app.mfaDisablePassword = 'strongpassword123';
      app.mfaDisableCode = '654321';
      await app.confirmDisableMfa();
      expect(app.mfaEnabled()).toBe(false);
    });

    it('preserves SIM PIN via has_sim_pin/clear_sim_pin, rotates Rescue AP key, and enforces min-8 web_pass', async () => {
      await app.ngOnInit();
      await app.loadEsp32Nodes();
      const espNode = { ...app.esp32Nodes()[0], online: true };
      app.activeEsp32NodeId.set(espNode.node_id);

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'get_config',
        result: {
          type: 'cmd_result',
          ok: true,
          firmware_version: '2.8.0-sec-hardening',
          board_rev: 13,
          wifi_ssid: 'LabWiFi',
          has_sim_pin: true,
          has_web_pass: true,
          ap_ssid: 'T-Call-Relay-tcall-node-01',
          ap_pass: 'Ab3Cd4Ef5Gh6',
          signed_ota_enforced: true,
          arduino_ota_enabled: false,
        },
      });
      await app.refreshEsp32RemoteConfig();
      expect(app.esp32Cfg.has_sim_pin).toBe(true);
      expect(app.esp32Cfg.sim_pin).toBe('');
      expect(app.esp32Cfg.ap_pass).toBe('Ab3Cd4Ef5Gh6');
      expect(app.esp32CtrlOutput()).toContain('WPA2: Ab3Cd4Ef5Gh6');
      expect(app.esp32CtrlOutput()).toContain('Signed OTA: ENFORCED');

      // Reject web_pass shorter than 8 chars before sending command
      app.esp32Cfg.web_pass = 'short77';
      const callsBefore = apiMock['sendEsp32NodeCommand'].mock.calls.length;
      await app.saveEsp32RemoteConfig();
      expect(apiMock['sendEsp32NodeCommand'].mock.calls.length).toBe(callsBefore);
      expect(app.esp32CtrlOutput()).toContain('at least 8 characters');
      app.esp32Cfg.web_pass = '';

      // Saving with blank sim_pin must NOT include sim_pin in set_config payload
      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'set_config',
        result: {
          type: 'cmd_result',
          ok: true,
          has_sim_pin: true,
          has_web_pass: true,
          ap_pass: 'Ab3Cd4Ef5Gh6',
        },
      });
      await app.saveEsp32RemoteConfig();
      const preservePayload = apiMock['sendEsp32NodeCommand'].mock.calls.at(-1)?.[2];
      expect(preservePayload).not.toHaveProperty('sim_pin');
      expect(preservePayload).not.toHaveProperty('clear_sim_pin');

      // Explicit clear_sim_pin + rotate_ap_pass updates state from device response
      app.esp32Cfg.clear_sim_pin = true;
      app.esp32Cfg.rotate_ap_pass = true;
      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'set_config',
        result: {
          type: 'cmd_result',
          ok: true,
          has_sim_pin: false,
          has_web_pass: true,
          ap_pass: 'Xy9Zw8Uv7Ts6',
        },
      });
      await app.saveEsp32RemoteConfig();
      const clearPayload = apiMock['sendEsp32NodeCommand'].mock.calls.at(-1)?.[2];
      expect(clearPayload).toMatchObject({ clear_sim_pin: true, rotate_ap_pass: true });
      expect(app.esp32Cfg.has_sim_pin).toBe(false);
      expect(app.esp32Cfg.clear_sim_pin).toBe(false);
      expect(app.esp32Cfg.rotate_ap_pass).toBe(false);
      expect(app.esp32Cfg.ap_pass).toBe('Xy9Zw8Uv7Ts6');

      // SIM800 5-minute cool-down pause and early resume
      expect(app.formatCooldownRemaining(0)).toBe('');
      expect(app.formatCooldownRemaining(285)).toBe('4m 45s');
      expect(app.formatCooldownRemaining(300)).toBe('5m 00s');

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'modem_cooldown',
        result: {
          ok: true,
          modem_cooldown: true,
          modem_cooldown_remaining_sec: 300,
          report: 'SIM800 powered off for 300s cool-down.',
        },
      });
      await app.toggleEsp32ModemCooldown({ ...espNode, online: true, modem_cooldown: false });
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenCalledWith(
        espNode.node_id,
        'modem_cooldown',
        { duration_sec: 300 },
        25
      );
      expect(app.esp32CtrlOutput()).toContain('300s cool-down');

      apiMock['sendEsp32NodeCommand'].mockResolvedValueOnce({
        ok: true,
        node_id: espNode.node_id,
        command: 'modem_resume',
        result: {
          ok: true,
          modem_cooldown: false,
          modem_cooldown_remaining_sec: 0,
          report: 'SIM800 resumed (Remote Server). Modem Ready: YES',
        },
      });
      await app.toggleEsp32ModemCooldown({
        ...espNode,
        online: true,
        modem_cooldown: true,
        modem_cooldown_remaining_sec: 210,
      });
      expect(apiMock['sendEsp32NodeCommand']).toHaveBeenCalledWith(
        espNode.node_id,
        'modem_resume',
        {},
        40
      );
      expect(app.esp32CtrlOutput()).toContain('SIM800 resumed');
    });
  });
});
