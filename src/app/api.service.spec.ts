import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { ApiService } from './api.service';
import { appConfig } from './app.config';

describe('ApiService & appConfig', () => {
  beforeAll(() => {
    try {
      TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // already initialized
    }
  });
  let service: ApiService;
  let httpMock: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    httpMock = {
      get: vi.fn().mockReturnValue(of({ ok: true })),
      post: vi.fn().mockReturnValue(of({ ok: true })),
      patch: vi.fn().mockReturnValue(of({ ok: true })),
      put: vi.fn().mockReturnValue(of({ ok: true })),
      delete: vi.fn().mockReturnValue(of({ ok: true })),
    };

    TestBed.configureTestingModule({
      providers: [
        ApiService,
        { provide: HttpClient, useValue: httpMock },
      ],
    });
    service = TestBed.inject(ApiService);
  });

  it('provides valid Angular appConfig providers', () => {
    expect(appConfig).toBeDefined();
    expect(Array.isArray(appConfig.providers)).toBe(true);
    expect(appConfig.providers.length).toBeGreaterThan(0);
  });

  it('calls auth endpoints (me, login, logout, changePassword)', async () => {
    await service.me();
    expect(httpMock.get).toHaveBeenCalledWith('/api/auth/me');

    await service.login('admin', 'secret');
    expect(httpMock.post).toHaveBeenCalledWith('/api/auth/login', {
      username: 'admin',
      password: 'secret',
    });

    await service.logout();
    expect(httpMock.post).toHaveBeenCalledWith('/api/auth/logout', {});

    await service.changePassword('old', 'new');
    expect(httpMock.post).toHaveBeenCalledWith('/api/auth/password', {
      current_password: 'old',
      new_password: 'new',
    });
  });

  it('calls SIM management endpoints', async () => {
    await service.listSims();
    expect(httpMock.get).toHaveBeenCalledWith('/api/sims');

    await service.updateSim('1000000001', { label: 'Primary SIM' });
    expect(httpMock.patch).toHaveBeenCalledWith('/api/sims/1000000001', { label: 'Primary SIM' });

    await service.testForward('1000000001');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/forward/test', {});

    await service.flushSimBuffer('1000000001');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/flush-sim', {});

    await service.reinitSimModem('1000000001');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/reinit', {});

    await service.getSimConsoleLogs('1000000001');
    expect(httpMock.get).toHaveBeenCalledWith('/api/sims/1000000001/console-logs', {
      params: { lines: '120' },
    });

    await service.getSimConsoleLogs('1000000001', 50);
    expect(httpMock.get).toHaveBeenCalledWith('/api/sims/1000000001/console-logs', {
      params: { lines: '50' },
    });
  });

  it('calls threads and messages endpoints', async () => {
    await service.listThreads('1000000001');
    expect(httpMock.get).toHaveBeenCalledWith('/api/sims/1000000001/threads', { params: {} });

    await service.listThreads('1000000001', '  vodafone ');
    expect(httpMock.get).toHaveBeenCalledWith('/api/sims/1000000001/threads', {
      params: { q: 'vodafone' },
    });

    await service.getThreadMessages('1000000001', '+447700900001');
    expect(httpMock.get).toHaveBeenCalledWith(
      '/api/sims/1000000001/threads/%2B447700900001'
    );

    await service.markThreadRead('1000000001', 'Vodafone');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/threads/Vodafone/read', {});

    await service.markAllRead('1000000001');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/read-all', {});

    await service.sendMessage('1000000001', '+447700900001', 'Hello');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/messages', {
      to: '+447700900001',
      text: 'Hello',
      gsm7_translit: true,
    });

    await service.sendMessage('1000000001', '+447700900001', 'Γεια', false);
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/messages', {
      to: '+447700900001',
      text: 'Γεια',
      gsm7_translit: false,
    });

    await service.deleteMessage('in', 42);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/messages/in/42');

    await service.bulkDeleteMessages([1, 2], [3]);
    expect(httpMock.post).toHaveBeenCalledWith('/api/messages/bulk-delete', {
      in_ids: [1, 2],
      out_ids: [3],
    });

    await service.deleteThread('1000000001', 'Vodafone');
    expect(httpMock.delete).toHaveBeenCalledWith('/api/sims/1000000001/threads/Vodafone');

    await service.bulkDeleteThreads('1000000001', ['Vodafone', '1252']);
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/threads-bulk-delete', {
      peers: ['Vodafone', '1252'],
    });
  });

  it('calls compliance and user management endpoints', async () => {
    await service.listComplianceLogs();
    expect(httpMock.get).toHaveBeenCalledWith('/api/compliance/logs', { params: {} });

    await service.listComplianceLogs('1000000001', ' OTP ');
    expect(httpMock.get).toHaveBeenCalledWith('/api/compliance/logs', {
      params: { phone_id: '1000000001', q: 'OTP' },
    });

    await service.listUsers();
    expect(httpMock.get).toHaveBeenCalledWith('/api/users');

    await service.createUser({
      username: 'alice',
      password: 'password123',
      role: 'user',
      allowed_sims: ['1000000001'],
    });
    expect(httpMock.post).toHaveBeenCalledWith('/api/users', {
      username: 'alice',
      password: 'password123',
      role: 'user',
      allowed_sims: ['1000000001'],
    });

    await service.updateUser(5, { allowed_sims: [] });
    expect(httpMock.patch).toHaveBeenCalledWith('/api/users/5', { allowed_sims: [] });

    await service.deleteUser(5);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/users/5');
  });

  it('calls system, Go Agent, and worker administration endpoints', async () => {
    await service.getSystemOverview();
    expect(httpMock.get).toHaveBeenCalledWith('/api/system/overview');

    await service.listAgentTokens();
    expect(httpMock.get).toHaveBeenCalledWith('/api/agents/tokens');

    await service.createAgentToken({ label: 'Pi Rack', max_uses: 5, ttl_hours: 24 });
    expect(httpMock.post).toHaveBeenCalledWith('/api/agents/tokens', {
      label: 'Pi Rack',
      max_uses: 5,
      ttl_hours: 24,
    });

    await service.revokeAgentToken(7);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/agents/tokens/7');

    await service.listAgents();
    expect(httpMock.get).toHaveBeenCalledWith('/api/agents');

    await service.listAgentModems();
    expect(httpMock.get).toHaveBeenCalledWith('/api/agents/modems');

    await service.updateAgent('rpi-01', { label: 'Pi Rack 1', enabled: true });
    expect(httpMock.patch).toHaveBeenCalledWith('/api/agents/rpi-01', {
      label: 'Pi Rack 1',
      enabled: true,
    });

    await service.rotateAgentKey('rpi-01');
    expect(httpMock.post).toHaveBeenCalledWith('/api/agents/rpi-01/rotate-key', {});

    await service.deleteAgent('rpi-01');
    expect(httpMock.delete).toHaveBeenCalledWith('/api/agents/rpi-01');

    await service.scanAgent('rpi-01');
    expect(httpMock.post).toHaveBeenCalledWith('/api/agents/rpi-01/scan', {});

    await service.sendAgentModemCommand('rpi-01', '001010000000001', 'at', { command: 'AT+CSQ' });
    expect(httpMock.post).toHaveBeenCalledWith('/api/agents/rpi-01/modems/001010000000001/command', {
      type: 'at',
      payload: { command: 'AT+CSQ' },
      timeout: 35,
    });

    await service.discoverAgentModemNumber('rpi-01', '001010000000001', { allow_ussd: true });
    expect(httpMock.post).toHaveBeenCalledWith('/api/agents/rpi-01/modems/001010000000001/discover-number', {
      allow_ussd: true,
    });

    await service.createSim({ phone_id: '1000000000', label: 'Test SIM' });
    expect(httpMock.post).toHaveBeenCalledWith('/api/system/sims', {
      phone_id: '1000000000',
      label: 'Test SIM',
    });

    await service.deleteSim('1000000000');
    expect(httpMock.delete).toHaveBeenCalledWith('/api/system/sims/1000000000');

    await service.simServiceAction('1000000001', 'restart');
    expect(httpMock.post).toHaveBeenCalledWith(
      '/api/system/sims/1000000001/service/restart',
      {}
    );

    await service.getSystemLogs('all');
    expect(httpMock.get).toHaveBeenCalledWith('/api/system/logs', {
      params: { source: 'all', lines: '150' },
    });

    await service.getSystemLogs('agent:rpi-01', 200);
    expect(httpMock.get).toHaveBeenCalledWith('/api/system/logs', {
      params: { source: 'agent:rpi-01', lines: '200' },
    });

    await service.listSmsTemplates();
    expect(httpMock.get).toHaveBeenCalledWith('/api/sms-templates');

    const tplPayload = {
      label: 'Vodafone Balance',
      carrier: 'VODAFONE',
      destination: '1252',
      body: 'Y',
      sort_order: 20,
    };
    await service.createSmsTemplate(tplPayload);
    expect(httpMock.post).toHaveBeenCalledWith('/api/sms-templates', tplPayload);

    await service.updateSmsTemplate(5, tplPayload);
    expect(httpMock.put).toHaveBeenCalledWith('/api/sms-templates/5', tplPayload);

    await service.deleteSmsTemplate(5);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/sms-templates/5');

    await service.getVapidPublicKey();
    expect(httpMock.get).toHaveBeenCalledWith('/api/push/vapid-public-key');

    await service.getPushStatus();
    expect(httpMock.get).toHaveBeenCalledWith('/api/push/status');

    await service.subscribePush({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      p256dh: 'p256dh-key',
      auth: 'auth-key',
      user_agent: 'Android Chrome',
    });
    expect(httpMock.post).toHaveBeenCalledWith('/api/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      p256dh: 'p256dh-key',
      auth: 'auth-key',
      user_agent: 'Android Chrome',
    });

    await service.unsubscribePush('https://fcm.googleapis.com/fcm/send/abc');
    expect(httpMock.post).toHaveBeenCalledWith('/api/push/unsubscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    });

    await service.sendTestPush();
    expect(httpMock.post).toHaveBeenCalledWith('/api/push/test', {});

    // Hardware console & ESP32 T-Call endpoints
    await service.hardResetSimModem('1000000001');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/hard-reset', {});

    await service.sendSimUssd('1000000001', '*110#');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/ussd', { code: '*110#' });

    await service.sendSimAtCommand('1000000001', 'AT+CSQ');
    expect(httpMock.post).toHaveBeenCalledWith('/api/sims/1000000001/at-command', { command: 'AT+CSQ' });

    await service.listEsp32Nodes();
    expect(httpMock.get).toHaveBeenCalledWith('/api/esp32/nodes');

    await service.provisionEsp32Node({
      node_id: 'tcall-01',
      phone_id: '1000000010',
      label: 'T-Call #1',
      board_revision: 'v1.4',
      color: '#10b981',
    });
    expect(httpMock.post).toHaveBeenCalledWith('/api/esp32/nodes', {
      node_id: 'tcall-01',
      phone_id: '1000000010',
      label: 'T-Call #1',
      board_revision: 'v1.4',
      color: '#10b981',
    });

    await service.rotateEsp32NodeKey('tcall-01');
    expect(httpMock.post).toHaveBeenCalledWith('/api/esp32/nodes/tcall-01/rotate-key', {});

    await service.deleteEsp32Node('tcall-01', true);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/esp32/nodes/tcall-01', {
      params: { delete_sim: 'true' },
    });

    await service.renameEsp32Node('tcall-01', {
      new_node_id: 'tcall-roof',
      label: 'Roof Relay',
      phone_id: '6981234567',
      push_to_device: true,
    });
    expect(httpMock.patch).toHaveBeenCalledWith('/api/esp32/nodes/tcall-01', {
      new_node_id: 'tcall-roof',
      label: 'Roof Relay',
      phone_id: '6981234567',
      push_to_device: true,
    });

    await service.discoverEsp32PhoneNumber('tcall-roof', {
      allow_ussd: true,
      allow_call: true,
      allow_sms: true,
    });
    expect(httpMock.post).toHaveBeenCalledWith('/api/esp32/nodes/tcall-roof/discover-number', {
      allow_ussd: true,
      allow_call: true,
      allow_sms: true,
    });

    await service.sendEsp32NodeCommand('tcall-01', 'hard_reset', { timeout_ms: 5000 });
    expect(httpMock.post).toHaveBeenCalledWith('/api/esp32/nodes/tcall-01/command', {
      type: 'hard_reset',
      payload: { timeout_ms: 5000 },
      timeout: 35,
    });

    await service.attachProfileDevice('306981234567', {
      device_type: 'agent',
      agent_id: 'rpi-01',
      modem_key: '001010000000001',
    });
    expect(httpMock.put).toHaveBeenCalledWith('/api/system/sims/306981234567/device', {
      device_type: 'agent',
      agent_id: 'rpi-01',
      modem_key: '001010000000001',
    });

    await service.attachProfileDevice('306981234567', {
      device_type: 'esp32',
      esp32_node_id: 'tcall-01',
      remove_empty_placeholder: true,
    });
    expect(httpMock.put).toHaveBeenCalledWith('/api/system/sims/306981234567/device', {
      device_type: 'esp32',
      esp32_node_id: 'tcall-01',
      remove_empty_placeholder: true,
    });

    await service.renamePhoneProfile('306981234567', '306989999999');
    expect(httpMock.post).toHaveBeenCalledWith('/api/system/sims/306981234567/rename', {
      new_phone_id: '306989999999',
    });
  });

  it('calls notification channel, OAuth2, and delivery endpoints', async () => {
    await service.getNotificationMeta();
    expect(httpMock.get).toHaveBeenCalledWith('/api/notifications/meta');

    await service.listNotificationChannels();
    expect(httpMock.get).toHaveBeenCalledWith('/api/notifications/channels');

    await service.createNotificationChannel({
      name: 'Ops Hook',
      channel_type: 'webhook',
      enabled: true,
      is_default_email: false,
      events: ['sms.received'],
      sim_filter: [],
      sender_filter: '',
      keyword_filter: '',
      config: { url: 'https://example.com/hook' },
    });
    expect(httpMock.post).toHaveBeenCalledWith('/api/notifications/channels', expect.objectContaining({ name: 'Ops Hook' }));

    await service.updateNotificationChannel(5, { enabled: false });
    expect(httpMock.patch).toHaveBeenCalledWith('/api/notifications/channels/5', { enabled: false });

    await service.deleteNotificationChannel(5);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/notifications/channels/5');

    await service.testNotificationChannel(5, { event_type: 'sms.received' });
    expect(httpMock.post).toHaveBeenCalledWith('/api/notifications/channels/5/test', { event_type: 'sms.received' });

    await service.startNotificationOAuth(5, 'https://app/cb');
    expect(httpMock.post).toHaveBeenCalledWith('/api/notifications/channels/5/oauth/start', { redirect_uri: 'https://app/cb' });

    await service.listNotificationDeliveries({ channel_id: 5, status: 'failed', event_type: 'sms.received', phone_id: '1001', limit: 20, offset: 10 });
    expect(httpMock.get).toHaveBeenCalledWith('/api/notifications/deliveries', {
      params: {
        channel_id: '5',
        status: 'failed',
        event_type: 'sms.received',
        phone_id: '1001',
        limit: '20',
        offset: '10',
      },
    });

    await service.retryNotificationDelivery(99);
    expect(httpMock.post).toHaveBeenCalledWith('/api/notifications/deliveries/99/retry', {});

    await service.purgeNotificationDeliveries(14);
    expect(httpMock.delete).toHaveBeenCalledWith('/api/notifications/deliveries', {
      params: { older_than_days: '14' },
    });
  });
});
