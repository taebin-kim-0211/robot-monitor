import { readFile, writeFile, mkdir, cp, mkdtemp, rm } from 'node:fs/promises';
import { resolve, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Mirror only publicly served site files. No private data or API keys are used.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = new URL('https://naiveinvestment.github.io/cybersecurity-monitor/');
const files = JSON.parse((await readFile(join(root, 'public-mirror-files.json'), 'utf8')).replace(/^\uFEFF/, ''));
const stage = await mkdtemp(join(root, '.mirror-stage-'));
if (!resolve(stage).startsWith(root + sep + '.mirror-stage-')) throw new Error('Invalid staging path');
const queue = [...new Set(files)];
const seen = new Set(queue);
let completed = 0;

function localReference(ref, parent) {
  if (!ref || ref.startsWith('#') || /^(data|mailto|javascript):/i.test(ref)) return null;
  const url = new URL(ref, new URL(parent, origin));
  if (url.origin !== origin.origin || !url.pathname.startsWith(origin.pathname)) return null;
  const relative = decodeURIComponent(url.pathname.slice(origin.pathname.length));
  if (!relative || relative.includes('..') || relative.includes('\\') || !/\.(html|css|js|json|svg|png|ico|woff2?|txt)$/i.test(relative)) return null;
  return relative;
}

try {
  while (queue.length) {
    if (seen.size > 600) throw new Error('Unexpected number of upstream assets');
    const batch = queue.splice(0, 8);
    const results = await Promise.allSettled(batch.map(async path => {
      if (path.startsWith('/') || path.split('/').includes('..') || path.includes('\\')) throw new Error(`Unsafe path: ${path}`);
      const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(45000), cache: 'no-store' });
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      if (Number(response.headers.get('content-length')) > 25000000) throw new Error(`Unexpectedly large file: ${path}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 25000000) throw new Error(`Unexpectedly large file: ${path}`);
      if (/\.(js|json|css)$/i.test(path) && /^\s*<!doctype html/i.test(bytes.toString('utf8', 0, 80))) throw new Error(`HTML returned for ${path}`);
      if (path.endsWith('.json')) JSON.parse(bytes.toString('utf8'));
      const target = join(stage, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      const expression = path.endsWith('.html') ? /(?:src|href)=["']([^"']+)["']/g
        : path.endsWith('.js') ? /(?:from\s*|import\s*\()["'](\.[^"']+)["']/g : null;
      if (expression) {
        for (const match of bytes.toString('utf8').matchAll(expression)) {
          const found = localReference(match[1], path);
          if (found && !seen.has(found)) { seen.add(found); queue.push(found); }
        }
      }
      completed++;
    }));
    const failed = results.filter(result => result.status === 'rejected');
    if (failed.length) throw new AggregateError(failed.map(result => result.reason), 'Refresh failed; the included snapshot is unchanged.');
  }
  for (const page of ['index.html', 'quantum.html', 'news.html', 'positions.html', 'events.html', 'market-composition.html']) {
    if (!(await readFile(join(stage, page), 'utf8')).includes('<html')) throw new Error(`Invalid page: ${page}`);
  }
  await cp(stage, join(root, 'dist'), { recursive: true });
  console.log(`Refreshed ${completed} public files from ${origin}`);
} finally {
  if (!resolve(stage).startsWith(root + sep + '.mirror-stage-')) throw new Error('Invalid cleanup path');
  await rm(stage, { recursive: true, force: true });
}
