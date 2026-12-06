import 'server-only';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Prompt template engine. Same three passes, in the same order, as the
 * OpenMAIC loader (see NOTICE): snippet inclusion, non-nested
 * {{#if flag}} blocks, then {{var}} interpolation.
 */

const ROOT = path.join(process.cwd(), 'lib', 'prompts');
const cache = new Map<string, string>();

function readFile(rel: string): string {
  const hit = cache.get(rel);
  if (hit !== undefined && process.env.NODE_ENV === 'production') return hit;
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  cache.set(rel, text);
  return text;
}

const CDN = 'https://cdn.jsdelivr.net/npm';
export const INTERACTIVE_LIBRARY_PROMPT = [
  '## Available libraries',
  'The deployment provides the libraries below. When a page needs one of them, load it from the URL listed here, exactly as written. Load only libraries the page needs. Initialize classic-script libraries after their load event, or after DOMContentLoaded when using defer.',
  `- katex 0.16.38: ${CDN}/katex@0.16.38/dist/katex.min.js`,
  `- three 0.160.0: ${CDN}/three@0.160.0/build/three.module.js`,
  `- chart.js 4.4.8: ${CDN}/chart.js@4.4.8/dist/chart.umd.min.js`,
  `- @tailwindcss/browser 4.1.18: ${CDN}/@tailwindcss/browser@4.1.18/dist/index.global.js`,
  `- Three.js addons import-map prefix: ${CDN}/three@0.160.0/examples/jsm/`,
  'For Three.js use an import map with "three" and "three/addons/" set to the URLs above. Tailwind uses the v4 browser runtime, not the legacy v3 Play CDN API. The platform handles KaTeX automatically when math delimiters occur in page text; do not load or call KaTeX yourself.',
].join('\n');

const SPECIAL: Record<string, string> = {
  interactiveLibraryAllowlist: INTERACTIVE_LIBRARY_PROMPT,
  threeModuleUrl: `${CDN}/three@0.160.0/build/three.module.js`,
  threeAddonsUrl: `${CDN}/three@0.160.0/examples/jsm/`,
};

function processSnippets(text: string, depth = 0): string {
  if (depth > 4) return text;
  return text.replace(/\{\{snippet:([\w-]+)\}\}/g, (_m, name: string) => {
    try {
      return processSnippets(readFile(`snippets/${name}.md`).trim(), depth + 1);
    } catch {
      return '';
    }
  });
}

function processConditionalBlocks(text: string, vars: Record<string, unknown>): string {
  return text.replace(/\{\{#if (\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_m, flag: string, body: string) =>
    vars[flag] ? body : '',
  );
}

function interpolateVariables(text: string, vars: Record<string, unknown>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (m, key: string) => {
    const v = key in vars ? vars[key] : SPECIAL[key];
    if (v === undefined) return m;
    if (v === null) return '';
    if (typeof v === 'object') return JSON.stringify(v, null, 2);
    return String(v);
  });
}

export function renderTemplate(raw: string, vars: Record<string, unknown>): string {
  return interpolateVariables(processConditionalBlocks(processSnippets(raw), vars), vars).trim();
}

export function buildPrompt(id: string, vars: Record<string, unknown>): { system: string; user: string } {
  return {
    system: renderTemplate(readFile(`templates/${id}/system.md`), vars),
    user: renderTemplate(readFile(`templates/${id}/user.md`), vars),
  };
}
