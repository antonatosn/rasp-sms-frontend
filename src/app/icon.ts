import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * Monochrome stroke icon set (24-unit grid, rendered at 16px by default).
 *
 * Every glyph is expressed as a list of SVG path `d` strings so a single
 * `<path>` loop can render all of them. Shapes follow the Lucide icon
 * geometry (ISC licensed) and inherit `currentColor`.
 */
const RECT = (x: number, y: number, w: number, h: number, r = 2): string =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1-${r}-${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r}-${r}z`;
const CIRCLE = (cx: number, cy: number, r: number): string =>
  `M${cx + r} ${cy}a${r} ${r} 0 1 1-${2 * r} 0a${r} ${r} 0 1 1 ${2 * r} 0z`;

export const ICONS: Record<string, string[]> = {
  'activity': ['M22 12h-4l-3 9L9 3l-3 9H2'],
  'alert': ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3', 'M12 9v4', 'M12 17h.01'],
  'arrow-down-left': ['M17 7 7 17', 'M17 17H7V7'],
  'arrow-left': ['m12 19-7-7 7-7', 'M19 12H5'],
  'arrow-left-right': ['M8 3 4 7l4 4', 'M4 7h16', 'm16 21 4-4-4-4', 'M20 17H4'],
  'arrow-up-right': ['M7 7h10v10', 'M7 17 17 7'],
  'battery': [RECT(2, 7, 16, 10), 'M22 11v2'],
  'bell': ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  'brand': [
    'M5.5 5.25H18.5C19.33 5.25 20 5.92 20 6.75V15.75C20 16.58 19.33 17.25 18.5 17.25H10.2L6.25 20.1V17.25H5.5C4.67 17.25 4 16.58 4 15.75V6.75C4 5.92 4.67 5.25 5.5 5.25Z',
    'M7.75 9.25L10.35 11.4L7.75 13.55',
    'M12.1 13.5H15.9',
  ],
  'check': ['M20 6 9 17l-5-5'],
  'check-check': ['M18 6 7 17l-5-5', 'm22 10-7.5 7.5L13 16'],
  'chevron-down': ['m6 9 6 6 6-6'],
  'chevron-left': ['m15 18-6-6 6-6'],
  'chevron-right': ['m9 18 6-6-6-6'],
  'chevron-up': ['m18 15-6-6-6 6'],
  'clock': [CIRCLE(12, 12, 10), 'M12 6v6l4 2'],
  'copy': [RECT(8, 8, 14, 14), 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'],
  'cpu': [RECT(4, 4, 16, 16), 'M9 9h6v6H9z', 'M15 2v2', 'M15 20v2', 'M2 15h2', 'M2 9h2', 'M20 15h2', 'M20 9h2', 'M9 2v2', 'M9 20v2'],
  'download': ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'],
  'eraser': ['m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21', 'M22 21H7', 'm5 11 9 9'],
  'file-text': ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8'],
  'filter': ['M22 3H2l8 9.46V19l4 2v-8.54L22 3z'],
  'globe': [CIRCLE(12, 12, 10), 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 'M2 12h20'],
  'hash': ['M4 9h16', 'M4 15h16', 'M10 3 8 21', 'M16 3l-2 18'],
  'inbox': ['M22 12h-6l-2 3h-4l-2-3H2', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'],
  'info': [CIRCLE(12, 12, 10), 'M12 16v-4', 'M12 8h.01'],
  'key': ['m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4', 'm21 2-9.6 9.6', CIRCLE(7.5, 15.5, 5.5)],
  'link': ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
  'log-out': ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
  'logs': ['M13 12h8', 'M13 18h8', 'M13 6h8', 'M3 12h1', 'M3 18h1', 'M3 6h1', 'M8 12h1', 'M8 18h1', 'M8 6h1'],
  'mail': [RECT(2, 4, 20, 16), 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'],
  'menu': ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  'message': ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
  'moon': ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'],
  'more': ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  'panel-right': [RECT(3, 3, 18, 18), 'M15 3v18'],
  'pencil': ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z', 'm15 5 4 4'],
  'phone': [
    'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z',
  ],
  'play': ['m6 3 14 9-14 9V3z'],
  'plug': ['M12 22v-5', 'M9 8V2', 'M15 8V2', 'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z'],
  'plus': ['M5 12h14', 'M12 5v14'],
  'power': ['M12 2v10', 'M18.4 6.6a9 9 0 1 1-12.77.04'],
  'refresh': ['M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8', 'M21 3v5h-5'],
  'rotate-ccw': ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  'save': [
    'M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
    'M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7',
    'M7 3v4a1 1 0 0 0 1 1h7',
  ],
  'search': [CIRCLE(11, 11, 8), 'm21 21-4.3-4.3'],
  'send': ['m22 2-7 20-4-9-9-4Z', 'M22 2 11 13'],
  'server': [RECT(2, 2, 20, 8), RECT(2, 14, 20, 8), 'M6 6h.01', 'M6 18h.01'],
  'settings': ['M21 4h-7', 'M10 4H3', 'M21 12h-9', 'M8 12H3', 'M21 20h-5', 'M12 20H3', 'M14 2v4', 'M8 10v4', 'M16 18v4'],
  'signal': ['M2 20h.01', 'M7 20v-4', 'M12 20v-8', 'M17 20V8', 'M22 4v16'],
  'smartphone': [RECT(5, 2, 14, 20), 'M12 18h.01'],
  'square-check': [RECT(3, 3, 18, 18), 'm9 12 2 2 4-4'],
  'sun': [
    CIRCLE(12, 12, 4),
    'M12 2v2', 'M12 20v2', 'm4.93 4.93 1.41 1.41', 'm17.66 17.66 1.41 1.41',
    'M2 12h2', 'M20 12h2', 'm6.34 17.66-1.41 1.41', 'm19.07 4.93-1.41 1.41',
  ],
  'terminal': ['m4 17 6-6-6-6', 'M12 19h8'],
  'trash': ['M3 6h18', 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6', 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'],
  'upload': ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm17 8-5-5-5 5', 'M12 3v12'],
  'user': ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', CIRCLE(12, 7, 4)],
  'users': ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', CIRCLE(9, 7, 4), 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  'wifi': ['M12 20h.01', 'M2 8.82a15 15 0 0 1 20 0', 'M5 12.86a10 10 0 0 1 14 0', 'M8.5 16.43a5 5 0 0 1 7 0'],
  'x': ['M18 6 6 18', 'm6 6 12 12'],
  'zap': ['M13 2 3 14h9l-1 8 10-12h-9l1-8z'],
};

@Component({
  selector: 'app-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'icon', 'aria-hidden': 'true' },
  template: `<svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    focusable="false"
    [attr.width]="size"
    [attr.height]="size"
    [attr.stroke-width]="stroke"
  >@for (d of paths; track $index) {<path [attr.d]="d" />}@if (name === 'brand') {<circle cx="16.4" cy="8.9" r="1.55" fill="#10b981" stroke="none" />}</svg>`,
})
export class Icon {
  // Decorator inputs (rather than signal inputs) keep the component usable under JIT in unit tests.
  @Input({ required: true }) name = '';
  @Input() size = 16;
  @Input() stroke = 1.75;

  get paths(): string[] {
    return ICONS[this.name] ?? [];
  }
}
