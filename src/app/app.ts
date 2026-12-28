import { Component, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { Icon } from './icon';
import { NotificationsPanel } from './notifications-panel';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AgentEnrollmentTokenInfo,
  AgentHostInfo,
  AgentModemInfo,
  ApiService,
  ComplianceLogItem,
  Esp32DiscoverNumberResponse,
  Esp32NodeInfo,
  ManagedUser,
  SecurityAuditItem,
  SimInfo,
  SimServiceAction,
  SmsTemplate,
  ThreadSummary,
  TimelineMessage,
  UserInfo,
} from './api.service';

/** CSS tone class applied to status dots / labels. */
export type StatusTone = 'tone-ok' | 'tone-info' | 'tone-warn' | 'tone-err' | 'tone-off';

/** Delivery-state buckets used by the log table status filter. */
export type ComplianceStatusFilter = 'all' | 'delivered' | 'sent' | 'queued' | 'failed';

const FAILED_STATUSES = new Set(['DeliveryFailed', 'SendingError', 'Error']);
const SENT_STATUSES = new Set(['SendingOK', 'DeliveryPending']);

const GSM7_SET = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1bÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€\f"
);
const GSM7_EXT = new Set("^{}\\[~]|€\f");

const GSM7_TRANSLIT_MAP: Record<string, string> = {
  α: 'A', ά: 'A', Α: 'A', Ά: 'A',
  β: 'B', Β: 'B',
  γ: 'Γ', Γ: 'Γ',
  δ: 'Δ', Δ: 'Δ',
  ε: 'E', έ: 'E', Ε: 'E', Έ: 'E',
  ζ: 'Z', Ζ: 'Z',
  η: 'H', ή: 'H', Η: 'H', Ή: 'H',
  θ: 'Θ', Θ: 'Θ',
  ι: 'I', ί: 'I', ϊ: 'I', ΐ: 'I', Ι: 'I', Ί: 'I', Ϊ: 'I',
  κ: 'K', Κ: 'K',
  λ: 'Λ', Λ: 'Λ',
  μ: 'M', Μ: 'M',
  ν: 'N', Ν: 'N',
  ξ: 'Ξ', Ξ: 'Ξ',
  ο: 'O', ό: 'O', Ο: 'O', Ό: 'O',
  π: 'Π', Π: 'Π',
  ρ: 'P', Ρ: 'P',
  σ: 'Σ', ς: 'Σ', Σ: 'Σ',
  τ: 'T', Τ: 'T',
  υ: 'Y', ύ: 'Y', ϋ: 'Y', ΰ: 'Y', Υ: 'Y', Ύ: 'Y', Ϋ: 'Y',
  φ: 'Φ', Φ: 'Φ',
  χ: 'X', Χ: 'X',
  ψ: 'Ψ', Ψ: 'Ψ',
  ω: 'Ω', ώ: 'Ω', Ω: 'Ω', Ώ: 'Ω',
  '‘': "'", '’': "'", '“': '"', '”': '"', '«': '"', '»': '"',
  '–': '-', '—': '-', '\u00a0': ' ',
};

export function toGsm7Translit(text: string): string {
  let out = '';
  for (const ch of text) {
    out += GSM7_TRANSLIT_MAP[ch] ?? ch;
  }
  return out;
}

export function calcSmsParts(
  text: string,
  gsm7Translit: boolean
): {
  encoding: 'GSM-7' | 'UCS-2';
  length: number;
  parts: number;
  remaining: number;
  limitTotal: number;
  effectiveText: string;
  transliterated: boolean;
  nonGsmChars: string[];
} {
  if (!text) {
    return {
      encoding: 'GSM-7',
      length: 0,
      parts: 1,
      remaining: 160,
      limitTotal: 160,
      effectiveText: '',
      transliterated: false,
      nonGsmChars: [],
    };
  }
  const candidate = gsm7Translit ? toGsm7Translit(text) : text;
  const nonGsmSet = new Set<string>();
  for (const ch of candidate) {
    if (!GSM7_SET.has(ch)) {
      nonGsmSet.add(ch);
    }
  }
  const nonGsmChars = Array.from(nonGsmSet).slice(0, 8);
  if (nonGsmSet.size === 0) {
    let len = 0;
    for (const ch of candidate) len += GSM7_EXT.has(ch) ? 2 : 1;
    const transliterated = candidate !== text;
    if (len <= 160) {
      return {
        encoding: 'GSM-7',
        length: len,
        parts: 1,
        remaining: 160 - len,
        limitTotal: 160,
        effectiveText: candidate,
        transliterated,
        nonGsmChars: [],
      };
    }
    const parts = Math.ceil(len / 153);
    const limitTotal = parts * 153;
    return {
      encoding: 'GSM-7',
      length: len,
      parts,
      remaining: limitTotal - len,
      limitTotal,
      effectiveText: candidate,
      transliterated,
      nonGsmChars: [],
    };
  }
  const len = text.length;
  if (len <= 70) {
    return {
      encoding: 'UCS-2',
      length: len,
      parts: 1,
      remaining: 70 - len,
      limitTotal: 70,
      effectiveText: text,
      transliterated: false,
      nonGsmChars,
    };
  }
  const parts = Math.ceil(len / 67);
  const limitTotal = parts * 67;
  return {
    encoding: 'UCS-2',
    length: len,
    parts,
    remaining: limitTotal - len,
    limitTotal,
    effectiveText: text,
    transliterated: false,
    nonGsmChars,
  };
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, Icon, NotificationsPanel],
  host: { '(document:keydown)': 'onGlobalKeydown($event)' },
  template: `
    @if (toastMessage()) {
      <div class="toast" role="status" aria-live="polite">
        <app-icon name="info" />
        <span>{{ toastMessage() }}</span>
      </div>
    }

    @if (!user()) {
      <div class="login">
        <button
          type="button"
          class="btn btn-ghost btn-icon login-theme"
          (click)="toggleTheme()"
          [title]="theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
          [attr.aria-label]="theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
        >
          <app-icon [name]="theme() === 'dark' ? 'sun' : 'moon'" />
        </button>
        <form class="login-card" (ngSubmit)="doLogin()">
          <div class="panel-head">
            <span class="brand-mark"><app-icon name="brand" [size]="16" /></span>
            <span class="panel-title">RaspSMS Gateway</span>
          </div>
          <div class="panel-body">
            <p class="sm muted">Sign in to manage SIM modems, messages and delivery logs.</p>
            @if (loginError()) {
              <div class="banner err" role="alert">
                <app-icon name="alert" />
                <span>{{ loginError() }}</span>
              </div>
            }
            <div class="field">
              <label for="login-username">Username</label>
              <input id="login-username" class="input" name="username" [(ngModel)]="loginUsername" required autocomplete="username" />
            </div>
            <div class="field">
              <label for="login-password">Password</label>
              <input
                id="login-password"
                class="input"
                type="password"
                name="password"
                [(ngModel)]="loginPassword"
                required
                autocomplete="current-password"
              />
            </div>
            @if (loginMfaRequired()) {
              <div class="field">
                <label for="login-totp">2FA Authenticator or backup code</label>
                <input
                  id="login-totp"
                  class="input mono"
                  name="totp_code"
                  [(ngModel)]="loginTotpCode"
                  placeholder="6-digit code or XXXX-XXXX"
                  autocomplete="one-time-code"
                  inputmode="text"
                />
                <span class="field-hint">Enter the 6-digit code from your authenticator app or a recovery backup code.</span>
              </div>
            }
            <button class="btn btn-primary btn-block" type="submit" [disabled]="busy()">
              {{ loginMfaRequired() ? 'Verify & sign in' : 'Sign in' }}
            </button>
          </div>
        </form>
      </div>
    } @else {
      <div class="shell" [class.nav-open]="menuOpen()">
        <div class="sidebar-backdrop" (click)="menuOpen.set(false)"></div>

        <!-- Sidebar: navigation, SIM inventory, account -->
        <aside class="sidebar" aria-label="Primary">
          <div class="sidebar-head">
            <span class="brand-mark"><app-icon name="brand" [size]="16" /></span>
            <span class="brand-name">RaspSMS</span>
            <span class="spacer"></span>
            <button
              type="button"
              class="btn btn-ghost btn-icon btn-sm mobile-only"
              (click)="menuOpen.set(false)"
              title="Close navigation"
              aria-label="Close navigation"
            >
              <app-icon name="x" />
            </button>
          </div>

          <nav class="sidebar-scroll">
            <button type="button" class="nav-item" [class.active]="activeTab() === 'messages'" (click)="switchTabFromMenu('messages')">
              <app-icon name="message" />
              <span>Messages</span>
              @if (totalUnread() > 0) {
                <span class="nav-meta">{{ totalUnread() }}</span>
              }
            </button>
            <button type="button" class="nav-item" [class.active]="activeTab() === 'compliance'" (click)="switchTabFromMenu('compliance')">
              <app-icon name="logs" />
              <span>Logs</span>
            </button>
            <button type="button" class="nav-item" [class.active]="showPremadeModal()" (click)="openPremadeFromMenu()">
              <app-icon name="zap" />
              <span>Templates</span>
              <span class="nav-meta">{{ smsTemplates().length }}</span>
            </button>
            <button type="button" class="nav-item" [class.active]="activeTab() === 'profiles'" (click)="switchTabFromMenu('profiles')">
              <app-icon name="smartphone" />
              <span>Profiles</span>
              <span class="nav-meta">{{ sims().length }}</span>
            </button>
            @if (user()!.role === 'admin') {
              <button type="button" class="nav-item" [class.active]="activeTab() === 'notifications'" (click)="switchTabFromMenu('notifications')">
                <app-icon name="bell" />
                <span>Notifications</span>
              </button>
              <button type="button" class="nav-item" [class.active]="activeTab() === 'system'" (click)="switchTabFromMenu('system')">
                <app-icon name="server" />
                <span>System</span>
              </button>
              <button type="button" class="nav-item" [class.active]="activeTab() === 'users'" (click)="switchTabFromMenu('users')">
                <app-icon name="users" />
                <span>Users</span>
              </button>
            }
            <button type="button" class="nav-item" [class.active]="activeTab() === 'settings'" (click)="switchTabFromMenu('settings')">
              <app-icon name="settings" />
              <span>Settings</span>
            </button>

            <div class="sidebar-label">
              <span>SIMs</span>
              <span class="mono">{{ onlineSimCount() }}/{{ sims().length }}</span>
            </div>
            @for (s of sims(); track s.phone_id) {
              <button
                type="button"
                class="sim-item"
                [class.active]="selectedSimId() === s.phone_id"
                [class.inactive]="!s.active"
                (click)="selectSimFromNav(s.phone_id)"
                [title]="signalTooltip(s)"
              >
                <span class="swatch" [style.background]="s.color"></span>
                <span class="sim-item-text">
                  <span class="sim-item-label truncate">{{ s.label || s.phone_id }}</span>
                  <span class="sim-item-id truncate">{{ s.phone_id }}</span>
                </span>
                @if (s.unread_count > 0) {
                  <span class="count">{{ s.unread_count }}</span>
                }
                <span class="dot" [ngClass]="simTone(s)"></span>
              </button>
            } @empty {
              <div class="xs subtle nav-item">No SIMs assigned</div>
            }
          </nav>

          <div class="sidebar-foot">
            <span class="avatar">{{ user()!.username.slice(0, 1).toUpperCase() }}</span>
            <div class="grow">
              <div class="sm truncate">{{ user()!.username }}</div>
              <div class="xs subtle mono">{{ user()!.role }}</div>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-icon btn-sm"
              (click)="toggleTheme()"
              [title]="theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
              [attr.aria-label]="theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            >
              <app-icon [name]="theme() === 'dark' ? 'sun' : 'moon'" />
            </button>
            <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="doLogout()" title="Sign out" aria-label="Sign out">
              <app-icon name="log-out" />
            </button>
          </div>
        </aside>

        <main class="main">
          <!-- ============================== MESSAGES ============================== -->
          @if (activeTab() === 'messages') {
            <header class="page-head">
              <button type="button" class="btn btn-ghost btn-icon mobile-only" (click)="menuOpen.set(true)" aria-label="Open navigation">
                <app-icon name="menu" />
              </button>
              <span class="page-title">Messages</span>
              @if (currentSim(); as cs) {
                <span class="crumb-sep">/</span>
                <span class="sm truncate">{{ cs.label || cs.phone_id }}</span>
                @if (cs.label && cs.label !== cs.phone_id) {
                  <span class="mono xs subtle hide-mobile">{{ cs.phone_id }}</span>
                }
                <span class="status hide-mobile" [ngClass]="simTone(cs)"><span class="dot"></span>{{ simStateCode(cs) }}</span>
              }
              <div class="page-actions">
                @if (currentSim(); as cs) {
                  @if (cs.active && !cs.online) {
                    <button
                      type="button"
                      class="btn btn-sm"
                      [disabled]="hwActionBusy()"
                      (click)="reinitModem(cs.phone_id)"
                      title="Re-initialize modem (ATZ)"
                    >
                      <app-icon name="rotate-ccw" [size]="14" />
                      <span class="hide-mobile">Re-init</span>
                    </button>
                  }
                }
                <button type="button" class="btn btn-sm hide-mobile" (click)="openPremadeModal()">
                  <app-icon name="zap" [size]="14" />
                  Templates
                </button>
                @if (currentSim()?.active) {
                  <button type="button" class="btn btn-sm btn-primary" (click)="startNewConversation()" title="Start new SMS conversation">
                    <app-icon name="plus" [size]="14" />
                    <span class="hide-mobile">New message</span>
                  </button>
                }
                <button
                  type="button"
                  class="btn btn-ghost btn-icon btn-sm"
                  [class.is-active]="hwDrawerOpen()"
                  (click)="toggleHwDrawer()"
                  title="Inspector: device, AT console, serial log"
                  aria-label="Toggle inspector"
                >
                  <app-icon name="panel-right" />
                </button>
              </div>
            </header>

            @if (showTechnicalInfo() && currentSim(); as cs) {
              <div class="statusline" [title]="signalTooltip(cs)">
                <span><span class="k">CSQ</span>{{ cs.online && cs.csq_rssi !== null && cs.csq_rssi !== undefined ? cs.csq_rssi + '/31' : '—' }}</span>
                <span><span class="k">RSSI</span>{{ cs.online && cs.signal_dbm !== null && cs.signal_dbm !== undefined ? cs.signal_dbm + ' dBm' : '—' }}</span>
                <span><span class="k">SIG</span>{{ cs.online && cs.signal !== null ? cs.signal + '%' : '—' }}</span>
                <span><span class="k">CREG</span>{{ cs.online ? (cs.network_state || 'Registered (Home)') : 'Offline' }}</span>
                <span><span class="k">OPER</span>{{ cs.net_name || '—' }}{{ cs.net_code ? ' ' + cs.net_code : '' }}</span>
                <span><span class="k">STATE</span>{{ cs.modem_state || (cs.online ? 'Idle' : 'Disconnected') }}</span>
                <span><span class="k">CPMS</span>{{ cs.sim_used ?? 0 }}/{{ cs.sim_size ?? 30 }}</span>
                @if (cs.is_esp32 && (cs.battery !== null || cs.power_source)) {
                  <span>
                    <span class="k">PWR</span>{{ powerLabel(cs) }}{{ cs.battery !== null && cs.battery !== undefined ? ' ' + cs.battery + '%' : '' }}{{ cs.battery_mv ? ' ' + cs.battery_mv + ' mV' : '' }}
                  </span>
                }
              </div>
            }

            <div class="split workspace" [class.chat-open]="!!selectedPeer() || composingNew()">
              <!-- Threads -->
              <aside class="threads" aria-label="Conversations">
                <div class="threads-tools">
                  <div class="row gap-4">
                    <div class="search grow">
                      <app-icon name="search" [size]="14" />
                      <input
                        class="input"
                        placeholder="Search messages or numbers"
                        aria-label="Search conversations"
                        [ngModel]="threadSearch"
                        (ngModelChange)="onThreadSearchChange($event)"
                        (keyup.enter)="loadThreads()"
                      />
                      @if (threadSearch) {
                        <button
                          type="button"
                          class="btn btn-ghost btn-icon btn-sm search-clear"
                          title="Clear search"
                          aria-label="Clear search"
                          (click)="clearThreadSearch()"
                        >
                          <app-icon name="x" [size]="14" />
                        </button>
                      }
                    </div>
                    <button type="button" class="btn btn-ghost btn-icon" title="Mark all read" aria-label="Mark all read" (click)="markSimAllRead()">
                      <app-icon name="check-check" />
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon"
                      [class.is-active]="threadSelectMode() || selectedThreadPeers().length > 0"
                      title="Select conversations"
                      aria-label="Select conversations"
                      (click)="toggleThreadSelectMode()"
                    >
                      <app-icon name="square-check" />
                    </button>
                  </div>

                  @if (threadSelectMode() || selectedThreadPeers().length > 0) {
                    <div class="row gap-6">
                      <button type="button" class="btn btn-sm" (click)="selectAllThreads()">
                        {{ selectedThreadPeers().length === threads().length && threads().length > 0 ? 'None' : 'All' }}
                        <span class="mono subtle">{{ threads().length }}</span>
                      </button>
                      <span class="xs subtle mono">{{ selectedThreadPeers().length }} selected</span>
                      <span class="spacer"></span>
                      <button
                        type="button"
                        class="btn btn-sm btn-danger"
                        [disabled]="selectedThreadPeers().length === 0 || busy()"
                        (click)="deleteSelectedThreads()"
                      >
                        <app-icon name="trash" [size]="14" />
                        Delete
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-icon btn-sm"
                        title="Cancel selection"
                        aria-label="Cancel selection"
                        (click)="clearThreadSelection()"
                      >
                        <app-icon name="x" [size]="14" />
                      </button>
                    </div>
                  }
                </div>

                <div class="threads-list">
                  @for (t of threads(); track t.peer) {
                    <div
                      class="thread"
                      [class.active]="selectedPeer() === t.peer && !composingNew()"
                      [class.unread]="t.unread_count > 0"
                      [class.is-checked]="isThreadSelected(t.peer)"
                      (click)="threadSelectMode() ? toggleThreadSelection(t.peer, $event) : selectThread(t.peer)"
                    >
                      @if (threadSelectMode() || selectedThreadPeers().length > 0) {
                        <input
                          type="checkbox"
                          [checked]="isThreadSelected(t.peer)"
                          (click)="toggleThreadSelection(t.peer, $event)"
                          [attr.aria-label]="'Select conversation with ' + t.peer"
                        />
                      }
                      <div class="thread-main">
                        <div class="thread-top">
                          <span class="thread-peer" [class.mono]="isPhoneLike(displayPeerName(t.peer))">{{ displayPeerName(t.peer) }}</span>
                          <span class="thread-time" [title]="formatTime(t.last_at)">{{ formatShortTime(t.last_at) }}</span>
                        </div>
                        <div class="thread-bottom">
                          <span class="thread-preview">
                            @if (t.last_direction === 'out') {
                              <span class="subtle">You: </span>
                            }
                            {{ t.last_text }}
                          </span>
                          @if (t.unread_count > 0) {
                            <span class="count">{{ t.unread_count }}</span>
                          }
                          <button
                            type="button"
                            class="btn btn-ghost btn-icon btn-sm thread-del"
                            [title]="'Delete conversation with ' + t.peer"
                            aria-label="Delete conversation"
                            (click)="deleteSingleThread(t.peer, $event)"
                          >
                            <app-icon name="trash" [size]="14" />
                          </button>
                        </div>
                      </div>
                    </div>
                  } @empty {
                    <div class="empty">{{ threadSearch ? 'No conversations match the search.' : 'No conversations yet.' }}</div>
                  }
                </div>
              </aside>

              <!-- Conversation -->
              <section class="conversation" aria-label="Conversation">
                @if (composingNew()) {
                  <div class="toolbar">
                    <button type="button" class="btn btn-ghost btn-icon btn-sm mobile-only" (click)="closeMobileChat()" title="Back" aria-label="Back">
                      <app-icon name="arrow-left" />
                    </button>
                    <span class="sm subtle">To</span>
                    <input
                      class="input mono grow"
                      placeholder="+447700900000 or short code"
                      aria-label="Recipient"
                      [(ngModel)]="newRecipient"
                    />
                    @if (contactPickerSupported()) {
                      <button type="button" class="btn btn-sm" (click)="pickContactForRecipient()" title="Pick a contact from your phone">
                        <app-icon name="user" [size]="14" />
                        Contacts
                      </button>
                    }
                    <button type="button" class="btn btn-sm btn-ghost" (click)="closeMobileChat()">Cancel</button>
                  </div>
                  <div class="conv-scroll">
                    <div class="empty center">
                      Enter a recipient{{ contactPickerSupported() ? ' or pick a contact' : '' }}, then write the message below.
                    </div>
                  </div>
                } @else if (selectedPeer()) {
                  <div class="toolbar">
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon btn-sm mobile-only"
                      (click)="closeMobileChat()"
                      title="Back to conversations"
                      aria-label="Back to conversations"
                    >
                      <app-icon name="arrow-left" />
                    </button>
                    <div class="row gap-6 grow">
                      <span class="strong truncate" [class.mono]="isPhoneLike(displayPeerName(selectedPeer()))">{{ displayPeerName(selectedPeer()) }}</span>
                      @if (displayPeerName(selectedPeer()) !== selectedPeer()) {
                        <span class="mono xs subtle">{{ selectedPeer() }}</span>
                      }
                      <span class="mono xs faint hide-mobile">{{ timeline().length }} msg</span>
                    </div>
                    @if (msgSelectMode() || selectedMsgKeys().length > 0) {
                      <button type="button" class="btn btn-sm" (click)="selectAllMessages()">
                        {{ selectedMsgKeys().length === timeline().length && timeline().length > 0 ? 'None' : 'All' }}
                        <span class="mono subtle">{{ timeline().length }}</span>
                      </button>
                      <button
                        type="button"
                        class="btn btn-sm btn-danger"
                        [disabled]="selectedMsgKeys().length === 0 || busy()"
                        (click)="deleteSelectedMessages()"
                      >
                        <app-icon name="trash" [size]="14" />
                        <span class="mono">{{ selectedMsgKeys().length }}</span>
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-icon btn-sm"
                        title="Cancel selection"
                        aria-label="Cancel selection"
                        (click)="clearMsgSelection()"
                      >
                        <app-icon name="x" [size]="14" />
                      </button>
                    } @else {
                      <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="toggleMsgSelectMode()" title="Select messages" aria-label="Select messages">
                        <app-icon name="square-check" />
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-icon btn-sm"
                        [disabled]="timeline().length === 0 || busy()"
                        (click)="deleteCurrentThread()"
                        title="Delete conversation"
                        aria-label="Delete conversation"
                      >
                        <app-icon name="trash" />
                      </button>
                      <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="loadTimeline()" title="Refresh messages" aria-label="Refresh messages">
                        <app-icon name="refresh" />
                      </button>
                    }
                  </div>

                  <div class="conv-scroll">
                    @for (m of timeline(); track (m.direction + '-' + m.id)) {
                      <div
                        class="msg"
                        [class.in]="m.direction === 'in'"
                        [class.out]="m.direction === 'out'"
                        [class.is-checked]="isMsgSelected(m)"
                        [class.is-inspected]="isInspected(m)"
                        [class.selectable]="msgSelectMode()"
                      >
                        <div class="msg-body" (click)="msgSelectMode() ? toggleMsgSelection(m) : null">{{ m.text }}</div>
                        <div class="msg-meta">
                          @if (msgSelectMode() || selectedMsgKeys().length > 0) {
                            <input type="checkbox" [checked]="isMsgSelected(m)" (change)="toggleMsgSelection(m)" aria-label="Select message" />
                          }
                          <span [title]="m.direction === 'in' ? 'Received' : 'Created'">{{ formatTime(m.timestamp) }}</span>
                          @if (m.parts_total > 1) {
                            <span class="sep">·</span>
                            <span [title]="m.parts_total + ' concatenated segments'">{{ m.parts_total }}p</span>
                          }
                          @if (m.direction === 'in' && m.forwarded_at && showTechnicalInfo()) {
                            <span class="sep">·</span>
                            <span [title]="'Forwarded to email at ' + formatTime(m.forwarded_at)">FWD</span>
                          }
                          @if (m.direction === 'out') {
                            <span class="sep">·</span>
                            <span class="status" [ngClass]="statusTone(m.status)">
                              <span class="dot"></span>{{ m.transmitting && m.status === 'Queued' ? 'Transmitting' : m.status }}
                            </span>
                            @if (isFailedStatus(m.status)) {
                              <button type="button" class="btn btn-sm" title="Retry sending SMS" (click)="retryMessage(m)">
                                <app-icon name="rotate-ccw" [size]="14" />
                                Retry
                              </button>
                            }
                          }
                          <span class="msg-tools">
                            <button
                              type="button"
                              class="btn btn-ghost btn-icon btn-sm"
                              title="Inspect PDU and delivery metadata"
                              aria-label="Inspect message"
                              (click)="inspectMessage(m)"
                            >
                              <app-icon name="info" [size]="14" />
                            </button>
                            <button type="button" class="btn btn-ghost btn-icon btn-sm" title="Delete message" aria-label="Delete message" (click)="deleteMsg(m)">
                              <app-icon name="trash" [size]="14" />
                            </button>
                          </span>
                        </div>
                      </div>
                    } @empty {
                      <div class="empty center">No messages in this conversation.</div>
                    }
                  </div>
                } @else {
                  <div class="conv-scroll">
                    <div class="empty center">
                      <div class="empty-title">No conversation selected</div>
                      <div>
                        Pick a thread, or start a new message on
                        <span class="strong">{{ currentSim()?.label || selectedSimId() }}</span>.
                      </div>
                      @if (currentSim()?.active) {
                        <div class="row center gap-6 mt-12">
                          <button type="button" class="btn btn-sm btn-primary" (click)="startNewConversation()">
                            <app-icon name="plus" [size]="14" />
                            New message
                          </button>
                          <button type="button" class="btn btn-sm" (click)="openPremadeModal()">
                            <app-icon name="zap" [size]="14" />
                            Templates
                          </button>
                        </div>
                      }
                    </div>
                  </div>
                }

                @if (composingNew() || selectedPeer()) {
                  <div class="composer">
                    @if (!currentSim()?.active) {
                      <div class="banner">
                        <app-icon name="info" />
                        <span>SIM <span class="mono">{{ selectedSimId() }}</span> is inactive.</span>
                      </div>
                    } @else if (!composingNew() && isAlphanumericPeer()) {
                      <div class="banner">
                        <app-icon name="info" />
                        <span class="grow">Cannot reply to alphanumeric sender <span class="mono">{{ selectedPeer() }}</span>.</span>
                        <button type="button" class="btn btn-sm" (click)="openPremadeModal()">Templates</button>
                        <button type="button" class="btn btn-sm" (click)="startNewConversation()">New message</button>
                      </div>
                    } @else {
                      @if (!currentSim()?.online) {
                        <div class="banner warn">
                          <app-icon name="alert" />
                          <span class="grow">Modem <span class="mono">{{ currentSim()?.label || selectedSimId() }}</span> is offline.</span>
                          <button type="button" class="btn btn-sm" [disabled]="hwActionBusy()" (click)="reinitModem(selectedSimId())">Reconnect</button>
                        </div>
                      }

                      @if (showComposePremade()) {
                        <div class="quick-bar">
                          @for (tpl of sortedSmsTemplates(); track tpl.id) {
                            <div class="quick-chip" [class.match]="isTemplateCarrierMatch(tpl)">
                              <button
                                type="button"
                                (click)="fillPremadeTemplate(tpl)"
                                title="Fill '{{ tpl.body }}'{{ tpl.destination ? ' (to ' + tpl.destination + ')' : '' }}"
                              >
                                <span>{{ tpl.label }}</span>
                                @if (tpl.destination) {
                                  <span class="mono xs subtle">{{ tpl.destination }}</span>
                                }
                              </button>
                              <button
                                type="button"
                                [disabled]="!currentSim()?.online || (!tpl.destination && !selectedPeer() && !newRecipient.trim())"
                                (click)="sendPremadeTemplateNow(tpl)"
                                title="Send '{{ tpl.body }}' now"
                                aria-label="Send template now"
                              >
                                <app-icon name="send" [size]="14" />
                              </button>
                            </div>
                          } @empty {
                            <span class="xs subtle">No templates.</span>
                          }
                          <button type="button" class="btn btn-sm btn-ghost" (click)="openPremadeModal()">Manage</button>
                        </div>
                      }

                      @if (currentSim() && profileDeviceType(currentSim()) === 'none') {
                        <div class="banner">
                          <app-icon name="info" />
                          <span class="grow">
                            No device attached to <span class="mono">{{ selectedSimId() }}</span>. Messages are preserved — attach a Go Agent modem or ESP32 node to send SMS.
                          </span>
                          @if (user()!.role === 'admin') {
                            <button type="button" class="btn btn-sm" (click)="openAttachDevicePanel(currentSim()!)">
                              <app-icon name="link" [size]="14" />
                              Attach device
                            </button>
                          }
                        </div>
                      }

                      <div class="composer-row">
                        <button
                          type="button"
                          class="btn btn-icon"
                          [class.is-active]="showComposePremade()"
                          (click)="showComposePremade.set(!showComposePremade())"
                          title="Quick templates"
                          aria-label="Toggle quick templates"
                        >
                          <app-icon [name]="showComposePremade() ? 'x' : 'zap'" />
                        </button>
                        <textarea
                          class="composer-input"
                          rows="1"
                          aria-label="Message text"
                          placeholder="Message via {{ currentSim()?.label || selectedSimId() }}"
                          [ngModel]="composeText()"
                          (ngModelChange)="composeText.set($event)"
                          (keydown.control.enter)="sendCurrentSms()"
                          (keydown.meta.enter)="sendCurrentSms()"
                        ></textarea>
                        <button
                          type="button"
                          class="btn btn-primary btn-icon"
                          [disabled]="!composeText().trim() || !currentSim()?.online"
                          (click)="sendCurrentSms()"
                          title="Send (Ctrl+Enter)"
                          aria-label="Send SMS"
                        >
                          <app-icon name="send" />
                        </button>
                      </div>

                      @if (composeText() && smsStats().encoding === 'UCS-2') {
                        <div class="banner warn">
                          <app-icon name="alert" />
                          <span class="grow">
                            UCS-2 encoding (<span class="mono">{{ smsStats().nonGsmChars.join(' ') }}</span>), 70 chars per segment.
                          </span>
                          <button type="button" class="btn btn-sm" (click)="convertComposeToGsm7()">Convert to GSM-7</button>
                        </div>
                      }

                      <div class="composer-meta">
                        <span title="Characters used / segment capacity">{{ smsStats().length }}/{{ smsStats().limitTotal }}</span>
                        <span>{{ smsStats().parts }}×{{ smsStats().encoding }}</span>
                        <span>{{ smsStats().remaining }} left</span>
                        <label class="check">
                          <input type="checkbox" [ngModel]="gsm7TranslitMode()" (ngModelChange)="gsm7TranslitMode.set($event)" />
                          GSM-7 transliteration
                        </label>
                        <span class="spacer"></span>
                        <span class="hide-mobile"><span class="kbd">Ctrl</span> <span class="kbd">Enter</span></span>
                      </div>
                    }
                  </div>
                }
              </section>

              <!-- Inspection drawer -->
              @if (hwDrawerOpen() && currentSim(); as cs) {
                <aside class="drawer" aria-label="Inspector">
                  <div class="drawer-head">
                    <span class="drawer-title">Inspector</span>
                    <span class="mono xs subtle truncate">{{ cs.service_unit || ('sim@' + cs.phone_id) }}</span>
                    <span class="spacer"></span>
                    <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="loadHwConsoleLogs()" title="Refresh serial log" aria-label="Refresh serial log">
                      <app-icon name="refresh" />
                    </button>
                    <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="closeInspector()" title="Close (Esc)" aria-label="Close inspector">
                      <app-icon name="x" />
                    </button>
                  </div>
                  <div class="drawer-tabs" role="tablist">
                    <button type="button" role="tab" class="drawer-tab" [class.active]="inspectorTab() === 'message'" (click)="inspectorTab.set('message')">
                      Message
                    </button>
                    <button type="button" role="tab" class="drawer-tab" [class.active]="inspectorTab() === 'device'" (click)="inspectorTab.set('device')">
                      Device
                    </button>
                    <button type="button" role="tab" class="drawer-tab" [class.active]="inspectorTab() === 'serial'" (click)="inspectorTab.set('serial')">
                      Serial <span class="mono subtle">{{ hwConsoleLines().length }}</span>
                    </button>
                  </div>

                  <div class="drawer-body">
                    @if (inspectorTab() === 'message') {
                      @if (inspectedMsg(); as im) {
                        <div class="drawer-section">
                          <div class="section-label">
                            <span>{{ im.direction === 'in' ? 'Inbound' : 'Outbound' }}</span>
                            <span class="status" [ngClass]="statusTone(im.status)"><span class="dot"></span>{{ im.status }}</span>
                          </div>
                          <dl class="kv">
                            <dt>ID</dt>
                            <dd class="mono">{{ im.id }}</dd>
                            @if (im.direction === 'out') {
                              <dt>Gammu ID</dt>
                              <dd class="mono">{{ im.gammu_id || im.id }}</dd>
                            } @else {
                              <dt>Part IDs</dt>
                              <dd class="mono">{{ (im.part_ids || [im.id]).join(', ') }}</dd>
                            }
                            <dt>Peer</dt>
                            <dd class="mono">{{ im.peer }}</dd>
                            <dt>SIM</dt>
                            <dd class="mono">{{ im.phone_id }}</dd>
                            <dt>AT command</dt>
                            <dd class="mono">{{ im.direction === 'in' ? '+CMT / +CMGL (deliver PDU)' : '+CMGS (submit PDU)' }}</dd>
                            <dt>Encoding</dt>
                            <dd class="mono">{{ im.coding || 'GSM-7' }}</dd>
                            <dt>Segments</dt>
                            <dd class="mono">{{ im.parts_total }} ({{ im.text.length }} chars)</dd>
                            @if (im.direction === 'in') {
                              <dt>SMSC</dt>
                              <dd class="mono">{{ im.smsc || 'carrier default' }}</dd>
                            }
                            <dt>Timestamp</dt>
                            <dd class="mono">{{ formatTime(im.timestamp) }}</dd>
                            @if (im.queued_at) {
                              <dt>Queued</dt>
                              <dd class="mono">{{ formatTime(im.queued_at) }}</dd>
                            }
                            @if (im.sent_at) {
                              <dt>Sent</dt>
                              <dd class="mono">{{ formatTime(im.sent_at) }}</dd>
                            }
                            @if (im.carrier_delivery_at || im.delivered_at) {
                              <dt>Delivered</dt>
                              <dd class="mono">{{ formatTime(im.carrier_delivery_at || im.delivered_at) }}</dd>
                            }
                            @if (calcTxDuration(im); as txDur) {
                              <dt>TX duration</dt>
                              <dd class="mono">{{ txDur }}</dd>
                            }
                            @if (calcDeliveryDuration(im); as delivDur) {
                              <dt>Delivery latency</dt>
                              <dd class="mono">{{ delivDur }}</dd>
                            }
                            @if (im.forwarded_at) {
                              <dt>Forwarded</dt>
                              <dd class="mono">{{ formatTime(im.forwarded_at) }}</dd>
                            }
                            @if (im.created_by) {
                              <dt>User</dt>
                              <dd class="mono">{{ im.created_by }}</dd>
                            }
                          </dl>
                        </div>
                        @if (im.text_sha256) {
                          <div class="drawer-section">
                            <div class="section-label">
                              <span>SHA-256</span>
                              <button
                                type="button"
                                class="btn btn-ghost btn-icon btn-sm"
                                (click)="copyText(im.text_sha256, 'SHA-256')"
                                title="Copy hash"
                                aria-label="Copy hash"
                              >
                                <app-icon name="copy" [size]="14" />
                              </button>
                            </div>
                            <div class="mono xs muted break">{{ im.text_sha256 }}</div>
                          </div>
                        }
                        <div class="drawer-section">
                          <div class="section-label"><span>Body</span></div>
                          <pre class="code">{{ im.text }}</pre>
                        </div>
                      } @else {
                        <div class="empty">Use the info button on a message to inspect its PDU and delivery metadata.</div>
                      }
                    }

                    @if (inspectorTab() === 'device') {
                      <div class="drawer-section">
                        <div class="section-label">
                          <span>Device</span>
                          <span class="status" [ngClass]="simTone(cs)"><span class="dot"></span>{{ simStateCode(cs) }}</span>
                        </div>
                        <dl class="kv">
                          <dt>Phone ID</dt>
                          <dd class="mono">{{ cs.phone_id }}</dd>
                          <dt>Transport</dt>
                          <dd class="mono">{{ profileDeviceType(cs) === 'agent' ? 'Go Agent' : profileDeviceType(cs) === 'esp32' ? 'ESP32 Relay' : 'Detached' }}</dd>
                          <dt>Endpoint</dt>
                          <dd class="mono">{{ cs.endpoint_label || cs.tty_path || cs.symlink_target || cs.device_path || '—' }}</dd>
                          <dt>Device URI</dt>
                          <dd class="mono">{{ cs.device_path || '—' }}</dd>
                          <dt>IMSI</dt>
                          <dd class="mono">{{ cs.imsi || '—' }}</dd>
                          <dt>IMEI</dt>
                          <dd class="mono">{{ cs.imei || '—' }}</dd>
                          <dt>Modem state</dt>
                          <dd class="mono">{{ cs.modem_state || (cs.online ? 'Idle' : 'Disconnected') }}</dd>
                          <dt>Registration</dt>
                          <dd class="mono">{{ cs.online ? (cs.network_state || 'Registered (Home)') : 'Offline' }}</dd>
                          <dt>Operator</dt>
                          <dd class="mono">{{ cs.net_name || '—' }}{{ cs.net_code ? ' (' + cs.net_code + ')' : '' }}</dd>
                          <dt>Signal</dt>
                          <dd class="mono">{{ signalSummary(cs) }}</dd>
                          <dt>SIM storage</dt>
                          <dd class="mono">{{ cs.sim_used ?? 0 }}/{{ cs.sim_size ?? 30 }} ({{ simStoragePct(cs) }}%)</dd>
                          <dt>Unread / in / out</dt>
                          <dd class="mono">{{ cs.unread_count }} / {{ cs.inbox_count }} / {{ cs.sent_count }}</dd>
                          @if (cs.is_esp32) {
                            <dt>Power</dt>
                            <dd class="mono">
                              {{ powerLabel(cs) }}{{ cs.battery !== null && cs.battery !== undefined ? ' · ' + cs.battery + '%' : '' }}{{ cs.battery_mv ? ' · ' + cs.battery_mv + ' mV' : '' }}
                            </dd>
                            <dt>PMU</dt>
                            <dd class="mono">{{ cs.pmu_chip || '—' }}</dd>
                            @if (cs.sim_vbat_mv) {
                              <dt>SIM VBAT</dt>
                              <dd class="mono">{{ cs.sim_vbat_mv }} mV</dd>
                            }
                          }
                          <dt>Last seen</dt>
                          <dd class="mono">{{ cs.last_seen ? formatTime(cs.last_seen) : '—' }}</dd>
                        </dl>
                      </div>
                      <div class="drawer-section">
                        <div class="section-label"><span>Actions</span></div>
                        <div class="row wrap gap-6">
                          <button
                            type="button"
                            class="btn btn-sm"
                            [disabled]="hwActionBusy() || !cs.online"
                            (click)="flushSim(cs.phone_id)"
                            title="Delete all residual SMS from SIM memory (AT+CMGD)"
                          >
                            <app-icon name="eraser" [size]="14" />
                            Flush SIM
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm"
                            [disabled]="hwActionBusy()"
                            (click)="reinitModem(cs.phone_id)"
                            title="Re-initialize modem (ATZ)"
                          >
                            <app-icon name="rotate-ccw" [size]="14" />
                            Re-init (ATZ)
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm"
                            [disabled]="hwActionBusy()"
                            (click)="hardResetModem(cs.phone_id)"
                            title="Power-cycle SIM800L via GPIO PWKEY/RST (ESP32 T-Call) or hard reset modem (AT+CFUN=1,1)"
                          >
                            <app-icon name="power" [size]="14" />
                            Hard reset
                          </button>
                        </div>
                      </div>
                      @if (user()?.role === 'admin') {
                        <div class="drawer-section">
                          <div class="section-label"><span>Command</span></div>
                          <div class="stack gap-6">
                            <div class="input-group">
                              <input
                                class="input input-sm mono"
                                [(ngModel)]="ussdCodeInput"
                                placeholder="USSD code, e.g. *100#"
                                aria-label="USSD code"
                                (keyup.enter)="runUssdCommand(cs.phone_id)"
                              />
                              <button
                                type="button"
                                class="btn btn-sm"
                                [disabled]="hwActionBusy() || !cs.online || !ussdCodeInput.trim()"
                                (click)="runUssdCommand(cs.phone_id)"
                              >
                                Dial USSD
                              </button>
                            </div>
                            <div class="input-group">
                              <input
                                class="input input-sm mono"
                                [(ngModel)]="rawAtInput"
                                placeholder="AT command, e.g. AT+CSQ"
                                aria-label="AT command"
                                (keyup.enter)="runRawAtCommand(cs.phone_id)"
                              />
                              <button
                                type="button"
                                class="btn btn-sm"
                                [disabled]="hwActionBusy() || !cs.online || !rawAtInput.trim()"
                                (click)="runRawAtCommand(cs.phone_id)"
                              >
                                Send AT
                              </button>
                            </div>
                            @if (hwCommandOutput()) {
                              <pre class="code short">{{ hwCommandOutput() }}</pre>
                            }
                          </div>
                        </div>
                      }
                    }

                    @if (inspectorTab() === 'serial') {
                      <div class="logstream">
                        @for (line of hwConsoleLines(); track $index) {
                          <div class="at-line" [ngClass]="atLogClass(line)">{{ line }}</div>
                        } @empty {
                          <div class="subtle">No serial entries yet for <span class="mono">{{ cs.phone_id }}</span>.</div>
                        }
                      </div>
                    }
                  </div>
                </aside>
              }
            </div>
          }

          <!-- ============================== LOGS ============================== -->
          @if (activeTab() === 'compliance') {
            <header class="page-head">
              <button type="button" class="btn btn-ghost btn-icon mobile-only" (click)="menuOpen.set(true)" aria-label="Open navigation">
                <app-icon name="menu" />
              </button>
              <span class="page-title">Logs</span>
              <span class="page-sub mono">{{ filteredComplianceLogs().length }}/{{ complianceLogs().length }}</span>
              <span class="page-sub hide-mobile">Outbound delivery audit, append-only</span>
              <div class="page-actions">
                <button type="button" class="btn btn-sm" (click)="loadCompliance()" title="Reload logs">
                  <app-icon name="refresh" [size]="14" />
                  <span class="hide-mobile">Refresh</span>
                </button>
              </div>
            </header>

            <div class="toolbar">
              <div class="search">
                <app-icon name="search" [size]="14" />
                <input
                  class="input"
                  placeholder="Filter recipient or text"
                  aria-label="Filter logs by recipient or text"
                  [ngModel]="complianceQuery"
                  (ngModelChange)="onComplianceSearchChange($event)"
                  (keyup.enter)="loadCompliance()"
                />
                @if (complianceQuery) {
                  <button
                    type="button"
                    class="btn btn-ghost btn-icon btn-sm search-clear"
                    title="Clear filter"
                    aria-label="Clear filter"
                    (click)="clearComplianceSearch()"
                  >
                    <app-icon name="x" [size]="14" />
                  </button>
                }
              </div>
              <select class="select mono" aria-label="Filter by SIM" [(ngModel)]="complianceSimFilter" (ngModelChange)="loadCompliance()">
                <option value="">All SIMs</option>
                @for (s of sims(); track s.phone_id) {
                  <option [value]="s.phone_id">{{ s.phone_id }} · {{ s.label }}</option>
                }
              </select>
              <div class="seg" role="group" aria-label="Filter by status">
                @for (f of complianceStatusFilters; track f.key) {
                  <button
                    type="button"
                    class="seg-item"
                    [class.active]="complianceStatusFilter() === f.key"
                    [attr.aria-pressed]="complianceStatusFilter() === f.key"
                    (click)="complianceStatusFilter.set(f.key)"
                  >
                    @if (f.key !== 'all') {
                      <span class="dot" [ngClass]="f.tone"></span>
                    }
                    {{ f.label }}
                    <span class="n">{{ complianceStatusCounts()[f.key] }}</span>
                  </button>
                }
              </div>
              <span class="spacer"></span>
              <span class="xs subtle hide-mobile">
                <span class="kbd">↑</span> <span class="kbd">↓</span> step &nbsp;<span class="kbd">Esc</span> close
              </span>
            </div>

            <div class="split" [class.has-drawer]="!!inspectedLog()">
              <div class="split-main">
                <div class="split-scroll">
                  <table class="table">
                    <thead>
                      <tr>
                        <th class="col-shrink">Queued</th>
                        <th class="col-shrink">ID</th>
                        <th class="col-shrink">Status</th>
                        <th class="col-shrink">SIM</th>
                        <th class="col-shrink">Recipient</th>
                        <th class="col-msg">Message</th>
                        <th class="col-shrink right hide-sm hide-drawer">Parts</th>
                        <th class="col-shrink hide-sm hide-drawer">Delivered</th>
                        <th class="col-shrink hide-sm hide-drawer">User</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of filteredComplianceLogs(); track row.id) {
                        <tr class="clickable" [class.is-selected]="inspectedLogId() === row.id" (click)="inspectLog(row)">
                          <td class="mono subtle nowrap">{{ formatTime(row.queued_at) }}</td>
                          <td class="mono nowrap">{{ row.id }}<span class="faint">/{{ row.gammu_id }}</span></td>
                          <td>
                            <span class="status" [ngClass]="statusTone(row.current_status)"><span class="dot"></span>{{ row.current_status }}</span>
                          </td>
                          <td class="mono nowrap">{{ row.phone_id }}</td>
                          <td class="mono nowrap">{{ row.destination }}</td>
                          <td class="col-msg"><div class="truncate">{{ row.text_decoded }}</div></td>
                          <td class="mono right hide-sm hide-drawer">{{ row.parts_count }}</td>
                          <td class="mono subtle nowrap hide-sm hide-drawer">{{ deliveredAt(row) ? formatTime(deliveredAt(row)) : '—' }}</td>
                          <td class="mono subtle nowrap hide-sm hide-drawer">{{ row.created_by_username }}</td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="9" class="empty">
                            {{ complianceLogs().length ? 'No events match the current filters.' : 'No outbound SMS events recorded yet.' }}
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>

              @if (inspectedLog(); as lg) {
                <aside class="drawer" aria-label="Event inspector">
                  <div class="drawer-head">
                    <span class="drawer-title">Event</span>
                    <span class="mono xs subtle">{{ lg.id }}</span>
                    <span class="spacer"></span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon btn-sm"
                      [disabled]="!canStepLog(-1)"
                      (click)="stepInspectedLog(-1)"
                      title="Previous event (Up)"
                      aria-label="Previous event"
                    >
                      <app-icon name="chevron-up" />
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon btn-sm"
                      [disabled]="!canStepLog(1)"
                      (click)="stepInspectedLog(1)"
                      title="Next event (Down)"
                      aria-label="Next event"
                    >
                      <app-icon name="chevron-down" />
                    </button>
                    <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="closeLogInspector()" title="Close (Esc)" aria-label="Close inspector">
                      <app-icon name="x" />
                    </button>
                  </div>
                  <div class="drawer-body">
                    <div class="drawer-section">
                      <div class="section-label">
                        <span class="status" [ngClass]="statusTone(lg.current_status)"><span class="dot"></span>{{ lg.current_status }}</span>
                        @if (lg.status_error) {
                          <span class="tag mono tone-err">err {{ lg.status_error }}</span>
                        }
                      </div>
                      <dl class="kv">
                        <dt>Outbound ID</dt>
                        <dd class="mono">{{ lg.id }}</dd>
                        <dt>Gammu ID</dt>
                        <dd class="mono">{{ lg.gammu_id }}</dd>
                        <dt>SIM</dt>
                        <dd class="mono">{{ lg.phone_id }}</dd>
                        <dt>Recipient</dt>
                        <dd class="mono">{{ lg.destination }}</dd>
                        <dt>Segments</dt>
                        <dd class="mono">{{ lg.parts_count }}</dd>
                        <dt>Status error</dt>
                        <dd class="mono">{{ lg.status_error }}</dd>
                        <dt>User</dt>
                        <dd class="mono">{{ lg.created_by_username }}</dd>
                      </dl>
                    </div>
                    <div class="drawer-section">
                      <div class="section-label"><span>Timing</span></div>
                      <dl class="kv">
                        <dt>Queued</dt>
                        <dd class="mono">{{ formatTime(lg.queued_at) }}</dd>
                        <dt>Sent</dt>
                        <dd class="mono">{{ lg.sent_at ? formatTime(lg.sent_at) : '—' }}</dd>
                        <dt>Delivered</dt>
                        <dd class="mono">{{ deliveredAt(lg) ? formatTime(deliveredAt(lg)) : '—' }}</dd>
                        <dt>Queue → sent</dt>
                        <dd class="mono">{{ elapsed(lg.queued_at, lg.sent_at) || '—' }}</dd>
                        <dt>Sent → delivered</dt>
                        <dd class="mono">{{ elapsed(lg.sent_at || lg.queued_at, deliveredAt(lg)) || '—' }}</dd>
                      </dl>
                    </div>
                    <div class="drawer-section">
                      <div class="section-label">
                        <span>Message</span>
                        <span class="mono">{{ lg.text_decoded.length }} chars</span>
                      </div>
                      <pre class="code">{{ lg.text_decoded }}</pre>
                    </div>
                    <div class="drawer-section">
                      <div class="section-label">
                        <span>SHA-256</span>
                        <button
                          type="button"
                          class="btn btn-ghost btn-icon btn-sm"
                          (click)="copyText(lg.text_sha256, 'SHA-256')"
                          title="Copy hash"
                          aria-label="Copy hash"
                        >
                          <app-icon name="copy" [size]="14" />
                        </button>
                      </div>
                      <div class="mono xs muted break">{{ lg.text_sha256 }}</div>
                    </div>
                    <div class="drawer-section">
                      <div class="section-label">
                        <span>Audit trail</span>
                        <span class="mono">{{ lg.audit_trail.length }}</span>
                      </div>
                      <ol class="trail">
                        @for (ev of lg.audit_trail; track ev.id) {
                          <li class="trail-item">
                            <span class="dot" [ngClass]="statusTone(ev.new_status)"></span>
                            <div class="stack gap-2">
                              <div class="row between">
                                <span class="mono sm">{{ ev.event_type }}</span>
                                <span class="mono xs subtle">{{ formatTime(ev.logged_at) }}</span>
                              </div>
                              <div class="mono xs muted">
                                {{ ev.old_status || '—' }} → {{ ev.new_status }}
                                @if (ev.tpmr !== null && ev.tpmr >= 0) {
                                  · TPMR {{ ev.tpmr }}
                                }
                                · seq {{ ev.sequence_position }}
                              </div>
                            </div>
                          </li>
                        } @empty {
                          <li class="xs subtle">No audit events.</li>
                        }
                      </ol>
                    </div>
                  </div>
                </aside>
              }
            </div>
          }

          <!-- ============================== PROFILES (Phone Numbers + Attached Devices) ============================== -->
          @if (activeTab() === 'profiles') {
            <header class="page-head">
              <button type="button" class="btn btn-ghost btn-icon mobile-only" (click)="menuOpen.set(true)" aria-label="Open navigation">
                <app-icon name="menu" />
              </button>
              <span class="page-title">Profiles</span>
              <span class="count quiet">{{ sims().length }}</span>
              <span class="page-sub hide-mobile">Phone numbers own messages &amp; forwarding · attach Go Agent modem or ESP32 node</span>
              <div class="page-actions">
                <button type="button" class="btn btn-sm" [disabled]="systemBusy()" (click)="refreshProfilesView()" title="Refresh profiles">
                  <app-icon name="refresh" [size]="14" />
                  <span class="hide-mobile">Refresh</span>
                </button>
                @if (user()!.role === 'admin') {
                  <button type="button" class="btn btn-sm btn-primary" [disabled]="systemBusy()" (click)="openNewProfileDrawer()">
                    <app-icon name="plus" [size]="14" />
                    New profile
                  </button>
                }
              </div>
            </header>

            <div class="split" [class.has-drawer]="profileDrawerOpen()">
              <div class="split-main">
                <div class="page-body">
                  <div class="stack gap-16">
                    @if (esp32GeneratedConfigH()) {
                      <section class="panel">
                        <div class="panel-head">
                          <app-icon name="check" [size]="14" />
                          <span class="panel-title mono">firmware/lilygo_tcall_relay/include/config.h</span>
                          <span class="xs tone-warn">API key shown once</span>
                          <span class="spacer"></span>
                          <button type="button" class="btn btn-sm" (click)="copyEsp32ConfigH()">
                            <app-icon name="copy" [size]="14" />
                            Copy
                          </button>
                          <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="esp32GeneratedConfigH.set('')" aria-label="Dismiss config">
                            <app-icon name="x" [size]="14" />
                          </button>
                        </div>
                        <div class="panel-body">
                          <pre class="code tall">{{ esp32GeneratedConfigH() }}</pre>
                        </div>
                      </section>
                    }

                    <section class="panel">
                      <div class="panel-body flush">
                        <div class="table-wrap">
                          <table class="table">
                            <thead>
                              <tr>
                                <th>Phone number</th>
                                <th>Attached device</th>
                                <th class="col-shrink">Status</th>
                                <th class="hide-sm hide-drawer">Forwarding</th>
                                <th class="hide-sm hide-drawer right">Messages</th>
                                <th class="col-shrink right">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              @for (s of sims(); track s.phone_id) {
                                <tr
                                  class="clickable"
                                  [class.is-selected]="profileDrawerMode() === 'edit' && profileDrawerOrigId() === s.phone_id"
                                  (click)="openProfileDrawer(s)"
                                >
                                  <td>
                                    <div class="row gap-8 nowrap">
                                      <span class="swatch" [style.background]="s.color"></span>
                                      <div class="stack gap-2">
                                        <span class="mono strong">{{ s.phone_id }}</span>
                                        <span class="xs muted truncate">{{ s.label }}</span>
                                      </div>
                                    </div>
                                  </td>
                                  <td class="sm">
                                    <div class="row gap-6 nowrap">
                                      <span class="tag mono">{{ profileDeviceType(s) === 'esp32' ? 'ESP32' : profileDeviceType(s) === 'agent' ? 'AGENT' : 'NO DEVICE' }}</span>
                                      @if (profileDeviceType(s) === 'none') {
                                        <span class="xs subtle">detached · messages kept</span>
                                      } @else {
                                        <span class="mono truncate">{{ s.device_path }}</span>
                                        @if (profileDeviceType(s) === 'esp32') {
                                          @if (s.symlink_target) {
                                            <span class="tag mono hide-sm">{{ s.symlink_target }}</span>
                                          } @else if (s.online || s.device_present) {
                                            <span class="tag tone-ok hide-sm">connected</span>
                                          } @else {
                                            <span class="tag tone-err hide-sm">offline</span>
                                          }
                                        } @else if (s.endpoint_label || s.tty_path || s.symlink_target) {
                                          <span class="tag mono hide-sm">{{ s.endpoint_label || s.tty_path || s.symlink_target }}</span>
                                        } @else if (!s.device_present) {
                                          <span class="tag tone-err hide-sm">offline</span>
                                        }
                                      }
                                    </div>
                                  </td>
                                  <td class="col-shrink">
                                    <span class="status" [ngClass]="simTone(s)"><span class="dot"></span>{{ simStateCode(s) }}</span>
                                  </td>
                                  <td class="sm hide-sm hide-drawer">
                                    @if (s.forward_enabled && s.forward_emails.length > 0) {
                                      <span class="mono xs truncate">{{ s.forward_emails.join(', ') }}</span>
                                    } @else {
                                      <span class="xs subtle">Off</span>
                                    }
                                  </td>
                                  <td class="sm mono hide-sm hide-drawer right muted">
                                    {{ s.inbox_count }} in · {{ s.sent_count }} out
                                  </td>
                                  <td class="col-shrink" (click)="$event.stopPropagation()">
                                    <div class="row-actions">
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        (click)="openProfileDrawer(s)"
                                        title="Edit profile &amp; attached device"
                                        aria-label="Edit profile"
                                      >
                                        <app-icon name="pencil" [size]="14" />
                                      </button>
                                      @if (user()!.role === 'admin') {
                                        <button
                                          type="button"
                                          class="btn btn-ghost btn-icon btn-sm btn-danger"
                                          [disabled]="systemBusy()"
                                          (click)="deleteSimWorker(s)"
                                          title="Remove phone profile from inventory (SMS history remains in DB)"
                                          aria-label="Delete profile"
                                        >
                                          <app-icon name="trash" [size]="14" />
                                        </button>
                                      }
                                    </div>
                                  </td>
                                </tr>
                              } @empty {
                                <tr>
                                  <td colspan="6" class="empty">
                                    No phone profiles yet.
                                    @if (user()!.role === 'admin') {
                                      Click <strong>New profile</strong> to add a phone number.
                                    }
                                  </td>
                                </tr>
                              }
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              </div>

              <!-- Right-hand Profile CRUD & Device Attachment Drawer -->
              @if (profileDrawerOpen()) {
                <aside class="drawer" aria-label="Profile editor">
                  <div class="drawer-head">
                    <span class="drawer-title">{{ profileDrawerMode() === 'create' ? 'New profile' : 'Edit profile' }}</span>
                    @if (profileDrawerMode() === 'edit') {
                      <span class="mono muted truncate">{{ profileDrawerOrigId() }}</span>
                    }
                    <span class="spacer"></span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon btn-sm"
                      (click)="closeProfileDrawer()"
                      title="Close (Esc)"
                      aria-label="Close profile drawer"
                    >
                      <app-icon name="x" [size]="14" />
                    </button>
                  </div>

                  <div class="drawer-body">
                    <!-- Section 1: Identity -->
                    <div class="drawer-section stack gap-12">
                      <div class="section-label"><span>Profile identity</span></div>
                      <div class="field">
                        <label for="prof-phone-id">Phone number</label>
                        <input
                          id="prof-phone-id"
                          class="input mono"
                          [(ngModel)]="profileFormPhoneId"
                          [disabled]="user()!.role !== 'admin'"
                          placeholder="e.g. 6981234567"
                        />
                        @if (profileDrawerMode() === 'edit' && user()!.role === 'admin') {
                          <span class="field-hint">Changing this renames the profile in-place and keeps all SMS messages.</span>
                        }
                      </div>
                      <div class="field">
                        <label for="prof-label">Display label</label>
                        <input id="prof-label" class="input" [(ngModel)]="profileFormLabel" placeholder="e.g. Vodafone Main" />
                      </div>
                      <div class="form-grid cols-2">
                        <div class="field">
                          <label for="prof-color">Accent color</label>
                          <div class="row gap-6">
                            <input
                              type="color"
                              [ngModel]="toValidHex(profileFormColor)"
                              (ngModelChange)="profileFormColor = $event"
                              aria-label="Color picker"
                            />
                            <input id="prof-color" class="input mono" [(ngModel)]="profileFormColor" maxlength="20" />
                          </div>
                        </div>
                        @if (user()!.role === 'admin') {
                          <div class="field">
                            <label for="prof-imsi">SIM IMSI</label>
                            <input id="prof-imsi" class="input mono" [(ngModel)]="profileFormImsi" placeholder="15-digit IMSI" />
                          </div>
                        }
                      </div>
                      <div class="swatch-row">
                        @for (c of presetColors; track c.hex) {
                          <button
                            type="button"
                            class="swatch-btn"
                            [class.active]="(profileFormColor || '').toLowerCase() === c.hex"
                            [style.background]="c.hex"
                            [title]="c.name"
                            [attr.aria-label]="c.name"
                            (click)="profileFormColor = c.hex"
                          ></button>
                        }
                      </div>
                    </div>

                    <!-- Section 2: Attached Device (Admin) -->
                    @if (user()!.role === 'admin') {
                      <div class="drawer-section stack gap-12">
                        <div class="section-label">
                          <span>Attached device</span>
                          <span class="tag mono">{{ profileFormDeviceType === 'esp32' ? 'ESP32' : profileFormDeviceType === 'agent' ? 'AGENT' : 'NONE' }}</span>
                        </div>
                        <div class="seg" role="group" aria-label="Attached device type" style="width: 100%;">
                          <button
                            type="button"
                            class="seg-item grow"
                            style="justify-content: center;"
                            [class.active]="profileFormDeviceType === 'agent'"
                            (click)="setProfileFormDeviceType('agent')"
                          >
                            Go Agent
                          </button>
                          <button
                            type="button"
                            class="seg-item grow"
                            style="justify-content: center;"
                            [class.active]="profileFormDeviceType === 'esp32'"
                            (click)="setProfileFormDeviceType('esp32')"
                          >
                            ESP32
                          </button>
                          <button
                            type="button"
                            class="seg-item grow"
                            style="justify-content: center;"
                            [class.active]="profileFormDeviceType === 'none'"
                            (click)="setProfileFormDeviceType('none')"
                          >
                            None
                          </button>
                        </div>

                        @if (profileFormDeviceType === 'esp32') {
                          <div class="field">
                            <label>ESP32 node source</label>
                            <select class="select" [(ngModel)]="profileFormEsp32Mode">
                              <option value="existing">Use existing ESP32 node</option>
                              <option value="new">Provision new ESP32 node</option>
                            </select>
                          </div>
                          @if (profileFormEsp32Mode === 'existing') {
                            <div class="field">
                              <label>Target ESP32 node</label>
                              <select class="select mono" [(ngModel)]="profileFormEsp32NodeId">
                                <option value="">Select ESP32 node...</option>
                                @for (n of esp32Nodes(); track n.node_id) {
                                  <option [value]="n.node_id">
                                    {{ n.node_id }} · {{ n.label }} ({{ n.online ? 'online' : 'offline' }}{{ n.phone_id ? ', on ' + n.phone_id : ', free' }})
                                  </option>
                                }
                              </select>
                            </div>
                            @if (selectedProfileFormEsp32Node(); as selNode) {
                              @if (selNode.phone_id && selNode.phone_id !== profileDrawerOrigId()) {
                                <div class="banner warn">
                                  <app-icon name="alert" />
                                  <span>
                                    Currently on <span class="mono">{{ selNode.phone_id }}</span>; that profile will be safely detached (messages preserved).
                                  </span>
                                </div>
                                @if (selNode.phone_id === selNode.node_id) {
                                  <label class="check sm">
                                    <input type="checkbox" [(ngModel)]="profileFormRemovePlaceholder" />
                                    Remove empty placeholder <span class="mono">{{ selNode.phone_id }}</span> (if 0 messages)
                                  </label>
                                }
                              }
                            }
                          } @else {
                            <div class="form-grid cols-2">
                              <div class="field">
                                <label>New Node ID</label>
                                <input class="input mono" [(ngModel)]="profileFormEsp32NodeId" placeholder="tcall-01" />
                              </div>
                              <div class="field">
                                <label>Board rev</label>
                                <select class="select" [(ngModel)]="profileFormEsp32BoardRev">
                                  <option value="auto">Auto</option>
                                  <option value="v1.3">v1.3 (IP5306)</option>
                                  <option value="v1.4">v1.4 (AXP192)</option>
                                </select>
                              </div>
                            </div>
                          }
                        } @else if (profileFormDeviceType === 'agent') {
                          @if (agentModems().length > 0) {
                            <div class="field">
                              <label>Pick exported Go Agent modem</label>
                              <select class="select mono" [ngModel]="''" (ngModelChange)="pickAgentModemForProfile($event)">
                                <option value="">Choose agent modem to prefill...</option>
                                @for (m of agentModems(); track m.agent_id + '/' + m.modem_key) {
                                  <option [value]="m.agent_id + '::' + m.modem_key">
                                    {{ m.agent_id }} · {{ m.tty_path || m.modem_key }}{{ m.imsi ? ' · ' + m.imsi : '' }}{{ m.phone_id ? ' (' + m.phone_id + ')' : ' (free)' }}
                                  </option>
                                }
                              </select>
                            </div>
                          }
                          <div class="form-grid cols-2">
                            <div class="field">
                              <label>Agent ID</label>
                              <input class="input mono" [(ngModel)]="profileFormAgentId" placeholder="rpi-edge-01" />
                            </div>
                            <div class="field">
                              <label>Modem key (IMSI / IMEI)</label>
                              <input
                                class="input mono"
                                [(ngModel)]="profileFormModemKey"
                                [placeholder]="profileFormImsi.trim() || '202010000000001'"
                              />
                            </div>
                          </div>
                          <span class="field-hint">Binds to <code>agent://&lt;agent_id&gt;/&lt;modem_key&gt;</code> exported by a registered Go Agent (no udev needed).</span>
                        } @else {
                          <div class="banner">
                            <app-icon name="info" />
                            <span>No device attached. Messages, logs, and profile settings remain safely stored under this phone number.</span>
                          </div>
                        }

                        @if (profileDrawerMode() === 'edit' && editingProfileSim(); as editSim) {
                          @if (profileDeviceType(editSim) !== 'none') {
                            <div class="row wrap gap-6">
                              <button type="button" class="btn btn-sm" [disabled]="systemBusy()" (click)="runSimServiceAction(editSim.phone_id, 'restart')">
                                <app-icon name="rotate-ccw" [size]="14" />
                                Restart worker
                              </button>
                              <button type="button" class="btn btn-sm" (click)="openSimLogs(editSim.phone_id)">
                                <app-icon name="logs" [size]="14" />
                                Worker logs
                              </button>
                            </div>
                          }
                        }
                      </div>
                    }

                    <!-- Section 3: Email forwarding -->
                    <div class="drawer-section stack gap-12">
                      <div class="section-label"><span>Email forwarding</span></div>
                      <label class="check">
                        <input type="checkbox" [(ngModel)]="profileFormForwardEnabled" />
                        Forward incoming SMS to email
                      </label>
                      <div class="field">
                        <label for="prof-fwd-to">Recipients</label>
                        <input
                          id="prof-fwd-to"
                          class="input mono"
                          [(ngModel)]="profileFormForwardEmails"
                          placeholder="ops@example.com, oncall@example.com"
                        />
                      </div>
                      <div class="field">
                        <label for="prof-fwd-from">From header</label>
                        <input id="prof-fwd-from" class="input mono" [(ngModel)]="profileFormForwardSender" placeholder="SMS <noreply@example.com>" />
                      </div>
                      @if (profileDrawerMode() === 'edit' && editingProfileSim(); as editSim) {
                        <div>
                          <button type="button" class="btn btn-sm" (click)="sendTestEmail(editSim)">
                            <app-icon name="mail" [size]="14" />
                            Send test email
                          </button>
                        </div>
                      }
                    </div>
                  </div>

                  <div class="drawer-foot">
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      [disabled]="systemBusy() || !profileFormPhoneId.trim()"
                      (click)="saveProfileDrawer()"
                    >
                      <app-icon name="save" [size]="14" />
                      {{ profileDrawerMode() === 'create' ? 'Create profile' : 'Save changes' }}
                    </button>
                    <button type="button" class="btn btn-sm" [disabled]="systemBusy()" (click)="closeProfileDrawer()">Cancel</button>
                    @if (profileDrawerMode() === 'edit' && user()!.role === 'admin' && editingProfileSim(); as editSim) {
                      <span class="spacer"></span>
                      <button
                        type="button"
                        class="btn btn-sm btn-danger"
                        [disabled]="systemBusy()"
                        (click)="deleteSimWorker(editSim)"
                        title="Delete this phone profile from inventory"
                      >
                        <app-icon name="trash" [size]="14" />
                        Delete
                      </button>
                    }
                  </div>
                </aside>
              }
            </div>
          }

          <!-- ============================== NOTIFICATIONS & WEBHOOKS (Admin) ============================== -->
          @if (activeTab() === 'notifications' && user()!.role === 'admin') {
            @defer {
              <app-notifications-panel
                [sims]="sims()"
                (openMenu)="menuOpen.set(true)"
                (toast)="showToast($event)"
              />
            } @placeholder {
              <div class="page-body"><div class="empty">Loading notifications...</div></div>
            }
          }

          <!-- ============================== SETTINGS (Device Preferences) ============================== -->
          @if (activeTab() === 'settings') {
            <header class="page-head">
              <button type="button" class="btn btn-ghost btn-icon mobile-only" (click)="menuOpen.set(true)" aria-label="Open navigation">
                <app-icon name="menu" />
              </button>
              <span class="page-title">Settings</span>
              <span class="page-sub hide-mobile">This device preferences</span>
            </header>
            <div class="page-body">
              <div class="stack gap-16 constrain">
                <section class="panel">
                  <div class="panel-head"><span class="panel-title">This device</span></div>
                  <div class="setting-row">
                    <div>
                      <div class="setting-title">Push notifications</div>
                      <div class="setting-desc">
                        @if (!pushSupported()) {
                          Requires HTTPS or an installed PWA.
                        } @else if (pushSubscribed()) {
                          Active on this device (VAPID Web Push).
                        } @else {
                          Alert when a new SMS arrives.
                        }
                      </div>
                    </div>
                    <div class="row gap-6 none">
                      @if (pushSubscribed()) {
                        <button type="button" class="btn btn-sm" [disabled]="pushBusy()" (click)="sendTestPushNotification()">Send test</button>
                      }
                      <button
                        type="button"
                        class="btn btn-sm"
                        [class.btn-primary]="!pushSubscribed()"
                        [disabled]="!pushSupported() || pushBusy()"
                        (click)="togglePushSubscription()"
                      >
                        <app-icon name="bell" [size]="14" />
                        {{ pushBusy() ? 'Working…' : pushSubscribed() ? 'Disable' : 'Enable' }}
                      </button>
                    </div>
                  </div>
                  @if (canInstallPwa()) {
                    <div class="setting-row">
                      <div>
                        <div class="setting-title">Install app</div>
                        <div class="setting-desc">Install the console as a standalone app on this device.</div>
                      </div>
                      <button type="button" class="btn btn-sm none" (click)="installPwa()">
                        <app-icon name="download" [size]="14" />
                        Install
                      </button>
                    </div>
                  }
                  <div class="setting-row">
                    <div>
                      <div class="setting-title">Modem status line</div>
                      <div class="setting-desc">Show CSQ, registration, operator and SIM storage above conversations.</div>
                    </div>
                    <input type="checkbox" [checked]="showTechnicalInfo()" (change)="toggleShowTechnicalInfo()" aria-label="Show modem status line" />
                  </div>
                  <div class="setting-row">
                    <div>
                      <div class="setting-title">Theme</div>
                      <div class="setting-desc mono">{{ theme() }}</div>
                    </div>
                    <button type="button" class="btn btn-sm none" (click)="toggleTheme()">
                      <app-icon [name]="theme() === 'dark' ? 'sun' : 'moon'" [size]="14" />
                      {{ theme() === 'dark' ? 'Light' : 'Dark' }}
                    </button>
                  </div>
                </section>

                <section class="panel">
                  <div class="setting-row">
                    <div>
                      <div class="setting-title">Phone number profiles</div>
                      <div class="setting-desc">Add, edit, rename or remove phone numbers, attach Go Agent / ESP32 devices, and manage email forwarding.</div>
                    </div>
                    <button type="button" class="btn btn-sm none" (click)="switchTab('profiles')">
                      <app-icon name="smartphone" [size]="14" />
                      Open Profiles
                    </button>
                  </div>
                </section>
              </div>
            </div>
          }

          <!-- SYSTEM: 3 focused sub-tabs (Go Agents | ESP32 Nodes | Logs) -->
          @if (activeTab() === 'system' && user()!.role === 'admin') {
            <header class="page-head">
              <button type="button" class="btn btn-ghost btn-icon mobile-only" (click)="menuOpen.set(true)" aria-label="Open navigation"><app-icon name="menu" /></button>
              <span class="page-title">System</span>
              <div class="seg" role="tablist" aria-label="System sections">
                <button
                  type="button"
                  role="tab"
                  class="seg-item"
                  [class.active]="systemTab() === 'agents'"
                  (click)="setSystemTab('agents')"
                >
                  Go Agents <span class="n">{{ agents().length }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="seg-item"
                  [class.active]="systemTab() === 'esp32'"
                  (click)="setSystemTab('esp32')"
                >
                  ESP32 Nodes <span class="n">{{ esp32Nodes().length }}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="seg-item"
                  [class.active]="systemTab() === 'logs'"
                  (click)="setSystemTab('logs')"
                >
                  Logs
                </button>
              </div>
              <div class="page-actions">
                @if (systemTab() === 'agents') {
                  <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    [disabled]="systemBusy()"
                    (click)="showCreateAgentToken.set(!showCreateAgentToken())"
                  >
                    <app-icon [name]="showCreateAgentToken() ? 'x' : 'plus'" [size]="14" />
                    <span class="hide-mobile">{{ showCreateAgentToken() ? 'Close' : 'Enroll agent' }}</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm"
                    [disabled]="systemBusy()"
                    (click)="loadSystemOverview()"
                    title="Refresh agents and modems"
                    aria-label="Refresh agents and modems"
                  >
                    <app-icon name="refresh" [size]="14" />
                  </button>
                } @else if (systemTab() === 'esp32') {
                  <a
                    class="btn btn-sm"
                    href="/flasher/"
                    target="_blank"
                    rel="noopener"
                    title="Flash ESP32 over Chrome USB WebSerial or download firmware"
                  >
                    <app-icon name="cpu" [size]="14" />
                    <span class="hide-mobile">USB Flasher</span>
                  </a>
                  <button
                    type="button"
                    class="btn btn-sm btn-primary"
                    [disabled]="systemBusy()"
                    (click)="showProvisionEsp32.set(!showProvisionEsp32())"
                  >
                    <app-icon [name]="showProvisionEsp32() ? 'x' : 'plus'" [size]="14" />
                    <span class="hide-mobile">{{ showProvisionEsp32() ? 'Close' : 'Provision node' }}</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm"
                    [disabled]="systemBusy()"
                    (click)="loadEsp32Nodes()"
                    title="Refresh ESP32 nodes"
                    aria-label="Refresh ESP32 nodes"
                  >
                    <app-icon name="refresh" [size]="14" />
                  </button>
                } @else {
                  <button
                    type="button"
                    class="btn btn-sm"
                    [disabled]="systemBusy()"
                    (click)="loadSystemLogs()"
                    title="Refresh logs"
                  >
                    <app-icon name="refresh" [size]="14" />
                    <span class="hide-mobile">Refresh</span>
                  </button>
                }
              </div>
            </header>

            <div class="split" [class.has-drawer]="systemTab() === 'esp32' && !!activeEsp32Node()">
              <div class="split-main">
                <div class="page-body">
                  <div class="stack gap-16">

                    <!-- ==================== SUB-TAB 1: ESP32 NODES ==================== -->
                    @if (systemTab() === 'esp32') {
                      <section class="panel">
                        <div class="panel-head">
                          <span class="panel-title">ESP32 relay nodes</span>
                          <span class="count quiet">{{ esp32Nodes().length }}</span>
                          <span class="panel-desc truncate hide-mobile">
                            T-Call v1.3 <span class="mono">IP5306 &#64; 0x75</span> / v1.4 <span class="mono">AXP192 &#64; 0x34</span> · WS <code>/api/esp32/ws</code>
                          </span>
                          <span class="spacer"></span>
                          <button type="button" class="btn btn-sm" (click)="switchTab('profiles')">
                            <app-icon name="smartphone" [size]="14" />
                            Manage profiles
                          </button>
                        </div>

                      <div class="panel-body flush">
                        <div class="table-wrap">
                          <table class="table">
                            <thead>
                              <tr>
                                <th>Node</th>
                                <th>Board / power</th>
                                <th>Link</th>
                                <th class="hide-sm">GSM</th>
                                <th class="col-shrink right">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              @for (node of esp32Nodes(); track node.node_id) {
                                <tr
                                  class="clickable"
                                  [class.is-selected]="activeEsp32NodeId() === node.node_id"
                                  (click)="openEsp32ControlModal(node)"
                                >
                                  <td>
                                    <div class="mono strong">{{ node.node_id }}</div>
                                    <div class="xs muted truncate">{{ node.label }}</div>
                                    @if (node.phone_id) {
                                      <span class="tag mono mt-4">SIM {{ node.phone_id }}</span>
                                    }
                                    @if (node.locating) {
                                      <span class="tag tone-warn mt-4">Blinking LED</span>
                                    }
                                    @if (node.modem_cooldown) {
                                      <span class="tag tone-warn mt-4">
                                        Cool-down{{ node.modem_cooldown_remaining_sec ? ' ' + formatCooldownRemaining(node.modem_cooldown_remaining_sec) : '' }}
                                      </span>
                                    }
                                  </td>
                                  <td class="sm">
                                    <div class="row gap-4 nowrap">
                                      <span class="mono medium">{{ node.board_revision }}</span>
                                      @if (node.pmu_chip) {
                                        <span class="mono muted xs">{{ node.pmu_chip }}</span>
                                      }
                                    </div>
                                    <div class="row gap-4 wrap xs muted">
                                      @if (node.charging) {
                                        <app-icon name="zap" [size]="12" />
                                      } @else if (node.usb_power === false) {
                                        <app-icon name="battery" [size]="12" />
                                      } @else {
                                        <app-icon name="plug" [size]="12" />
                                      }
                                      <span
                                        [class.tone-err]="node.usb_power === false && (node.battery_pct ?? 100) <= 25"
                                        [class.tone-warn]="node.usb_power === false && (node.battery_pct ?? 100) > 25"
                                      >
                                        {{ node.power_source || (node.charging ? 'USB (Charging)' : (node.usb_power === false ? 'Battery' : 'USB')) }}
                                      </span>
                                      <span class="mono">{{ node.battery_pct ?? '—' }}%</span>
                                      @if (node.battery_mv) {
                                        <span class="mono">{{ node.battery_mv }} mV</span>
                                      }
                                      @if (node.sim_vbat_mv) {
                                        <span class="mono faint">SIM {{ node.sim_vbat_mv }} mV</span>
                                      }
                                    </div>
                                  </td>
                                  <td class="sm">
                                    <span class="status" [class.tone-ok]="node.online" [class.tone-off]="!node.online">
                                      <span class="dot"></span>{{ node.online ? ('ONLINE · ' + (node.transport | uppercase)) : 'OFFLINE' }}
                                    </span>
                                    @if (node.local_ip || node.wifi_ssid) {
                                      <div class="xs muted mt-4 nowrap">
                                        {{ node.wifi_ssid || 'Wi-Fi' }} · <span class="mono">{{ node.local_ip || '—' }}</span>
                                        @if (node.wifi_rssi !== null && node.wifi_rssi !== undefined) {
                                          · <span class="mono">{{ node.wifi_rssi }} dBm</span>
                                        }
                                      </div>
                                    }
                                  </td>
                                  <td class="sm hide-sm">
                                    <div class="row gap-4 nowrap">
                                      <span class="medium">{{ node.net_name || '—' }}</span>
                                      <span class="mono muted xs">{{ node.signal ?? 0 }}%</span>
                                    </div>
                                    <div class="xs muted nowrap">
                                      IMSI <span class="mono">{{ node.imsi || '—' }}</span> · <span class="mono">{{ node.modem_state || 'Idle' }}</span>
                                    </div>
                                  </td>
                                  <td class="col-shrink">
                                    <div class="row-actions" (click)="$event.stopPropagation()">
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [class.is-active]="node.locating"
                                        [disabled]="systemBusy() || !node.online"
                                        (click)="locateEsp32Node(node)"
                                        [title]="node.locating ? 'Stop blinking onboard LED' : 'Blink onboard LED rapidly for 20s to physically locate this ESP32 board'"
                                        aria-label="Locate ESP32 board by blinking LED"
                                      >
                                        <app-icon name="sun" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [class.is-active]="node.modem_cooldown"
                                        [disabled]="systemBusy() || !node.online"
                                        (click)="toggleEsp32ModemCooldown(node)"
                                        [title]="node.modem_cooldown ? 'Resume SIM800 immediately from cool-down' : 'Pause SIM800 for 5 minutes (full RF/SIM cool-down) then auto-resume'"
                                        aria-label="Pause or resume SIM800 modem cool-down"
                                      >
                                        <app-icon name="clock" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [disabled]="systemBusy()"
                                        (click)="openAttachFromEsp32Node(node)"
                                        title="Attach this ESP32 node to a phone number profile"
                                        aria-label="Attach node to profile"
                                      >
                                        <app-icon name="link" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [disabled]="systemBusy()"
                                        (click)="openEsp32ControlModal(node)"
                                        title="Open full Remote Control, AT Console, Wi-Fi/DNS/NTP/TLS NVS Settings &amp; Network Troubleshooter"
                                        aria-label="Manage node"
                                      >
                                        <app-icon name="panel-right" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [disabled]="systemBusy()"
                                        (click)="openRenameEsp32Panel(node)"
                                        title="Rename T-Call display label, Node ID (pushed to ESP32 NVS), or bound SIM Phone ID"
                                        aria-label="Rename node"
                                      >
                                        <app-icon name="pencil" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [disabled]="systemBusy() || !node.online"
                                        (click)="openDiscoverEsp32Panel(node)"
                                        title="Discover this T-Call SIM's phone number via AT+CNUM → EF_MSISDN → USSD → Missed Call (+CLIP) → SMS Loopback"
                                        aria-label="Discover phone number"
                                      >
                                        <app-icon name="phone" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [disabled]="systemBusy() || !node.online"
                                        (click)="hardResetModem(node.phone_id || node.node_id)"
                                        title="Pulse SIM800L GPIO PWKEY/RST on this ESP32 T-Call"
                                        aria-label="Reset SIM800"
                                      >
                                        <app-icon name="power" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm"
                                        [disabled]="systemBusy()"
                                        (click)="rotateEsp32Key(node.node_id)"
                                        title="Generate a new API key and config.h for this node"
                                        aria-label="Rotate API key"
                                      >
                                        <app-icon name="key" [size]="14" />
                                      </button>
                                      <button
                                        type="button"
                                        class="btn btn-ghost btn-icon btn-sm btn-danger"
                                        [disabled]="systemBusy()"
                                        (click)="removeEsp32Node(node)"
                                        title="Delete node"
                                        aria-label="Delete node"
                                      >
                                        <app-icon name="trash" [size]="14" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              } @empty {
                                <tr>
                                  <td colspan="5" class="empty">No ESP32 T-Call nodes provisioned.</td>
                                </tr>
                              }
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <!-- Provision new node (collapsible on demand) -->
                      @if (showProvisionEsp32()) {
                        <div class="panel-sub">
                          <div class="section-label">
                            <span>Provision node <span class="faint">· generates <code>config.h</code> · attach to any phone profile</span></span>
                            <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="showProvisionEsp32.set(false)" aria-label="Close provision form">
                              <app-icon name="x" [size]="14" />
                            </button>
                          </div>
                          <div class="form-grid">
                            <div class="field">
                              <label>Node ID</label>
                              <input class="input mono" [(ngModel)]="newEsp32NodeId" placeholder="tcall-01" />
                            </div>
                            <div class="field">
                              <label>Label</label>
                              <input class="input" [(ngModel)]="newEsp32Label" placeholder="T-Call Roof Antenna" />
                            </div>
                            <div class="field">
                              <label>Board revision</label>
                              <select class="select" [(ngModel)]="newEsp32BoardRev">
                                <option value="auto">Auto-detect (v1.3 IP5306 / v1.4 AXP192)</option>
                                <option value="v1.3">T-Call v1.3 (IP5306 &#64; 0x75)</option>
                                <option value="v1.4">T-Call v1.4 (AXP192 &#64; 0x34)</option>
                              </select>
                            </div>
                            <div class="field">
                              <label>Attach to phone profile</label>
                              <select class="select mono" [(ngModel)]="newEsp32AttachPhoneId">
                                <option value="">Unattached (attach later)</option>
                                @for (s of sims(); track s.phone_id) {
                                  <option [value]="s.phone_id">{{ s.phone_id }} · {{ s.label }}</option>
                                }
                              </select>
                            </div>
                            <div class="field">
                              <button
                                type="button"
                                class="btn btn-primary btn-block"
                                [disabled]="systemBusy() || !newEsp32NodeId.trim()"
                                (click)="provisionNewEsp32Node()"
                              >
                                <app-icon name="plus" [size]="14" />
                                Provision &amp; generate key
                              </button>
                            </div>
                          </div>
                        </div>
                      }

                      @if (esp32GeneratedConfigH()) {
                        <div class="panel-sub">
                          <div class="section-label">
                            <span class="row gap-6">
                              <app-icon name="check" [size]="14" />
                              <code>firmware/lilygo_tcall_relay/include/config.h</code>
                              <span class="tone-warn">API key shown once</span>
                            </span>
                            <span class="row gap-4">
                              <button type="button" class="btn btn-sm" (click)="copyEsp32ConfigH()">
                                <app-icon name="copy" [size]="14" />
                                Copy
                              </button>
                              <button
                                type="button"
                                class="btn btn-ghost btn-icon btn-sm"
                                (click)="esp32GeneratedConfigH.set('')"
                                title="Dismiss"
                                aria-label="Dismiss generated config"
                              >
                                <app-icon name="x" [size]="14" />
                              </button>
                            </span>
                          </div>
                          <pre class="code tall">{{ esp32GeneratedConfigH() }}</pre>
                        </div>
                      }
                    </section>

                    <!-- Rename node -->
                    @if (renamingEsp32Node(); as renNode) {
                      <section class="panel">
                        <div class="panel-head">
                          <span class="panel-title">Rename node</span>
                          <span class="mono muted truncate">{{ renNode.node_id }}</span>
                          <span class="spacer"></span>
                          <button
                            type="button"
                            class="btn btn-ghost btn-icon btn-sm"
                            (click)="closeRenameEsp32Panel()"
                            title="Close"
                            aria-label="Close rename panel"
                          >
                            <app-icon name="x" [size]="14" />
                          </button>
                        </div>
                        <div class="panel-body">
                          <div class="form-grid">
                            <div class="field">
                              <label>Label</label>
                              <input class="input" [(ngModel)]="renameEsp32Label" placeholder="Roof Backup SIM" />
                            </div>
                            <div class="field">
                              <label>Node ID</label>
                              <input class="input mono" [(ngModel)]="renameEsp32NewNodeId" placeholder="tcall02" />
                              <span class="field-hint">Pushed to ESP32 NVS if online</span>
                            </div>
                            <div class="field">
                              <label>Bound SIM <code>phone_id</code></label>
                              <input class="input mono" [(ngModel)]="renameEsp32PhoneId" placeholder="6981234567" />
                            </div>
                          </div>
                        </div>
                        <div class="panel-foot">
                          <label class="check sm">
                            <input type="checkbox" [(ngModel)]="renameEsp32PushDevice" />
                            <span>Push changed Node ID to ESP32 NVS (node reconnects under the new ID)</span>
                          </label>
                          <span class="spacer"></span>
                          <button
                            type="button"
                            class="btn btn-primary"
                            [disabled]="systemBusy() || !renameEsp32NewNodeId.trim()"
                            (click)="submitRenameEsp32Node()"
                          >
                            <app-icon name="save" [size]="14" />
                            Save
                          </button>
                        </div>
                      </section>
                    }

                    <!-- Phone number discovery -->
                    @if (discoveringEsp32Node(); as discNode) {
                      <section class="panel">
                        <div class="panel-head">
                          <span class="panel-title">Phone number discovery</span>
                          <span class="mono muted">{{ discNode.node_id }}</span>
                          <span class="muted truncate hide-mobile">{{ discNode.label }}</span>
                          <span class="spacer"></span>
                          <button
                            type="button"
                            class="btn btn-ghost btn-icon btn-sm"
                            (click)="closeDiscoverEsp32Panel()"
                            title="Close"
                            aria-label="Close discovery panel"
                          >
                            <app-icon name="x" [size]="14" />
                          </button>
                        </div>
                        <div class="panel-body stack gap-12">
                          <div class="panel-desc">
                            <code>AT+CNUM</code> → SIM <code>ON</code> / <code>EF_MSISDN</code> → carrier USSD → missed call (<code>+CLIP</code>) → SMS loopback
                          </div>
                          <div class="form-grid">
                            <div class="field">
                              <label>Peer gateway SIM</label>
                              <select class="select" [(ngModel)]="discoverPeerPhoneId">
                                <option value="">Auto-select online gateway SIM</option>
                                @for (peer of discoveryPeerSims(discNode); track peer.phone_id) {
                                  <option [value]="peer.phone_id">
                                    {{ peer.phone_id }} — {{ peer.label }} ({{ peer.online ? 'Online' : 'Offline' }})
                                  </option>
                                }
                              </select>
                            </div>
                            <div class="field">
                              <label>USSD code</label>
                              <input class="input mono" [(ngModel)]="discoverUssdCode" placeholder="auto by carrier (*133#)" />
                            </div>
                            <div class="field">
                              <label>Target number</label>
                              <input class="input mono" [(ngModel)]="discoverTargetNumber" placeholder="defaults to peer SIM" />
                            </div>
                            <div class="field">
                              <button
                                type="button"
                                class="btn btn-primary btn-block"
                                [disabled]="discoverBusy() || !discNode.online"
                                (click)="runDiscoverEsp32Number()"
                              >
                                @if (discoverBusy()) {
                                  <app-icon name="clock" [size]="14" />
                                } @else {
                                  <app-icon name="play" [size]="14" />
                                }
                                {{ discoverBusy() ? 'Discovering...' : 'Run discovery' }}
                              </button>
                            </div>
                          </div>
                          <div class="row wrap gap-16">
                            <label class="check sm">
                              <input type="checkbox" [(ngModel)]="discoverAllowUssd" /> USSD (step 3)
                            </label>
                            <label class="check sm">
                              <input type="checkbox" [(ngModel)]="discoverAllowCall" /> Missed call <span class="mono">+CLIP</span> (step 4)
                            </label>
                            <label class="check sm">
                              <input type="checkbox" [(ngModel)]="discoverAllowSms" /> SMS loopback (step 5)
                            </label>
                            <label class="check sm">
                              <input type="checkbox" [(ngModel)]="discoverWriteToSim" /> Save to SIM (<span class="mono">AT+CPBW</span>)
                            </label>
                          </div>
                        </div>

                        @if (discoverResult(); as dres) {
                          <div class="panel-sub">
                            @if (dres.found && dres.phone_number) {
                              <div class="banner ok">
                                <app-icon name="check" />
                                <span class="grow">
                                  Discovered <span class="mono strong">{{ dres.phone_number }}</span>
                                  <span class="muted">
                                    via <span class="mono">{{ dres.method }}</span>
                                    @if (dres.wrote_to_sim) { · saved to SIM ON phonebook }
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  class="btn btn-sm"
                                  [disabled]="systemBusy()"
                                  (click)="applyDiscoveredNumberToNode(discNode, dres.phone_number!)"
                                >
                                  <app-icon name="check" [size]="14" />
                                  Apply as phone_id
                                </button>
                              </div>
                            } @else {
                              <div class="banner warn">
                                <app-icon name="alert" />
                                <span>No phone number discovered across the enabled stages.</span>
                              </div>
                            }
                          </div>
                          <hr class="divider" />
                          <div class="panel-body flush">
                            <div class="table-wrap">
                              <table class="table">
                                <thead>
                                  <tr>
                                    <th>Step</th>
                                    <th>Status</th>
                                    <th class="right">Duration ms</th>
                                    <th>Detail</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  @for (st of dres.steps; track st.label) {
                                    <tr>
                                      <td class="top nowrap medium">{{ st.label }}</td>
                                      <td class="top">
                                        <span
                                          class="status"
                                          [class.tone-ok]="st.status === 'found'"
                                          [class.tone-err]="st.status === 'error'"
                                          [class.tone-off]="st.status === 'empty' || st.status === 'skipped'"
                                        >
                                          <span class="dot"></span>{{ st.status === 'found' ? ('FOUND: ' + st.number) : (st.status | uppercase) }}
                                        </span>
                                      </td>
                                      <td class="top right mono">{{ st.duration_ms }}</td>
                                      <td class="top mono xs muted break">{{ st.detail }}</td>
                                    </tr>
                                  } @empty {
                                    <tr>
                                      <td colspan="4" class="empty">No steps executed.</td>
                                    </tr>
                                  }
                                </tbody>
                              </table>
                            </div>
                          </div>
                        }
                      </section>
                    }
                    }

                    <!-- ==================== SUB-TAB: GO AGENTS & MODEMS ==================== -->
                    @if (systemTab() === 'agents') {
                      <section class="panel">
                        <div class="panel-head">
                          <span class="panel-title">Registered Go Agents</span>
                          <span class="count quiet">{{ agents().length }}</span>
                          <span class="panel-desc truncate hide-mobile">
                            Hardware-free backend · agents connect outbound via <code>/api/agents/ws</code> (no udev)
                          </span>
                          <span class="spacer"></span>
                          <button type="button" class="btn btn-sm" (click)="switchTab('profiles')">
                            <app-icon name="smartphone" [size]="14" />
                            Manage profiles
                          </button>
                        </div>

                        <div class="panel-body flush">
                          <div class="table-wrap">
                            <table class="table">
                              <thead>
                                <tr>
                                  <th>Agent</th>
                                  <th class="hide-sm">Platform / IP</th>
                                  <th>Link</th>
                                  <th>Modems</th>
                                  <th class="col-shrink right">Actions</th>
                                </tr>
                              </thead>
                              <tbody>
                                @for (ag of agents(); track ag.agent_id) {
                                  <tr>
                                    <td class="top">
                                      <div class="mono strong">{{ ag.agent_id }}</div>
                                      <div class="xs muted truncate">{{ ag.label }}</div>
                                      @if (ag.hostname && ag.hostname !== ag.agent_id) {
                                        <div class="xs subtle mono">{{ ag.hostname }}</div>
                                      }
                                    </td>
                                    <td class="top sm hide-sm">
                                      <div class="mono">{{ ag.os || 'linux' }}/{{ ag.arch || 'arm64' }} · v{{ ag.agent_version || '1.0' }}</div>
                                      <div class="xs muted mono">{{ ag.local_ip || '—' }}</div>
                                    </td>
                                    <td class="top sm">
                                      <span class="status" [class.tone-ok]="ag.online" [class.tone-off]="!ag.online">
                                        <span class="dot"></span>{{ ag.online ? ('ONLINE · ' + (ag.transport | uppercase)) : 'OFFLINE' }}
                                      </span>
                                      @if (ag.uptime_sec !== null && ag.uptime_sec !== undefined) {
                                        <div class="xs muted mono mt-4">up {{ ag.uptime_sec }}s</div>
                                      }
                                    </td>
                                    <td class="top sm">
                                      <span class="mono strong">{{ ag.online_modem_count }}</span>
                                      <span class="muted"> / {{ ag.modem_count }}</span>
                                    </td>
                                    <td class="top col-shrink">
                                      <div class="row-actions">
                                        <button
                                          type="button"
                                          class="btn btn-ghost btn-icon btn-sm"
                                          [disabled]="systemBusy() || !ag.online"
                                          (click)="scanAgentHost(ag.agent_id)"
                                          title="Trigger immediate USB tty rescan on this Go Agent"
                                          aria-label="Scan agent modems"
                                        >
                                          <app-icon name="search" [size]="14" />
                                        </button>
                                        <button
                                          type="button"
                                          class="btn btn-ghost btn-icon btn-sm"
                                          (click)="openAgentLogs(ag.agent_id)"
                                          title="View Go Agent logs"
                                          aria-label="View agent logs"
                                        >
                                          <app-icon name="logs" [size]="14" />
                                        </button>
                                        <button
                                          type="button"
                                          class="btn btn-ghost btn-icon btn-sm"
                                          [disabled]="systemBusy()"
                                          (click)="rotateAgentApiKey(ag.agent_id)"
                                          title="Rotate API key for this Go Agent"
                                          aria-label="Rotate agent API key"
                                        >
                                          <app-icon name="key" [size]="14" />
                                        </button>
                                        <button
                                          type="button"
                                          class="btn btn-ghost btn-icon btn-sm btn-danger"
                                          [disabled]="systemBusy()"
                                          (click)="removeAgentHost(ag)"
                                          title="Delete Go Agent registration"
                                          aria-label="Delete agent"
                                        >
                                          <app-icon name="trash" [size]="14" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                } @empty {
                                  <tr>
                                    <td colspan="5" class="empty">No Go Agents registered yet. Click <strong>Enroll agent</strong> to create a bootstrap token.</td>
                                  </tr>
                                }
                              </tbody>
                            </table>
                          </div>
                        </div>

                        @if (showCreateAgentToken()) {
                          <div class="panel-sub">
                            <div class="section-label">
                              <span>Create enrollment token <span class="faint">· bootstrap new Go Agents against this server</span></span>
                              <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="showCreateAgentToken.set(false)" aria-label="Close enrollment form">
                                <app-icon name="x" [size]="14" />
                              </button>
                            </div>
                            <div class="form-grid">
                              <div class="field">
                                <label>Label</label>
                                <input class="input" [(ngModel)]="newAgentTokenLabel" placeholder="Pi Rack Athens" />
                              </div>
                              <div class="field">
                                <label>Max uses</label>
                                <input type="number" min="1" class="input mono" [(ngModel)]="newAgentTokenMaxUses" />
                              </div>
                              <div class="field">
                                <label>Expires (hours)</label>
                                <input type="number" min="1" class="input mono" [(ngModel)]="newAgentTokenTtlHours" />
                              </div>
                              <div class="field">
                                <button
                                  type="button"
                                  class="btn btn-primary btn-block"
                                  [disabled]="systemBusy()"
                                  (click)="createEnrollmentToken()"
                                >
                                  <app-icon name="key" [size]="14" />
                                  Generate token
                                </button>
                              </div>
                            </div>
                          </div>
                        }

                        @if (generatedAgentCmd()) {
                          <div class="panel-sub">
                            <div class="section-label">
                              <span class="row gap-6">
                                <app-icon name="check" [size]="14" />
                                <span>Agent bootstrap command</span>
                                <span class="tone-warn">Secret shown once</span>
                              </span>
                              <span class="row gap-4">
                                <button type="button" class="btn btn-sm" (click)="copyGeneratedAgentCmd()">
                                  <app-icon name="copy" [size]="14" />
                                  Copy
                                </button>
                                <button
                                  type="button"
                                  class="btn btn-ghost btn-icon btn-sm"
                                  (click)="generatedAgentCmd.set('')"
                                  title="Dismiss"
                                  aria-label="Dismiss command"
                                >
                                  <app-icon name="x" [size]="14" />
                                </button>
                              </span>
                            </div>
                            <pre class="code">{{ generatedAgentCmd() }}</pre>
                          </div>
                        }

                        @if (agentTokens().length > 0) {
                          <div class="panel-sub">
                            <div class="section-label"><span>Enrollment tokens ({{ agentTokens().length }})</span></div>
                            <div class="table-wrap">
                              <table class="table">
                                <thead>
                                  <tr>
                                    <th>Label</th>
                                    <th>Prefix</th>
                                    <th>Uses</th>
                                    <th>Status</th>
                                    <th class="col-shrink right">Actions</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  @for (tk of agentTokens(); track tk.id) {
                                    <tr>
                                      <td class="sm">{{ tk.label || 'Enrollment token' }}</td>
                                      <td class="mono xs">{{ tk.token_prefix }}…</td>
                                      <td class="mono xs">{{ tk.uses_count }}{{ tk.max_uses ? (' / ' + tk.max_uses) : '' }}</td>
                                      <td>
                                        <span class="status" [class.tone-ok]="tk.usable" [class.tone-off]="!tk.usable">
                                          <span class="dot"></span>{{ tk.usable ? 'ACTIVE' : tk.revoked ? 'REVOKED' : tk.expired ? 'EXPIRED' : 'USED' }}
                                        </span>
                                      </td>
                                      <td class="col-shrink right">
                                        @if (!tk.revoked) {
                                          <button
                                            type="button"
                                            class="btn btn-ghost btn-sm btn-danger"
                                            [disabled]="systemBusy()"
                                            (click)="revokeEnrollmentToken(tk.id)"
                                          >
                                            Revoke
                                          </button>
                                        }
                                      </td>
                                    </tr>
                                  }
                                </tbody>
                              </table>
                            </div>
                          </div>
                        }
                      </section>

                      <!-- Exported Agent Modems -->
                      <section class="panel">
                        <div class="panel-head">
                          <span class="panel-title">Exported agent modems</span>
                          <span class="count quiet">{{ agentModems().length }}</span>
                          <span class="panel-desc truncate hide-mobile">Auto-discovered by Go Agents via IMSI/IMEI — zero udev rules</span>
                        </div>
                        <div class="panel-body flush">
                          <div class="table-wrap">
                            <table class="table">
                              <thead>
                                <tr>
                                  <th>Agent / TTY</th>
                                  <th>SIM identity</th>
                                  <th class="hide-sm">Network</th>
                                  <th>Bound profile</th>
                                  <th class="col-shrink right">Actions</th>
                                </tr>
                              </thead>
                              <tbody>
                                @for (m of agentModems(); track m.agent_id + '/' + m.modem_key) {
                                  <tr>
                                    <td class="top sm">
                                      <div class="mono strong nowrap">{{ m.agent_id }}</div>
                                      <div class="mono xs muted">{{ m.tty_path || m.modem_key }}</div>
                                      @if (m.usb_vid || m.usb_product) {
                                        <div class="xs subtle">{{ m.usb_vid }}{{ m.usb_pid ? ':' + m.usb_pid : '' }} {{ m.usb_product }}</div>
                                      }
                                    </td>
                                    <td class="top sm">
                                      <div class="xs muted nowrap">IMSI <span class="mono">{{ m.imsi || '—' }}</span></div>
                                      <div class="xs muted nowrap">IMEI <span class="mono">{{ m.imei || '—' }}</span></div>
                                      @if (m.msisdn) {
                                        <div class="xs muted nowrap">MSISDN <span class="mono">{{ m.msisdn }}</span></div>
                                      }
                                    </td>
                                    <td class="top sm hide-sm">
                                      @if (m.online) {
                                        <span class="status tone-ok"><span class="dot"></span>{{ m.net_name || 'Online' }} {{ m.signal ?? '—' }}%</span>
                                        <div class="xs muted mono mt-4">{{ m.modem_state || 'Idle' }}</div>
                                      } @else {
                                        <span class="status tone-off"><span class="dot"></span>offline</span>
                                      }
                                    </td>
                                    <td class="top sm">
                                      @if (m.phone_id) {
                                        <div class="mono strong">{{ m.phone_id }}</div>
                                        <div class="xs muted">{{ m.sim_label }}</div>
                                      } @else {
                                        <span class="status tone-off"><span class="dot"></span>unassigned</span>
                                      }
                                    </td>
                                    <td class="top col-shrink">
                                      <div class="row-actions">
                                        <button
                                          type="button"
                                          class="btn btn-sm"
                                          [disabled]="systemBusy()"
                                          (click)="openAttachFromAgentModem(m)"
                                          title="Attach this Go Agent modem to a phone number profile"
                                        >
                                          <app-icon name="link" [size]="14" />
                                          Attach
                                        </button>
                                        <button
                                          type="button"
                                          class="btn btn-ghost btn-icon btn-sm"
                                          [disabled]="discoverBusy() || !m.online"
                                          (click)="runDiscoverAgentModemNumber(m)"
                                          title="Discover phone number (CNUM → USSD → +CLIP → SMS loopback)"
                                          aria-label="Discover agent modem phone number"
                                        >
                                          <app-icon name="phone" [size]="14" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                } @empty {
                                  <tr>
                                    <td colspan="5" class="empty">No modems exported by any Go Agent yet.</td>
                                  </tr>
                                }
                              </tbody>
                            </table>
                          </div>
                        </div>

                        @if (agentDiscoverResult(); as adRes) {
                          <div class="panel-sub">
                            <div class="section-label">
                              <span>
                                Discovery result
                                @if (discoveringAgentModem(); as dm) {
                                  · <span class="mono">{{ dm.agent_id }}/{{ dm.modem_key }}</span>
                                }
                              </span>
                              <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="agentDiscoverResult.set(null)" aria-label="Dismiss discovery result">
                                <app-icon name="x" [size]="14" />
                              </button>
                            </div>
                            @if (adRes.found && adRes.phone_number) {
                              <div class="banner ok">
                                <app-icon name="check" />
                                <span class="grow">
                                  Discovered <span class="mono strong">{{ adRes.phone_number }}</span> via <span class="mono">{{ adRes.method }}</span>
                                </span>
                              </div>
                            } @else {
                              <div class="banner warn">
                                <app-icon name="alert" />
                                <span>No phone number discovered across enabled stages.</span>
                              </div>
                            }
                          </div>
                        }
                      </section>
                    }

                    <!-- ==================== SUB-TAB: LOGS ==================== -->
                    @if (systemTab() === 'logs') {
                      <section class="panel">
                        <div class="panel-head">
                          <span class="panel-title">System &amp; agent logs</span>
                          <span class="panel-desc hide-mobile"><code>agent_manager</code> · <code>modem_manager</code> · <code>journalctl</code></span>
                          <span class="spacer"></span>
                          <div class="row wrap gap-6">
                            <select class="select input-sm" style="width:260px" [(ngModel)]="logSource" (ngModelChange)="loadSystemLogs()">
                              <option value="all">All agents &amp; SIM workers</option>
                              <option value="agent-all">All Go Agents (agent&#64;*)</option>
                              @for (ag of agents(); track ag.agent_id) {
                                <option [value]="'agent:' + ag.agent_id">agent&#64;{{ ag.agent_id }} ({{ ag.label }})</option>
                              }
                              @for (s of sims(); track s.phone_id) {
                                <option [value]="'sim:' + s.phone_id">sim&#64;{{ s.phone_id }} ({{ s.label }})</option>
                              }
                              <option value="backend">Backend API (sms-api.service)</option>
                            </select>
                            <select class="select input-sm" style="width:104px" [(ngModel)]="logLines" (ngModelChange)="loadSystemLogs()">
                              <option [ngValue]="100">100 lines</option>
                              <option [ngValue]="150">150 lines</option>
                              <option [ngValue]="200">200 lines</option>
                              <option [ngValue]="400">400 lines</option>
                            </select>
                          </div>
                        </div>
                        <div class="panel-body">
                          <pre class="code tall" style="max-height: 62vh;">{{ systemLogsContent() || 'Loading logs...' }}</pre>
                        </div>
                      </section>
                    }

                  </div>
                </div>
              </div>

              <!-- ESP32 node inspection drawer -->
              @if (systemTab() === 'esp32' && activeEsp32Node(); as ctrlNode) {
                <aside class="drawer wide">
                  <div class="drawer-head">
                    <span class="drawer-title">Node</span>
                    <span class="mono muted truncate">{{ ctrlNode.node_id }}</span>
                    <span class="spacer"></span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon btn-sm"
                      [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                      (click)="refreshEsp32RemoteConfig()"
                      title="Reload live NVS config &amp; status"
                      aria-label="Reload live NVS config and status"
                    >
                      <app-icon name="refresh" [size]="14" />
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-icon btn-sm"
                      (click)="closeEsp32ControlModal()"
                      title="Close"
                      aria-label="Close node drawer"
                    >
                      <app-icon name="x" [size]="14" />
                    </button>
                  </div>

                  <div class="drawer-body">
                    <!-- Telemetry -->
                    <div class="drawer-section">
                      <div class="section-label"><span>Telemetry</span></div>
                      <dl class="kv">
                        <dt>Label</dt>
                        <dd>{{ ctrlNode.label || '—' }}</dd>

                        <dt>Transport</dt>
                        <dd>
                          <span class="status" [class.tone-ok]="ctrlNode.online" [class.tone-off]="!ctrlNode.online">
                            <span class="dot"></span>{{ ctrlNode.online ? 'ONLINE (' + (ctrlNode.transport || 'ws').toUpperCase() + ')' : 'OFFLINE' }}
                          </span>
                        </dd>

                        <dt>LAN IP</dt>
                        <dd class="mono">{{ ctrlNode.local_ip || '—' }}</dd>

                        <dt>Firmware</dt>
                        <dd class="mono">{{ ctrlNode.firmware_version || '—' }}</dd>

                        <dt>Uptime / heap</dt>
                        <dd class="mono">
                          {{ ctrlNode.uptime_sec ?? 0 }}s · {{ ctrlNode.free_heap ?? 0 }} B free
                          @if (ctrlNode.stack_hwm_bytes != null) {
                            <span class="muted"> · stack HWM {{ ctrlNode.stack_hwm_bytes }} B</span>
                          }
                        </dd>

                        <dt>Modem</dt>
                        <dd>
                          <div class="row wrap gap-6">
                            <span class="status" [class.tone-ok]="ctrlNode.modem_ready" [class.tone-err]="!ctrlNode.modem_ready">
                              <span class="dot"></span>{{ ctrlNode.modem_ready ? 'UART READY' : 'NO RESPONSE' }}
                            </span>
                            <span class="mono muted">CPIN {{ ctrlNode.cpin || '—' }}</span>
                            <span class="mono muted">{{ ctrlNode.network_state || '—' }}</span>
                          </div>
                        </dd>

                        <dt>Carrier / signal</dt>
                        <dd>
                          {{ ctrlNode.net_name || '—' }}
                          <span class="mono muted">{{ ctrlNode.signal ?? 0 }}% · {{ ctrlNode.signal_dbm ?? '—' }} dBm · CSQ {{ ctrlNode.csq_rssi ?? '—' }}</span>
                        </dd>

                        <dt>SIM storage</dt>
                        <dd>
                          <div class="row wrap gap-6">
                            <span class="mono">{{ ctrlNode.sim_used ?? 0 }} / {{ ctrlNode.sim_size ?? 0 }}</span>
                            @if ((ctrlNode.sms_quarantined_count ?? 0) > 0) {
                              <span class="status tone-warn"><span class="dot"></span>{{ ctrlNode.sms_quarantined_count }} quarantined</span>
                            }
                            @if (ctrlNode.sms_config_error) {
                              <span class="status tone-err"><span class="dot"></span>SMS {{ ctrlNode.sms_config_error }}</span>
                            }
                          </div>
                        </dd>

                        <dt>IMSI</dt>
                        <dd class="mono">{{ ctrlNode.imsi || '—' }}</dd>

                        <dt>Gateway / DNS</dt>
                        <dd class="mono">{{ ctrlNode.gateway_ip || '—' }} · {{ ctrlNode.dns1 || '—' }}, {{ ctrlNode.dns2 || '—' }}</dd>

                        <dt>NTP / clock</dt>
                        <dd>
                          <div class="row wrap gap-6">
                            <span class="status" [class.tone-ok]="ctrlNode.ntp_synced" [class.tone-warn]="!ctrlNode.ntp_synced">
                              <span class="dot"></span>{{ ctrlNode.ntp_synced ? 'synced' : 'unsynced' }}
                            </span>
                            <span class="mono">{{ ctrlNode.time_local || '—' }}</span>
                          </div>
                        </dd>

                        <dt>Power</dt>
                        <dd>
                          <div class="row wrap gap-6">
                            <span class="muted row gap-4">
                              @if (ctrlNode.charging) {
                                <app-icon name="zap" [size]="14" />
                              } @else if (ctrlNode.usb_power === false) {
                                <app-icon name="battery" [size]="14" />
                              } @else {
                                <app-icon name="plug" [size]="14" />
                              }
                            </span>
                            <span>{{ ctrlNode.power_source || (ctrlNode.charging ? 'USB (Charging)' : (ctrlNode.usb_power === false ? 'Battery' : 'USB')) }}</span>
                            <span class="mono">{{ ctrlNode.battery_pct ?? '—' }}%</span>
                            @if (ctrlNode.battery_mv) {
                              <span class="mono">{{ ctrlNode.battery_mv }} mV</span>
                            }
                            @if (ctrlNode.battery_ma) {
                              <span class="mono">{{ ctrlNode.battery_ma > 0 ? '+' : '' }}{{ ctrlNode.battery_ma }} mA</span>
                            }
                            @if (ctrlNode.sim_vbat_mv) {
                              <span class="mono muted">SIM VBAT {{ ctrlNode.sim_vbat_mv }} mV</span>
                            }
                          </div>
                        </dd>

                        <dt>Boot / watchdog</dt>
                        <dd>
                          <div class="row wrap gap-6">
                            <span class="mono">{{ ctrlNode.boot_reason || '—' }} · hard_resets {{ ctrlNode.hard_resets ?? 0 }} · cell_resets {{ ctrlNode.cell_resets ?? 0 }} · offline_reboots {{ ctrlNode.offline_reboots ?? 0 }}</span>
                            @if (ctrlNode.last_power_urc) {
                              <span class="status tone-warn"><span class="dot"></span>{{ ctrlNode.last_power_urc }}</span>
                            }
                          </div>
                        </dd>
                      </dl>
                    </div>

                    <!-- AT console + USSD -->
                    <div class="drawer-section">
                      <div class="section-label"><span>AT console</span></div>
                      <div class="input-group">
                        <input
                          class="input mono"
                          [(ngModel)]="esp32AtInput"
                          placeholder="ATI, AT+CGMR, AT+CSQ, AT+CREG?, AT+COPS?"
                          (keydown.enter)="runEsp32AtCommand()"
                        />
                        <button
                          type="button"
                          class="btn btn-primary"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                          (click)="runEsp32AtCommand()"
                        >
                          <app-icon name="terminal" [size]="14" />
                          Send
                        </button>
                      </div>
                      <div class="row wrap gap-4 mt-8">
                        @for (preset of ['ATI', 'AT+CGMR', 'AT+CSQ', 'AT+CREG?', 'AT+COPS?', 'AT+CCID', 'AT+CIMI', 'AT+CBC', 'AT+CPMS?', 'AT+CSCA?']; track preset) {
                          <button
                            type="button"
                            class="btn btn-sm mono"
                            [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                            (click)="esp32AtInput = preset; runEsp32AtCommand()"
                          >
                            {{ preset }}
                          </button>
                        }
                      </div>

                      <div class="section-label mt-12"><span>USSD</span></div>
                      <div class="input-group">
                        <input
                          class="input mono"
                          [(ngModel)]="esp32UssdInput"
                          placeholder="*100# or *110#"
                          (keydown.enter)="runEsp32Ussd()"
                        />
                        <button
                          type="button"
                          class="btn"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                          (click)="runEsp32Ussd()"
                        >
                          <app-icon name="send" [size]="14" />
                          Send USSD
                        </button>
                      </div>
                    </div>

                    <!-- Hardware + network troubleshooter -->
                    <div class="drawer-section">
                      <div class="section-label"><span>SIM800 hardware</span></div>
                      <div class="row wrap gap-4">
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('full_diag')">
                          <app-icon name="activity" [size]="14" />
                          Full diagnostic
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('poll_sms')">
                          <app-icon name="inbox" [size]="14" />
                          Poll unread SMS
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('flush_sim')">
                          <app-icon name="eraser" [size]="14" />
                          Flush SIM SMS
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm"
                          [class.btn-primary]="ctrlNode.locating"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                          (click)="locateEsp32Node(ctrlNode)"
                          title="Blink onboard LED rapidly to physically locate this ESP32 board"
                        >
                          <app-icon name="sun" [size]="14" />
                          {{ ctrlNode.locating ? 'Stop blink' : 'Locate (Blink)' }}
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('pulse_pwkey')">
                          <app-icon name="zap" [size]="14" />
                          Pulse PWKEY
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm"
                          [class.btn-primary]="ctrlNode.modem_cooldown"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                          (click)="toggleEsp32ModemCooldown(ctrlNode)"
                          [title]="ctrlNode.modem_cooldown ? 'SIM800 is powered off in cool-down; click to wake immediately' : 'Power off SIM800 for 5 minutes (full RF/SIM cool-down) then auto-resume'"
                        >
                          <app-icon name="clock" [size]="14" />
                          {{ ctrlNode.modem_cooldown ? ('Resume SIM800' + (ctrlNode.modem_cooldown_remaining_sec ? ' (' + formatCooldownRemaining(ctrlNode.modem_cooldown_remaining_sec) + ')' : '')) : 'Pause SIM800 (5m)' }}
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('hard_reset')">
                          <app-icon name="power" [size]="14" />
                          Hard-reset SIM800
                        </button>
                        <button type="button" class="btn btn-sm btn-danger" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('reboot_esp32')">
                          <app-icon name="rotate-ccw" [size]="14" />
                          Reboot ESP32
                        </button>
                      </div>

                      <div class="section-label mt-12"><span>Network troubleshooter</span></div>
                      <input
                        class="input mono"
                        [(ngModel)]="esp32NetTarget"
                        placeholder="target host or IP (sms.example.com, 1.1.1.1)"
                      />
                      <div class="row wrap gap-4 mt-8">
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('server_diag')">
                          <app-icon name="server" [size]="14" />
                          8-step server test
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('net_ping')">
                          <app-icon name="signal" [size]="14" />
                          Ping
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('traceroute')">
                          <app-icon name="globe" [size]="14" />
                          Traceroute
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('ntp_probe')">
                          <app-icon name="clock" [size]="14" />
                          Probe NTP &amp; DNS
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('sync_ntp')">
                          <app-icon name="refresh" [size]="14" />
                          Sync NTP
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('view_logs')">
                          <app-icon name="logs" [size]="14" />
                          Event logs
                        </button>
                        <button type="button" class="btn btn-sm" [disabled]="esp32CtrlBusy() || !ctrlNode.online" (click)="runEsp32Diag('clear_logs')">
                          <app-icon name="trash" [size]="14" />
                          Clear logs
                        </button>
                      </div>
                    </div>

                    <!-- Output -->
                    <div class="drawer-section">
                      <div class="section-label">
                        <span>Output</span>
                        <button type="button" class="btn btn-ghost btn-sm" (click)="esp32CtrlOutput.set('')">
                          <app-icon name="eraser" [size]="14" />
                          Clear
                        </button>
                      </div>
                      <pre class="code tall">{{ esp32CtrlOutput() || 'Ready. Run an AT command or diagnostic, or reload the live NVS config.' }}</pre>
                    </div>

                    <!-- OTA -->
                    <div class="drawer-section">
                      <div class="section-label">
                        <span>OTA firmware update</span>
                        <a
                          class="btn btn-ghost btn-sm"
                          href="/flasher/"
                          target="_blank"
                          rel="noopener"
                          title="Open Chrome USB WebSerial Flasher & Firmware Hub"
                        >
                          <app-icon name="cpu" [size]="13" />
                          USB Flasher
                        </a>
                      </div>
                      <div class="row wrap gap-6">
                        <input class="grow" type="file" accept=".bin" (change)="onEsp32OtaFileSelected($event)" />
                        <button
                          type="button"
                          class="btn btn-sm"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online || !esp32OtaFile"
                          (click)="uploadAndFlashEsp32Ota()"
                        >
                          <app-icon name="upload" [size]="14" />
                          Upload .bin &amp; flash
                        </button>
                      </div>
                      <div class="input-group mt-8">
                        <input
                          class="input mono"
                          [(ngModel)]="esp32OtaUrl"
                          placeholder="https://.../firmware/lilygo_tcall_relay.bin"
                        />
                        <button
                          type="button"
                          class="btn btn-sm"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online || !esp32OtaUrl.trim()"
                          (click)="triggerEsp32UrlOta()"
                        >
                          <app-icon name="download" [size]="14" />
                          Pull URL OTA
                        </button>
                      </div>
                    </div>

                    <!-- NVS settings -->
                    <div class="drawer-section">
                      <div class="section-label">
                        <span>NVS settings</span>
                        <button
                          type="button"
                          class="btn btn-sm"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                          (click)="scanEsp32Wifi()"
                        >
                          <app-icon name="wifi" [size]="14" />
                          Scan Wi-Fi
                        </button>
                      </div>

                      @if (esp32ScannedNetworks().length > 0) {
                        <div class="mb-12">
                          <div class="field-hint mb-8">Select a network to fill SSID</div>
                          <div class="row wrap gap-4">
                            @for (net of esp32ScannedNetworks(); track net.ssid) {
                              <button type="button" class="btn btn-sm" (click)="esp32Cfg.wifi_ssid = net.ssid">
                                {{ net.ssid }} <span class="mono faint">{{ net.rssi }} dBm</span>
                              </button>
                            }
                          </div>
                        </div>
                      }

                      <div class="form-grid cols-2">
                        <label class="field">
                          <span class="field-label">Wi-Fi SSID</span>
                          <input class="input" [(ngModel)]="esp32Cfg.wifi_ssid" placeholder="SSID" />
                        </label>
                        <label class="field">
                          <span class="field-label">Wi-Fi password</span>
                          <input class="input" type="password" [(ngModel)]="esp32Cfg.wifi_pass" placeholder="blank = keep" />
                        </label>

                        <label class="field">
                          <span class="field-label">Primary DNS</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.dns1" placeholder="blank = DHCP (1.1.1.1)" />
                        </label>
                        <label class="field">
                          <span class="field-label">Secondary DNS</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.dns2" placeholder="blank = DHCP (8.8.4.4)" />
                        </label>

                        <label class="field">
                          <span class="field-label">Static IP</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.static_ip" placeholder="blank = DHCP" />
                        </label>
                        <label class="field">
                          <span class="field-label">Static gateway</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.gateway" placeholder="blank = DHCP" />
                        </label>

                        <label class="field">
                          <span class="field-label">Subnet mask</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.subnet" placeholder="255.255.255.0" />
                        </label>
                        <label class="field">
                          <span class="field-label">Board revision</span>
                          <select class="select" [(ngModel)]="esp32Cfg.board_rev">
                            <option [ngValue]="13">v1.3 (IP5306)</option>
                            <option [ngValue]="14">v1.4 (AXP192)</option>
                          </select>
                        </label>

                        <label class="field">
                          <span class="field-label">
                            SIM PIN
                            <span class="faint">({{ esp32Cfg.has_sim_pin ? 'Saved' : 'None' }})</span>
                          </span>
                          <input
                            class="input mono"
                            type="password"
                            inputmode="numeric"
                            [(ngModel)]="esp32Cfg.sim_pin"
                            [placeholder]="esp32Cfg.has_sim_pin ? 'saved (blank = keep)' : '4-8 digits (optional)'"
                            aria-label="SIM PIN"
                          />
                        </label>
                        <label class="check" style="align-self:end;padding-bottom:6px">
                          <input type="checkbox" [(ngModel)]="esp32Cfg.clear_sim_pin" [disabled]="!esp32Cfg.has_sim_pin" />
                          <span>Clear saved SIM PIN</span>
                        </label>

                        <label class="field">
                          <span class="field-label">NTP server 1</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.ntp_server_1" placeholder="pool.ntp.org" />
                        </label>
                        <label class="field">
                          <span class="field-label">NTP server 2</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.ntp_server_2" placeholder="time.google.com" />
                        </label>

                        <label class="field span-2">
                          <span class="field-label">POSIX timezone</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.ntp_tz" placeholder="UTC0" />
                        </label>

                        <label class="field span-2">
                          <span class="field-label">WebSocket URL <code>wss://</code> / <code>ws://</code></span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.ws_url" placeholder="wss://sms.example.com/api/esp32/ws" />
                        </label>

                        <label class="field span-2">
                          <span class="field-label">HTTP base URL (fallback &amp; OTA)</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.http_base" placeholder="https://sms.example.com" />
                        </label>

                        <label class="field">
                          <span class="field-label">Node ID</span>
                          <input class="input mono" [(ngModel)]="esp32Cfg.node_id" placeholder="tcall01" />
                        </label>
                        <label class="field">
                          <span class="field-label">API key</span>
                          <input class="input mono" type="password" [(ngModel)]="esp32Cfg.api_key" placeholder="blank = keep" />
                        </label>

                        <label class="field">
                          <span class="field-label">
                            LAN Web UI password
                            <span class="faint">({{ esp32Cfg.has_web_pass ? 'Protected: admin' : 'Locked — set min 8 chars' }})</span>
                          </span>
                          <input class="input" type="password" [(ngModel)]="esp32Cfg.web_pass" placeholder="user: admin, min 8 chars (blank = keep)" />
                        </label>
                        <label class="check" style="align-self:end;padding-bottom:6px">
                          <input type="checkbox" [(ngModel)]="esp32Cfg.clear_web_pass" [disabled]="!esp32Cfg.has_web_pass" />
                          <span>Clear LAN Web UI password</span>
                        </label>

                        <label class="check span-2">
                          <input type="checkbox" [(ngModel)]="esp32Cfg.rotate_ap_pass" />
                          <span>
                            Rotate Rescue SoftAP WPA2 passphrase
                            @if (esp32Cfg.ap_pass) {
                              <span class="faint mono">(current: {{ esp32Cfg.ap_pass }})</span>
                            }
                          </span>
                        </label>

                        <label class="check span-2">
                          <input type="checkbox" [(ngModel)]="esp32Cfg.tls_insecure" />
                          <span>Skip TLS verification <code>tls_insecure</code> <span class="faint">(disable only when a custom CA is set)</span></span>
                        </label>

                        <label class="field span-2">
                          <span class="field-label">Custom root CA (PEM, optional)</span>
                          <textarea
                            class="textarea mono xs"
                            rows="3"
                            [(ngModel)]="esp32Cfg.custom_ca"
                            placeholder="-----BEGIN CERTIFICATE----- ..."
                          ></textarea>
                        </label>
                      </div>

                      <div class="row end mt-12">
                        <button
                          type="button"
                          class="btn btn-primary"
                          [disabled]="esp32CtrlBusy() || !ctrlNode.online"
                          (click)="saveEsp32RemoteConfig()"
                        >
                          <app-icon name="save" [size]="14" />
                          Save to NVS &amp; apply
                        </button>
                      </div>
                    </div>
                  </div>
                </aside>
              }
            </div>
          }

          <!-- ============================== USERS ============================== -->
          @if (activeTab() === 'users' && user()!.role === 'admin') {
            <header class="page-head">
              <button type="button" class="btn btn-ghost btn-icon mobile-only" (click)="menuOpen.set(true)" aria-label="Open navigation">
                <app-icon name="menu" />
              </button>
              <span class="page-title">Users</span>
              <span class="page-sub mono">{{ managedUsers().length }}</span>
              <span class="page-sub hide-mobile">Accounts and per-SIM access</span>
            </header>
            <div class="page-body">
              <div class="stack gap-16 constrain">
                <div class="table-wrap">
                  <table class="table">
                    <thead>
                      <tr>
                        <th class="col-shrink">ID</th>
                        <th class="col-shrink">Username</th>
                        <th class="col-shrink">Role</th>
                        <th class="col-shrink">2FA</th>
                        <th>SIM access</th>
                        <th class="col-shrink"></th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (u of managedUsers(); track u.id) {
                        <tr>
                          <td class="mono subtle">{{ u.id }}</td>
                          <td class="mono nowrap">{{ u.username }}</td>
                          <td><span class="tag mono">{{ u.role }}</span></td>
                          <td>
                            <span class="tag mono" [class.tone-ok]="u.totp_enabled">
                              {{ u.totp_enabled ? '2FA ON' : 'Off' }}
                            </span>
                          </td>
                          <td>
                            @if (u.role === 'admin') {
                              <span class="sm subtle">All SIMs</span>
                            } @else {
                              <div class="row wrap gap-12">
                                @for (s of sims(); track s.phone_id) {
                                  <label class="check sm" [title]="s.label">
                                    <input
                                      type="checkbox"
                                      [checked]="u.allowed_sims.includes(s.phone_id)"
                                      (change)="toggleManagedUserSim(u, s.phone_id)"
                                    />
                                    <span class="mono">{{ s.phone_id }}</span>
                                  </label>
                                }
                              </div>
                            }
                          </td>
                          <td class="right nowrap">
                            @if (u.totp_enabled && u.id !== user()!.id) {
                              <button type="button" class="btn btn-sm mr-6" (click)="adminResetUserMfa(u)" title="Reset 2FA if user lost authenticator">
                                <app-icon name="key" [size]="14" />
                                Reset 2FA
                              </button>
                            }
                            @if (u.id !== user()!.id) {
                              <button type="button" class="btn btn-sm btn-danger" (click)="removeUser(u)">
                                <app-icon name="trash" [size]="14" />
                                Delete
                              </button>
                            }
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="6" class="empty">No users.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>

                <div class="panel-grid">
                  <section class="panel">
                    <div class="panel-head"><span class="panel-title">Create user</span></div>
                    <div class="panel-body stack gap-12">
                      <div class="form-grid cols-2">
                        <div class="field">
                          <label for="new-user-name">Username</label>
                          <input id="new-user-name" class="input mono" [(ngModel)]="newUserUsername" placeholder="e.g. alice" />
                        </div>
                        <div class="field">
                          <label for="new-user-pass">Password</label>
                          <input id="new-user-pass" class="input" type="password" [(ngModel)]="newUserPassword" placeholder="min 10 chars" />
                        </div>
                        <div class="field span-2">
                          <label for="new-user-role">Role</label>
                          <select id="new-user-role" class="select" [(ngModel)]="newUserRole">
                            <option value="user">user · selected SIMs only</option>
                            <option value="admin">admin · all SIMs and user management</option>
                          </select>
                        </div>
                      </div>
                      @if (newUserRole === 'user') {
                        <div class="field">
                          <span class="field-label">Allowed SIMs</span>
                          <div class="row wrap gap-12">
                            @for (s of sims(); track s.phone_id) {
                              <label class="check sm">
                                <input type="checkbox" [checked]="newUserSims().includes(s.phone_id)" (change)="toggleNewUserSim(s.phone_id)" />
                                <span class="mono">{{ s.phone_id }}</span>
                                <span class="subtle">{{ s.label }}</span>
                              </label>
                            }
                          </div>
                        </div>
                      }
                    </div>
                    <div class="panel-foot">
                      <button type="button" class="btn btn-sm btn-primary" (click)="createNewUser()">
                        <app-icon name="plus" [size]="14" />
                        Create user
                      </button>
                    </div>
                  </section>

                  <section class="panel">
                    <div class="panel-head">
                      <span class="panel-title">Change password</span>
                      <span class="mono xs subtle">{{ user()!.username }}</span>
                    </div>
                    <div class="panel-body">
                      <div class="form-grid cols-2">
                        <div class="field">
                          <label for="cur-pass">Current password</label>
                          <input id="cur-pass" class="input" type="password" [(ngModel)]="curPass" autocomplete="current-password" />
                        </div>
                        <div class="field">
                          <label for="new-pass">New password</label>
                          <input id="new-pass" class="input" type="password" [(ngModel)]="newPass" autocomplete="new-password" />
                        </div>
                      </div>
                    </div>
                    <div class="panel-foot">
                      <button type="button" class="btn btn-sm btn-primary" (click)="updateOwnPassword()">
                        <app-icon name="key" [size]="14" />
                        Update password
                      </button>
                    </div>
                  </section>

                  <!-- Two-Factor Authentication (TOTP) -->
                  <section class="panel">
                    <div class="panel-head">
                      <span class="panel-title">Two-Factor Authentication (2FA)</span>
                      <span class="tag mono" [class.tone-ok]="mfaEnabled()">
                        {{ mfaEnabled() ? ('ENABLED · ' + mfaBackupRemaining() + ' backup codes') : 'DISABLED' }}
                      </span>
                    </div>
                    <div class="panel-body stack gap-12">
                      @if (!mfaEnabled() && !mfaSetupData()) {
                        <p class="sm muted">
                          Protect your account with an authenticator app (Google Authenticator, Bitwarden, 1Password, Authy).
                        </p>
                        <div>
                          <button type="button" class="btn btn-sm btn-primary" [disabled]="mfaBusy()" (click)="startMfaSetup()">
                            <app-icon name="key" [size]="14" />
                            Set up 2FA
                          </button>
                        </div>
                      }
                      @if (mfaSetupData(); as setup) {
                        <div class="banner">
                          <app-icon name="info" />
                          <span>Add this key in your authenticator app (Time-based / SHA1 / 6 digits / 30s), then enter the generated 6-digit code below.</span>
                        </div>
                        <div class="field">
                          <label>Manual setup secret</label>
                          <div class="row gap-6">
                            <input class="input mono" [value]="setup.secret" readonly />
                            <button type="button" class="btn btn-sm" (click)="copyText(setup.secret, '2FA secret')">Copy</button>
                          </div>
                        </div>
                        <div class="field">
                          <label>otpauth URI</label>
                          <div class="row gap-6">
                            <input class="input mono xs" [value]="setup.otpauth_uri" readonly />
                            <button type="button" class="btn btn-sm" (click)="copyText(setup.otpauth_uri, 'otpauth URI')">Copy</button>
                          </div>
                        </div>
                        <div class="field">
                          <label for="mfa-verify-code">Confirm 6-digit code</label>
                          <div class="row gap-6">
                            <input
                              id="mfa-verify-code"
                              class="input mono"
                              [(ngModel)]="mfaVerifyCode"
                              placeholder="123456"
                              maxlength="12"
                            />
                            <button type="button" class="btn btn-sm btn-primary" [disabled]="mfaBusy() || !mfaVerifyCode.trim()" (click)="confirmEnableMfa()">
                              Verify &amp; enable
                            </button>
                            <button type="button" class="btn btn-sm" (click)="mfaSetupData.set(null)">Cancel</button>
                          </div>
                        </div>
                      }
                      @if (mfaNewBackupCodes().length > 0) {
                        <div class="banner">
                          <app-icon name="alert" />
                          <span>Save these single-use recovery backup codes in your password manager now — they will not be shown again.</span>
                        </div>
                        <pre class="code">{{ mfaNewBackupCodes().join('\n') }}</pre>
                        <div>
                          <button type="button" class="btn btn-sm" (click)="copyText(mfaNewBackupCodes().join('\n'), 'Backup codes')">
                            Copy backup codes
                          </button>
                        </div>
                      }
                      @if (mfaEnabled()) {
                        <div class="form-grid cols-2">
                          <div class="field">
                            <label for="mfa-dis-pass">Current password</label>
                            <input id="mfa-dis-pass" class="input" type="password" [(ngModel)]="mfaDisablePassword" />
                          </div>
                          <div class="field">
                            <label for="mfa-dis-code">2FA or backup code</label>
                            <input id="mfa-dis-code" class="input mono" [(ngModel)]="mfaDisableCode" placeholder="123456" />
                          </div>
                        </div>
                        <div>
                          <button
                            type="button"
                            class="btn btn-sm btn-danger"
                            [disabled]="mfaBusy() || !mfaDisablePassword || !mfaDisableCode.trim()"
                            (click)="confirmDisableMfa()"
                          >
                            Disable 2FA
                          </button>
                        </div>
                      }
                    </div>
                  </section>
                </div>

                <!-- Security Audit Log (Admin) -->
                <section class="panel">
                  <div class="panel-head">
                    <span class="panel-title">Security audit log</span>
                    <span class="xs subtle mono">{{ securityAuditItems().length }} recent</span>
                    <span class="spacer"></span>
                    <button type="button" class="btn btn-sm" (click)="loadSecurityAudit()">
                      <app-icon name="refresh" [size]="14" />
                      Refresh
                    </button>
                  </div>
                  <div class="table-wrap">
                    <table class="table">
                      <thead>
                        <tr>
                          <th class="col-shrink">Time</th>
                          <th class="col-shrink">Severity</th>
                          <th class="col-shrink">Event</th>
                          <th class="col-shrink">Actor</th>
                          <th class="col-shrink hide-sm">IP</th>
                          <th>Detail</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (ev of securityAuditItems(); track ev.id) {
                          <tr>
                            <td class="mono xs nowrap subtle">{{ formatTime(ev.created_at) }}</td>
                            <td>
                              <span
                                class="tag mono xs"
                                [class.tone-warn]="ev.severity === 'warn'"
                                [class.tone-err]="ev.severity === 'critical'"
                              >
                                {{ ev.severity | uppercase }}
                              </span>
                            </td>
                            <td class="mono xs nowrap">{{ ev.event_type }}</td>
                            <td class="mono xs nowrap">{{ ev.actor_username || '—' }}</td>
                            <td class="mono xs nowrap subtle hide-sm">{{ ev.client_ip || '—' }}</td>
                            <td class="xs">{{ ev.detail }}</td>
                          </tr>
                        } @empty {
                          <tr>
                            <td colspan="6" class="empty">No security audit events recorded yet.</td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            </div>
          }
        </main>
      </div>

      <!-- ============================== TEMPLATES MODAL ============================== -->
      @if (showPremadeModal()) {
        <div class="modal-backdrop" (click)="closePremadeModal()">
          <div class="modal" role="dialog" aria-modal="true" aria-label="SMS templates" (click)="$event.stopPropagation()">
            <div class="modal-head">
              <app-icon name="zap" />
              <span class="panel-title">Templates</span>
              <span class="xs subtle hide-mobile">Reusable SMS shortcuts — carrier auto-matches your active SIM network</span>
              <span class="spacer"></span>
              <button type="button" class="btn btn-ghost btn-icon btn-sm" (click)="closePremadeModal()" title="Close (Esc)" aria-label="Close">
                <app-icon name="x" />
              </button>
            </div>

            <div class="modal-body">
              <div class="drawer-section">
                <div class="section-label">
                  <span>
                    {{ editingTemplateId() ? 'Edit template' : 'New template' }}
                    @if (editingTemplateId()) {
                      <span class="mono">#{{ editingTemplateId() }}</span>
                    }
                  </span>
                  @if (editingTemplateId()) {
                    <button type="button" class="btn btn-sm btn-ghost" (click)="resetTemplateForm()">Cancel edit</button>
                  }
                </div>
                <div class="form-grid">
                  <div class="field">
                    <label for="tpl-label">Label</label>
                    <input id="tpl-label" class="input" [(ngModel)]="tplLabel" placeholder="e.g. Vodafone balance" />
                  </div>
                  <div class="field">
                    <label for="tpl-carrier">Carrier (optional)</label>
                    <input
                      id="tpl-carrier"
                      class="input"
                      list="tpl-carrier-list"
                      maxlength="40"
                      [(ngModel)]="tplCarrier"
                      placeholder="Any SIM / carrier (or type name)"
                    />
                    <datalist id="tpl-carrier-list">
                      @for (c of templateCarrierSuggestions(); track c) {
                        <option [value]="c"></option>
                      }
                    </datalist>
                  </div>
                  <div class="field">
                    <label for="tpl-dest">Short code / recipient</label>
                    <input id="tpl-dest" class="input mono" [(ngModel)]="tplDestination" placeholder="e.g. 1252, 1314, or blank" />
                  </div>
                  <div class="field">
                    <label for="tpl-sort">Sort order</label>
                    <input id="tpl-sort" type="number" class="input mono" [(ngModel)]="tplSortOrder" placeholder="100" />
                  </div>
                  <div class="field span-2">
                    <label for="tpl-body">Body</label>
                    <input
                      id="tpl-body"
                      class="input mono"
                      [(ngModel)]="tplBody"
                      placeholder="BAL, INFO, or custom text"
                      (keyup.enter)="saveSmsTemplate()"
                    />
                  </div>
                  <button
                    type="button"
                    class="btn btn-primary"
                    [disabled]="!tplLabel.trim() || !tplBody.trim() || busy()"
                    (click)="saveSmsTemplate()"
                  >
                    {{ editingTemplateId() ? 'Save changes' : 'Add template' }}
                  </button>
                </div>
              </div>

              <table class="table">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th class="col-shrink">Carrier</th>
                    <th class="col-shrink">To</th>
                    <th>Body</th>
                    <th class="col-shrink right">SIM <span class="mono">{{ selectedSimId() }}</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (tpl of sortedSmsTemplates(); track tpl.id) {
                    <tr>
                      <td>
                        <div class="row gap-6">
                          <span class="medium">{{ tpl.label }}</span>
                          @if (isTemplateCarrierMatch(tpl)) {
                            <span class="tag tone-ok">active carrier</span>
                          }
                        </div>
                      </td>
                      <td>
                        @if (tpl.carrier) {
                          <span class="tag mono">{{ tpl.carrier }}</span>
                        } @else {
                          <span class="sm subtle">any</span>
                        }
                      </td>
                      <td>
                        @if (tpl.destination) {
                          <span class="mono">{{ tpl.destination }}</span>
                        } @else {
                          <span class="sm subtle">thread</span>
                        }
                      </td>
                      <td class="mono sm">{{ tpl.body }}</td>
                      <td>
                        <div class="row-actions">
                          <button
                            type="button"
                            class="btn btn-sm btn-primary"
                            [disabled]="!currentSim()?.active || !currentSim()?.online || (!tpl.destination && !selectedPeer() && !newRecipient.trim())"
                            (click)="sendPremadeTemplateNow(tpl, true)"
                            title="Send '{{ tpl.body }}' to {{ tpl.destination || selectedPeer() || newRecipient || 'recipient' }} now"
                          >
                            <app-icon name="send" [size]="14" />
                            Send
                          </button>
                          <button type="button" class="btn btn-sm" (click)="fillPremadeTemplate(tpl, true)" title="Fill into composer">Fill</button>
                          <button
                            type="button"
                            class="btn btn-ghost btn-icon btn-sm"
                            (click)="startEditTemplate(tpl)"
                            title="Edit template"
                            aria-label="Edit template"
                          >
                            <app-icon name="pencil" [size]="14" />
                          </button>
                          <button
                            type="button"
                            class="btn btn-ghost btn-icon btn-sm btn-danger"
                            (click)="removeSmsTemplate(tpl)"
                            title="Delete template"
                            aria-label="Delete template"
                          >
                            <app-icon name="trash" [size]="14" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" class="empty">No templates yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }
    }
  `,
})
export class App implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private es: EventSource | null = null;

  readonly theme = signal<'dark' | 'light'>('dark');
  readonly user = signal<UserInfo | null>(null);
  readonly sims = signal<SimInfo[]>([]);
  readonly selectedSimId = signal<string>('');
  readonly activeTab = signal<'messages' | 'compliance' | 'profiles' | 'notifications' | 'settings' | 'system' | 'users'>('messages');
  readonly systemTab = signal<'agents' | 'esp32' | 'logs'>('agents');
  readonly showProvisionEsp32 = signal<boolean>(false);
  readonly showCreateAgentToken = signal<boolean>(false);

  readonly threads = signal<ThreadSummary[]>([]);
  readonly selectedPeer = signal<string>('');
  readonly timeline = signal<TimelineMessage[]>([]);
  readonly composingNew = signal<boolean>(false);

  // Premade / Carrier Quick SMS state
  readonly smsTemplates = signal<SmsTemplate[]>([]);
  readonly showPremadeModal = signal<boolean>(false);
  readonly editingTemplateId = signal<number | null>(null);
  tplLabel = '';
  tplCarrier = '';
  tplDestination = '';
  tplBody = '';
  tplSortOrder = 100;

  readonly complianceLogs = signal<ComplianceLogItem[]>([]);
  readonly managedUsers = signal<ManagedUser[]>([]);

  // Log table: client-side status filter + right-hand inspection drawer
  readonly complianceStatusFilter = signal<ComplianceStatusFilter>('all');
  readonly complianceStatusFilters: { key: ComplianceStatusFilter; label: string; tone: StatusTone }[] = [
    { key: 'all', label: 'All', tone: 'tone-off' },
    { key: 'delivered', label: 'Delivered', tone: 'tone-ok' },
    { key: 'sent', label: 'Sent', tone: 'tone-info' },
    { key: 'queued', label: 'Queued', tone: 'tone-warn' },
    { key: 'failed', label: 'Failed', tone: 'tone-err' },
  ];
  readonly complianceStatusCounts = computed<Record<ComplianceStatusFilter, number>>(() => {
    const counts: Record<ComplianceStatusFilter, number> = { all: 0, delivered: 0, sent: 0, queued: 0, failed: 0 };
    for (const row of this.complianceLogs()) {
      counts.all++;
      const bucket = this.statusBucket(row.current_status);
      if (bucket) counts[bucket]++;
    }
    return counts;
  });
  readonly filteredComplianceLogs = computed(() => {
    const f = this.complianceStatusFilter();
    const rows = this.complianceLogs();
    return f === 'all' ? rows : rows.filter((r) => this.statusBucket(r.current_status) === f);
  });
  readonly inspectedLogId = signal<number | null>(null);
  readonly inspectedLog = computed(() => {
    const id = this.inspectedLogId();
    if (id === null) return null;
    return this.complianceLogs().find((r) => r.id === id) ?? null;
  });

  // Messages inspector drawer (message / device / serial)
  readonly inspectorTab = signal<'message' | 'device' | 'serial'>('device');
  readonly inspectedMsgKey = signal<string | null>(null);
  readonly inspectedMsg = computed(() => {
    const key = this.inspectedMsgKey();
    if (!key) return null;
    return this.timeline().find((m) => `${m.direction}-${m.id}` === key) ?? null;
  });

  // System, Go Agents & ESP32 state
  readonly systemBusy = signal<boolean>(false);
  readonly agents = signal<AgentHostInfo[]>([]);
  readonly agentModems = signal<AgentModemInfo[]>([]);
  readonly agentTokens = signal<AgentEnrollmentTokenInfo[]>([]);
  readonly generatedAgentCmd = signal<string>('');
  readonly discoveringAgentModem = signal<AgentModemInfo | null>(null);
  readonly agentDiscoverResult = signal<Esp32DiscoverNumberResponse | null>(null);
  newAgentTokenLabel = '';
  newAgentTokenMaxUses = 5;
  newAgentTokenTtlHours = 24;
  readonly systemLogsContent = signal<string>('');
  readonly esp32Nodes = signal<Esp32NodeInfo[]>([]);
  readonly esp32GeneratedConfigH = signal<string>('');
  readonly activeEsp32NodeId = signal<string | null>(null);
  readonly activeEsp32Node = computed(
    () => this.esp32Nodes().find((n) => n.node_id === this.activeEsp32NodeId()) ?? null
  );
  readonly esp32CtrlBusy = signal<boolean>(false);
  readonly esp32CtrlOutput = signal<string>('');
  readonly esp32ScannedNetworks = signal<{ ssid: string; rssi: number }[]>([]);
  esp32AtInput = 'ATI';
  esp32UssdInput = '';
  esp32NetTarget = typeof window !== 'undefined' ? window.location.hostname : '1.1.1.1';
  esp32OtaUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://sms.example.com'}/firmware/lilygo_tcall_relay.bin`;
  esp32OtaFile: File | null = null;
  esp32Cfg: {
    wifi_ssid: string;
    wifi_pass: string;
    static_ip: string;
    gateway: string;
    subnet: string;
    dns1: string;
    dns2: string;
    ntp_server_1: string;
    ntp_server_2: string;
    ntp_tz: string;
    ws_url: string;
    http_base: string;
    node_id: string;
    api_key: string;
    web_pass: string;
    clear_web_pass: boolean;
    has_web_pass: boolean;
    rotate_ap_pass: boolean;
    ap_pass: string;
    tls_insecure: boolean;
    custom_ca: string;
    sim_pin: string;
    clear_sim_pin: boolean;
    has_sim_pin: boolean;
    board_rev: number;
  } = {
    wifi_ssid: '',
    wifi_pass: '',
    static_ip: '',
    gateway: '',
    subnet: '',
    dns1: '',
    dns2: '',
    ntp_server_1: 'pool.ntp.org',
    ntp_server_2: 'time.google.com',
    ntp_tz: 'UTC0',
    ws_url: `${typeof window !== 'undefined' ? window.location.origin.replace(/^http/, 'ws') : 'wss://sms.example.com'}/api/esp32/ws`,
    http_base: typeof window !== 'undefined' ? window.location.origin : 'https://sms.example.com',
    node_id: '',
    api_key: '',
    web_pass: '',
    clear_web_pass: false,
    has_web_pass: false,
    rotate_ap_pass: false,
    ap_pass: '',
    tls_insecure: false,
    custom_ca: '',
    sim_pin: '',
    clear_sim_pin: false,
    has_sim_pin: false,
    board_rev: 13,
  };

  logSource = 'all';
  logLines = 150;

  newEsp32NodeId = '';
  newEsp32Label = '';
  newEsp32BoardRev = 'auto';
  newEsp32AttachPhoneId = '';

  readonly renamingEsp32NodeId = signal<string | null>(null);
  readonly renamingEsp32Node = computed<Esp32NodeInfo | null>(() => {
    const id = this.renamingEsp32NodeId();
    if (!id) return null;
    return this.esp32Nodes().find((n) => n.node_id === id) || null;
  });
  renameEsp32Label = '';
  renameEsp32NewNodeId = '';
  renameEsp32PhoneId = '';
  renameEsp32PushDevice = true;

  readonly discoveringEsp32NodeId = signal<string | null>(null);
  readonly discoveringEsp32Node = computed<Esp32NodeInfo | null>(() => {
    const id = this.discoveringEsp32NodeId();
    if (!id) return null;
    return this.esp32Nodes().find((n) => n.node_id === id) || null;
  });
  readonly discoverBusy = signal<boolean>(false);
  readonly discoverResult = signal<Esp32DiscoverNumberResponse | null>(null);
  discoverPeerPhoneId = '';
  discoverUssdCode = '';
  discoverTargetNumber = '';
  discoverAllowUssd = true;
  discoverAllowCall = true;
  discoverAllowSms = true;
  discoverWriteToSim = false;

  // Phone Number Profile Drawer (Create / Edit / Rename / Attach Device)
  readonly profileDrawerMode = signal<'create' | 'edit' | null>(null);
  readonly profileDrawerOrigId = signal<string | null>(null);
  readonly profileDrawerOpen = computed(() => this.profileDrawerMode() !== null);
  readonly editingProfileSim = computed<SimInfo | null>(() => {
    const pid = this.profileDrawerOrigId();
    if (!pid) return null;
    return this.sims().find((s) => s.phone_id === pid) ?? null;
  });
  readonly agentProfileSims = computed(() => this.sims().filter((s) => this.profileDeviceType(s) === 'agent'));

  profileFormPhoneId = '';
  profileFormLabel = '';
  profileFormColor = '#3b82f6';
  profileFormImsi = '';
  profileFormForwardEnabled = true;
  profileFormForwardEmails = '';
  profileFormForwardSender = '';
  profileFormDeviceType: 'none' | 'agent' | 'esp32' = 'none';
  profileFormAgentId = '';
  profileFormModemKey = '';
  profileFormEsp32Mode: 'existing' | 'new' = 'existing';
  profileFormEsp32NodeId = '';
  profileFormEsp32BoardRev = 'auto';
  profileFormRemovePlaceholder = true;
  profileFormKeepEsp32Node = true;
  private profileFormInitDevType: 'none' | 'agent' | 'esp32' = 'none';
  private profileFormInitEsp32NodeId = '';
  private profileFormInitAgentId = '';
  private profileFormInitModemKey = '';

  readonly busy = signal<boolean>(false);
  readonly sending = signal<boolean>(false);
  readonly loginError = signal<string>('');
  readonly toastMessage = signal<string>('');

  // SIM800 Hardware-Empathy UX State
  readonly hwDrawerOpen = signal<boolean>(false);
  readonly hwConsoleLines = signal<string[]>([]);
  readonly hwActionBusy = signal<boolean>(false);
  readonly hwCommandOutput = signal<string>('');
  ussdCodeInput = '';
  rawAtInput = '';
  readonly openBubbleMetaIds = signal<string[]>([]);
  readonly threadSelectMode = signal<boolean>(false);
  readonly selectedThreadPeers = signal<string[]>([]);
  readonly msgSelectMode = signal<boolean>(false);
  readonly selectedMsgKeys = signal<string[]>([]);

  // Google Messages UI, Menu & PWA State
  readonly menuOpen = signal<boolean>(false);
  readonly showTechnicalInfo = signal<boolean>(false);
  readonly showComposePremade = signal<boolean>(false);
  readonly pushSupported = signal<boolean>(false);
  readonly pushSubscribed = signal<boolean>(false);
  readonly pushBusy = signal<boolean>(false);
  readonly canInstallPwa = signal<boolean>(false);
  readonly contactPickerSupported = signal<boolean>(false);
  readonly contactNames = signal<Record<string, string>>({});
  private deferredInstallPrompt: any = null;

  private simTelemetryTimer: ReturnType<typeof setInterval> | null = null;
  private optimisticIdSeq = -1;

  loginUsername = '';
  loginPassword = '';
  loginTotpCode = '';
  readonly loginMfaRequired = signal<boolean>(false);
  readonly mfaEnabled = signal<boolean>(false);
  readonly mfaBackupRemaining = signal<number>(0);
  readonly mfaBusy = signal<boolean>(false);
  readonly mfaSetupData = signal<{ secret: string; otpauth_uri: string; issuer: string; account: string } | null>(null);
  readonly mfaNewBackupCodes = signal<string[]>([]);
  mfaVerifyCode = '';
  mfaDisablePassword = '';
  mfaDisableCode = '';
  readonly securityAuditItems = signal<SecurityAuditItem[]>([]);
  threadSearch = '';
  newRecipient = '';
  readonly composeText = signal<string>('');
  readonly gsm7TranslitMode = signal<boolean>(true);

  complianceSimFilter = '';
  complianceQuery = '';

  private threadSearchTimer: ReturnType<typeof setTimeout> | null = null;
  private complianceSearchTimer: ReturnType<typeof setTimeout> | null = null;
  private threadReqSeq = 0;
  private complianceReqSeq = 0;

  newUserUsername = '';
  newUserPassword = '';
  newUserRole: 'admin' | 'user' = 'user';
  readonly newUserSims = signal<string[]>([]);

  curPass = '';
  newPass = '';

  readonly presetColors = [
    { name: 'Blue', hex: '#3b82f6' },
    { name: 'Emerald', hex: '#10b981' },
    { name: 'Amber', hex: '#f59e0b' },
    { name: 'Violet', hex: '#8b5cf6' },
    { name: 'Pink', hex: '#ec4899' },
    { name: 'Red', hex: '#ef4444' },
    { name: 'Cyan', hex: '#06b6d4' },
    { name: 'Orange', hex: '#f97316' },
    { name: 'Lime', hex: '#84cc16' },
    { name: 'Indigo', hex: '#6366f1' },
    { name: 'Teal', hex: '#14b8a6' },
    { name: 'Slate', hex: '#64748b' },
  ];

  toValidHex(color: string | undefined | null): string {
    if (!color) return '#3b82f6';
    const trimmed = color.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }
    return '#3b82f6';
  }

  readonly currentSim = computed(() => this.sims().find((s) => s.phone_id === this.selectedSimId()) ?? null);
  readonly totalUnread = computed(() => this.sims().reduce((n, s) => n + (s.unread_count || 0), 0));
  readonly onlineSimCount = computed(() => this.sims().filter((s) => s.active && s.online).length);
  readonly smsStats = computed(() => calcSmsParts(this.composeText(), this.gsm7TranslitMode()));
  readonly isAlphanumericPeer = computed(() => {
    const p = this.selectedPeer().trim();
    if (!p) return false;
    const cleaned = p.replace(/[\s\-\.\(\)]+/g, '');
    return !/^(\+\d{7,15}|\d{2,15})$/.test(cleaned);
  });

  isTemplateCarrierMatch(tpl: SmsTemplate): boolean {
    const sim = this.currentSim();
    if (!sim || !tpl.carrier) return false;
    const carrierLower = tpl.carrier.toLowerCase();
    const netLower = (sim.net_name || '').toLowerCase();
    const labelLower = (sim.label || '').toLowerCase();
    return netLower.includes(carrierLower) || labelLower.includes(carrierLower);
  }

  readonly sortedSmsTemplates = computed(() => {
    const list = [...this.smsTemplates()];
    return list.sort((a, b) => {
      const aMatch = this.isTemplateCarrierMatch(a) ? 0 : 1;
      const bMatch = this.isTemplateCarrierMatch(b) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return a.id - b.id;
    });
  });

  readonly templateCarrierSuggestions = computed(() => {
    const seen = new Map<string, string>();
    const add = (raw: string | null | undefined) => {
      const v = (raw || '').trim();
      if (!v) return;
      const key = v.toLowerCase();
      if (!seen.has(key)) seen.set(key, v);
    };
    for (const s of this.sims()) add(s.net_name);
    for (const t of this.smsTemplates()) add(t.carrier);
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  });

  displayPeerName(peer: string): string {
    if (!peer) return '';
    const map = this.contactNames();
    if (map[peer]) return map[peer];
    const digits = peer.replace(/\D+/g, '');
    if (digits.length >= 10) {
      const last10 = digits.slice(-10);
      for (const [k, v] of Object.entries(map)) {
        if (k.replace(/\D+/g, '').slice(-10) === last10) {
          return v;
        }
      }
    }
    return peer;
  }

  /** True when the value looks like a dialable number or short code (rendered monospace). */
  isPhoneLike(value: string | null | undefined): boolean {
    const cleaned = (value || '').trim().replace(/[\s\-\.\(\)]+/g, '');
    return /^(\+\d{7,15}|\d{2,15})$/.test(cleaned);
  }

  /** Maps a Gammu / outbox status code to its log-filter bucket (null when unknown). */
  statusBucket(status: string | null | undefined): Exclude<ComplianceStatusFilter, 'all'> | null {
    if (!status) return null;
    if (status === 'DeliveryOK') return 'delivered';
    if (SENT_STATUSES.has(status)) return 'sent';
    if (status === 'Queued') return 'queued';
    if (FAILED_STATUSES.has(status)) return 'failed';
    return null;
  }

  statusTone(status: string | null | undefined): StatusTone {
    switch (this.statusBucket(status)) {
      case 'delivered':
        return 'tone-ok';
      case 'sent':
        return 'tone-info';
      case 'queued':
        return 'tone-warn';
      case 'failed':
        return 'tone-err';
      default:
        return 'tone-off';
    }
  }

  isFailedStatus(status: string | null | undefined): boolean {
    return !!status && FAILED_STATUSES.has(status);
  }

  profileDeviceType(
    s: Pick<SimInfo, 'device_type' | 'is_esp32' | 'is_agent' | 'device_path'> | null | undefined
  ): 'esp32' | 'agent' | 'none' {
    if (!s) return 'none';
    if (s.device_type === 'esp32' || s.device_type === 'agent' || s.device_type === 'none') {
      return s.device_type;
    }
    const path = (s.device_path || '').trim();
    if (s.is_esp32 || path.startsWith('esp32://')) return 'esp32';
    if (s.is_agent || path.startsWith('agent://')) return 'agent';
    return path ? 'agent' : 'none';
  }

  simTone(s: SimInfo): StatusTone {
    if (!s.active || this.profileDeviceType(s) === 'none') return 'tone-off';
    return s.online ? 'tone-ok' : 'tone-err';
  }

  simStateCode(s: SimInfo): string {
    if (this.profileDeviceType(s) === 'none') return 'NO DEVICE';
    if (!s.active) return 'OFF';
    return s.online ? 'ONLINE' : 'OFFLINE';
  }

  isSimEsp32(s: Pick<SimInfo, 'device_type' | 'is_esp32' | 'device_path'> | null | undefined): boolean {
    return this.profileDeviceType(s) === 'esp32';
  }

  selectedProfileFormEsp32Node(): Esp32NodeInfo | null {
    const id = this.profileFormEsp32NodeId.trim();
    if (!id) return null;
    return this.esp32Nodes().find((n) => n.node_id === id) ?? null;
  }

  serviceTone(s: SimInfo): StatusTone {
    switch (s.service_active) {
      case 'active':
        return 'tone-ok';
      case 'activating':
        return 'tone-warn';
      case 'failed':
        return 'tone-err';
      default:
        return 'tone-off';
    }
  }

  signalSummary(s: SimInfo): string {
    if (!s.online) return 'offline';
    const dbm = s.signal_dbm !== null && s.signal_dbm !== undefined ? `${s.signal_dbm} dBm` : '— dBm';
    const csq = s.csq_rssi !== null && s.csq_rssi !== undefined ? `CSQ ${s.csq_rssi}/31` : 'CSQ —';
    return `${dbm} · ${csq} · ${s.signal ?? 0}%`;
  }

  powerLabel(s: Pick<SimInfo, 'power_source' | 'charging' | 'usb_power'>): string {
    if (s.power_source) return s.power_source;
    if (s.charging) return 'USB (charging)';
    return s.usb_power === false ? 'Battery' : 'USB';
  }

  deliveredAt(row: Pick<ComplianceLogItem, 'carrier_delivery_at' | 'delivered_at'>): string | null {
    return row.carrier_delivery_at || row.delivered_at || null;
  }

  /** Human duration between two ISO timestamps, e.g. "4.5s" or "2m 03s"; null when not computable. */
  elapsed(fromIso: string | null | undefined, toIso: string | null | undefined): string | null {
    if (!fromIso || !toIso) return null;
    const t0 = new Date(fromIso).getTime();
    const t1 = new Date(toIso).getTime();
    if (isNaN(t0) || isNaN(t1) || t1 < t0) return null;
    const sec = (t1 - t0) / 1000;
    if (sec < 60) return `${sec.toFixed(1)}s`;
    const m = Math.floor(sec / 60);
    const s = Math.round(sec - m * 60);
    if (m < 60) return `${m}m ${String(s).padStart(2, '0')}s`;
    const h = Math.floor(m / 60);
    return `${h}h ${String(m - h * 60).padStart(2, '0')}m`;
  }

  inspectMessage(m: TimelineMessage): void {
    this.inspectedMsgKey.set(`${m.direction}-${m.id}`);
    this.inspectorTab.set('message');
    if (!this.hwDrawerOpen()) {
      this.hwDrawerOpen.set(true);
      void this.loadHwConsoleLogs();
    }
  }

  isInspected(m: TimelineMessage): boolean {
    return this.hwDrawerOpen() && this.inspectedMsgKey() === `${m.direction}-${m.id}`;
  }

  closeInspector(): void {
    this.hwDrawerOpen.set(false);
    this.inspectedMsgKey.set(null);
  }

  inspectLog(row: ComplianceLogItem): void {
    this.inspectedLogId.set(this.inspectedLogId() === row.id ? null : row.id);
  }

  closeLogInspector(): void {
    this.inspectedLogId.set(null);
  }

  canStepLog(delta: number): boolean {
    const rows = this.filteredComplianceLogs();
    if (rows.length === 0) return false;
    const idx = rows.findIndex((r) => r.id === this.inspectedLogId());
    if (idx === -1) return true;
    const next = idx + delta;
    return next >= 0 && next < rows.length;
  }

  /** Moves the log inspector selection by `delta` rows. Returns true when the selection changed. */
  stepInspectedLog(delta: number): boolean {
    const rows = this.filteredComplianceLogs();
    if (rows.length === 0) return false;
    const idx = rows.findIndex((r) => r.id === this.inspectedLogId());
    const next = idx === -1 ? (delta > 0 ? 0 : rows.length - 1) : idx + delta;
    if (next < 0 || next >= rows.length || next === idx) return false;
    this.inspectedLogId.set(rows[next].id);
    if (typeof document !== 'undefined') {
      setTimeout(() => document.querySelector('.table tr.is-selected')?.scrollIntoView?.({ block: 'nearest' }), 0);
    }
    return true;
  }

  async copyText(text: string, label = 'value'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(`Copied ${label}`);
    } catch {
      this.showToast(`Could not copy ${label}`);
    }
  }

  async selectSimFromNav(phoneId: string): Promise<void> {
    this.menuOpen.set(false);
    if (this.activeTab() === 'compliance') {
      this.selectedSimId.set(phoneId);
      this.complianceSimFilter = phoneId;
      await this.loadCompliance();
      return;
    }
    if (this.activeTab() !== 'messages') {
      this.activeTab.set('messages');
    }
    await this.selectSim(phoneId);
  }

  /** Global shortcuts: Esc closes the top-most overlay; Up/Down (or j/k) step through the log table. */
  onGlobalKeydown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      if (this.showPremadeModal()) {
        this.closePremadeModal();
      } else if (this.menuOpen()) {
        this.menuOpen.set(false);
      } else if (this.activeTab() === 'compliance' && this.inspectedLogId() !== null) {
        this.closeLogInspector();
      } else if (this.activeTab() === 'profiles' && this.profileDrawerOpen()) {
        this.closeProfileDrawer();
      } else if (this.activeTab() === 'system' && this.systemTab() === 'agents' && this.showCreateAgentToken()) {
        this.showCreateAgentToken.set(false);
      } else if (this.activeTab() === 'system' && this.systemTab() === 'esp32' && this.activeEsp32NodeId()) {
        this.closeEsp32ControlModal();
      } else if (this.activeTab() === 'system' && this.systemTab() === 'esp32' && this.showProvisionEsp32()) {
        this.showProvisionEsp32.set(false);
      } else if (this.activeTab() === 'messages' && this.hwDrawerOpen()) {
        this.closeInspector();
      } else {
        return;
      }
      ev.preventDefault();
      return;
    }
    const target = ev.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (this.activeTab() !== 'compliance' || this.showPremadeModal()) return;
    if (ev.key === 'ArrowDown' || ev.key === 'j' || ev.key === 'ArrowUp' || ev.key === 'k') {
      const delta = ev.key === 'ArrowDown' || ev.key === 'j' ? 1 : -1;
      if (this.stepInspectedLog(delta)) ev.preventDefault();
    }
  }

  async switchTabFromMenu(tab: 'messages' | 'compliance' | 'profiles' | 'notifications' | 'settings' | 'system' | 'users'): Promise<void> {
    this.menuOpen.set(false);
    await this.switchTab(tab);
  }

  openPremadeFromMenu(): void {
    this.menuOpen.set(false);
    this.openPremadeModal();
  }

  async openHwDrawerFromMenu(): Promise<void> {
    this.menuOpen.set(false);
    if (this.activeTab() !== 'messages') {
      await this.switchTab('messages');
    }
    this.hwDrawerOpen.set(true);
    this.inspectorTab.set('device');
    await this.loadHwConsoleLogs();
  }

  toggleShowTechnicalInfo(): void {
    const next = !this.showTechnicalInfo();
    this.showTechnicalInfo.set(next);
    try {
      localStorage.setItem('raspsms_show_tech', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  async pickContactForRecipient(): Promise<void> {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav?.contacts?.select) {
      this.showToast('Contact Picker is only supported in Chrome on Android');
      return;
    }
    try {
      const selected = await nav.contacts.select(['name', 'tel'], { multiple: false });
      if (selected && selected.length > 0) {
        const contact = selected[0];
        const rawTel = contact.tel?.[0] ? String(contact.tel[0]).trim() : '';
        const name = contact.name?.[0] ? String(contact.name[0]).trim() : '';
        if (rawTel) {
          const cleanedTel = rawTel.replace(/[\s\-\(\)\.]+/g, '');
          this.newRecipient = cleanedTel;
          if (name) {
            const nextMap = { ...this.contactNames(), [cleanedTel]: name };
            this.contactNames.set(nextMap);
            try {
              localStorage.setItem('raspsms_contacts', JSON.stringify(nextMap));
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // user cancelled contact picker
    }
  }

  async installPwa(): Promise<void> {
    if (!this.deferredInstallPrompt) return;
    try {
      await this.deferredInstallPrompt.prompt();
      await this.deferredInstallPrompt.userChoice;
    } catch {
      // ignore
    } finally {
      this.deferredInstallPrompt = null;
      this.canInstallPwa.set(false);
      this.menuOpen.set(false);
    }
  }

  urlBase64ToUint8Array(base64String: string): Uint8Array {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = typeof atob === 'function' ? atob(base64) : '';
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  async refreshPushStatus(): Promise<void> {
    if (!this.pushSupported()) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) await this.registerPush(existing);
      this.pushSubscribed.set(!!existing);
    } catch {
      this.pushSubscribed.set(false);
    }
  }

  private async unregisterPush(): Promise<void> {
    if (!this.pushSubscribed()) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) await this.api.unsubscribePush(existing.endpoint);
    } catch {
      // the logout must work without push too
    }
    this.pushSubscribed.set(false);
  }

  private async registerPush(sub: PushSubscription): Promise<void> {
    const keys = sub.toJSON().keys;
    await this.api.subscribePush({
      endpoint: sub.endpoint,
      p256dh: keys?.['p256dh'] || '',
      auth: keys?.['auth'] || '',
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    });
  }

  async togglePushSubscription(): Promise<void> {
    if (!this.pushSupported()) {
      this.showToast('Web Push requires HTTPS and a compatible browser');
      return;
    }
    this.pushBusy.set(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (this.pushSubscribed() && existing) {
        await this.api.unsubscribePush(existing.endpoint);
        await existing.unsubscribe();
        this.pushSubscribed.set(false);
        this.showToast('Push notifications disabled on this device');
        return;
      }

      if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          this.showToast('Notification permission was denied');
          return;
        }
      }

      const { public_key } = await this.api.getVapidPublicKey();
      const appServerKey = this.urlBase64ToUint8Array(public_key);
      const sub =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey as BufferSource,
        }));
      await this.registerPush(sub);
      this.pushSubscribed.set(true);
      this.showToast('Push notifications enabled!');
    } catch (e: any) {
      this.showToast(e?.error?.detail || e?.message || 'Failed to configure push notifications');
    } finally {
      this.pushBusy.set(false);
    }
  }

  async sendTestPushNotification(): Promise<void> {
    this.pushBusy.set(true);
    try {
      const res = await this.api.sendTestPush();
      this.showToast(
        res.ok
          ? `Sent test notification (${res.sent} delivered)`
          : res.detail || 'Could not deliver test push'
      );
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to send test notification');
    } finally {
      this.pushBusy.set(false);
    }
  }

  signalBars(signalPct: number | null | undefined): number {
    if (signalPct === null || signalPct === undefined || signalPct <= 0) return 0;
    if (signalPct < 20) return 1;
    if (signalPct < 40) return 2;
    if (signalPct < 60) return 3;
    if (signalPct < 80) return 4;
    return 5;
  }

  signalTooltip(s: SimInfo): string {
    if (!s.active) return `SIM ${s.phone_id}: Inactive`;
    if (!s.online) return `SIM ${s.phone_id}: Disconnected (${s.device_path || 'unattached'})`;
    const dbm = s.signal_dbm !== null && s.signal_dbm !== undefined ? `${s.signal_dbm} dBm` : '— dBm';
    const csq = s.csq_rssi !== null && s.csq_rssi !== undefined ? `CSQ ${s.csq_rssi}/31` : 'CSQ —';
    const net = s.network_state || 'Registered (Home)';
    return `SIM ${s.phone_id} (${s.net_name || 'Carrier'}): ${dbm} (${csq}, ${s.signal ?? 0}%) • ${net} • State: ${s.modem_state || 'Idle'}`;
  }

  simStoragePct(s: SimInfo): number {
    const used = s.sim_used ?? 0;
    const size = s.sim_size && s.sim_size > 0 ? s.sim_size : 30;
    return Math.min(100, Math.round((used / size) * 100));
  }

  toggleBubbleMeta(m: TimelineMessage): void {
    const key = `${m.direction}-${m.id}`;
    const cur = this.openBubbleMetaIds();
    if (cur.includes(key)) {
      this.openBubbleMetaIds.set(cur.filter((k) => k !== key));
    } else {
      this.openBubbleMetaIds.set([...cur, key]);
    }
  }

  isBubbleMetaOpen(m: TimelineMessage): boolean {
    return this.openBubbleMetaIds().includes(`${m.direction}-${m.id}`);
  }

  calcTxDuration(m: TimelineMessage): string | null {
    if (!m.queued_at || !m.sent_at) return null;
    const t0 = new Date(m.queued_at).getTime();
    const t1 = new Date(m.sent_at).getTime();
    if (isNaN(t0) || isNaN(t1) || t1 < t0) return null;
    return `${((t1 - t0) / 1000).toFixed(1)}s`;
  }

  calcDeliveryDuration(m: TimelineMessage): string | null {
    const endIso = m.carrier_delivery_at || m.delivered_at;
    const startIso = m.sent_at || m.queued_at;
    if (!startIso || !endIso) return null;
    const t0 = new Date(startIso).getTime();
    const t1 = new Date(endIso).getTime();
    if (isNaN(t0) || isNaN(t1) || t1 < t0) return null;
    return `${((t1 - t0) / 1000).toFixed(1)}s`;
  }

  convertComposeToGsm7(): void {
    this.gsm7TranslitMode.set(true);
    const trans = toGsm7Translit(this.composeText());
    let cleaned = '';
    for (const ch of trans) {
      if (GSM7_SET.has(ch)) {
        cleaned += ch;
      }
    }
    this.composeText.set(cleaned);
    this.showToast('Converted message to 7-bit GSM-7 charset (160 chars/SMS)');
  }

  async toggleHwDrawer(): Promise<void> {
    const next = !this.hwDrawerOpen();
    this.hwDrawerOpen.set(next);
    if (next) {
      await this.loadHwConsoleLogs();
    }
  }

  async loadHwConsoleLogs(): Promise<void> {
    const simId = this.selectedSimId();
    if (!simId) return;
    try {
      const res = await this.api.getSimConsoleLogs(simId, 120);
      this.hwConsoleLines.set(res.lines || []);
    } catch {
      // ignore
    }
  }

  atLogClass(line: string): string {
    if (line.includes('ERROR') || line.includes('failed') || line.includes('disconnected')) {
      return 'err';
    }
    if (line.includes('>>') || line.includes('AT+CMGS') || line.includes('Flush') || line.includes('Re-init')) {
      return 'tx';
    }
    if (line.includes('<<') || line.includes('Sent ') || line.includes('Delivered') || line.includes('Received') || line.includes('Connected')) {
      return 'rx';
    }
    return '';
  }

  async flushSim(phoneId: string): Promise<void> {
    if (!phoneId) return;
    this.hwActionBusy.set(true);
    try {
      const res = await this.api.flushSimBuffer(phoneId);
      await this.loadSims();
      if (this.hwDrawerOpen()) {
        await this.loadHwConsoleLogs();
      }
      this.showToast(
        res.ok
          ? `Flushed SIM ${phoneId} buffer (${res.deleted} residual slot(s) cleared)`
          : `SIM flush warning: ${res.error || 'Modem busy'}`
      );
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to flush SIM storage');
    } finally {
      this.hwActionBusy.set(false);
    }
  }

  async reinitModem(phoneId: string): Promise<void> {
    if (!phoneId) return;
    this.hwActionBusy.set(true);
    try {
      await this.api.reinitSimModem(phoneId);
      await this.loadSims();
      if (this.hwDrawerOpen()) {
        await this.loadHwConsoleLogs();
      }
      this.showToast(`Re-initializing SIM800 modem (ATZ) on ${phoneId}...`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to re-initialize modem');
    } finally {
      this.hwActionBusy.set(false);
    }
  }

  async hardResetModem(phoneId: string): Promise<void> {
    if (!phoneId) return;
    this.hwActionBusy.set(true);
    try {
      const res = await this.api.hardResetSimModem(phoneId);
      await this.loadSims();
      if (this.activeTab() === 'system') {
        await this.loadEsp32Nodes();
      }
      if (this.hwDrawerOpen()) {
        await this.loadHwConsoleLogs();
      }
      this.showToast(
        res.ok
          ? `Hard reset triggered on ${phoneId} (${res.detail || 'GPIO PWKEY/RST'})`
          : `Hard reset warning: ${res.error || 'Modem busy'}`
      );
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to hard-reset modem');
    } finally {
      this.hwActionBusy.set(false);
    }
  }

  async runUssdCommand(phoneId: string): Promise<void> {
    const code = this.ussdCodeInput.trim();
    if (!phoneId || !code) return;
    this.hwActionBusy.set(true);
    this.hwCommandOutput.set(`Dialing USSD ${code}...`);
    try {
      const res = await this.api.sendSimUssd(phoneId, code);
      this.hwCommandOutput.set(res.ok ? `USSD (${code}):\n${res.response || 'OK'}` : `USSD Error: ${res.error || 'Failed'}`);
      if (this.hwDrawerOpen()) {
        await this.loadHwConsoleLogs();
      }
    } catch (e: any) {
      this.hwCommandOutput.set(`Error: ${e?.error?.detail || 'USSD request failed'}`);
    } finally {
      this.hwActionBusy.set(false);
    }
  }

  async runRawAtCommand(phoneId: string): Promise<void> {
    const cmd = this.rawAtInput.trim();
    if (!phoneId || !cmd) return;
    this.hwActionBusy.set(true);
    this.hwCommandOutput.set(`>> ${cmd}...`);
    try {
      const res = await this.api.sendSimAtCommand(phoneId, cmd);
      this.hwCommandOutput.set(res.ok ? `>> ${cmd}\n${res.response || 'OK'}` : `AT Error: ${res.error || 'Failed'}`);
      if (this.hwDrawerOpen()) {
        await this.loadHwConsoleLogs();
      }
    } catch (e: any) {
      this.hwCommandOutput.set(`Error: ${e?.error?.detail || 'AT command failed'}`);
    } finally {
      this.hwActionBusy.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    this.initTheme();
    this.initPwaAndCapabilities();
    try {
      const u = await this.api.me();
      this.user.set(u);
      await this.bootstrapAfterAuth();
    } catch {
      this.user.set(null);
    }
  }

  private initPwaAndCapabilities(): void {
    try {
      const savedTech = localStorage.getItem('raspsms_show_tech');
      if (savedTech === '1') {
        this.showTechnicalInfo.set(true);
      }
      const savedContacts = localStorage.getItem('raspsms_contacts');
      if (savedContacts) {
        this.contactNames.set(JSON.parse(savedContacts));
      }
    } catch {
      // ignore storage errors
    }

    if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
      if ('contacts' in navigator && typeof (navigator as any).contacts?.select === 'function') {
        this.contactPickerSupported.set(true);
      }
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        this.pushSupported.set(true);
        navigator.serviceWorker.register('/sw.js').catch(() => {});
        navigator.serviceWorker.addEventListener?.('message', (event: MessageEvent) => {
          const data = event.data;
          if (data?.type === 'NOTIFICATION_CLICK') {
            void this.openFromNotification(data.phone_id, data.sender);
          }
        });
      }
      if (typeof document !== 'undefined') {
        document.addEventListener?.('visibilitychange', () => {
          if (document.visibilityState === 'visible' && this.user()) {
            void this.loadSims();
            void this.loadThreads();
            if (this.selectedPeer()) {
              void this.loadTimeline();
            }
          }
        });
      }
      window.addEventListener?.('beforeinstallprompt', (e: any) => {
        e.preventDefault?.();
        this.deferredInstallPrompt = e;
        this.canInstallPwa.set(true);
      });
    }
  }

  async openFromNotification(phoneId?: string, sender?: string): Promise<void> {
    this.activeTab.set('messages');
    this.menuOpen.set(false);
    this.composingNew.set(false);

    const cleanSim = (phoneId || '').trim();
    let cleanSender = sender || '';
    if (/^\s+\d/.test(cleanSender)) {
      cleanSender = '+' + cleanSender.trim();
    } else {
      cleanSender = cleanSender.trim();
    }

    if (this.sims().length === 0) {
      try {
        await this.loadSims();
      } catch {
        // ignore
      }
    }

    if (cleanSim && this.sims().some((s) => s.phone_id === cleanSim)) {
      this.selectedSimId.set(cleanSim);
    } else if (!this.selectedSimId() && this.sims().length > 0) {
      this.selectedSimId.set(this.sims()[0].phone_id);
    }

    try {
      await this.loadThreads();
    } catch {
      // ignore
    }

    if (cleanSender) {
      const exact = this.threads().find((t) => t.peer === cleanSender);
      if (!exact) {
        const normDigits = cleanSender.replace(/\D+/g, '');
        if (normDigits.length >= 7) {
          const matched = this.threads().find((t) => {
            const td = t.peer.replace(/\D+/g, '');
            return (
              td === normDigits ||
              (td.length >= 10 && normDigits.length >= 10 && td.slice(-10) === normDigits.slice(-10))
            );
          });
          if (matched) {
            cleanSender = matched.peer;
          }
        }
      }
      await this.selectThread(cleanSender);
      if (this.timeline().length === 0) {
        setTimeout(() => {
          if (this.selectedPeer() === cleanSender) {
            void this.loadTimeline();
            void this.loadThreads();
          }
        }, 350);
      }
    }
  }

  private initTheme(): void {
    try {
      const saved = localStorage.getItem('raspsms_theme');
      if (saved === 'light' || saved === 'dark') {
        this.applyTheme(saved);
        return;
      }
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
        this.applyTheme('light');
        return;
      }
    } catch {
      // ignore storage errors
    }
    this.applyTheme('dark');
  }

  toggleTheme(): void {
    const next = this.theme() === 'dark' ? 'light' : 'dark';
    this.applyTheme(next);
  }

  private applyTheme(t: 'dark' | 'light'): void {
    this.theme.set(t);
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem('raspsms_theme', t);
    } catch {
      // ignore storage errors
    }
  }

  ngOnDestroy(): void {
    this.closeSse();
    if (this.simTelemetryTimer) clearInterval(this.simTelemetryTimer);
    if (this.threadSearchTimer) clearTimeout(this.threadSearchTimer);
    if (this.complianceSearchTimer) clearTimeout(this.complianceSearchTimer);
  }


  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      if (this.toastMessage() === msg) this.toastMessage.set('');
    }, 4000);
  }

  async doLogin(): Promise<void> {
    this.busy.set(true);
    this.loginError.set('');
    try {
      const loginRes = await this.api.login(
        this.loginUsername,
        this.loginPassword,
        this.loginMfaRequired() ? this.loginTotpCode : undefined
      );
      if (loginRes?.mfa_required) {
        this.loginMfaRequired.set(true);
        return;
      }
      const u = await this.api.me();
      this.user.set(u);
      this.mfaEnabled.set(Boolean(u.totp_enabled));
      this.loginPassword = '';
      this.loginTotpCode = '';
      this.loginMfaRequired.set(false);
      await this.bootstrapAfterAuth();
    } catch (e: any) {
      this.loginError.set(e?.error?.detail || 'Invalid login credentials');
    } finally {
      this.busy.set(false);
    }
  }

  async doLogout(): Promise<void> {
    this.menuOpen.set(false);
    await this.unregisterPush();
    await this.api.logout();
    this.closeSse();
    if (this.simTelemetryTimer) {
      clearInterval(this.simTelemetryTimer);
      this.simTelemetryTimer = null;
    }
    this.user.set(null);
  }

  private async bootstrapAfterAuth(): Promise<void> {
    await this.loadSims();
    if (!this.selectedSimId() && this.sims().length > 0) {
      this.selectedSimId.set(this.sims()[0].phone_id);
    }
    await this.loadThreads();
    await this.loadSmsTemplates();
    void this.refreshPushStatus();

    // Check URL query params for deep-link from push notification (?sim=...&peer=...)
    try {
      const params = new URLSearchParams(window.location.search);
      const qSim = params.get('sim') || '';
      const qPeer = params.get('peer') || '';
      if (qSim || qPeer) {
        await this.openFromNotification(qSim, qPeer);
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          window.history.replaceState({}, '', window.location.pathname || '/');
        }
      } else if (this.selectedPeer()) {
        await this.loadTimeline();
      }
    } catch {
      // ignore
    }

    this.connectSse();
    if (this.simTelemetryTimer) clearInterval(this.simTelemetryTimer);
    this.simTelemetryTimer = setInterval(() => {
      if (!this.user()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void this.loadSims();
      if (this.user()?.role === 'admin' && (this.activeTab() === 'system' || this.activeTab() === 'profiles')) {
        void this.loadEsp32Nodes();
        if (this.activeTab() === 'system' && this.systemTab() === 'agents') {
          void this.loadAgents();
        }
      }
    }, 6000);
  }

  private connectSse(missed = false): void {
    this.closeSse();
    const es = new EventSource('/api/events');
    this.es = es;
    es.onopen = () => {
      if (missed) void this.loadMissed();
      missed = true;
    };
    es.onerror = () => {
      // The browser reconnects by itself after a broken connection, but not after an answer like 401 or 502
      if (es.readyState === 2) void this.reconnectSse();
    };
    es.onmessage = async (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'modem_log') {
          if (data.phone_id === this.selectedSimId() && data.line) {
            this.hwConsoleLines.update((prev) => [...prev.slice(-149), data.line]);
          }
          return;
        }
        if (data.type === 'agent_status' || data.type === 'agent_telemetry') {
          await this.loadSims();
          if (this.activeTab() === 'system' || this.activeTab() === 'profiles') {
            await this.loadAgents();
          }
          return;
        }
        if (data.type === 'esp32_status' || data.type === 'esp32_telemetry') {
          await this.loadSims();
          if (this.activeTab() === 'system' || this.activeTab() === 'profiles') {
            await this.loadEsp32Nodes();
          }
          return;
        }
        if (data.type === 'call_ring') {
          this.showToast(`Incoming call on ${data.phone_id} from ${data.caller || 'Unknown'}`);
          return;
        }
        if (data.type === 'outbound_transmitting') {
          await this.loadSims();
          if (data.phone_id === this.selectedSimId()) {
            this.timeline.update((items) =>
              items.map((m) =>
                m.direction === 'out' && (m.gammu_id === data.gammu_id || m.id === data.outbound_id || m.optimistic)
                  ? { ...m, transmitting: true }
                  : m
              )
            );
          }
          return;
        }
        if (data.type === 'inbox_new' || data.type === 'sent_status' || data.type === 'outbound_queued') {
          await this.loadSims();
          if (this.selectedSimId() === data.phone_id) {
            await this.loadThreads();
            if (this.selectedPeer()) {
              await this.loadTimeline();
            }
          }
          if (this.activeTab() === 'compliance') {
            await this.loadCompliance();
          }
          if (data.type === 'inbox_new') {
            this.showToast(`New SMS on ${data.phone_id} from ${data.sender}`);
          } else if (data.type === 'sent_status' && data.status === 'DeliveryOK') {
            this.showToast(`SMS delivered to ${data.destination} (${data.phone_id})`);
          } else if (data.type === 'sent_status' && (data.status === 'SendingError' || data.status === 'DeliveryFailed')) {
            this.showToast(`SMS failed to ${data.destination} (${data.status}) — click Retry in chat`);
          }
        }
      } catch {
        // ignore keepalives
      }
    };
  }

  private closeSse(): void {
    if (this.es) {
      this.es.close();
      this.es = null;
    }
  }

  private async reconnectSse(): Promise<void> {
    this.closeSse();
    await new Promise((resolve) => setTimeout(resolve, 5000));
    if (!this.user() || this.es) return;
    try {
      await this.api.me();
    } catch (e: any) {
      if (e?.status === 401) {
        if (this.simTelemetryTimer) clearInterval(this.simTelemetryTimer);
        this.simTelemetryTimer = null;
        this.user.set(null);
        this.loginError.set('Your login has ended. Please sign in again.');
        return;
      }
    }
    this.connectSse(true);
  }

  private async loadMissed(): Promise<void> {
    try {
      await this.loadSims();
      await this.loadThreads();
      if (this.selectedPeer()) await this.loadTimeline();
    } catch {
      // the next event or click loads again
    }
  }

  async loadSims(): Promise<void> {
    const list = await this.api.listSims();
    this.sims.set(list);
  }

  async selectSim(phoneId: string): Promise<void> {
    this.selectedSimId.set(phoneId);
    this.selectedPeer.set('');
    this.timeline.set([]);
    this.inspectedMsgKey.set(null);
    this.composingNew.set(false);
    this.clearThreadSelection();
    this.clearMsgSelection();
    await this.loadThreads();
    if (this.hwDrawerOpen()) {
      await this.loadHwConsoleLogs();
    }
  }

  async switchTab(tab: 'messages' | 'compliance' | 'profiles' | 'notifications' | 'settings' | 'system' | 'users'): Promise<void> {
    this.activeTab.set(tab);
    if (tab === 'compliance') {
      await this.loadCompliance();
    } else if (tab === 'profiles') {
      await this.refreshProfilesView();
    } else if (tab === 'notifications') {
      await this.loadSims();
    } else if (tab === 'settings') {
      await this.loadSims();
    } else if (tab === 'system') {
      await this.loadSystemOverview();
      if (this.systemTab() === 'logs') {
        await this.loadSystemLogs();
      }
    } else if (tab === 'users') {
      await this.loadUsers();
      void this.loadMfaStatus();
      void this.loadSecurityAudit();
    }
  }

  async setSystemTab(tab: 'agents' | 'esp32' | 'logs'): Promise<void> {
    this.systemTab.set(tab);
    if (tab !== 'esp32' && this.activeEsp32NodeId()) {
      this.closeEsp32ControlModal();
    }
    if (tab === 'logs') {
      await this.loadSystemLogs();
    } else if (tab === 'esp32') {
      await this.loadEsp32Nodes();
    } else if (tab === 'agents') {
      await this.loadSystemOverview();
    }
  }

  onThreadSearchChange(val: string): void {
    this.threadSearch = val;
    if (this.threadSearchTimer) clearTimeout(this.threadSearchTimer);
    this.threadSearchTimer = setTimeout(() => {
      void this.loadThreads();
    }, 300);
  }

  clearThreadSearch(): void {
    this.threadSearch = '';
    if (this.threadSearchTimer) clearTimeout(this.threadSearchTimer);
    void this.loadThreads();
  }

  async loadThreads(): Promise<void> {
    if (this.threadSearchTimer) {
      clearTimeout(this.threadSearchTimer);
      this.threadSearchTimer = null;
    }
    const simId = this.selectedSimId();
    if (!simId) return;
    const seq = ++this.threadReqSeq;
    const list = await this.api.listThreads(simId, this.threadSearch);
    if (seq === this.threadReqSeq) {
      this.threads.set(list);
    }
  }

  async selectThread(peer: string): Promise<void> {
    let cleanPeer = peer || '';
    if (/^\s+\d/.test(cleanPeer)) {
      cleanPeer = '+' + cleanPeer.trim();
    } else {
      cleanPeer = cleanPeer.trim();
    }
    this.composingNew.set(false);
    this.selectedPeer.set(cleanPeer);
    this.clearMsgSelection();
    try {
      await this.loadTimeline();
    } catch {
      setTimeout(() => void this.loadTimeline(), 300);
    }
    try {
      await this.api.markThreadRead(this.selectedSimId(), cleanPeer);
      await this.loadThreads();
      await this.loadSims();
    } catch {
      // ignore
    }
  }

  async loadTimeline(): Promise<void> {
    const simId = this.selectedSimId();
    const peer = this.selectedPeer();
    if (!simId || !peer) return;
    const msgs = await this.api.getThreadMessages(simId, peer);
    this.timeline.set(msgs);
  }

  startNewConversation(): void {
    this.composingNew.set(true);
    this.newRecipient = '';
  }

  closeMobileChat(): void {
    this.composingNew.set(false);
    this.selectedPeer.set('');
    this.clearMsgSelection();
  }

  // --- Premade / Carrier Quick SMS Templates ---
  async loadSmsTemplates(): Promise<void> {
    try {
      const list = await this.api.listSmsTemplates();
      this.smsTemplates.set(list || []);
    } catch {
      // ignore if endpoint not reachable yet
    }
  }

  openPremadeModal(): void {
    this.resetTemplateForm();
    this.showPremadeModal.set(true);
    void this.loadSmsTemplates();
  }

  closePremadeModal(): void {
    this.showPremadeModal.set(false);
    this.resetTemplateForm();
  }

  resetTemplateForm(): void {
    this.editingTemplateId.set(null);
    this.tplLabel = '';
    this.tplCarrier = '';
    this.tplDestination = '';
    this.tplBody = '';
    this.tplSortOrder = 100;
  }

  startEditTemplate(tpl: SmsTemplate): void {
    this.editingTemplateId.set(tpl.id);
    this.tplLabel = tpl.label;
    this.tplCarrier = tpl.carrier || '';
    this.tplDestination = tpl.destination || '';
    this.tplBody = tpl.body;
    this.tplSortOrder = tpl.sort_order ?? 100;
  }

  async saveSmsTemplate(): Promise<void> {
    const label = this.tplLabel.trim();
    const body = this.tplBody.trim();
    if (!label || !body) {
      this.showToast('Template label and SMS body are required');
      return;
    }
    this.busy.set(true);
    try {
      const payload = {
        label,
        carrier: this.tplCarrier.trim(),
        destination: this.tplDestination.trim(),
        body,
        sort_order: Number(this.tplSortOrder) || 100,
      };
      const editId = this.editingTemplateId();
      if (editId) {
        await this.api.updateSmsTemplate(editId, payload);
        this.showToast(`Updated premade SMS "${label}"`);
      } else {
        await this.api.createSmsTemplate(payload);
        this.showToast(`Created premade SMS "${label}"`);
      }
      this.resetTemplateForm();
      await this.loadSmsTemplates();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to save premade SMS template');
    } finally {
      this.busy.set(false);
    }
  }

  async removeSmsTemplate(tpl: SmsTemplate): Promise<void> {
    if (!confirm(`Delete premade SMS template "${tpl.label}"?`)) return;
    this.busy.set(true);
    try {
      await this.api.deleteSmsTemplate(tpl.id);
      if (this.editingTemplateId() === tpl.id) {
        this.resetTemplateForm();
      }
      await this.loadSmsTemplates();
      this.showToast(`Deleted premade SMS "${tpl.label}"`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to delete premade SMS template');
    } finally {
      this.busy.set(false);
    }
  }

  fillPremadeTemplate(tpl: SmsTemplate, closeModal = false): void {
    this.composeText.set(tpl.body);
    if (tpl.destination) {
      if (this.selectedPeer() !== tpl.destination) {
        this.composingNew.set(true);
        this.newRecipient = tpl.destination;
      }
    } else if (!this.selectedPeer() && !this.composingNew()) {
      this.composingNew.set(true);
    }
    if (closeModal) {
      this.showPremadeModal.set(false);
    }
    this.showToast(
      `Filled "${tpl.label}"${tpl.destination ? ' → ' + tpl.destination : ''} into compose box`
    );
  }

  async sendPremadeTemplateNow(tpl: SmsTemplate, closeModal = false): Promise<void> {
    const dest = (
      tpl.destination ||
      (this.composingNew() ? this.newRecipient.trim() : this.selectedPeer())
    ).trim();
    if (!dest) {
      this.fillPremadeTemplate(tpl, closeModal);
      this.showToast('Please enter a recipient number before sending');
      return;
    }
    if (closeModal) {
      this.showPremadeModal.set(false);
    }
    this.composingNew.set(false);
    this.selectedPeer.set(dest);
    this.composeText.set(tpl.body);
    await this.loadTimeline();
    await this.sendCurrentSms();
  }

  async markSimAllRead(): Promise<void> {
    const simId = this.selectedSimId();
    if (!simId) return;
    await this.api.markAllRead(simId);
    await this.loadThreads();
    await this.loadSims();
    this.showToast(`Marked all messages read for ${simId}`);
  }

  async sendCurrentSms(): Promise<void> {
    const simId = this.selectedSimId();
    const to = this.composingNew() ? this.newRecipient.trim() : this.selectedPeer();
    const rawText = this.composeText().trim();
    if (!simId || !to || !rawText) {
      this.showToast('Recipient number and message text are required');
      return;
    }
    const stats = this.smsStats();
    const gsmMode = this.gsm7TranslitMode();

    // Rule 1: Never block UI on hardware I/O — clear input and append optimistic queued bubble immediately
    this.composeText.set('');
    if (this.composingNew()) {
      this.composingNew.set(false);
      this.selectedPeer.set(to);
    }

    const tempId = this.optimisticIdSeq--;
    const nowIso = new Date().toISOString();
    const optimisticMsg: TimelineMessage = {
      id: tempId,
      direction: 'out',
      phone_id: simId,
      peer: to,
      text: stats.effectiveText || rawText,
      timestamp: nowIso,
      queued_at: nowIso,
      parts_total: stats.parts,
      parts_received: stats.parts,
      is_read: true,
      status: 'Queued',
      coding: stats.encoding,
      optimistic: true,
    };
    this.timeline.update((prev) => [...prev, optimisticMsg]);

    try {
      const res: any = await this.api.sendMessage(simId, to, rawText, gsmMode);
      const normalizedTo = res?.destination || to;
      if (this.selectedPeer() !== normalizedTo) {
        this.selectedPeer.set(normalizedTo);
      }
      await this.loadThreads();
      await this.loadTimeline();
      await this.loadSims();
    } catch (e: any) {
      this.timeline.update((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, status: 'SendingError', optimistic: false } : m))
      );
      this.showToast(e?.error?.detail || 'Failed to queue SMS');
    }
  }

  async retryMessage(m: TimelineMessage): Promise<void> {
    const simId = m.phone_id || this.selectedSimId();
    const to = m.peer || this.selectedPeer();
    if (!simId || !to || !m.text) return;
    try {
      this.showToast(`Re-queueing SMS to ${to}...`);
      await this.api.sendMessage(simId, to, m.text, this.gsm7TranslitMode());
      await this.loadTimeline();
      await this.loadThreads();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Retry failed');
    }
  }

  async deleteMsg(m: TimelineMessage): Promise<void> {
    if (m.optimistic) {
      this.timeline.update((prev) => prev.filter((item) => item.id !== m.id));
      return;
    }
    if (m.direction === 'in' && m.part_ids && m.part_ids.length > 1) {
      await this.api.bulkDeleteMessages(m.part_ids, []);
    } else {
      await this.api.deleteMessage(m.direction, m.id);
    }
    const key = `${m.direction}-${m.id}`;
    this.selectedMsgKeys.update((prev) => prev.filter((k) => k !== key));
    await this.loadTimeline();
    await this.loadThreads();
    await this.loadSims();
    this.showToast('Message deleted');
  }

  // --- Message Bulk Selection & Deletion ---
  toggleMsgSelectMode(): void {
    const next = !this.msgSelectMode();
    this.msgSelectMode.set(next);
    if (!next) {
      this.selectedMsgKeys.set([]);
    }
  }

  clearMsgSelection(): void {
    this.msgSelectMode.set(false);
    this.selectedMsgKeys.set([]);
  }

  isMsgSelected(m: TimelineMessage): boolean {
    return this.selectedMsgKeys().includes(`${m.direction}-${m.id}`);
  }

  toggleMsgSelection(m: TimelineMessage): void {
    const key = `${m.direction}-${m.id}`;
    const cur = this.selectedMsgKeys();
    if (cur.includes(key)) {
      this.selectedMsgKeys.set(cur.filter((k) => k !== key));
    } else {
      this.selectedMsgKeys.set([...cur, key]);
    }
  }

  selectAllMessages(): void {
    const allKeys = this.timeline().map((m) => `${m.direction}-${m.id}`);
    if (this.selectedMsgKeys().length === allKeys.length) {
      this.selectedMsgKeys.set([]);
    } else {
      this.selectedMsgKeys.set(allKeys);
    }
  }

  async deleteSelectedMessages(): Promise<void> {
    const keys = new Set(this.selectedMsgKeys());
    if (keys.size === 0) return;
    if (!confirm(`Delete ${keys.size} selected message(s) from this conversation?`)) return;

    const inIds: number[] = [];
    const outIds: number[] = [];
    for (const m of this.timeline()) {
      const k = `${m.direction}-${m.id}`;
      if (!keys.has(k) || m.optimistic) continue;
      if (m.direction === 'in') {
        if (m.part_ids && m.part_ids.length > 0) {
          inIds.push(...m.part_ids);
        } else {
          inIds.push(m.id);
        }
      } else {
        outIds.push(m.id);
      }
    }

    this.busy.set(true);
    try {
      await this.api.bulkDeleteMessages(inIds, outIds);
      this.clearMsgSelection();
      await this.loadTimeline();
      await this.loadThreads();
      await this.loadSims();
      this.showToast(`Deleted ${keys.size} message(s)`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to delete selected messages');
    } finally {
      this.busy.set(false);
    }
  }

  // --- Thread Single & Bulk Deletion ---
  toggleThreadSelectMode(): void {
    const next = !this.threadSelectMode();
    this.threadSelectMode.set(next);
    if (!next) {
      this.selectedThreadPeers.set([]);
    }
  }

  clearThreadSelection(): void {
    this.threadSelectMode.set(false);
    this.selectedThreadPeers.set([]);
  }

  isThreadSelected(peer: string): boolean {
    return this.selectedThreadPeers().includes(peer);
  }

  toggleThreadSelection(peer: string, ev?: Event): void {
    if (ev) ev.stopPropagation();
    const cur = this.selectedThreadPeers();
    if (cur.includes(peer)) {
      this.selectedThreadPeers.set(cur.filter((p) => p !== peer));
    } else {
      this.selectedThreadPeers.set([...cur, peer]);
    }
  }

  selectAllThreads(): void {
    const allPeers = this.threads().map((t) => t.peer);
    if (this.selectedThreadPeers().length === allPeers.length) {
      this.selectedThreadPeers.set([]);
    } else {
      this.selectedThreadPeers.set(allPeers);
    }
  }

  async deleteSingleThread(peer: string, ev?: Event): Promise<void> {
    if (ev) ev.stopPropagation();
    const simId = this.selectedSimId();
    if (!simId || !peer) return;
    if (!confirm(`Delete the entire conversation with ${peer} on SIM ${simId}?`)) return;

    this.busy.set(true);
    try {
      await this.api.deleteThread(simId, peer);
      this.selectedThreadPeers.update((prev) => prev.filter((p) => p !== peer));
      if (this.selectedPeer() === peer) {
        this.selectedPeer.set('');
        this.timeline.set([]);
        this.clearMsgSelection();
      }
      await this.loadThreads();
      await this.loadSims();
      this.showToast(`Deleted conversation with ${peer}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to delete conversation');
    } finally {
      this.busy.set(false);
    }
  }

  async deleteCurrentThread(): Promise<void> {
    const peer = this.selectedPeer();
    if (!peer) return;
    await this.deleteSingleThread(peer);
  }

  async deleteSelectedThreads(): Promise<void> {
    const simId = this.selectedSimId();
    const peers = this.selectedThreadPeers();
    if (!simId || peers.length === 0) return;
    if (!confirm(`Delete ${peers.length} selected conversation thread(s) on SIM ${simId}?`)) return;

    this.busy.set(true);
    try {
      await this.api.bulkDeleteThreads(simId, peers);
      if (peers.includes(this.selectedPeer())) {
        this.selectedPeer.set('');
        this.timeline.set([]);
        this.clearMsgSelection();
      }
      this.clearThreadSelection();
      await this.loadThreads();
      await this.loadSims();
      this.showToast(`Deleted ${peers.length} conversation(s)`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to bulk delete conversations');
    } finally {
      this.busy.set(false);
    }
  }

  onComplianceSearchChange(val: string): void {
    this.complianceQuery = val;
    if (this.complianceSearchTimer) clearTimeout(this.complianceSearchTimer);
    this.complianceSearchTimer = setTimeout(() => {
      void this.loadCompliance();
    }, 300);
  }

  clearComplianceSearch(): void {
    this.complianceQuery = '';
    if (this.complianceSearchTimer) clearTimeout(this.complianceSearchTimer);
    void this.loadCompliance();
  }

  async loadCompliance(): Promise<void> {
    if (this.complianceSearchTimer) {
      clearTimeout(this.complianceSearchTimer);
      this.complianceSearchTimer = null;
    }
    const seq = ++this.complianceReqSeq;
    const rows = await this.api.listComplianceLogs(this.complianceSimFilter, this.complianceQuery);
    if (seq === this.complianceReqSeq) {
      this.complianceLogs.set(rows);
    }
  }

  splitEmails(raw: string): string[] {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async saveSimSettings(s: SimInfo): Promise<void> {
    const payload: Partial<SimInfo> = {
      label: s.label,
      color: s.color,
      forward_enabled: s.forward_enabled,
      forward_emails: s.forward_emails,
      forward_sender: s.forward_sender,
    };
    if (this.user()?.role === 'admin' && s.imsi !== undefined) {
      payload.imsi = s.imsi;
    }
    await this.api.updateSim(s.phone_id, payload);
    await this.loadSims();
    this.showToast(`Saved settings for ${s.phone_id}`);
  }

  async sendTestEmail(s: SimInfo): Promise<void> {
    try {
      const toSave: SimInfo =
        this.profileDrawerMode() === 'edit' && this.profileDrawerOrigId() === s.phone_id
          ? {
              ...s,
              label: this.profileFormLabel.trim() || s.label,
              color: this.profileFormColor || s.color,
              imsi: this.user()?.role === 'admin' ? this.profileFormImsi.trim() : s.imsi,
              forward_enabled: this.profileFormForwardEnabled,
              forward_emails: this.splitEmails(this.profileFormForwardEmails),
              forward_sender: this.profileFormForwardSender.trim(),
            }
          : s;
      await this.saveSimSettings(toSave);
      const res = await this.api.testForward(s.phone_id);
      this.showToast(`Test email sent to ${res.recipients.join(', ')}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to send test email');
    }
  }

  // System, Go Agents & ESP32 Management
  async loadSystemOverview(): Promise<void> {
    this.systemBusy.set(true);
    try {
      const ov = await this.api.getSystemOverview();
      this.agents.set(ov.agents || []);
      this.agentModems.set(ov.modems || []);
      await this.loadSims();
      await this.loadEsp32Nodes();
      await this.loadAgentTokens();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to load system overview');
    } finally {
      this.systemBusy.set(false);
    }
  }

  async loadAgents(): Promise<void> {
    try {
      const [hosts, modems] = await Promise.all([
        this.api.listAgents?.(),
        this.api.listAgentModems?.(),
      ]);
      if (hosts) this.agents.set(hosts);
      if (modems) this.agentModems.set(modems);
    } catch {
      // ignore if non-admin or unavailable
    }
  }

  async loadAgentTokens(): Promise<void> {
    try {
      const tokens = await this.api.listAgentTokens?.();
      if (tokens) this.agentTokens.set(tokens);
    } catch {
      // ignore if non-admin or unavailable
    }
  }

  async createEnrollmentToken(): Promise<void> {
    this.systemBusy.set(true);
    try {
      const res = await this.api.createAgentToken({
        label: this.newAgentTokenLabel.trim() || 'Go Agent Enrollment',
        max_uses: Number(this.newAgentTokenMaxUses) || 5,
        ttl_hours: Number(this.newAgentTokenTtlHours) || 24,
        server_origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
      this.generatedAgentCmd.set(res.install_command || res.token);
      this.newAgentTokenLabel = '';
      this.showCreateAgentToken.set(false);
      await this.loadAgentTokens();
      this.showToast(`Created enrollment token (${res.token_prefix}…)`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to create enrollment token');
    } finally {
      this.systemBusy.set(false);
    }
  }

  async revokeEnrollmentToken(tokenId: number): Promise<void> {
    this.systemBusy.set(true);
    try {
      await this.api.revokeAgentToken(tokenId);
      await this.loadAgentTokens();
      this.showToast('Revoked enrollment token');
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to revoke enrollment token');
    } finally {
      this.systemBusy.set(false);
    }
  }

  async copyGeneratedAgentCmd(): Promise<void> {
    const text = this.generatedAgentCmd();
    if (!text) return;
    await this.copyText(text, 'agent command');
  }

  async scanAgentHost(agentId: string): Promise<void> {
    if (!agentId) return;
    this.systemBusy.set(true);
    try {
      await this.api.scanAgent(agentId);
      await this.loadSystemOverview();
      this.showToast(`Triggered modem scan on ${agentId}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || `Failed to scan ${agentId}`);
    } finally {
      this.systemBusy.set(false);
    }
  }

  async rotateAgentApiKey(agentId: string): Promise<void> {
    if (!agentId) return;
    this.systemBusy.set(true);
    try {
      const res = await this.api.rotateAgentKey(agentId);
      this.generatedAgentCmd.set(res.run_command || res.api_key);
      await this.loadAgents();
      this.showToast(`Rotated API key for ${agentId} — copy the updated command above`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || `Failed to rotate API key for ${agentId}`);
    } finally {
      this.systemBusy.set(false);
    }
  }

  async removeAgentHost(ag: AgentHostInfo): Promise<void> {
    if (!ag?.agent_id) return;
    if (!confirm(`Delete Go Agent "${ag.agent_id}" (${ag.label || ag.agent_id})?`)) return;
    this.systemBusy.set(true);
    try {
      await this.api.deleteAgent(ag.agent_id);
      await this.loadSystemOverview();
      this.showToast(`Deleted Go Agent ${ag.agent_id}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || `Failed to delete Go Agent ${ag.agent_id}`);
    } finally {
      this.systemBusy.set(false);
    }
  }

  async openAgentLogs(agentId: string): Promise<void> {
    this.logSource = `agent:${agentId}`;
    this.systemTab.set('logs');
    if (this.activeTab() !== 'system') {
      await this.switchTab('system');
    } else {
      await this.loadSystemLogs();
    }
  }

  async runDiscoverAgentModemNumber(modem: AgentModemInfo): Promise<void> {
    if (!modem?.agent_id || !modem?.modem_key) return;
    this.discoverBusy.set(true);
    this.discoveringAgentModem.set(modem);
    this.agentDiscoverResult.set(null);
    try {
      const res = await this.api.discoverAgentModemNumber(modem.agent_id, modem.modem_key, {
        allow_ussd: true,
        allow_call: true,
        allow_sms: true,
      });
      this.agentDiscoverResult.set(res);
      if (res.found && res.phone_number) {
        this.showToast(`Discovered ${modem.agent_id}/${modem.modem_key}: ${res.phone_number} (via ${res.method})`);
      } else {
        this.showToast(`Could not discover phone number for ${modem.agent_id}/${modem.modem_key}`);
      }
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Phone number discovery failed');
    } finally {
      this.discoverBusy.set(false);
    }
  }

  async loadEsp32Nodes(): Promise<void> {
    try {
      const nodes = await this.api.listEsp32Nodes?.();
      if (nodes) {
        this.esp32Nodes.set(nodes);
      }
    } catch {
      // ignore if non-admin or unavailable
    }
  }

  async provisionNewEsp32Node(): Promise<void> {
    const nodeId = this.newEsp32NodeId.trim();
    if (!nodeId) {
      this.showToast('ESP32 Node ID is required');
      return;
    }
    const attachPhoneId = this.newEsp32AttachPhoneId.trim();
    this.systemBusy.set(true);
    try {
      const res = await this.api.provisionEsp32Node({
        node_id: nodeId,
        label: this.newEsp32Label.trim() || `ESP32 T-Call (${nodeId})`,
        phone_id: attachPhoneId || null,
        board_revision: this.newEsp32BoardRev || 'auto',
        create_sim: false,
      });
      this.esp32GeneratedConfigH.set(res.firmware_config_h || '');
      this.newEsp32NodeId = '';
      this.newEsp32Label = '';
      this.newEsp32AttachPhoneId = '';
      this.showProvisionEsp32.set(false);
      await this.loadSims();
      await this.loadEsp32Nodes();
      this.showToast(
        res.phone_id
          ? `Provisioned ESP32 ${res.node_id} and attached to ${res.phone_id}`
          : `Provisioned ESP32 ${res.node_id} (unattached — attach to any phone profile anytime)`
      );
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to provision ESP32 node');
    } finally {
      this.systemBusy.set(false);
    }
  }

  async copyEsp32ConfigH(): Promise<void> {
    const text = this.esp32GeneratedConfigH();
    if (!text) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.showToast('Copied firmware config.h to clipboard');
      } else {
        this.showToast('Clipboard API unavailable; select and copy manually');
      }
    } catch {
      this.showToast('Could not copy automatically; select and copy manually');
    }
  }

  async rotateEsp32Key(nodeId: string): Promise<void> {
    if (!nodeId) return;
    this.systemBusy.set(true);
    try {
      const res = await this.api.rotateEsp32NodeKey(nodeId);
      this.esp32GeneratedConfigH.set(res.firmware_config_h || '');
      await this.loadEsp32Nodes();
      this.showToast(`Rotated API key for ${nodeId} — copy the new config.h above`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to rotate ESP32 API key');
    } finally {
      this.systemBusy.set(false);
    }
  }

  async removeEsp32Node(node: Esp32NodeInfo, deleteSim?: boolean): Promise<void> {
    if (!node?.node_id) return;
    let shouldDeleteSim = deleteSim ?? false;
    if (deleteSim === undefined) {
      if (!confirm(`Delete ESP32 node "${node.node_id}" (${node.label || node.node_id})?`)) return;
      if (node.phone_id) {
        shouldDeleteSim = confirm(
          `Also delete its bound SIM profile "${node.phone_id}" from inventory?\n\n` +
            `Click OK to remove both the ESP32 node and SIM profile (SMS history is preserved), or Cancel to keep SIM "${node.phone_id}".`
        );
      }
    }
    this.systemBusy.set(true);
    try {
      await this.api.deleteEsp32Node(node.node_id, shouldDeleteSim);
      if (this.activeEsp32NodeId() === node.node_id) {
        this.activeEsp32NodeId.set(null);
      }
      if (shouldDeleteSim && node.phone_id && this.selectedSimId() === node.phone_id) {
        this.selectedSimId.set('');
      }
      await this.loadSims();
      await this.loadEsp32Nodes();
      if (this.activeTab() === 'system') {
        await this.loadSystemOverview();
      }
      this.showToast(
        shouldDeleteSim && node.phone_id
          ? `Removed ESP32 node ${node.node_id} and SIM worker ${node.phone_id}`
          : `Removed ESP32 node ${node.node_id}`
      );
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to remove ESP32 node');
    } finally {
      this.systemBusy.set(false);
    }
  }

  openRenameEsp32Panel(node: Esp32NodeInfo): void {
    this.discoveringEsp32NodeId.set(null);
    this.renamingEsp32NodeId.set(node.node_id);
    this.renameEsp32Label = node.label || node.node_id;
    this.renameEsp32NewNodeId = node.node_id;
    this.renameEsp32PhoneId = node.phone_id || '';
    this.renameEsp32PushDevice = true;
  }

  closeRenameEsp32Panel(): void {
    this.renamingEsp32NodeId.set(null);
  }

  async submitRenameEsp32Node(): Promise<void> {
    const node = this.renamingEsp32Node();
    if (!node) return;
    const newNodeId = this.renameEsp32NewNodeId.trim();
    const newLabel = this.renameEsp32Label.trim();
    const newPhoneId = this.renameEsp32PhoneId.trim();
    if (!newNodeId) return;

    this.systemBusy.set(true);
    try {
      const res = await this.api.renameEsp32Node(node.node_id, {
        new_node_id: newNodeId,
        label: newLabel || newNodeId,
        phone_id: newPhoneId || undefined,
        push_to_device: this.renameEsp32PushDevice,
      });
      if (this.activeEsp32NodeId() === node.node_id) {
        this.activeEsp32NodeId.set(res.node_id);
      }
      if (this.selectedSimId() === node.phone_id && res.phone_id) {
        this.selectedSimId.set(res.phone_id);
      }
      this.renamingEsp32NodeId.set(null);
      await this.loadSims();
      await this.loadEsp32Nodes();
      if (this.activeTab() === 'system') {
        await this.loadSystemOverview();
      }
      const pushNote =
        res.old_node_id !== res.node_id
          ? res.pushed_to_device
            ? ' (pushed new Node ID to ESP32 NVS)'
            : ' (update Node ID on ESP32 when it comes online)'
          : '';
      this.showToast(`Renamed T-Call ${res.old_node_id} → ${res.node_id} (${res.label})${pushNote}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to rename T-Call node');
    } finally {
      this.systemBusy.set(false);
    }
  }

  discoveryPeerSims(node: Esp32NodeInfo): SimInfo[] {
    return this.sims().filter((s) => s.phone_id !== node.phone_id && s.active);
  }

  openDiscoverEsp32Panel(node: Esp32NodeInfo): void {
    this.renamingEsp32NodeId.set(null);
    this.discoveringEsp32NodeId.set(node.node_id);
    this.discoverResult.set(null);
    this.discoverPeerPhoneId = '';
    this.discoverUssdCode = '';
    this.discoverTargetNumber = '';
  }

  closeDiscoverEsp32Panel(): void {
    this.discoveringEsp32NodeId.set(null);
  }

  async runDiscoverEsp32Number(): Promise<void> {
    const node = this.discoveringEsp32Node();
    if (!node) return;
    this.discoverBusy.set(true);
    this.discoverResult.set(null);
    try {
      const res = await this.api.discoverEsp32PhoneNumber(node.node_id, {
        peer_phone_id: this.discoverPeerPhoneId || null,
        target_number: this.discoverTargetNumber.trim() || null,
        ussd_code: this.discoverUssdCode.trim() || null,
        allow_ussd: this.discoverAllowUssd,
        allow_call: this.discoverAllowCall,
        allow_sms: this.discoverAllowSms,
        write_to_sim: this.discoverWriteToSim,
        apply_rename: false,
      });
      this.discoverResult.set(res);
      if (res.found && res.phone_number) {
        this.showToast(`Discovered ${node.node_id} number: ${res.phone_number} (via ${res.method})`);
      } else {
        this.showToast(`Could not discover phone number for ${node.node_id}`);
      }
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Phone number discovery failed');
    } finally {
      this.discoverBusy.set(false);
    }
  }

  async applyDiscoveredNumberToNode(node: Esp32NodeInfo, rawNumber: string): Promise<void> {
    const cleanPid =
      rawNumber.startsWith('+30') && rawNumber.length === 13 ? rawNumber.slice(3) : rawNumber.trim();
    this.systemBusy.set(true);
    try {
      const newLabel =
        node.label && !node.label.includes(cleanPid)
          ? `${node.label} (${cleanPid})`
          : `T-Call (${cleanPid})`;
      const res = await this.api.renameEsp32Node(node.node_id, {
        phone_id: cleanPid,
        label: newLabel,
        push_to_device: false,
      });
      if (this.selectedSimId() === node.phone_id && res.phone_id) {
        this.selectedSimId.set(res.phone_id);
      }
      await this.loadSims();
      await this.loadEsp32Nodes();
      if (this.activeTab() === 'system') {
        await this.loadSystemOverview();
      }
      this.showToast(`Bound ${node.node_id} to discovered number ${res.phone_id}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to apply discovered phone number');
    } finally {
      this.systemBusy.set(false);
    }
  }

  async openEsp32ControlModal(node: Esp32NodeInfo): Promise<void> {
    this.activeEsp32NodeId.set(node.node_id);
    this.populateEsp32CfgFromNode(node);
    this.esp32CtrlOutput.set(
      `Selected ESP32 node ${node.node_id} (${node.local_ip || 'no LAN IP'}).\n` +
        (node.online
          ? 'Fetching live NVS settings and hardware telemetry over tunnel...'
          : 'Node is currently offline. Come back when WebSocket/HTTP tunnel is connected.')
    );
    if (node.online) {
      await this.refreshEsp32RemoteConfig();
    }
  }

  closeEsp32ControlModal(): void {
    this.activeEsp32NodeId.set(null);
  }

  private populateEsp32CfgFromNode(node: Esp32NodeInfo, raw?: Record<string, any>): void {
    const revStr = String(raw?.['board_rev'] ?? node.board_revision ?? '13');
    const revNum = revStr.includes('14') || revStr.includes('1.4') ? 14 : 13;
    this.esp32Cfg = {
      wifi_ssid: String(raw?.['wifi_ssid'] ?? node.wifi_ssid ?? ''),
      wifi_pass: '',
      static_ip: String(raw?.['cfg_static_ip'] ?? node.cfg_static_ip ?? ''),
      gateway: String(raw?.['cfg_gateway'] ?? node.cfg_gateway ?? ''),
      subnet: String(raw?.['cfg_subnet'] ?? node.cfg_subnet ?? ''),
      dns1: String(raw?.['cfg_dns1'] ?? node.cfg_dns1 ?? ''),
      dns2: String(raw?.['cfg_dns2'] ?? node.cfg_dns2 ?? ''),
      ntp_server_1: String(raw?.['ntp_server_1'] ?? node.ntp_server_1 ?? 'pool.ntp.org'),
      ntp_server_2: String(raw?.['ntp_server_2'] ?? node.ntp_server_2 ?? 'time.google.com'),
      ntp_tz: String(raw?.['ntp_tz'] ?? node.ntp_tz ?? 'UTC0'),
      ws_url: String(raw?.['ws_url'] ?? node.ws_url ?? `${typeof window !== 'undefined' ? window.location.origin.replace(/^http/, 'ws') : 'wss://sms.example.com'}/api/esp32/ws`),
      http_base: String(raw?.['http_base'] ?? node.http_base ?? (typeof window !== 'undefined' ? window.location.origin : 'https://sms.example.com')),
      node_id: String(raw?.['node_id'] ?? node.node_id ?? ''),
      api_key: '',
      web_pass: '',
      clear_web_pass: false,
      has_web_pass: Boolean(raw?.['has_web_pass'] ?? raw?.['web_auth_enabled'] ?? false),
      rotate_ap_pass: false,
      ap_pass: String(raw?.['ap_pass'] ?? ''),
      tls_insecure: Boolean(raw?.['tls_insecure'] ?? node.tls_insecure ?? false),
      custom_ca: String(raw?.['custom_ca'] ?? ''),
      sim_pin: '',
      clear_sim_pin: false,
      has_sim_pin: Boolean(raw?.['has_sim_pin'] ?? Boolean(raw?.['sim_pin'])),
      board_rev: revNum,
    };
  }

  private unwrapEsp32Result(res: any): Record<string, any> {
    if (res && typeof res === 'object' && res.result && typeof res.result === 'object') {
      return res.result;
    }
    return res && typeof res === 'object' ? res : {};
  }

  async refreshEsp32RemoteConfig(): Promise<void> {
    const node = this.activeEsp32Node();
    if (!node) return;
    this.esp32CtrlBusy.set(true);
    try {
      const res: any = await this.api.sendEsp32NodeCommand(node.node_id, 'get_config', {}, 25);
      const data = this.unwrapEsp32Result(res);
      await this.loadEsp32Nodes();
      const updated = this.activeEsp32Node() || node;
      this.populateEsp32CfgFromNode(updated, data);
      this.esp32CtrlOutput.set(
        `[Live NVS Config & Telemetry Loaded from ${node.node_id}]\n` +
          `FW: ${data['firmware_version'] || updated.firmware_version} | Board: v${data['board_rev'] === 14 ? '1.4 (AXP192)' : '1.3 (IP5306)'}\n` +
          `Wi-Fi: ${data['wifi_ssid'] || updated.wifi_ssid} (${data['wifi_rssi'] ?? updated.wifi_rssi} dBm) | IP: ${data['local_ip'] || updated.local_ip} | GW: ${data['gateway_ip'] || updated.gateway_ip}\n` +
          `Active DNS: ${data['dns1'] || updated.dns1 || '—'}, ${data['dns2'] || updated.dns2 || '—'}\n` +
          `NTP: ${data['ntp_synced'] ? 'SYNCED' : 'UNSYNCED'} (${data['time_local'] || '—'}) [${data['ntp_server_1'] || '—'}, ${data['ntp_server_2'] || '—'}]\n` +
          `SIM800: ${data['modem_ready'] ? 'UART READY' : 'NO RESPONSE'} | CPIN=${data['cpin'] || '—'} | SIM PIN: ${this.esp32Cfg.has_sim_pin ? 'SAVED' : 'NONE'} | Carrier=${data['net_name'] || '—'} (${data['signal'] ?? 0}% / ${data['signal_dbm'] ?? '—'} dBm)\n` +
          `TLS Mode: ${data['tls_insecure'] ? 'INSECURE (skip verify)' : 'VERIFIED'} | Custom CA: ${data['has_custom_ca'] ? 'YES' : 'NO'} | LAN Web Auth: ${data['has_web_pass'] || data['web_auth_enabled'] ? 'ENABLED (admin)' : 'FIRST-RUN LOCK'}\n` +
          `Rescue AP: ${data['ap_ssid'] || 'T-Call-Relay-' + node.node_id}${data['ap_pass'] ? ' (WPA2: ' + data['ap_pass'] + ')' : ''} | Signed OTA: ${data['signed_ota_enforced'] ? 'ENFORCED' : 'OPTIONAL'} | ArduinoOTA: ${data['arduino_ota_enabled'] ? 'ACTIVE' : 'DISABLED'}`
      );
    } catch (e: any) {
      this.esp32CtrlOutput.set(`Error loading live ESP32 config: ${e?.error?.detail || e?.message || 'Timeout'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async scanEsp32Wifi(): Promise<void> {
    const node = this.activeEsp32Node();
    if (!node) return;
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(`Scanning nearby 2.4GHz Wi-Fi networks on ${node.node_id}...`);
    try {
      const res: any = await this.api.sendEsp32NodeCommand(node.node_id, 'wifi_scan', {}, 25);
      const data = this.unwrapEsp32Result(res);
      const nets = Array.isArray(data['networks']) ? data['networks'] : [];
      this.esp32ScannedNetworks.set(nets);
      this.esp32CtrlOutput.set(
        nets.length > 0
          ? `Found ${nets.length} Wi-Fi network(s):\n` +
              nets.map((n: any) => `  • ${n.ssid} (${n.rssi} dBm)`).join('\n')
          : 'No Wi-Fi networks found during scan.'
      );
    } catch (e: any) {
      this.esp32CtrlOutput.set(`Wi-Fi scan failed: ${e?.error?.detail || e?.message || 'Timeout'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async saveEsp32RemoteConfig(): Promise<void> {
    const node = this.activeEsp32Node();
    if (!node) return;
    const trimmedWebPass = this.esp32Cfg.web_pass.trim();
    if (!this.esp32Cfg.clear_web_pass && trimmedWebPass.length > 0 && trimmedWebPass.length < 8) {
      this.esp32CtrlOutput.set('Save config error: LAN Web UI password must be at least 8 characters.');
      return;
    }
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(`Saving configuration to NVS on ${node.node_id} and applying changes...`);
    try {
      const payload: Record<string, unknown> = {
        wifi_ssid: this.esp32Cfg.wifi_ssid.trim(),
        static_ip: this.esp32Cfg.static_ip.trim(),
        gateway: this.esp32Cfg.gateway.trim(),
        subnet: this.esp32Cfg.subnet.trim(),
        dns1: this.esp32Cfg.dns1.trim(),
        dns2: this.esp32Cfg.dns2.trim(),
        ntp_server_1: this.esp32Cfg.ntp_server_1.trim(),
        ntp_server_2: this.esp32Cfg.ntp_server_2.trim(),
        ntp_tz: this.esp32Cfg.ntp_tz.trim(),
        ws_url: this.esp32Cfg.ws_url.trim(),
        http_base: this.esp32Cfg.http_base.trim(),
        node_id: this.esp32Cfg.node_id.trim() || node.node_id,
        tls_insecure: this.esp32Cfg.tls_insecure,
        custom_ca: this.esp32Cfg.custom_ca.trim(),
        board_rev: Number(this.esp32Cfg.board_rev) === 14 ? 14 : 13,
      };
      if (this.esp32Cfg.clear_sim_pin) {
        payload['clear_sim_pin'] = true;
      } else if (this.esp32Cfg.sim_pin.trim()) {
        payload['sim_pin'] = this.esp32Cfg.sim_pin.trim();
      }
      if (this.esp32Cfg.wifi_pass.trim()) {
        payload['wifi_pass'] = this.esp32Cfg.wifi_pass.trim();
      }
      if (this.esp32Cfg.api_key.trim()) {
        payload['api_key'] = this.esp32Cfg.api_key.trim();
      }
      if (this.esp32Cfg.clear_web_pass) {
        payload['clear_web_pass'] = true;
      } else if (trimmedWebPass) {
        payload['web_pass'] = trimmedWebPass;
      }
      if (this.esp32Cfg.rotate_ap_pass) {
        payload['rotate_ap_pass'] = true;
      }
      const res: any = await this.api.sendEsp32NodeCommand(node.node_id, 'set_config', payload, 30);
      const data = this.unwrapEsp32Result(res);
      if (data['ok'] === false) {
        this.esp32CtrlOutput.set(`Save config error: ${data['error'] || data['message'] || 'Rejected by device'}`);
        return;
      }
      this.esp32Cfg.wifi_pass = '';
      this.esp32Cfg.api_key = '';
      this.esp32Cfg.web_pass = '';
      this.esp32Cfg.clear_web_pass = false;
      this.esp32Cfg.has_web_pass = Boolean(data['has_web_pass'] ?? data['web_auth_enabled'] ?? this.esp32Cfg.has_web_pass);
      this.esp32Cfg.sim_pin = '';
      this.esp32Cfg.clear_sim_pin = false;
      this.esp32Cfg.has_sim_pin = Boolean(data['has_sim_pin'] ?? this.esp32Cfg.has_sim_pin);
      this.esp32Cfg.rotate_ap_pass = false;
      if (typeof data['ap_pass'] === 'string' && data['ap_pass']) {
        this.esp32Cfg.ap_pass = data['ap_pass'];
      }
      await this.loadEsp32Nodes();
      this.esp32CtrlOutput.set(
        `OK  Configuration saved to ESP32 NVS on ${node.node_id}\n` +
          `Active IP: ${data['local_ip'] || '—'} | DNS1: ${data['dns1'] || '—'} | DNS2: ${data['dns2'] || '—'}\n` +
          `NTP Synced: ${data['ntp_synced'] ? 'YES' : 'NO'} (${data['time_local'] || '—'})` +
          (this.esp32Cfg.ap_pass ? `\nRescue AP WPA2 Passphrase: ${this.esp32Cfg.ap_pass}` : '')
      );
      this.showToast(`Saved & applied NVS settings on ${node.node_id}`);
    } catch (e: any) {
      this.esp32CtrlOutput.set(`Save config error: ${e?.error?.detail || e?.message || 'Timeout'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async runEsp32AtCommand(): Promise<void> {
    const node = this.activeEsp32Node();
    const cmd = this.esp32AtInput.trim();
    if (!node || !cmd) return;
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(`>>> Sending AT command to ${node.node_id}: ${cmd} ...`);
    try {
      const res: any = await this.api.sendEsp32NodeCommand(
        node.node_id,
        'at',
        { command: cmd, timeout_ms: 9000 },
        25
      );
      const data = this.unwrapEsp32Result(res);
      const out = data['response'] || data['report'] || data['error'] || JSON.stringify(data, null, 2);
      const isOk = data['ok'] ?? res?.ok;
      this.esp32CtrlOutput.set(`$ ${cmd}\n${out}\n\n[Result: ${isOk ? 'OK' : 'ERROR'}]`);
    } catch (e: any) {
      this.esp32CtrlOutput.set(`AT command error: ${e?.error?.detail || e?.message || 'Timeout'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async runEsp32Ussd(): Promise<void> {
    const node = this.activeEsp32Node();
    const code = this.esp32UssdInput.trim();
    if (!node || !code) return;
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(`>>> Dialing USSD ${code} on ${node.node_id} ...`);
    try {
      const res: any = await this.api.sendEsp32NodeCommand(node.node_id, 'ussd', { code }, 30);
      const data = this.unwrapEsp32Result(res);
      this.esp32CtrlOutput.set(
        `USSD ${code}:\n${data['reply'] || data['response'] || data['error'] || JSON.stringify(data, null, 2)}`
      );
    } catch (e: any) {
      this.esp32CtrlOutput.set(`USSD error: ${e?.error?.detail || e?.message || 'Timeout'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async locateEsp32Node(node: Esp32NodeInfo, durationSec?: number): Promise<void> {
    if (!node.online) return;
    const dur = durationSec !== undefined ? durationSec : node.locating ? 0 : 20;
    this.esp32CtrlBusy.set(true);
    try {
      const res: any = await this.api.sendEsp32NodeCommand(
        node.node_id,
        'locate_blink',
        { duration_sec: dur },
        15
      );
      const data = this.unwrapEsp32Result(res);
      const msg =
        data['report'] ||
        (dur > 0
          ? `Blinking onboard LED on ${node.node_id} for ${dur}s`
          : `Stopped LED blink on ${node.node_id}`);
      if (this.activeEsp32NodeId() === node.node_id) {
        this.esp32CtrlOutput.set(String(msg));
      }
      this.showToast(String(msg));
      await this.loadEsp32Nodes();
    } catch (e: any) {
      this.showToast(`Locate failed for ${node.node_id}: ${e?.error?.detail || e?.message || 'Error'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  formatCooldownRemaining(sec?: number): string {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    if (s <= 0) return '';
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}m ${String(rem).padStart(2, '0')}s`;
  }

  async toggleEsp32ModemCooldown(node: Esp32NodeInfo, durationSec?: number): Promise<void> {
    if (!node.online) return;
    const resuming = durationSec === 0 || (durationSec === undefined && Boolean(node.modem_cooldown));
    const dur = resuming ? 0 : (durationSec ?? 300);
    this.esp32CtrlBusy.set(true);
    try {
      const res: any = await this.api.sendEsp32NodeCommand(
        node.node_id,
        resuming ? 'modem_resume' : 'modem_cooldown',
        resuming ? {} : { duration_sec: dur },
        resuming ? 40 : 25
      );
      const data = this.unwrapEsp32Result(res);
      const msg =
        data['report'] ||
        (resuming
          ? `Resuming SIM800 on ${node.node_id}`
          : `Paused SIM800 on ${node.node_id} for ${this.formatCooldownRemaining(dur) || dur + 's'}`);
      if (this.activeEsp32NodeId() === node.node_id) {
        this.esp32CtrlOutput.set(String(msg));
      }
      this.showToast(String(msg));
      await Promise.all([this.loadEsp32Nodes(), this.loadSims()]);
    } catch (e: any) {
      const verb = resuming ? 'Resume' : 'Pause';
      this.showToast(`${verb} SIM800 failed for ${node.node_id}: ${e?.error?.detail || e?.message || 'Error'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async runEsp32Diag(action: string): Promise<void> {
    const node = this.activeEsp32Node();
    if (!node) return;
    const topLevelActions = new Set(['hard_reset', 'reset_modem', 'reinit', 'reboot_esp32', 'flush_sim']);
    const isTopLevel = topLevelActions.has(action);
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(
      isTopLevel
        ? `Sending '${action}' to ${node.node_id}...`
        : `Running '${action}' on ${node.node_id} (target=${this.esp32NetTarget || 'default'})...`
    );
    try {
      const res: any = isTopLevel
        ? await this.api.sendEsp32NodeCommand(node.node_id, action, {}, 65)
        : await this.api.sendEsp32NodeCommand(
            node.node_id,
            'diag',
            { action, target: this.esp32NetTarget.trim() },
            65
          );
      const data = this.unwrapEsp32Result(res);
      let report: string;
      if (data['report']) {
        report = String(data['report']);
      } else if (action === 'flush_sim') {
        report = `Flushed SIM SMS storage on ${node.node_id}. Deleted: ${data['deleted'] ?? 0} | Used slots: ${data['sim_used'] ?? 0}/${data['sim_size'] ?? 0}`;
      } else if (action === 'hard_reset' || action === 'reset_modem' || action === 'reinit') {
        report = `SIM800 hardware reset completed on ${node.node_id}. Modem Ready: ${data['ok'] ? 'YES' : 'NO'}`;
      } else if (action === 'reboot_esp32') {
        report = `Reboot acknowledged by ${node.node_id}. ESP32 is restarting and will reconnect shortly.`;
        this.showToast(`Rebooting ${node.node_id}...`);
      } else {
        report = String(data['response'] || data['error'] || res?.detail || JSON.stringify(data, null, 2));
      }
      this.esp32CtrlOutput.set(report);
      await this.loadEsp32Nodes();
      await this.loadSims();
    } catch (e: any) {
      this.esp32CtrlOutput.set(`Command '${action}' failed: ${e?.error?.detail || e?.message || 'Timeout'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  onEsp32OtaFileSelected(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.esp32OtaFile = input?.files?.[0] || null;
  }

  async uploadAndFlashEsp32Ota(): Promise<void> {
    const node = this.activeEsp32Node();
    if (!node || !this.esp32OtaFile) return;
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(
      `Uploading ${this.esp32OtaFile.name} (${this.esp32OtaFile.size} bytes) to server & instructing ${node.node_id} to flash OTA...`
    );
    try {
      const res: any = await this.api.uploadEsp32OtaBin(node.node_id, this.esp32OtaFile);
      this.esp32CtrlOutput.set(
        `OK  OTA upload & trigger response:\n${JSON.stringify(res, null, 2)}\n\nESP32 will now download the image, flash, and reboot (~15-30s).`
      );
      this.showToast(`OTA firmware update started on ${node.node_id}`);
    } catch (e: any) {
      this.esp32CtrlOutput.set(`OTA upload error: ${e?.error?.detail || e?.message || 'Failed'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async triggerEsp32UrlOta(): Promise<void> {
    const node = this.activeEsp32Node();
    const url = this.esp32OtaUrl.trim();
    if (!node || !url) return;
    this.esp32CtrlBusy.set(true);
    this.esp32CtrlOutput.set(`Instructing ${node.node_id} to pull OTA firmware from ${url}...`);
    try {
      const payload: Record<string, unknown> = { url };
      if (url.includes('/firmware/lilygo_tcall_relay.bin') && typeof fetch !== 'undefined') {
        try {
          const mResp = await fetch('/firmware/manifest.json', { cache: 'no-store' });
          if (mResp.ok) {
            const manifest: any = await mResp.json();
            if (manifest?.app_sha256) {
              payload['sha256'] = String(manifest.app_sha256);
            }
          }
        } catch {
          // proceed without manifest sha256 if unavailable
        }
      }
      const res: any = await this.api.sendEsp32NodeCommand(node.node_id, 'ota_update', payload, 90);
      const data = this.unwrapEsp32Result(res);
      this.esp32CtrlOutput.set(JSON.stringify(data, null, 2));
      this.showToast(`OTA URL pull started on ${node.node_id}`);
    } catch (e: any) {
      this.esp32CtrlOutput.set(`OTA URL pull error: ${e?.error?.detail || e?.message || 'Failed'}`);
    } finally {
      this.esp32CtrlBusy.set(false);
    }
  }

  async refreshProfilesView(): Promise<void> {
    await this.loadSims();
    if (this.user()?.role === 'admin') {
      await this.loadEsp32Nodes();
      await this.loadAgents();
    }
  }

  private pickPreferredEsp32NodeId(boundNode?: Esp32NodeInfo): string {
    const nodes = this.esp32Nodes();
    const preferred =
      boundNode ||
      nodes.find((n) => !n.phone_id) ||
      nodes.find((n) => n.phone_id === n.node_id) ||
      nodes[0];
    return preferred?.node_id || '';
  }

  private pickPreferredAgentModem(): { agentId: string; modemKey: string; imsi: string } {
    const modems = this.agentModems();
    const preferred = modems.find((m) => !m.phone_id) || modems[0];
    return {
      agentId: preferred?.agent_id || '',
      modemKey: preferred?.modem_key || '',
      imsi: preferred?.imsi || '',
    };
  }

  async openNewProfileDrawer(preset?: {
    deviceType?: 'none' | 'agent' | 'esp32';
    esp32NodeId?: string;
    agentId?: string;
    modemKey?: string;
    imsi?: string;
  }): Promise<void> {
    if (this.user()?.role === 'admin') {
      if (this.esp32Nodes().length === 0) await this.loadEsp32Nodes();
      if (this.agentModems().length === 0) await this.loadAgents();
    }
    this.profileDrawerOrigId.set(null);
    this.profileDrawerMode.set('create');
    this.profileFormPhoneId = '';
    this.profileFormLabel = '';
    this.profileFormColor = this.presetColors[this.sims().length % this.presetColors.length].hex;
    this.profileFormImsi = preset?.imsi ?? '';
    this.profileFormForwardEnabled = true;
    this.profileFormForwardEmails = '';
    this.profileFormForwardSender = '';
    this.profileFormDeviceType = preset?.deviceType ?? 'none';
    this.profileFormAgentId = preset?.agentId ?? '';
    this.profileFormModemKey = preset?.modemKey ?? '';
    this.profileFormKeepEsp32Node = true;
    this.profileFormRemovePlaceholder = true;
    this.profileFormEsp32BoardRev = 'auto';

    if (preset?.esp32NodeId) {
      this.profileFormEsp32Mode = 'existing';
      this.profileFormEsp32NodeId = preset.esp32NodeId;
    } else if (this.esp32Nodes().length > 0) {
      this.profileFormEsp32Mode = 'existing';
      this.profileFormEsp32NodeId = this.pickPreferredEsp32NodeId();
    } else {
      this.profileFormEsp32Mode = 'new';
      this.profileFormEsp32NodeId = '';
    }
    this.profileFormInitDevType = 'none';
    this.profileFormInitEsp32NodeId = '';
    this.profileFormInitAgentId = '';
    this.profileFormInitModemKey = '';
  }

  async openProfileDrawer(
    sim: SimInfo,
    preset?: {
      deviceType?: 'none' | 'agent' | 'esp32';
      esp32NodeId?: string;
      agentId?: string;
      modemKey?: string;
      imsi?: string;
    }
  ): Promise<void> {
    if (!sim?.phone_id) return;
    if (this.user()?.role === 'admin') {
      if (this.esp32Nodes().length === 0) await this.loadEsp32Nodes();
      if (this.agentModems().length === 0) await this.loadAgents();
    }
    const currentType = this.profileDeviceType(sim);
    const boundNode = this.esp32Nodes().find(
      (n) => n.phone_id === sim.phone_id || (sim.esp32_node_id && n.node_id === sim.esp32_node_id)
    );
    const currentEspId =
      boundNode?.node_id ||
      sim.esp32_node_id ||
      (sim.device_path?.startsWith('esp32://') ? sim.device_path.slice(8) : '');

    let currentAgentId = sim.agent_id || '';
    let currentModemKey = sim.modem_key || '';
    if ((!currentAgentId || !currentModemKey) && sim.device_path?.startsWith('agent://')) {
      const rest = sim.device_path.slice(8);
      const slash = rest.indexOf('/');
      if (slash > 0) {
        currentAgentId = currentAgentId || rest.slice(0, slash);
        currentModemKey = currentModemKey || rest.slice(slash + 1);
      }
    }

    this.profileDrawerOrigId.set(sim.phone_id);
    this.profileDrawerMode.set('edit');
    this.profileFormPhoneId = sim.phone_id;
    this.profileFormLabel = sim.label || '';
    this.profileFormColor = sim.color || '#3b82f6';
    this.profileFormImsi = preset?.imsi ?? (sim.imsi || boundNode?.imsi || '');
    this.profileFormForwardEnabled = sim.forward_enabled;
    this.profileFormForwardEmails = (sim.forward_emails || []).join(', ');
    this.profileFormForwardSender = sim.forward_sender || '';

    this.profileFormDeviceType = preset?.deviceType ?? currentType;
    this.profileFormAgentId = preset?.agentId ?? currentAgentId;
    this.profileFormModemKey = preset?.modemKey ?? currentModemKey;
    this.profileFormKeepEsp32Node = true;
    this.profileFormRemovePlaceholder = true;
    this.profileFormEsp32BoardRev = 'auto';

    if (preset?.esp32NodeId) {
      this.profileFormEsp32Mode = 'existing';
      this.profileFormEsp32NodeId = preset.esp32NodeId;
    } else if (this.esp32Nodes().length > 0) {
      this.profileFormEsp32Mode = 'existing';
      this.profileFormEsp32NodeId = currentEspId || this.pickPreferredEsp32NodeId(boundNode);
    } else {
      this.profileFormEsp32Mode = 'new';
      this.profileFormEsp32NodeId = currentEspId;
    }

    this.profileFormInitDevType = currentType;
    this.profileFormInitEsp32NodeId = currentEspId;
    this.profileFormInitAgentId = currentAgentId;
    this.profileFormInitModemKey = currentModemKey;
  }

  closeProfileDrawer(): void {
    this.profileDrawerMode.set(null);
    this.profileDrawerOrigId.set(null);
  }

  setProfileFormDeviceType(dt: 'none' | 'agent' | 'esp32'): void {
    this.profileFormDeviceType = dt;
    if (dt === 'esp32' && !this.profileFormEsp32NodeId.trim()) {
      if (this.esp32Nodes().length > 0) {
        this.profileFormEsp32Mode = 'existing';
        this.profileFormEsp32NodeId = this.pickPreferredEsp32NodeId();
      } else {
        this.profileFormEsp32Mode = 'new';
      }
    } else if (dt === 'agent' && !this.profileFormAgentId.trim()) {
      const pref = this.pickPreferredAgentModem();
      if (pref.agentId) {
        this.profileFormAgentId = pref.agentId;
        this.profileFormModemKey = pref.modemKey;
        if (!this.profileFormImsi.trim() && pref.imsi) {
          this.profileFormImsi = pref.imsi;
        }
      }
    }
  }

  pickAgentModemForProfile(compoundKey: string): void {
    if (!compoundKey) return;
    const sep = compoundKey.indexOf('::');
    if (sep <= 0) return;
    const agentId = compoundKey.slice(0, sep);
    const modemKey = compoundKey.slice(sep + 2);
    const modem = this.agentModems().find((m) => m.agent_id === agentId && m.modem_key === modemKey);
    if (!modem) return;
    this.profileFormAgentId = modem.agent_id;
    this.profileFormModemKey = modem.modem_key;
    if (modem.imsi) {
      this.profileFormImsi = modem.imsi;
    }
  }

  async saveProfileDrawer(): Promise<void> {
    const mode = this.profileDrawerMode();
    if (!mode) return;
    const isAdmin = this.user()?.role === 'admin';
    const phoneId = this.profileFormPhoneId.trim();
    if (!phoneId) {
      this.showToast('Phone number is required');
      return;
    }
    if (isAdmin && this.profileFormDeviceType === 'esp32' && !this.profileFormEsp32NodeId.trim()) {
      this.showToast('Select or enter a target ESP32 Node ID');
      return;
    }
    if (
      isAdmin &&
      this.profileFormDeviceType === 'agent' &&
      (!this.profileFormAgentId.trim() || !(this.profileFormModemKey.trim() || this.profileFormImsi.trim()))
    ) {
      this.showToast('Select or enter a Go Agent ID and Modem Key (IMSI/IMEI)');
      return;
    }

    const label = this.profileFormLabel.trim() || `Profile (${phoneId})`;
    const color = this.profileFormColor || '#3b82f6';
    const imsi = this.profileFormImsi.trim();
    const forwardEmails = this.splitEmails(this.profileFormForwardEmails);
    const forwardSender = this.profileFormForwardSender.trim();

    this.systemBusy.set(true);
    try {
      if (mode === 'create') {
        await this.api.createSim({
          phone_id: phoneId,
          label,
          imsi: imsi || undefined,
          color,
          active: true,
          device_type: 'none',
        });
        if (!this.profileFormForwardEnabled || forwardEmails.length > 0 || forwardSender) {
          await this.api.updateSim(phoneId, {
            forward_enabled: this.profileFormForwardEnabled,
            forward_emails: forwardEmails,
            forward_sender: forwardSender,
          });
        }
        let devNote = '';
        if (this.profileFormDeviceType !== 'none') {
          const res = await this.submitProfileDeviceAttachment(phoneId);
          devNote = ` · attached ${res.device_type.toUpperCase()} (${res.device_path})`;
        }
        this.closeProfileDrawer();
        await this.refreshProfilesView();
        this.showToast(`Created phone profile ${phoneId}${devNote}`);
        return;
      }

      // Edit mode
      const origId = this.profileDrawerOrigId();
      if (!origId) return;
      let targetId = origId;
      let renamed = false;

      if (isAdmin && phoneId !== origId) {
        await this.api.renamePhoneProfile(origId, phoneId);
        targetId = phoneId;
        renamed = true;
        this.profileDrawerOrigId.set(targetId);
        if (this.selectedSimId() === origId) {
          this.selectedSimId.set(targetId);
        }
      }

      const updatePayload: Partial<SimInfo> = {
        label,
        color,
        forward_enabled: this.profileFormForwardEnabled,
        forward_emails: forwardEmails,
        forward_sender: forwardSender,
      };
      if (isAdmin) {
        updatePayload.imsi = imsi;
      }
      await this.api.updateSim(targetId, updatePayload);

      let devSummary = '';
      if (isAdmin) {
        const nextType = this.profileFormDeviceType;
        const nextEspId = this.profileFormEsp32NodeId.trim();
        const nextAgentId = this.profileFormAgentId.trim();
        const nextModemKey = this.profileFormModemKey.trim() || imsi;
        const deviceChanged =
          nextType !== this.profileFormInitDevType ||
          (nextType === 'esp32' && (this.profileFormEsp32Mode === 'new' || nextEspId !== this.profileFormInitEsp32NodeId)) ||
          (nextType === 'agent' && (nextAgentId !== this.profileFormInitAgentId || nextModemKey !== this.profileFormInitModemKey));

        if (deviceChanged) {
          const res = await this.submitProfileDeviceAttachment(targetId);
          devSummary =
            res.device_type === 'none'
              ? ' · detached device (messages kept)'
              : ` · attached ${res.device_type.toUpperCase()} (${res.device_path})`;
        }
      }

      this.closeProfileDrawer();
      await this.refreshProfilesView();
      const prefix = renamed ? `Renamed ${origId} → ${targetId}` : `Saved profile ${targetId}`;
      this.showToast(`${prefix}${devSummary}`);
    } catch (e: any) {
      await this.loadSims();
      this.showToast(e?.error?.detail || `Failed to save profile ${phoneId}`);
    } finally {
      this.systemBusy.set(false);
    }
  }

  private async submitProfileDeviceAttachment(phoneId: string) {
    const dtype = this.profileFormDeviceType;
    const res = await this.api.attachProfileDevice(
      phoneId,
      dtype === 'esp32'
        ? {
            device_type: 'esp32',
            esp32_node_id: this.profileFormEsp32NodeId.trim(),
            create_new_node: this.profileFormEsp32Mode === 'new',
            board_revision: this.profileFormEsp32BoardRev,
            server_origin: typeof window !== 'undefined' ? window.location.origin : undefined,
            remove_empty_placeholder: this.profileFormRemovePlaceholder,
          }
        : dtype === 'agent'
          ? {
              device_type: 'agent',
              agent_id: this.profileFormAgentId.trim(),
              modem_key: this.profileFormModemKey.trim() || this.profileFormImsi.trim(),
              imsi: this.profileFormImsi.trim() || undefined,
              keep_esp32_node: this.profileFormKeepEsp32Node,
            }
          : {
              device_type: 'none',
              keep_esp32_node: this.profileFormKeepEsp32Node,
            }
    );
    if (res.config_h || res.firmware_config_h) {
      this.esp32GeneratedConfigH.set(res.firmware_config_h || res.config_h || '');
    }
    return res;
  }

  async openAttachDevicePanel(
    sim: SimInfo,
    preset?: {
      deviceType?: 'none' | 'agent' | 'esp32';
      esp32NodeId?: string;
      agentId?: string;
      modemKey?: string;
      imsi?: string;
    }
  ): Promise<void> {
    if (!sim?.phone_id) return;
    if (this.activeTab() !== 'profiles') {
      await this.switchTab('profiles');
    }
    const currentType = this.profileDeviceType(sim);
    await this.openProfileDrawer(sim, {
      ...preset,
      deviceType: preset?.deviceType ?? (currentType === 'none' ? 'agent' : currentType),
    });
  }

  async openAttachFromEsp32Node(node: Esp32NodeInfo): Promise<void> {
    if (this.activeTab() !== 'profiles') {
      await this.switchTab('profiles');
    }
    const list = this.sims();
    if (list.length === 0) {
      await this.openNewProfileDrawer({
        deviceType: 'esp32',
        esp32NodeId: node.node_id,
        imsi: node.imsi || '',
      });
      return;
    }
    const targetSim =
      list.find((s) => s.phone_id === node.phone_id) ||
      list.find((s) => this.profileDeviceType(s) === 'none') ||
      list[0];
    await this.openProfileDrawer(targetSim, {
      deviceType: 'esp32',
      esp32NodeId: node.node_id,
    });
  }

  async openAttachFromAgentModem(modem: AgentModemInfo): Promise<void> {
    if (this.activeTab() !== 'profiles') {
      await this.switchTab('profiles');
    }
    const list = this.sims();
    if (list.length === 0) {
      await this.openNewProfileDrawer({
        deviceType: 'agent',
        agentId: modem.agent_id,
        modemKey: modem.modem_key,
        imsi: modem.imsi || '',
      });
      return;
    }
    const targetSim =
      list.find((s) => s.phone_id === modem.phone_id) ||
      list.find((s) => this.profileDeviceType(s) === 'none') ||
      list[0];
    await this.openProfileDrawer(targetSim, {
      deviceType: 'agent',
      agentId: modem.agent_id,
      modemKey: modem.modem_key,
      imsi: modem.imsi || targetSim.imsi || '',
    });
  }

  async deleteSimWorker(sim: SimInfo): Promise<void> {
    if (!sim?.phone_id) return;
    if (
      !confirm(
        `Delete phone profile "${sim.phone_id}" (${sim.label || sim.phone_id})?\n\n` +
          `This stops its dispatcher worker, unbinds any attached device, and deletes the profile from inventory (existing SMS history is preserved).`
      )
    ) {
      return;
    }
    this.systemBusy.set(true);
    try {
      await this.api.deleteSim(sim.phone_id);
      if (this.profileDrawerOrigId() === sim.phone_id) {
        this.closeProfileDrawer();
      }
      if (this.selectedSimId() === sim.phone_id) {
        this.selectedSimId.set('');
      }
      await this.loadSims();
      if (this.user()?.role === 'admin') {
        await this.loadEsp32Nodes();
        await this.loadAgents();
      }
      if (this.activeTab() === 'system') {
        await this.loadSystemOverview();
      }
      this.showToast(`Deleted phone profile ${sim.phone_id}`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || `Failed to delete phone profile ${sim.phone_id}`);
    } finally {
      this.systemBusy.set(false);
    }
  }

  async runSimServiceAction(phoneId: string, action: SimServiceAction): Promise<void> {
    this.systemBusy.set(true);
    try {
      const res = await this.api.simServiceAction(phoneId, action);
      await this.loadSims();
      if (this.activeTab() === 'system') {
        await this.loadSystemOverview();
        if (this.logSource === `sim:${phoneId}` || this.logSource === 'all') {
          await this.loadSystemLogs();
        }
      }
      this.showToast(`SIM ${phoneId}: service ${action} → ${res.service_active} (${res.service_substate})`);
    } catch (e: any) {
      this.showToast(e?.error?.detail || `Service ${action} failed for ${phoneId}`);
    } finally {
      this.systemBusy.set(false);
    }
  }

  async openSimLogs(phoneId: string): Promise<void> {
    this.logSource = `sim:${phoneId}`;
    this.systemTab.set('logs');
    if (this.activeTab() !== 'system') {
      await this.switchTab('system');
    } else {
      await this.loadSystemLogs();
    }
  }

  async loadSystemLogs(): Promise<void> {
    try {
      const res = await this.api.getSystemLogs(this.logSource, this.logLines);
      this.systemLogsContent.set(res.content || '(No log entries)');
    } catch (e: any) {
      this.systemLogsContent.set(`Failed to load logs: ${e?.error?.detail || e?.message || 'Error'}`);
    }
  }

  async loadUsers(): Promise<void> {
    const list = await this.api.listUsers();
    this.managedUsers.set(list);
  }

  toggleNewUserSim(phoneId: string): void {
    const cur = this.newUserSims();
    if (cur.includes(phoneId)) {
      this.newUserSims.set(cur.filter((x) => x !== phoneId));
    } else {
      this.newUserSims.set([...cur, phoneId]);
    }
  }

  async createNewUser(): Promise<void> {
    if (!this.newUserUsername.trim() || this.newUserPassword.length < 10) {
      this.showToast('Username and a password of at least 10 chars are required');
      return;
    }
    try {
      await this.api.createUser({
        username: this.newUserUsername.trim(),
        password: this.newUserPassword,
        role: this.newUserRole,
        allowed_sims: this.newUserSims(),
      });
      this.newUserUsername = '';
      this.newUserPassword = '';
      this.newUserSims.set([]);
      await this.loadUsers();
      this.showToast('User created');
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to create user');
    }
  }

  async toggleManagedUserSim(u: ManagedUser, phoneId: string): Promise<void> {
    const next = u.allowed_sims.includes(phoneId)
      ? u.allowed_sims.filter((x) => x !== phoneId)
      : [...u.allowed_sims, phoneId];
    await this.api.updateUser(u.id, { allowed_sims: next });
    await this.loadUsers();
    this.showToast(`Updated SIM access for ${u.username}`);
  }

  async removeUser(u: ManagedUser): Promise<void> {
    await this.api.deleteUser(u.id);
    await this.loadUsers();
    this.showToast(`Deleted user ${u.username}`);
  }

  async updateOwnPassword(): Promise<void> {
    try {
      const res = await this.api.changePassword(this.curPass, this.newPass);
      this.curPass = '';
      this.newPass = '';
      const revoked = res?.revoked_sessions ?? 0;
      this.showToast(
        revoked > 0 ? `Password updated (${revoked} other session(s) signed out)` : 'Password updated'
      );
      void this.refreshPushStatus();
      void this.loadSecurityAudit();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to update password');
    }
  }

  async loadMfaStatus(): Promise<void> {
    try {
      const st = await this.api.getMfaStatus();
      this.mfaEnabled.set(Boolean(st.enabled));
      this.mfaBackupRemaining.set(Number(st.backup_codes_remaining || 0));
    } catch {
      // ignore
    }
  }

  async startMfaSetup(): Promise<void> {
    this.mfaBusy.set(true);
    this.mfaNewBackupCodes.set([]);
    try {
      const res = await this.api.setupMfa();
      this.mfaSetupData.set(res);
      this.mfaVerifyCode = '';
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to start 2FA setup');
    } finally {
      this.mfaBusy.set(false);
    }
  }

  async confirmEnableMfa(): Promise<void> {
    this.mfaBusy.set(true);
    try {
      const res = await this.api.enableMfa(this.mfaVerifyCode.trim());
      this.mfaEnabled.set(true);
      this.mfaSetupData.set(null);
      this.mfaVerifyCode = '';
      this.mfaNewBackupCodes.set(res.backup_codes || []);
      this.mfaBackupRemaining.set((res.backup_codes || []).length);
      this.showToast('2FA enabled! Save your recovery backup codes now.');
      void this.loadUsers();
      void this.loadSecurityAudit();
      void this.refreshPushStatus();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Invalid 2FA verification code');
    } finally {
      this.mfaBusy.set(false);
    }
  }

  async confirmDisableMfa(): Promise<void> {
    this.mfaBusy.set(true);
    try {
      await this.api.disableMfa(this.mfaDisablePassword, this.mfaDisableCode.trim());
      this.mfaEnabled.set(false);
      this.mfaBackupRemaining.set(0);
      this.mfaNewBackupCodes.set([]);
      this.mfaDisablePassword = '';
      this.mfaDisableCode = '';
      this.showToast('2FA disabled');
      void this.loadUsers();
      void this.loadSecurityAudit();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to disable 2FA');
    } finally {
      this.mfaBusy.set(false);
    }
  }

  async adminResetUserMfa(u: ManagedUser): Promise<void> {
    if (!confirm(`Reset 2FA and sign out all sessions for '${u.username}'?`)) return;
    try {
      await this.api.resetUserMfa(u.id);
      this.showToast(`2FA reset for ${u.username}`);
      await this.loadUsers();
      void this.loadSecurityAudit();
    } catch (e: any) {
      this.showToast(e?.error?.detail || 'Failed to reset 2FA');
    }
  }

  async loadSecurityAudit(): Promise<void> {
    if (this.user()?.role !== 'admin') return;
    try {
      const res = await this.api.listSecurityAudit(100);
      this.securityAuditItems.set(res.items || []);
    } catch {
      // ignore
    }
  }

  formatTime(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const p = (n: number) => String(n).padStart(2, '0');
    return (
      `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ` +
      `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    );
  }

  /** Compact list timestamp: HH:mm today, MM-DD this year, otherwise YYYY-MM-DD. */
  formatShortTime(iso: string | null | undefined, now: Date = new Date()): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const p = (n: number) => String(n).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) return `${p(d.getHours())}:${p(d.getMinutes())}`;
    if (d.getFullYear() === now.getFullYear()) return `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
}
