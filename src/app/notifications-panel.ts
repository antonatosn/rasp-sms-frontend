import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ApiService,
  NotificationChannel,
  NotificationChannelType,
  NotificationChannelWrite,
  NotificationDelivery,
  NotificationEventOption,
  NotificationMeta,
  SimInfo,
  WebhookPreset,
} from './api.service';
import { Icon } from './icon';

const DEFAULT_EVENTS: NotificationEventOption[] = [
  { id: 'sms.received', group: 'sms', label: 'Incoming SMS Received' },
  { id: 'sms.sent', group: 'sms', label: 'Outbound SMS Sent' },
  { id: 'sms.delivered', group: 'sms', label: 'Outbound SMS Delivered' },
  { id: 'sms.failed', group: 'sms', label: 'Outbound SMS Failed' },
  { id: 'agent.online', group: 'infrastructure', label: 'Go Agent Online' },
  { id: 'agent.offline', group: 'infrastructure', label: 'Go Agent Offline' },
  { id: 'modem.online', group: 'infrastructure', label: 'Modem Online' },
  { id: 'modem.offline', group: 'infrastructure', label: 'Modem Offline' },
  { id: 'esp32.online', group: 'infrastructure', label: 'ESP32 Node Online' },
  { id: 'esp32.offline', group: 'infrastructure', label: 'ESP32 Node Offline' },
];

export const CHANNEL_TYPE_LABELS: Record<NotificationChannelType, string> = {
  webhook: 'Webhook (HTTP / Slack / Discord / Teams)',
  email_smtp: 'Email — SMTP Server',
  email_gmail: 'Email — Gmail API (OAuth2)',
  email_outlook: 'Email — Outlook / M365 Graph API',
  telegram: 'Telegram Bot',
  jira: 'Jira (Cloud / Server)',
};

function parseKeyValueLines(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of (raw || '').split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (k && v) out[k] = v;
  }
  return out;
}

function formatKeyValueLines(obj: Record<string, any> | undefined): string {
  if (!obj || typeof obj !== 'object') return '';
  return Object.entries(obj)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

@Component({
  selector: 'app-notifications-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, Icon],
  template: `
    <header class="page-head">
      <button
        type="button"
        class="btn btn-ghost btn-icon mobile-only"
        (click)="openMenu.emit()"
        aria-label="Open navigation"
      >
        <app-icon name="menu" />
      </button>
      <span class="page-title">Notifications</span>
      <div class="seg" role="tablist" aria-label="Notification sections">
        <button
          type="button"
          role="tab"
          class="seg-item"
          [class.active]="subTab() === 'channels'"
          (click)="switchSubTab('channels')"
        >
          Channels <span class="n">{{ channels().length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="seg-item"
          [class.active]="subTab() === 'deliveries'"
          (click)="switchSubTab('deliveries')"
        >
          Delivery Logs <span class="n">{{ deliveriesTotal() }}</span>
        </button>
      </div>
      <div class="page-actions">
        @if (subTab() === 'channels') {
          <button type="button" class="btn btn-sm btn-primary" (click)="openCreateModal()">
            <app-icon name="plus" [size]="14" />
            <span class="hide-mobile">Add channel</span>
          </button>
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="loading()"
            (click)="loadChannels()"
            title="Refresh channels"
            aria-label="Refresh channels"
          >
            <app-icon name="refresh" [size]="14" />
          </button>
        } @else {
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="loading()"
            (click)="loadDeliveries()"
            title="Refresh delivery logs"
          >
            <app-icon name="refresh" [size]="14" />
            <span class="hide-mobile">Refresh</span>
          </button>
          <button
            type="button"
            class="btn btn-sm btn-danger"
            [disabled]="busy()"
            (click)="purgeOldDeliveries()"
            title="Delete delivery logs older than 30 days"
          >
            <app-icon name="trash" [size]="14" />
            <span class="hide-mobile">Purge 30d+</span>
          </button>
        }
      </div>
    </header>

    <div class="page-body">
      @if (errorMsg()) {
        <div class="banner err mb-12" role="alert">
          <app-icon name="alert" />
          <span>{{ errorMsg() }}</span>
        </div>
      }

      @if (subTab() === 'channels') {
        <section class="panel">
          <div class="panel-head">
            <span class="panel-title">Notification Channels &amp; Webhooks</span>
            <span class="panel-desc hide-mobile">
              Route SMS and agent/modem/ESP32 alerts to Webhooks, Slack/Discord/Teams, Email (SMTP, Gmail API, Outlook Graph), Telegram, or Jira
            </span>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Provider</th>
                  <th class="hide-sm">Events</th>
                  <th class="hide-sm">SIM Scope</th>
                  <th>Last Delivery</th>
                  <th class="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (ch of channels(); track ch.id) {
                  <tr>
                    <td>
                      <div class="row gap-6">
                        <span class="dot" [ngClass]="ch.enabled ? 'tone-ok' : 'tone-off'"></span>
                        <span class="strong">{{ ch.name }}</span>
                        @if (ch.is_default_email) {
                          <span class="tag">Default Email</span>
                        }
                        @if ((ch.channel_type === 'email_gmail' || ch.channel_type === 'email_outlook') && ch.oauth_connected) {
                          <span class="tag tone-ok">OAuth2</span>
                        }
                      </div>
                      @if (ch.secret_error) {
                        <div class="xs tone-err mt-4">{{ ch.secret_error }}</div>
                      }
                    </td>
                    <td>
                      <span class="tag">{{ providerShortLabel(ch) }}</span>
                    </td>
                    <td class="hide-sm">
                      <span class="mono xs muted">{{ formatEventsSummary(ch.events) }}</span>
                    </td>
                    <td class="hide-sm">
                      <span class="mono xs muted">
                        {{ ch.sim_filter.length > 0 ? ch.sim_filter.join(', ') : 'All SIMs' }}
                      </span>
                    </td>
                    <td>
                      @if (ch.last_status === 'sent') {
                        <span class="status tone-ok">
                          <span class="dot tone-ok"></span>
                          Sent
                        </span>
                      } @else if (ch.last_status === 'failed') {
                        <span class="status tone-err" [title]="ch.last_error || 'Failed'">
                          <span class="dot tone-err"></span>
                          Failed
                        </span>
                      } @else {
                        <span class="xs subtle">Never sent</span>
                      }
                      @if (ch.last_sent_at) {
                        <div class="xs mono subtle">{{ formatTime(ch.last_sent_at) }}</div>
                      }
                    </td>
                    <td class="right">
                      <div class="row-actions">
                        <button
                          type="button"
                          class="btn btn-sm"
                          [disabled]="testingId() === ch.id"
                          (click)="testChannel(ch)"
                          title="Send a test notification"
                        >
                          <app-icon name="send" [size]="14" />
                          <span>{{ testingId() === ch.id ? 'Testing...' : 'Test' }}</span>
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm btn-ghost"
                          (click)="toggleChannelEnabled(ch)"
                          [title]="ch.enabled ? 'Disable channel' : 'Enable channel'"
                        >
                          {{ ch.enabled ? 'Disable' : 'Enable' }}
                        </button>
                        <button
                          type="button"
                          class="btn btn-ghost btn-icon btn-sm"
                          (click)="openEditModal(ch)"
                          title="Edit channel"
                          aria-label="Edit channel"
                        >
                          <app-icon name="pencil" [size]="14" />
                        </button>
                        <button
                          type="button"
                          class="btn btn-ghost btn-icon btn-sm btn-danger"
                          (click)="deleteChannel(ch)"
                          title="Delete channel"
                          aria-label="Delete channel"
                        >
                          <app-icon name="trash" [size]="14" />
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="empty">
                      No notification channels configured yet. Click "Add channel" to connect Webhooks, Email (SMTP/Gmail/Outlook), Telegram, or Jira.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      } @else {
        <section class="panel">
          <div class="panel-head">
            <span class="panel-title">Delivery Audit Log</span>
            <div class="spacer"></div>
            <div class="row gap-6">
              <select
                class="select input-sm"
                aria-label="Filter by channel"
                [(ngModel)]="filterChannelId"
                (ngModelChange)="loadDeliveries()"
              >
                <option value="">All channels</option>
                @for (ch of channels(); track ch.id) {
                  <option [value]="ch.id">{{ ch.name }}</option>
                }
              </select>
              <select
                class="select input-sm"
                aria-label="Filter by status"
                [(ngModel)]="filterStatus"
                (ngModelChange)="loadDeliveries()"
              >
                <option value="">All statuses</option>
                <option value="sent">Sent</option>
                <option value="retrying">Retrying</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
              </select>
              <select
                class="select input-sm"
                aria-label="Filter by event"
                [(ngModel)]="filterEvent"
                (ngModelChange)="loadDeliveries()"
              >
                <option value="">All events</option>
                @for (ev of eventOptions(); track ev.id) {
                  <option [value]="ev.id">{{ ev.id }}</option>
                }
              </select>
            </div>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Channel</th>
                  <th>Event</th>
                  <th class="hide-sm">SIM</th>
                  <th>Status</th>
                  <th class="hide-sm">Details</th>
                  <th class="right">Action</th>
                </tr>
              </thead>
              <tbody>
                @for (d of deliveries(); track d.id) {
                  <tr>
                    <td class="mono xs nowrap">{{ formatTime(d.created_at) }}</td>
                    <td>
                      <span class="medium">{{ d.channel_name }}</span>
                      <div class="xs subtle">{{ d.channel_type }}</div>
                    </td>
                    <td class="mono xs">{{ d.event_type }}</td>
                    <td class="mono xs hide-sm">{{ d.phone_id || '—' }}</td>
                    <td>
                      <span class="status" [ngClass]="deliveryTone(d.status)">
                        <span class="dot" [ngClass]="deliveryTone(d.status)"></span>
                        {{ d.status }}
                      </span>
                      <div class="xs mono subtle">
                        {{ d.attempts }}/{{ d.max_attempts }}
                        @if (d.http_status) {
                          · HTTP {{ d.http_status }}
                        }
                      </div>
                    </td>
                    <td class="xs hide-sm break">
                      @if (d.error_message) {
                        <span class="tone-err">{{ d.error_message }}</span>
                      } @else if (d.response_snippet) {
                        <span class="muted">{{ d.response_snippet }}</span>
                      } @else {
                        <span class="subtle">—</span>
                      }
                    </td>
                    <td class="right">
                      @if (d.status !== 'sent') {
                        <button
                          type="button"
                          class="btn btn-sm"
                          [disabled]="retryingId() === d.id"
                          (click)="retryDelivery(d)"
                        >
                          <app-icon name="rotate-ccw" [size]="14" />
                          <span>Retry</span>
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="empty">No notification deliveries recorded yet.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>

    @if (showModal()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <div class="modal" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <div class="modal-head">
            <span class="panel-title">
              {{ editingChannel() ? 'Edit Notification Channel' : 'Add Notification Channel' }}
            </span>
            <div class="spacer"></div>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="closeModal()" aria-label="Close">
              <app-icon name="x" />
            </button>
          </div>
          <form class="modal-body panel-body stack gap-12" (ngSubmit)="saveChannel()">
            @if (formError()) {
              <div class="banner err" role="alert">
                <app-icon name="alert" />
                <span>{{ formError() }}</span>
              </div>
            }

            <div class="form-grid cols-2">
              <div class="field">
                <label class="field-label" for="ch-name">Channel Name</label>
                <input
                  id="ch-name"
                  class="input"
                  name="name"
                  required
                  placeholder="e.g. Ops Slack Alerts, Office Gmail, On-Call Telegram"
                  [(ngModel)]="formName"
                />
              </div>
              <div class="field">
                <label class="field-label" for="ch-type">Provider Type</label>
                <select
                  id="ch-type"
                  class="select"
                  name="channel_type"
                  [disabled]="!!editingChannel()"
                  [(ngModel)]="formType"
                >
                  @for (t of channelTypes; track t) {
                    <option [value]="t">{{ channelTypeLabels[t] }}</option>
                  }
                </select>
              </div>
            </div>

            <div class="row gap-16">
              <label class="check">
                <input type="checkbox" name="enabled" [(ngModel)]="formEnabled" />
                <span>Enabled</span>
              </label>
              @if (isEmailType(formType)) {
                <label class="check">
                  <input type="checkbox" name="is_default_email" [(ngModel)]="formIsDefaultEmail" />
                  <span>Use as Default Email Server (for per-SIM email forwarding)</span>
                </label>
              }
            </div>

            <!-- WEBHOOK CONFIG -->
            @if (formType === 'webhook') {
              <div class="section-label">Webhook Endpoint</div>
              <div class="form-grid cols-3">
                <div class="field span-2">
                  <label class="field-label" for="wh-url">Webhook URL</label>
                  <input
                    id="wh-url"
                    class="input mono"
                    name="whUrl"
                    required
                    placeholder="https://hooks.slack.com/services/... or https://your-api/webhook"
                    [(ngModel)]="whUrl"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="wh-preset">Payload Preset</label>
                  <select id="wh-preset" class="select" name="whPreset" [(ngModel)]="whPreset">
                    <option value="generic">Generic JSON</option>
                    <option value="slack">Slack Incoming Webhook</option>
                    <option value="discord">Discord Webhook (Embed)</option>
                    <option value="teams">Microsoft Teams (Adaptive Card)</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="wh-method">HTTP Method</label>
                  <select id="wh-method" class="select" name="whMethod" [(ngModel)]="whMethod">
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="wh-secret">
                    HMAC-SHA256 Secret {{ secretBadge('signing_secret') }}
                  </label>
                  <input
                    id="wh-secret"
                    type="password"
                    class="input mono"
                    name="whSigningSecret"
                    [placeholder]="hasSecret('signing_secret') ? 'Leave blank to keep stored secret' : 'Optional X-RaspSMS-Signature-256 secret'"
                    [(ngModel)]="whSigningSecret"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="wh-retries">Max Retries</label>
                  <input
                    id="wh-retries"
                    type="number"
                    min="1"
                    max="6"
                    class="input mono"
                    name="formMaxAttempts"
                    [(ngModel)]="formMaxAttempts"
                  />
                </div>
              </div>
              <div class="form-grid cols-2">
                <div class="field">
                  <label class="field-label" for="wh-headers">Custom Headers (Header: Value per line)</label>
                  <textarea id="wh-headers" class="textarea mono" rows="2" name="whHeaders" [(ngModel)]="whHeadersText"></textarea>
                </div>
                <div class="field">
                  <label class="field-label" for="wh-sec-headers">
                    Secret Headers {{ secretBadge('secret_headers') }}
                  </label>
                  <textarea
                    id="wh-sec-headers"
                    class="textarea mono"
                    rows="2"
                    name="whSecretHeaders"
                    placeholder="Authorization: Bearer ..."
                    [(ngModel)]="whSecretHeadersText"
                  ></textarea>
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="wh-tpl">Custom JSON Payload Template (optional, overrides preset)</label>
                <textarea
                  id="wh-tpl"
                  class="textarea mono"
                  rows="2"
                  name="whPayloadTemplate"
                  [placeholder]="placeholders.webhook"
                  [(ngModel)]="whPayloadTemplate"
                ></textarea>
              </div>
            }

            <!-- EMAIL: SMTP -->
            @if (formType === 'email_smtp') {
              <div class="section-label">SMTP Server Settings</div>
              <div class="form-grid cols-3">
                <div class="field">
                  <label class="field-label" for="smtp-host">SMTP Host</label>
                  <input id="smtp-host" class="input mono" name="smtpHost" required placeholder="smtp.gmail.com" [(ngModel)]="smtpHost" />
                </div>
                <div class="field">
                  <label class="field-label" for="smtp-port">Port</label>
                  <input id="smtp-port" type="number" class="input mono" name="smtpPort" [(ngModel)]="smtpPort" />
                </div>
                <div class="field">
                  <label class="field-label" for="smtp-sec">Encryption</label>
                  <select id="smtp-sec" class="select" name="smtpSecurity" [(ngModel)]="smtpSecurity">
                    <option value="starttls">STARTTLS (587)</option>
                    <option value="ssl">SSL / TLS (465)</option>
                    <option value="none">None (Plain / 25)</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="smtp-user">Username (optional)</label>
                  <input id="smtp-user" class="input mono" name="smtpUsername" [(ngModel)]="smtpUsername" />
                </div>
                <div class="field">
                  <label class="field-label" for="smtp-pass">
                    Password / App Password {{ secretBadge('smtp_password') }}
                  </label>
                  <input
                    id="smtp-pass"
                    type="password"
                    class="input mono"
                    name="smtpPassword"
                    [placeholder]="hasSecret('smtp_password') ? 'Leave blank to keep stored password' : 'SMTP password'"
                    [(ngModel)]="smtpPassword"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="email-from">From Address</label>
                  <input id="email-from" class="input mono" name="emailFrom" placeholder="RaspSMS <alerts@example.com>" [(ngModel)]="emailFrom" />
                </div>
              </div>
            }

            <!-- EMAIL: GMAIL API -->
            @if (formType === 'email_gmail') {
              <div class="section-label">Gmail REST API (OAuth2)</div>
              <div class="form-grid cols-2">
                <div class="field">
                  <label class="field-label" for="gmail-cid">Google OAuth Client ID</label>
                  <input id="gmail-cid" class="input mono" name="oauthClientId" required [(ngModel)]="oauthClientId" />
                </div>
                <div class="field">
                  <label class="field-label" for="gmail-csec">
                    Google Client Secret {{ secretBadge('client_secret') }}
                  </label>
                  <input
                    id="gmail-csec"
                    type="password"
                    class="input mono"
                    name="oauthClientSecret"
                    [placeholder]="hasSecret('client_secret') ? 'Leave blank to keep stored secret' : 'GOCSPX-...'"
                    [(ngModel)]="oauthClientSecret"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="gmail-rt">
                    Refresh Token {{ secretBadge('refresh_token') }}
                  </label>
                  <input
                    id="gmail-rt"
                    type="password"
                    class="input mono"
                    name="oauthRefreshToken"
                    [placeholder]="hasSecret('refresh_token') ? 'Connected (leave blank to keep)' : 'Optional if using Connect button below'"
                    [(ngModel)]="oauthRefreshToken"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="gmail-from">From Address</label>
                  <input id="gmail-from" class="input mono" name="emailFrom" placeholder="you@gmail.com" [(ngModel)]="emailFrom" />
                </div>
              </div>
              @if (editingChannel()) {
                <div class="row gap-8">
                  <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    [disabled]="oauthBusy()"
                    (click)="connectOAuth()"
                  >
                    <app-icon name="link" [size]="14" />
                    <span>{{ editingChannel()!.oauth_connected ? 'Reconnect Google Account' : 'Connect with Google (OAuth2)' }}</span>
                  </button>
                  <span class="xs subtle">Save Client ID &amp; Secret first, then click to authorize Gmail send scope.</span>
                </div>
              } @else {
                <div class="xs subtle">Tip: Save the channel with Client ID &amp; Secret first, then edit to click "Connect with Google" (or paste a Refresh Token directly).</div>
              }
            }

            <!-- EMAIL: OUTLOOK / MICROSOFT GRAPH API -->
            @if (formType === 'email_outlook') {
              <div class="section-label">Outlook / Microsoft 365 Graph API</div>
              <div class="form-grid cols-3">
                <div class="field">
                  <label class="field-label" for="ol-mode">Auth Mode</label>
                  <select id="ol-mode" class="select" name="outlookAuthMode" [(ngModel)]="outlookAuthMode">
                    <option value="client_credentials">App-Only (Client Credentials)</option>
                    <option value="oauth_delegated">Delegated User (OAuth2)</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="ol-tenant">Azure Tenant ID</label>
                  <input id="ol-tenant" class="input mono" name="outlookTenantId" placeholder="common or tenant GUID" [(ngModel)]="outlookTenantId" />
                </div>
                <div class="field">
                  <label class="field-label" for="ol-mailbox">Sender Mailbox</label>
                  <input
                    id="ol-mailbox"
                    class="input mono"
                    name="outlookSenderMailbox"
                    placeholder="alerts@company.com (required for App-Only)"
                    [(ngModel)]="outlookSenderMailbox"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="ol-cid">Application (Client) ID</label>
                  <input id="ol-cid" class="input mono" name="oauthClientId" required [(ngModel)]="oauthClientId" />
                </div>
                <div class="field">
                  <label class="field-label" for="ol-csec">
                    Client Secret {{ secretBadge('client_secret') }}
                  </label>
                  <input
                    id="ol-csec"
                    type="password"
                    class="input mono"
                    name="oauthClientSecret"
                    [placeholder]="hasSecret('client_secret') ? 'Leave blank to keep stored secret' : 'Azure client secret'"
                    [(ngModel)]="oauthClientSecret"
                  />
                </div>
                @if (outlookAuthMode === 'oauth_delegated') {
                  <div class="field">
                    <label class="field-label" for="ol-rt">
                      Refresh Token {{ secretBadge('refresh_token') }}
                    </label>
                    <input
                      id="ol-rt"
                      type="password"
                      class="input mono"
                      name="oauthRefreshToken"
                      [placeholder]="hasSecret('refresh_token') ? 'Connected (leave blank to keep)' : 'Or use Connect button'"
                      [(ngModel)]="oauthRefreshToken"
                    />
                  </div>
                }
              </div>
              @if (outlookAuthMode === 'oauth_delegated' && editingChannel()) {
                <div class="row gap-8">
                  <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    [disabled]="oauthBusy()"
                    (click)="connectOAuth()"
                  >
                    <app-icon name="link" [size]="14" />
                    <span>{{ editingChannel()!.oauth_connected ? 'Reconnect Microsoft Account' : 'Connect with Microsoft (OAuth2)' }}</span>
                  </button>
                  <span class="xs subtle">Authorizes Microsoft Graph Mail.Send delegated scope.</span>
                </div>
              }
            }

            <!-- SHARED EMAIL RECIPIENTS & TEMPLATES -->
            @if (isEmailType(formType)) {
              <div class="form-grid cols-2">
                <div class="field">
                  <label class="field-label" for="email-to">To Recipients (comma-separated)</label>
                  <input id="email-to" class="input mono" name="emailTo" placeholder="ops@example.com, team@example.com" [(ngModel)]="emailTo" />
                </div>
                <div class="field">
                  <label class="field-label" for="email-cc">CC Recipients (optional)</label>
                  <input id="email-cc" class="input mono" name="emailCc" placeholder="audit@example.com" [(ngModel)]="emailCc" />
                </div>
                <div class="field">
                  <label class="field-label" for="email-subj">Subject Template (optional)</label>
                  <input id="email-subj" class="input mono" name="emailSubjectTemplate" [placeholder]="placeholders.emailSubject" [(ngModel)]="emailSubjectTemplate" />
                </div>
                <div class="field">
                  <label class="field-label" for="email-body">Body Template (optional)</label>
                  <input id="email-body" class="input mono" name="emailBodyTemplate" [placeholder]="placeholders.emailBody" [(ngModel)]="emailBodyTemplate" />
                </div>
              </div>
            }

            <!-- TELEGRAM BOT -->
            @if (formType === 'telegram') {
              <div class="section-label">Telegram Bot API</div>
              <div class="form-grid cols-3">
                <div class="field span-2">
                  <label class="field-label" for="tg-token">
                    Bot Token (from &#64;BotFather) {{ secretBadge('bot_token') }}
                  </label>
                  <input
                    id="tg-token"
                    type="password"
                    class="input mono"
                    name="tgBotToken"
                    [placeholder]="hasSecret('bot_token') ? 'Leave blank to keep stored bot token' : '123456789:AAH...'"
                    [(ngModel)]="tgBotToken"
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="tg-chat">Chat / Group ID</label>
                  <input id="tg-chat" class="input mono" name="tgChatId" required placeholder="-1001234567890" [(ngModel)]="tgChatId" />
                </div>
                <div class="field">
                  <label class="field-label" for="tg-thread">Topic Thread ID (optional)</label>
                  <input id="tg-thread" class="input mono" name="tgThreadId" placeholder="Forum topic ID" [(ngModel)]="tgThreadId" />
                </div>
                <div class="field">
                  <label class="field-label" for="tg-parse">Parse Mode</label>
                  <select id="tg-parse" class="select" name="tgParseMode" [(ngModel)]="tgParseMode">
                    <option value="HTML">HTML</option>
                    <option value="MarkdownV2">MarkdownV2</option>
                    <option value="">Plain text</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label">&nbsp;</label>
                  <label class="check">
                    <input type="checkbox" name="tgSilent" [(ngModel)]="tgDisableNotification" />
                    <span>Silent notification</span>
                  </label>
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="tg-tpl">Message Template (optional)</label>
                <textarea id="tg-tpl" class="textarea mono" rows="2" name="tgTemplate" [placeholder]="placeholders.telegram" [(ngModel)]="tgMessageTemplate"></textarea>
              </div>
            }

            <!-- JIRA -->
            @if (formType === 'jira') {
              <div class="section-label">Jira Integration</div>
              <div class="form-grid cols-3">
                <div class="field span-2">
                  <label class="field-label" for="jira-url">Jira Base URL</label>
                  <input id="jira-url" class="input mono" name="jiraBaseUrl" required placeholder="https://your-org.atlassian.net" [(ngModel)]="jiraBaseUrl" />
                </div>
                <div class="field">
                  <label class="field-label" for="jira-dep">Deployment</label>
                  <select id="jira-dep" class="select" name="jiraDeployment" [(ngModel)]="jiraDeployment">
                    <option value="cloud">Jira Cloud (REST API v3)</option>
                    <option value="server">Jira Server / DC (REST API v2)</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="jira-mode">Action Mode</label>
                  <select id="jira-mode" class="select" name="jiraMode" [(ngModel)]="jiraMode">
                    <option value="create_issue">Create Issue</option>
                    <option value="add_comment">Add Comment to Issue</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="jira-auth">Authentication</label>
                  <select id="jira-auth" class="select" name="jiraAuthMode" [(ngModel)]="jiraAuthMode">
                    <option value="basic">Basic (Email/User + API Token)</option>
                    <option value="pat">Bearer Personal Access Token (Server/DC)</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="jira-email">Account Email / Username</label>
                  <input id="jira-email" class="input mono" name="jiraEmail" placeholder="bot@company.com" [(ngModel)]="jiraEmail" />
                </div>
                <div class="field">
                  <label class="field-label" for="jira-token">
                    API Token / PAT {{ secretBadge('api_token') }}
                  </label>
                  <input
                    id="jira-token"
                    type="password"
                    class="input mono"
                    name="jiraApiToken"
                    [placeholder]="hasSecret('api_token') ? 'Leave blank to keep stored token' : 'Atlassian API token or PAT'"
                    [(ngModel)]="jiraApiToken"
                  />
                </div>
                @if (jiraMode === 'create_issue') {
                  <div class="field">
                    <label class="field-label" for="jira-proj">Project Key</label>
                    <input id="jira-proj" class="input mono" name="jiraProjectKey" required placeholder="OPS" [(ngModel)]="jiraProjectKey" />
                  </div>
                  <div class="field">
                    <label class="field-label" for="jira-itype">Issue Type</label>
                    <input id="jira-itype" class="input" name="jiraIssueType" placeholder="Task / Incident / Bug" [(ngModel)]="jiraIssueType" />
                  </div>
                  <div class="field">
                    <label class="field-label" for="jira-prio">Priority (optional)</label>
                    <input id="jira-prio" class="input" name="jiraPriority" placeholder="High" [(ngModel)]="jiraPriority" />
                  </div>
                  <div class="field span-2">
                    <label class="field-label" for="jira-labels">Labels (comma-separated)</label>
                    <input id="jira-labels" class="input mono" name="jiraLabels" placeholder="raspsms, alert" [(ngModel)]="jiraLabels" />
                  </div>
                } @else {
                  <div class="field span-2">
                    <label class="field-label" for="jira-key">Target Issue Key</label>
                    <input id="jira-key" class="input mono" name="jiraIssueKey" required placeholder="OPS-123" [(ngModel)]="jiraIssueKey" />
                  </div>
                }
              </div>
              <div class="form-grid cols-2">
                @if (jiraMode === 'create_issue') {
                  <div class="field">
                    <label class="field-label" for="jira-sum">Summary Template (optional)</label>
                    <input id="jira-sum" class="input mono" name="jiraSummaryTemplate" [placeholder]="placeholders.jiraSummary" [(ngModel)]="jiraSummaryTemplate" />
                  </div>
                }
                <div class="field" [class.span-2]="jiraMode === 'add_comment'">
                  <label class="field-label" for="jira-desc">
                    {{ jiraMode === 'create_issue' ? 'Description Template (optional)' : 'Comment Template (optional)' }}
                  </label>
                  <textarea id="jira-desc" class="textarea mono" rows="2" name="jiraDescTemplate" [placeholder]="placeholders.jiraDesc" [(ngModel)]="jiraDescriptionTemplate"></textarea>
                </div>
              </div>
            }

            <!-- EVENT SUBSCRIPTIONS & FILTERS -->
            <div class="section-label">Event Subscriptions &amp; Filters</div>
            <div class="row gap-8">
              <button type="button" class="btn btn-sm" (click)="selectAllEvents()">Select All</button>
              <button type="button" class="btn btn-sm btn-ghost" (click)="selectSmsEventsOnly()">SMS Only</button>
              <button type="button" class="btn btn-sm btn-ghost" (click)="selectInfraEventsOnly()">Infra Only</button>
            </div>
            <div class="form-grid cols-2">
              @for (ev of eventOptions(); track ev.id) {
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="formEvents.has(ev.id)"
                    (change)="toggleEvent(ev.id)"
                  />
                  <span>{{ ev.label }} <span class="mono xs subtle">({{ ev.id }})</span></span>
                </label>
              }
            </div>

            @if (sims.length > 0) {
              <div class="field">
                <span class="field-label">SIM Filter (leave unchecked for all SIMs)</span>
                <div class="row gap-12" style="flex-wrap: wrap">
                  @for (s of sims; track s.phone_id) {
                    <label class="check">
                      <input
                        type="checkbox"
                        [checked]="formSimFilter.has(s.phone_id)"
                        (change)="toggleSimFilter(s.phone_id)"
                      />
                      <span>{{ s.label || s.phone_id }}</span>
                    </label>
                  }
                </div>
              </div>
            }

            <div class="form-grid cols-2">
              <div class="field">
                <label class="field-label" for="f-sender">Sender / Number Filter (optional)</label>
                <input
                  id="f-sender"
                  class="input mono"
                  name="senderFilter"
                  placeholder="+3069, Bank or /^\\+44/"
                  [(ngModel)]="formSenderFilter"
                />
                <span class="field-hint">Comma-separated substrings or /regex/</span>
              </div>
              <div class="field">
                <label class="field-label" for="f-kw">Keyword Filter (optional)</label>
                <input
                  id="f-kw"
                  class="input mono"
                  name="keywordFilter"
                  placeholder="OTP, Alert or /code\\s+\\d+/"
                  [(ngModel)]="formKeywordFilter"
                />
                <span class="field-hint">Matches message text or event summary</span>
              </div>
            </div>

            <div class="xs subtle">
              Template variables:
              <span class="mono">{{ templateVarsList }}</span>
            </div>

            <div class="panel-foot row gap-8">
              <div class="spacer"></div>
              <button type="button" class="btn" (click)="closeModal()">Cancel</button>
              <button type="submit" class="btn btn-primary" [disabled]="busy()">
                <app-icon name="save" [size]="14" />
                <span>{{ busy() ? 'Saving...' : (editingChannel() ? 'Save Changes' : 'Create Channel') }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class NotificationsPanel implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);

  @Input() sims: SimInfo[] = [];
  @Output() readonly openMenu = new EventEmitter<void>();
  @Output() readonly toast = new EventEmitter<string>();

  readonly subTab = signal<'channels' | 'deliveries'>('channels');
  readonly loading = signal<boolean>(false);
  readonly busy = signal<boolean>(false);
  readonly oauthBusy = signal<boolean>(false);
  readonly testingId = signal<number | null>(null);
  readonly retryingId = signal<number | null>(null);
  readonly errorMsg = signal<string>('');
  readonly formError = signal<string>('');

  readonly meta = signal<NotificationMeta | null>(null);
  readonly channels = signal<NotificationChannel[]>([]);
  readonly deliveries = signal<NotificationDelivery[]>([]);
  readonly deliveriesTotal = signal<number>(0);

  readonly showModal = signal<boolean>(false);
  readonly editingChannel = signal<NotificationChannel | null>(null);

  readonly channelTypes: NotificationChannelType[] = [
    'webhook',
    'email_smtp',
    'email_gmail',
    'email_outlook',
    'telegram',
    'jira',
  ];
  readonly channelTypeLabels = CHANNEL_TYPE_LABELS;
  readonly placeholders = {
    webhook: '{"event":"{{event}}","from":"{{sender}}","text":"{{text}}"}',
    emailSubject: '[RaspSMS] {{title}}',
    emailBody: '{{summary}}',
    telegram: '<b>{{title}}</b>\n{{text}}',
    jiraSummary: '[SMS] {{title}}',
    jiraDesc: '{{summary}}\n{{text}}',
  };
  readonly templateVarsList =
    '{{event}} {{title}} {{summary}} {{phone_id}} {{sim_label}} {{sender}} {{destination}} {{text}} {{status}} {{agent_id}} {{modem_key}} {{node_id}} {{timestamp}}';

  // Delivery filter bindings
  filterChannelId = '';
  filterStatus = '';
  filterEvent = '';

  // Form fields
  formName = '';
  formType: NotificationChannelType = 'webhook';
  formEnabled = true;
  formIsDefaultEmail = false;
  formEvents = new Set<string>(['sms.received']);
  formSimFilter = new Set<string>();
  formSenderFilter = '';
  formKeywordFilter = '';
  formMaxAttempts = 3;

  // Webhook fields
  whUrl = '';
  whPreset: WebhookPreset = 'generic';
  whMethod: 'POST' | 'PUT' = 'POST';
  whSigningSecret = '';
  whHeadersText = '';
  whSecretHeadersText = '';
  whPayloadTemplate = '';

  // Email fields
  smtpHost = '';
  smtpPort = 587;
  smtpSecurity: 'starttls' | 'ssl' | 'none' = 'starttls';
  smtpUsername = '';
  smtpPassword = '';
  emailFrom = '';
  emailTo = '';
  emailCc = '';
  emailSubjectTemplate = '';
  emailBodyTemplate = '';

  // Gmail & Outlook OAuth2 fields
  oauthClientId = '';
  oauthClientSecret = '';
  oauthRefreshToken = '';
  outlookAuthMode: 'client_credentials' | 'oauth_delegated' = 'client_credentials';
  outlookTenantId = 'common';
  outlookSenderMailbox = '';

  // Telegram fields
  tgBotToken = '';
  tgChatId = '';
  tgThreadId = '';
  tgParseMode: 'HTML' | 'MarkdownV2' | '' = 'HTML';
  tgDisableNotification = false;
  tgMessageTemplate = '';

  // Jira fields
  jiraBaseUrl = '';
  jiraDeployment: 'cloud' | 'server' = 'cloud';
  jiraMode: 'create_issue' | 'add_comment' = 'create_issue';
  jiraAuthMode: 'basic' | 'pat' = 'basic';
  jiraEmail = '';
  jiraApiToken = '';
  jiraProjectKey = '';
  jiraIssueType = 'Task';
  jiraPriority = '';
  jiraLabels = '';
  jiraIssueKey = '';
  jiraSummaryTemplate = '';
  jiraDescriptionTemplate = '';

  private readonly oauthListener = (ev: MessageEvent): void => {
    if (typeof window !== 'undefined' && ev.origin !== window.location.origin) return;
    const data = ev.data;
    if (!data || data.type !== 'raspsms_oauth_complete') return;
    this.oauthBusy.set(false);
    if (data.ok) {
      this.toast.emit(data.message || 'OAuth2 account connected');
      void this.loadChannels().then(() => {
        const cur = this.editingChannel();
        if (cur && data.channel_id === cur.id) {
          const fresh = this.channels().find((c) => c.id === cur.id) || null;
          this.editingChannel.set(fresh);
        }
      });
    } else {
      this.formError.set(data.message || 'OAuth2 connection failed');
    }
  };

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.oauthListener);
    }
    void this.loadAll();
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.oauthListener);
    }
  }

  eventOptions(): NotificationEventOption[] {
    return this.meta()?.events || DEFAULT_EVENTS;
  }

  isEmailType(t: NotificationChannelType): boolean {
    return t === 'email_smtp' || t === 'email_gmail' || t === 'email_outlook';
  }

  hasSecret(key: string): boolean {
    return Boolean(this.editingChannel()?.secret_fields_set?.includes(key));
  }

  secretBadge(key: string): string {
    const ch = this.editingChannel();
    if (!ch || !ch.secret_fields_set?.includes(key)) return '';
    const hint = ch.secret_hints?.[key];
    return hint ? `(set: ${hint})` : '(set)';
  }

  providerShortLabel(ch: NotificationChannel): string {
    if (ch.channel_type === 'webhook') {
      const preset = String(ch.config?.['preset'] || 'generic').toLowerCase();
      if (preset === 'slack') return 'Slack Webhook';
      if (preset === 'discord') return 'Discord Webhook';
      if (preset === 'teams') return 'Teams Webhook';
      return 'Webhook';
    }
    if (ch.channel_type === 'email_smtp') return 'Email (SMTP)';
    if (ch.channel_type === 'email_gmail') return 'Gmail API';
    if (ch.channel_type === 'email_outlook') return 'Outlook Graph';
    if (ch.channel_type === 'telegram') return 'Telegram Bot';
    if (ch.channel_type === 'jira') {
      return ch.config?.['deployment'] === 'server' ? 'Jira Server/DC' : 'Jira Cloud';
    }
    return ch.channel_type;
  }

  formatEventsSummary(events: string[]): string {
    if (!events || events.length === 0) return 'None';
    if (events.includes('*')) return 'All events';
    if (events.length <= 2) return events.join(', ');
    return `${events.slice(0, 2).join(', ')} +${events.length - 2}`;
  }

  deliveryTone(status: string): string {
    if (status === 'sent') return 'tone-ok';
    if (status === 'retrying' || status === 'pending') return 'tone-warn';
    if (status === 'failed') return 'tone-err';
    return 'tone-off';
  }

  formatTime(iso?: string | null): string {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString();
  }

  async loadAll(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set('');
    try {
      const [meta, channels, deliv] = await Promise.all([
        this.api.getNotificationMeta(),
        this.api.listNotificationChannels(),
        this.api.listNotificationDeliveries({ limit: 50 }),
      ]);
      this.meta.set(meta);
      this.channels.set(channels);
      this.deliveries.set(deliv.items);
      this.deliveriesTotal.set(deliv.total);
    } catch (e: any) {
      this.errorMsg.set(e?.error?.detail || e?.message || 'Failed to load notifications');
    } finally {
      this.loading.set(false);
    }
  }

  async loadChannels(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set('');
    try {
      this.channels.set(await this.api.listNotificationChannels());
    } catch (e: any) {
      this.errorMsg.set(e?.error?.detail || e?.message || 'Failed to load channels');
    } finally {
      this.loading.set(false);
    }
  }

  async loadDeliveries(): Promise<void> {
    this.loading.set(true);
    this.errorMsg.set('');
    try {
      const res = await this.api.listNotificationDeliveries({
        channel_id: this.filterChannelId ? Number(this.filterChannelId) : null,
        status: this.filterStatus || undefined,
        event_type: this.filterEvent || undefined,
        limit: 100,
      });
      this.deliveries.set(res.items);
      this.deliveriesTotal.set(res.total);
    } catch (e: any) {
      this.errorMsg.set(e?.error?.detail || e?.message || 'Failed to load deliveries');
    } finally {
      this.loading.set(false);
    }
  }

  switchSubTab(tab: 'channels' | 'deliveries'): void {
    this.subTab.set(tab);
    if (tab === 'deliveries') {
      void this.loadDeliveries();
    } else {
      void this.loadChannels();
    }
  }

  private resetForm(): void {
    this.formError.set('');
    this.formName = '';
    this.formType = 'webhook';
    this.formEnabled = true;
    this.formIsDefaultEmail = false;
    this.formEvents = new Set<string>(['sms.received']);
    this.formSimFilter = new Set<string>();
    this.formSenderFilter = '';
    this.formKeywordFilter = '';
    this.formMaxAttempts = 3;

    this.whUrl = '';
    this.whPreset = 'generic';
    this.whMethod = 'POST';
    this.whSigningSecret = '';
    this.whHeadersText = '';
    this.whSecretHeadersText = '';
    this.whPayloadTemplate = '';

    this.smtpHost = '';
    this.smtpPort = 587;
    this.smtpSecurity = 'starttls';
    this.smtpUsername = '';
    this.smtpPassword = '';
    this.emailFrom = '';
    this.emailTo = '';
    this.emailCc = '';
    this.emailSubjectTemplate = '';
    this.emailBodyTemplate = '';

    this.oauthClientId = '';
    this.oauthClientSecret = '';
    this.oauthRefreshToken = '';
    this.outlookAuthMode = 'client_credentials';
    this.outlookTenantId = 'common';
    this.outlookSenderMailbox = '';

    this.tgBotToken = '';
    this.tgChatId = '';
    this.tgThreadId = '';
    this.tgParseMode = 'HTML';
    this.tgDisableNotification = false;
    this.tgMessageTemplate = '';

    this.jiraBaseUrl = '';
    this.jiraDeployment = 'cloud';
    this.jiraMode = 'create_issue';
    this.jiraAuthMode = 'basic';
    this.jiraEmail = '';
    this.jiraApiToken = '';
    this.jiraProjectKey = '';
    this.jiraIssueType = 'Task';
    this.jiraPriority = '';
    this.jiraLabels = '';
    this.jiraIssueKey = '';
    this.jiraSummaryTemplate = '';
    this.jiraDescriptionTemplate = '';
  }

  openCreateModal(): void {
    this.resetForm();
    this.editingChannel.set(null);
    this.showModal.set(true);
  }

  openEditModal(ch: NotificationChannel): void {
    this.resetForm();
    this.editingChannel.set(ch);
    this.formName = ch.name;
    this.formType = ch.channel_type;
    this.formEnabled = ch.enabled;
    this.formIsDefaultEmail = ch.is_default_email;
    this.formEvents = new Set<string>(ch.events || ['sms.received']);
    this.formSimFilter = new Set<string>(ch.sim_filter || []);
    this.formSenderFilter = ch.sender_filter || '';
    this.formKeywordFilter = ch.keyword_filter || '';

    const cfg = ch.config || {};
    this.formMaxAttempts = Number(cfg['max_attempts'] || 3);

    if (ch.channel_type === 'webhook') {
      this.whUrl = String(cfg['url'] || '');
      this.whPreset = (cfg['preset'] || 'generic') as WebhookPreset;
      this.whMethod = (cfg['method'] || 'POST') as 'POST' | 'PUT';
      this.whHeadersText = formatKeyValueLines(cfg['headers']);
      this.whPayloadTemplate = String(cfg['payload_template'] || '');
    } else if (this.isEmailType(ch.channel_type)) {
      this.emailFrom = String(cfg['from_addr'] || '');
      this.emailTo = Array.isArray(cfg['to']) ? cfg['to'].join(', ') : String(cfg['to'] || '');
      this.emailCc = Array.isArray(cfg['cc']) ? cfg['cc'].join(', ') : String(cfg['cc'] || '');
      this.emailSubjectTemplate = String(cfg['subject_template'] || '');
      this.emailBodyTemplate = String(cfg['body_template'] || '');
      if (ch.channel_type === 'email_smtp') {
        this.smtpHost = String(cfg['smtp_host'] || '');
        this.smtpPort = Number(cfg['smtp_port'] || 587);
        this.smtpSecurity = (cfg['security'] || 'starttls') as 'starttls' | 'ssl' | 'none';
        this.smtpUsername = String(cfg['smtp_username'] || '');
      } else {
        this.oauthClientId = String(cfg['client_id'] || '');
        if (ch.channel_type === 'email_outlook') {
          this.outlookAuthMode = (cfg['auth_mode'] || 'client_credentials') as
            | 'client_credentials'
            | 'oauth_delegated';
          this.outlookTenantId = String(cfg['tenant_id'] || 'common');
          this.outlookSenderMailbox = String(cfg['sender_mailbox'] || '');
        }
      }
    } else if (ch.channel_type === 'telegram') {
      this.tgChatId = String(cfg['chat_id'] || '');
      this.tgThreadId = cfg['message_thread_id'] != null ? String(cfg['message_thread_id']) : '';
      this.tgParseMode = (cfg['parse_mode'] ?? 'HTML') as 'HTML' | 'MarkdownV2' | '';
      this.tgDisableNotification = Boolean(cfg['disable_notification']);
      this.tgMessageTemplate = String(cfg['message_template'] || '');
    } else if (ch.channel_type === 'jira') {
      this.jiraBaseUrl = String(cfg['base_url'] || '');
      this.jiraDeployment = (cfg['deployment'] || 'cloud') as 'cloud' | 'server';
      this.jiraMode = (cfg['mode'] || 'create_issue') as 'create_issue' | 'add_comment';
      this.jiraAuthMode = (cfg['auth_mode'] || 'basic') as 'basic' | 'pat';
      this.jiraEmail = String(cfg['email'] || cfg['username'] || '');
      this.jiraProjectKey = String(cfg['project_key'] || '');
      this.jiraIssueType = String(cfg['issue_type'] || 'Task');
      this.jiraPriority = String(cfg['priority'] || '');
      this.jiraLabels = Array.isArray(cfg['labels'])
        ? cfg['labels'].join(', ')
        : String(cfg['labels'] || '');
      this.jiraIssueKey = String(cfg['issue_key'] || '');
      this.jiraSummaryTemplate = String(cfg['summary_template'] || '');
      this.jiraDescriptionTemplate = String(cfg['description_template'] || '');
    }
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
    this.formError.set('');
  }

  toggleEvent(eventId: string): void {
    if (this.formEvents.has(eventId)) {
      this.formEvents.delete(eventId);
    } else {
      this.formEvents.add(eventId);
    }
  }

  selectAllEvents(): void {
    this.formEvents = new Set(this.eventOptions().map((e) => e.id));
  }

  selectSmsEventsOnly(): void {
    this.formEvents = new Set(this.eventOptions().filter((e) => e.group === 'sms').map((e) => e.id));
  }

  selectInfraEventsOnly(): void {
    this.formEvents = new Set(
      this.eventOptions().filter((e) => e.group === 'infrastructure').map((e) => e.id)
    );
  }

  toggleSimFilter(phoneId: string): void {
    if (this.formSimFilter.has(phoneId)) {
      this.formSimFilter.delete(phoneId);
    } else {
      this.formSimFilter.add(phoneId);
    }
  }

  buildWritePayload(): NotificationChannelWrite {
    const config: Record<string, any> = {
      max_attempts: Math.max(1, Math.min(6, Number(this.formMaxAttempts) || 3)),
    };
    const secrets: Record<string, any> = {};

    if (this.formType === 'webhook') {
      config['url'] = this.whUrl.trim();
      config['preset'] = this.whPreset;
      config['method'] = this.whMethod;
      config['headers'] = parseKeyValueLines(this.whHeadersText);
      if (this.whPayloadTemplate.trim()) config['payload_template'] = this.whPayloadTemplate.trim();
      if (this.whSigningSecret.trim()) secrets['signing_secret'] = this.whSigningSecret.trim();
      const secHeaders = parseKeyValueLines(this.whSecretHeadersText);
      if (Object.keys(secHeaders).length > 0) secrets['secret_headers'] = secHeaders;
    } else if (this.isEmailType(this.formType)) {
      config['from_addr'] = this.emailFrom.trim();
      config['to'] = this.emailTo
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      config['cc'] = this.emailCc
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (this.emailSubjectTemplate.trim()) config['subject_template'] = this.emailSubjectTemplate.trim();
      if (this.emailBodyTemplate.trim()) config['body_template'] = this.emailBodyTemplate.trim();

      if (this.formType === 'email_smtp') {
        config['smtp_host'] = this.smtpHost.trim();
        config['smtp_port'] = Number(this.smtpPort) || 587;
        config['security'] = this.smtpSecurity;
        config['smtp_username'] = this.smtpUsername.trim();
        if (this.smtpPassword.trim()) secrets['smtp_password'] = this.smtpPassword.trim();
      } else if (this.formType === 'email_gmail') {
        config['client_id'] = this.oauthClientId.trim();
        if (this.oauthClientSecret.trim()) secrets['client_secret'] = this.oauthClientSecret.trim();
        if (this.oauthRefreshToken.trim()) secrets['refresh_token'] = this.oauthRefreshToken.trim();
      } else if (this.formType === 'email_outlook') {
        config['auth_mode'] = this.outlookAuthMode;
        config['tenant_id'] = this.outlookTenantId.trim() || 'common';
        config['client_id'] = this.oauthClientId.trim();
        config['sender_mailbox'] = this.outlookSenderMailbox.trim();
        if (this.oauthClientSecret.trim()) secrets['client_secret'] = this.oauthClientSecret.trim();
        if (this.oauthRefreshToken.trim()) secrets['refresh_token'] = this.oauthRefreshToken.trim();
      }
    } else if (this.formType === 'telegram') {
      config['chat_id'] = this.tgChatId.trim();
      config['parse_mode'] = this.tgParseMode;
      config['disable_notification'] = this.tgDisableNotification;
      if (this.tgThreadId.trim()) config['message_thread_id'] = Number(this.tgThreadId.trim());
      if (this.tgMessageTemplate.trim()) config['message_template'] = this.tgMessageTemplate.trim();
      if (this.tgBotToken.trim()) secrets['bot_token'] = this.tgBotToken.trim();
    } else if (this.formType === 'jira') {
      config['base_url'] = this.jiraBaseUrl.trim();
      config['deployment'] = this.jiraDeployment;
      config['mode'] = this.jiraMode;
      config['auth_mode'] = this.jiraAuthMode;
      config['email'] = this.jiraEmail.trim();
      config['project_key'] = this.jiraProjectKey.trim().toUpperCase();
      config['issue_type'] = this.jiraIssueType.trim() || 'Task';
      config['priority'] = this.jiraPriority.trim();
      config['labels'] = this.jiraLabels
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      config['issue_key'] = this.jiraIssueKey.trim().toUpperCase();
      if (this.jiraSummaryTemplate.trim()) config['summary_template'] = this.jiraSummaryTemplate.trim();
      if (this.jiraDescriptionTemplate.trim()) {
        config['description_template'] = this.jiraDescriptionTemplate.trim();
      }
      if (this.jiraApiToken.trim()) secrets['api_token'] = this.jiraApiToken.trim();
    }

    return {
      name: this.formName.trim(),
      channel_type: this.formType,
      enabled: this.formEnabled,
      is_default_email: this.isEmailType(this.formType) ? this.formIsDefaultEmail : false,
      events: Array.from(this.formEvents),
      sim_filter: Array.from(this.formSimFilter),
      sender_filter: this.formSenderFilter.trim(),
      keyword_filter: this.formKeywordFilter.trim(),
      config,
      secrets,
    };
  }

  async saveChannel(): Promise<void> {
    this.formError.set('');
    if (!this.formName.trim()) {
      this.formError.set('Channel name is required.');
      return;
    }
    if (this.formEvents.size === 0) {
      this.formError.set('Select at least one event.');
      return;
    }
    const payload = this.buildWritePayload();
    this.busy.set(true);
    try {
      const existing = this.editingChannel();
      if (existing) {
        await this.api.updateNotificationChannel(existing.id, payload);
        this.toast.emit(`Updated channel "${payload.name}"`);
      } else {
        await this.api.createNotificationChannel(payload);
        this.toast.emit(`Created channel "${payload.name}"`);
      }
      this.showModal.set(false);
      await this.loadChannels();
    } catch (e: any) {
      this.formError.set(e?.error?.detail || e?.message || 'Failed to save channel');
    } finally {
      this.busy.set(false);
    }
  }

  async toggleChannelEnabled(ch: NotificationChannel): Promise<void> {
    try {
      await this.api.updateNotificationChannel(ch.id, { enabled: !ch.enabled });
      this.toast.emit(`${ch.name} ${!ch.enabled ? 'enabled' : 'disabled'}`);
      await this.loadChannels();
    } catch (e: any) {
      this.errorMsg.set(e?.error?.detail || e?.message || 'Failed to update channel');
    }
  }

  async deleteChannel(ch: NotificationChannel): Promise<void> {
    if (typeof confirm === 'function' && !confirm(`Delete notification channel "${ch.name}"?`)) {
      return;
    }
    try {
      await this.api.deleteNotificationChannel(ch.id);
      this.toast.emit(`Deleted channel "${ch.name}"`);
      await this.loadChannels();
    } catch (e: any) {
      this.errorMsg.set(e?.error?.detail || e?.message || 'Failed to delete channel');
    }
  }

  async testChannel(ch: NotificationChannel): Promise<void> {
    this.testingId.set(ch.id);
    try {
      const res = await this.api.testNotificationChannel(ch.id, { event_type: 'sms.received' });
      if (res.ok) {
        this.toast.emit(`Test notification sent to "${ch.name}"`);
      } else {
        this.toast.emit(`Test failed for "${ch.name}": ${res.error_message || 'Error'}`);
      }
      await this.loadChannels();
    } catch (e: any) {
      this.toast.emit(`Test error: ${e?.error?.detail || e?.message || 'Error'}`);
    } finally {
      this.testingId.set(null);
    }
  }

  async connectOAuth(): Promise<void> {
    const ch = this.editingChannel();
    if (!ch) return;
    this.oauthBusy.set(true);
    this.formError.set('');
    try {
      const res = await this.api.startNotificationOAuth(ch.id);
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        const popup = window.open(res.authorize_url, 'raspsms_oauth', 'width=560,height=700');
        if (!popup) {
          window.location.href = res.authorize_url;
        }
      }
    } catch (e: any) {
      this.oauthBusy.set(false);
      this.formError.set(e?.error?.detail || e?.message || 'Failed to start OAuth2 flow');
    }
  }

  async retryDelivery(d: NotificationDelivery): Promise<void> {
    this.retryingId.set(d.id);
    try {
      const res = await this.api.retryNotificationDelivery(d.id);
      this.toast.emit(res.ok ? `Delivery #${d.id} succeeded` : `Retry failed: ${res.error_message || 'Error'}`);
      await this.loadDeliveries();
    } catch (e: any) {
      this.toast.emit(`Retry error: ${e?.error?.detail || e?.message || 'Error'}`);
    } finally {
      this.retryingId.set(null);
    }
  }

  async purgeOldDeliveries(): Promise<void> {
    this.busy.set(true);
    try {
      const res = await this.api.purgeNotificationDeliveries(30);
      this.toast.emit(`Purged ${res.deleted} old delivery record(s)`);
      await this.loadDeliveries();
    } catch (e: any) {
      this.errorMsg.set(e?.error?.detail || e?.message || 'Failed to purge delivery logs');
    } finally {
      this.busy.set(false);
    }
  }
}
