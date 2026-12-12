import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { NotificationsPanel } from './notifications-panel';
import {
  ApiService,
  NotificationChannel,
  NotificationDelivery,
  NotificationMeta,
} from './api.service';

describe('NotificationsPanel Component', () => {
  beforeAll(() => {
    try {
      TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // already initialized
    }
  });

  let comp: NotificationsPanel;
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;

  const sampleMeta: NotificationMeta = {
    channel_types: ['webhook', 'email_smtp', 'email_gmail', 'email_outlook', 'telegram', 'jira'],
    webhook_presets: ['generic', 'slack', 'discord', 'teams'],
    events: [
      { id: 'sms.received', group: 'sms', label: 'Incoming SMS Received' },
      { id: 'sms.failed', group: 'sms', label: 'Outbound SMS Failed' },
      { id: 'agent.offline', group: 'infrastructure', label: 'Go Agent Offline' },
    ],
    template_variables: [{ name: 'sender', description: 'Sender number' }],
    secret_fields: { webhook: ['signing_secret', 'secret_headers'] },
  };

  const sampleWebhook: NotificationChannel = {
    id: 1,
    name: 'Ops Slack',
    channel_type: 'webhook',
    enabled: true,
    is_default_email: false,
    events: ['sms.received', 'sms.failed', 'agent.offline'],
    sim_filter: ['1001'],
    sender_filter: '+30',
    keyword_filter: 'OTP',
    config: {
      url: 'https://hooks.slack.com/services/T/B/X',
      preset: 'slack',
      method: 'POST',
      headers: { 'X-Env': 'prod' },
      max_attempts: 4,
    },
    secret_fields_set: ['signing_secret'],
    secret_hints: { signing_secret: 'wh••••99' },
    oauth_connected: false,
    last_status: 'sent',
    last_error: null,
    last_sent_at: '2026-12-12T10:00:00Z',
  };

  const sampleGmail: NotificationChannel = {
    id: 2,
    name: 'Office Gmail',
    channel_type: 'email_gmail',
    enabled: true,
    is_default_email: true,
    events: ['*'],
    sim_filter: [],
    sender_filter: '',
    keyword_filter: '',
    config: {
      client_id: 'google-cid',
      from_addr: 'alerts@gmail.com',
      to: ['ops@example.com'],
      cc: ['audit@example.com'],
    },
    secret_fields_set: ['client_secret', 'refresh_token'],
    secret_hints: { client_secret: 'GO••••ab', refresh_token: '1/••••zz' },
    oauth_connected: true,
    last_status: 'failed',
    last_error: 'HTTP 401',
    last_sent_at: null,
  };

  const sampleDelivery: NotificationDelivery = {
    id: 50,
    channel_id: 1,
    channel_name: 'Ops Slack',
    channel_type: 'webhook',
    event_type: 'sms.received',
    phone_id: '1001',
    status: 'failed',
    attempts: 3,
    max_attempts: 3,
    http_status: 502,
    error_message: 'Bad Gateway',
    created_at: '2026-12-12T10:05:00Z',
  };

  beforeEach(() => {
    apiMock = {
      getNotificationMeta: vi.fn().mockResolvedValue(sampleMeta),
      listNotificationChannels: vi.fn().mockResolvedValue([sampleWebhook, sampleGmail]),
      createNotificationChannel: vi.fn().mockResolvedValue(sampleWebhook),
      updateNotificationChannel: vi.fn().mockResolvedValue(sampleWebhook),
      deleteNotificationChannel: vi.fn().mockResolvedValue({ ok: true, id: 1 }),
      testNotificationChannel: vi.fn().mockResolvedValue({ ok: true, delivery_id: 99 }),
      startNotificationOAuth: vi.fn().mockResolvedValue({
        provider: 'gmail',
        authorize_url: 'https://accounts.google.com/o/oauth2/v2/auth?state=1',
        redirect_uri: 'http://localhost/api/notifications/oauth/gmail/callback',
      }),
      listNotificationDeliveries: vi.fn().mockResolvedValue({
        total: 1,
        limit: 50,
        offset: 0,
        items: [sampleDelivery],
      }),
      retryNotificationDelivery: vi.fn().mockResolvedValue({ ok: true, delivery_id: 50 }),
      purgeNotificationDeliveries: vi.fn().mockResolvedValue({ ok: true, deleted: 4, older_than_days: 30 }),
    };

    TestBed.configureTestingModule({
      imports: [NotificationsPanel],
      providers: [{ provide: ApiService, useValue: apiMock }],
    });
    const fixture = TestBed.createComponent(NotificationsPanel);
    comp = fixture.componentInstance;
  });

  afterEach(() => {
    comp.ngOnDestroy();
    vi.restoreAllMocks();
  });

  it('loads metadata, channels, and deliveries on init and formats labels', async () => {
    comp.ngOnInit();
    await new Promise((r) => setTimeout(r, 0));

    expect(comp.channels().length).toBe(2);
    expect(comp.deliveriesTotal()).toBe(1);
    expect(comp.providerShortLabel(sampleWebhook)).toBe('Slack Webhook');
    expect(comp.providerShortLabel({ ...sampleWebhook, config: { preset: 'discord' } })).toBe('Discord Webhook');
    expect(comp.providerShortLabel({ ...sampleWebhook, config: { preset: 'teams' } })).toBe('Teams Webhook');
    expect(comp.providerShortLabel({ ...sampleWebhook, config: { preset: 'generic' } })).toBe('Webhook');
    expect(comp.providerShortLabel({ ...sampleWebhook, channel_type: 'email_smtp' })).toBe('Email (SMTP)');
    expect(comp.providerShortLabel(sampleGmail)).toBe('Gmail API');
    expect(comp.providerShortLabel({ ...sampleWebhook, channel_type: 'email_outlook' })).toBe('Outlook Graph');
    expect(comp.providerShortLabel({ ...sampleWebhook, channel_type: 'telegram' })).toBe('Telegram Bot');
    expect(comp.providerShortLabel({ ...sampleWebhook, channel_type: 'jira', config: { deployment: 'cloud' } })).toBe('Jira Cloud');
    expect(comp.providerShortLabel({ ...sampleWebhook, channel_type: 'jira', config: { deployment: 'server' } })).toBe('Jira Server/DC');

    expect(comp.formatEventsSummary([])).toBe('None');
    expect(comp.formatEventsSummary(['*'])).toBe('All events');
    expect(comp.formatEventsSummary(['sms.received'])).toBe('sms.received');
    expect(comp.formatEventsSummary(['sms.received', 'sms.failed', 'agent.offline'])).toBe('sms.received, sms.failed +1');

    expect(comp.deliveryTone('sent')).toBe('tone-ok');
    expect(comp.deliveryTone('retrying')).toBe('tone-warn');
    expect(comp.deliveryTone('failed')).toBe('tone-err');
    expect(comp.deliveryTone('other')).toBe('tone-off');
    expect(comp.formatTime(null)).toBe('—');
    expect(comp.formatTime('not-a-date')).toBe('not-a-date');
  });

  it('builds payloads for all 6 channel types and handles create/edit modals', async () => {
    await comp.loadAll();

    // 1. Webhook
    comp.openCreateModal();
    comp.formName = 'Generic Hook';
    comp.formType = 'webhook';
    comp.whUrl = 'https://api.example.com/hook';
    comp.whPreset = 'discord';
    comp.whMethod = 'PUT';
    comp.whSigningSecret = 'whsec_1';
    comp.whHeadersText = 'X-App: RaspSMS\ninvalidline';
    comp.whSecretHeadersText = 'Authorization: Bearer tok';
    comp.whPayloadTemplate = '{"msg":"{{text}}"}';
    comp.selectAllEvents();
    comp.toggleSimFilter('1001');
    const whPayload = comp.buildWritePayload();
    expect(whPayload.config['url']).toBe('https://api.example.com/hook');
    expect(whPayload.config['headers']).toEqual({ 'X-App': 'RaspSMS' });
    expect(whPayload.secrets).toEqual({
      signing_secret: 'whsec_1',
      secret_headers: { Authorization: 'Bearer tok' },
    });
    expect(whPayload.sim_filter).toEqual(['1001']);

    // 2. Email SMTP
    comp.formType = 'email_smtp';
    comp.formIsDefaultEmail = true;
    comp.smtpHost = 'smtp.example.com';
    comp.smtpPort = 587;
    comp.smtpSecurity = 'starttls';
    comp.smtpUsername = 'user';
    comp.smtpPassword = 'pw';
    comp.emailFrom = 'alerts@example.com';
    comp.emailTo = 'a@example.com, b@example.com';
    comp.emailCc = 'cc@example.com';
    comp.emailSubjectTemplate = '[SMS] {{sender}}';
    comp.emailBodyTemplate = '{{text}}';
    const smtpPayload = comp.buildWritePayload();
    expect(smtpPayload.is_default_email).toBe(true);
    expect(smtpPayload.config['to']).toEqual(['a@example.com', 'b@example.com']);
    expect(smtpPayload.secrets).toEqual({ smtp_password: 'pw' });

    // 3. Gmail API
    comp.openEditModal(sampleGmail);
    expect(comp.hasSecret('refresh_token')).toBe(true);
    expect(comp.secretBadge('refresh_token')).toContain('1/••••zz');
    comp.oauthClientSecret = 'new_cs';
    comp.oauthRefreshToken = 'new_rt';
    const gmailPayload = comp.buildWritePayload();
    expect(gmailPayload.config['client_id']).toBe('google-cid');
    expect(gmailPayload.secrets).toEqual({ client_secret: 'new_cs', refresh_token: 'new_rt' });

    // 4. Outlook Graph API
    comp.openEditModal({
      ...sampleGmail,
      id: 3,
      channel_type: 'email_outlook',
      config: {
        auth_mode: 'client_credentials',
        tenant_id: 'contoso.com',
        client_id: 'ms-cid',
        sender_mailbox: 'alerts@contoso.com',
        to: ['ops@contoso.com'],
      },
    });
    const olPayload = comp.buildWritePayload();
    expect(olPayload.config['tenant_id']).toBe('contoso.com');
    expect(olPayload.config['sender_mailbox']).toBe('alerts@contoso.com');

    // 5. Telegram Bot
    comp.openEditModal({
      ...sampleWebhook,
      id: 4,
      channel_type: 'telegram',
      config: {
        chat_id: '-100999',
        message_thread_id: 12,
        parse_mode: 'HTML',
        disable_notification: true,
        message_template: '{{text}}',
      },
    });
    comp.tgBotToken = '123:ABC';
    const tgPayload = comp.buildWritePayload();
    expect(tgPayload.config['chat_id']).toBe('-100999');
    expect(tgPayload.config['message_thread_id']).toBe(12);
    expect(tgPayload.secrets).toEqual({ bot_token: '123:ABC' });

    // 6. Jira Cloud / Server
    comp.openEditModal({
      ...sampleWebhook,
      id: 5,
      channel_type: 'jira',
      config: {
        base_url: 'https://acme.atlassian.net',
        deployment: 'cloud',
        mode: 'create_issue',
        auth_mode: 'basic',
        email: 'bot@acme.com',
        project_key: 'OPS',
        issue_type: 'Incident',
        priority: 'High',
        labels: ['sms', 'alert'],
        summary_template: '{{title}}',
        description_template: '{{text}}',
      },
    });
    comp.jiraApiToken = 'jira_secret';
    const jiraPayload = comp.buildWritePayload();
    expect(jiraPayload.config['project_key']).toBe('OPS');
    expect(jiraPayload.config['labels']).toEqual(['sms', 'alert']);
    expect(jiraPayload.secrets).toEqual({ api_token: 'jira_secret' });

    // Event quick selectors
    comp.selectSmsEventsOnly();
    expect(comp.formEvents.has('sms.received')).toBe(true);
    expect(comp.formEvents.has('agent.offline')).toBe(false);
    comp.selectInfraEventsOnly();
    expect(comp.formEvents.has('agent.offline')).toBe(true);
    comp.toggleEvent('agent.offline');
    expect(comp.formEvents.has('agent.offline')).toBe(false);
    comp.closeModal();
    expect(comp.showModal()).toBe(false);
  });

  it('saves, toggles, tests, deletes channels and manages OAuth2 & delivery logs', async () => {
    const toasts: string[] = [];
    comp.toast.subscribe((m) => toasts.push(m));
    comp.ngOnInit();
    await new Promise((r) => setTimeout(r, 0));

    // Validation errors on save
    comp.openCreateModal();
    comp.formName = '';
    await comp.saveChannel();
    expect(comp.formError()).toContain('required');

    comp.formName = 'Test';
    comp.formEvents.clear();
    await comp.saveChannel();
    expect(comp.formError()).toContain('at least one event');

    // Create channel
    comp.formEvents.add('sms.received');
    comp.whUrl = 'https://example.com/hook';
    await comp.saveChannel();
    expect(apiMock['createNotificationChannel']).toHaveBeenCalled();

    // Update channel
    comp.openEditModal(sampleWebhook);
    await comp.saveChannel();
    expect(apiMock['updateNotificationChannel']).toHaveBeenCalledWith(1, expect.any(Object));

    // Toggle, test, delete
    await comp.toggleChannelEnabled(sampleWebhook);
    await comp.testChannel(sampleWebhook);
    expect(apiMock['testNotificationChannel']).toHaveBeenCalledWith(1, { event_type: 'sms.received' });

    vi.stubGlobal('confirm', vi.fn().mockReturnValue(true));
    await comp.deleteChannel(sampleWebhook);
    expect(apiMock['deleteNotificationChannel']).toHaveBeenCalledWith(1);

    // OAuth2 popup & postMessage completion
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    comp.openEditModal(sampleGmail);
    await comp.connectOAuth();
    expect(apiMock['startNotificationOAuth']).toHaveBeenCalledWith(2);
    expect(openSpy).toHaveBeenCalled();

    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        data: { type: 'raspsms_oauth_complete', ok: true, channel_id: 2, message: 'Gmail connected' },
      })
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(toasts.some((t) => t.includes('Gmail connected'))).toBe(true);

    // Delivery sub-tab, retry, purge
    comp.switchSubTab('deliveries');
    await new Promise((r) => setTimeout(r, 0));
    expect(comp.subTab()).toBe('deliveries');
    await comp.retryDelivery(sampleDelivery);
    expect(apiMock['retryNotificationDelivery']).toHaveBeenCalledWith(50);
    await comp.purgeOldDeliveries();
    expect(apiMock['purgeNotificationDeliveries']).toHaveBeenCalledWith(30);
    comp.switchSubTab('channels');
    expect(comp.subTab()).toBe('channels');
  });
});
