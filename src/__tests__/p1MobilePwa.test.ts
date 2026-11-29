import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveInitialViewMode } from '@/store/useUIStore';

const ROOT = process.cwd();

describe('P1-5..P1-8 — Fondations mobiles, responsive 1280px et PWA léger', () => {
  it('autorise le zoom utilisateur dans index.html et déclare viewport-fit=cover', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');
    expect(html).not.toContain('user-scalable=no');
    expect(html).not.toContain('maximum-scale=1.0');
  });

  it('adapte la vue initiale selon la largeur (plan2d < 1280 px, split >= 1280 px)', () => {
    expect(resolveInitialViewMode(390)).toBe('plan2d');
    expect(resolveInitialViewMode(767)).toBe('plan2d');
    expect(resolveInitialViewMode(768)).toBe('plan2d');
    expect(resolveInitialViewMode(1024)).toBe('plan2d');
    expect(resolveInitialViewMode(1279)).toBe('plan2d');
    expect(resolveInitialViewMode(1280)).toBe('split');
    expect(resolveInitialViewMode(1440)).toBe('split');
  });

  it('applique les safe-area insets, les inputs >= 16px sur tactile et retire Inter non bundlée', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src', 'index.css'), 'utf8');
    expect(css).toContain('env(safe-area-inset-top)');
    expect(css).toContain('env(safe-area-inset-bottom)');
    expect(css).toContain('font-size: max(16px, 1rem)');
    expect(css).not.toContain('"Inter"');
  });

  it('ne précache pas le HDRI 1.5 Mo dans sw.js et plafonne le cache runtime', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
    expect(sw).not.toContain('atelier_daylight_1k.hdr');
    expect(sw).toContain('RUNTIME_CACHE_NAME');
    expect(sw).toContain('MAX_RUNTIME_ENTRIES');
  });
});
