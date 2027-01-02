import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { appConfig } from './app.config';

describe('CSRF / XSRF HttpClient Configuration', () => {
  beforeAll(() => {
    try {
      TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // already initialized
    }
  });

  let http: HttpClient;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    document.cookie = 'XSRF-TOKEN=test-xsrf-token-value; path=/';
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('attaches X-XSRF-TOKEN header from XSRF-TOKEN cookie on mutating /api requests', () => {
    http.post('/api/auth/logout', {}).subscribe();
    const postReq = httpTesting.expectOne('/api/auth/logout');
    expect(postReq.request.headers.get('X-XSRF-TOKEN')).toBe('test-xsrf-token-value');
    postReq.flush({ ok: true });

    http.patch('/api/sims/1000000001', { label: 'SIM 1' }).subscribe();
    const patchReq = httpTesting.expectOne('/api/sims/1000000001');
    expect(patchReq.request.headers.get('X-XSRF-TOKEN')).toBe('test-xsrf-token-value');
    patchReq.flush({ ok: true });

    http.put('/api/system/sims/1000000001/device', { device_type: 'none' }).subscribe();
    const putReq = httpTesting.expectOne('/api/system/sims/1000000001/device');
    expect(putReq.request.headers.get('X-XSRF-TOKEN')).toBe('test-xsrf-token-value');
    putReq.flush({ ok: true });

    http.delete('/api/users/2').subscribe();
    const delReq = httpTesting.expectOne('/api/users/2');
    expect(delReq.request.headers.get('X-XSRF-TOKEN')).toBe('test-xsrf-token-value');
    delReq.flush({ ok: true });
  });

  it('does not attach X-XSRF-TOKEN header on safe GET requests', () => {
    http.get('/api/auth/me').subscribe();
    const getReq = httpTesting.expectOne('/api/auth/me');
    expect(getReq.request.headers.has('X-XSRF-TOKEN')).toBe(false);
    getReq.flush({ id: 1, username: 'admin', role: 'admin', allowed_sims: [] });
  });
});
