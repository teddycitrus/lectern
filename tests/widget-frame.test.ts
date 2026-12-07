import { describe, expect, it } from 'vitest';
import { prepareWidgetHtml, STORAGE_SHIM } from '@/lib/widget-frame';

describe('prepareWidgetHtml', () => {
  it('puts the storage shim before any widget script in <head>', () => {
    const out = prepareWidgetHtml('<!DOCTYPE html><html><head><script src="https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js"></script></head><body></body></html>');
    expect(out.indexOf(STORAGE_SHIM)).toBeGreaterThan(-1);
    expect(out.indexOf(STORAGE_SHIM)).toBeLessThan(out.indexOf('pyodide.js'));
  });
  it('adds a head when the document has none', () => {
    expect(prepareWidgetHtml('<html><body>x</body></html>')).toBe(`<html><head>${STORAGE_SHIM}</head><body>x</body></html>`);
  });
  it('prepends to fragments and never injects twice', () => {
    const once = prepareWidgetHtml('<div>x</div>');
    expect(once.startsWith(STORAGE_SHIM)).toBe(true);
    expect(prepareWidgetHtml(once)).toBe(once);
  });
  it('replaces storage that throws with working in-memory storage', () => {
    const win: Record<string, unknown> = {};
    const blocked = () => { throw new Error('SecurityError'); };
    Object.defineProperty(win, 'localStorage', { get: blocked, configurable: true });
    Object.defineProperty(win, 'sessionStorage', { get: blocked, configurable: true });
    const doc = {};
    Object.defineProperty(doc, 'cookie', { get: blocked, set: blocked, configurable: true });
    const body = STORAGE_SHIM.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    new Function('window', 'document', body)(win, doc);
    const ss = win.sessionStorage as Storage;
    ss.setItem('k', 1 as unknown as string);
    expect(ss.getItem('k')).toBe('1');
    expect(ss.length).toBe(1);
    expect((win.localStorage as Storage).getItem('missing')).toBeNull();
    (doc as { cookie: string }).cookie = 'a=1';
    expect((doc as { cookie: string }).cookie).toBe('a=1');
  });
});
