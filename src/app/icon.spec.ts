import { describe, it, expect, beforeAll } from 'vitest';
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { ICONS, Icon } from './icon';

describe('Icon', () => {
  beforeAll(() => {
    try {
      TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // already initialized
    }
  });

  it('renders a monochrome 16px stroke SVG with SVG-namespaced paths', () => {
    const fixture = TestBed.createComponent(Icon);
    fixture.componentRef.setInput('name', 'search');
    fixture.detectChanges();

    const svg = fixture.nativeElement.querySelector('svg') as SVGSVGElement;
    expect(svg.getAttribute('width')).toBe('16');
    expect(svg.getAttribute('height')).toBe('16');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.getAttribute('stroke')).toBe('currentColor');

    const paths = svg.querySelectorAll('path');
    expect(paths.length).toBe(ICONS['search'].length);
    expect(paths[0].namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(fixture.nativeElement.getAttribute('aria-hidden')).toBe('true');
  });

  it('honours size/stroke inputs and renders nothing for unknown names', () => {
    const fixture = TestBed.createComponent(Icon);
    fixture.componentRef.setInput('name', 'does-not-exist');
    fixture.componentRef.setInput('size', 14);
    fixture.componentRef.setInput('stroke', 2);
    fixture.detectChanges();

    const svg = fixture.nativeElement.querySelector('svg') as SVGSVGElement;
    expect(svg.getAttribute('width')).toBe('14');
    expect(svg.getAttribute('stroke-width')).toBe('2');
    expect(svg.querySelectorAll('path').length).toBe(0);
  });

  it('only contains well-formed path data', () => {
    for (const [name, paths] of Object.entries(ICONS)) {
      expect(paths.length, name).toBeGreaterThan(0);
      for (const d of paths) {
        expect(d, name).toMatch(/^[Mm][\d\s.,\-MmLlHhVvCcSsQqTtAaZz]+$/);
      }
    }
  });
});
