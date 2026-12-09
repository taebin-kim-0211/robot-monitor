// Run after every upstream mirror refresh, so the user's quote service stays selected.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const root = new URL('../dist/',import.meta.url);
const metaPath = new URL('data/meta.json',root);
const meta = JSON.parse(await readFile(metaPath,'utf8'));
meta.live.relayConfig = 'https://taebin-kim-0211.github.io/cybersecurity-monitor/data/relay.json';
await writeFile(metaPath,JSON.stringify(meta));
await writeFile(new URL('data/relay.json',root),JSON.stringify({url:'https://54-116-244-40.sslip.io/live.json'}));
const relay = await readFile(new URL('../public/lib/relay.js',import.meta.url),'utf8');
await writeFile(new URL('lib/relay.js',root),relay);
const hash = createHash('sha256').update(relay).digest('hex').slice(0,12);
const feedPath = new URL('lib/quote-feed.js',root);
const feed = await readFile(feedPath,'utf8');
if (!feed.includes('./relay.js')) throw new Error('Upstream quote feed changed; review relay integration before publishing.');
await writeFile(feedPath,feed.replace(/\.\/relay\.js(?:\?[^"']*)?/g,`./relay.js?v=${hash}`));
// Invalidate the complete import chain, including browsers caching the old relay validator.
async function refreshImports(dir) {
  for (const entry of await readdir(dir,{withFileTypes:true})) {
    const path = new URL(entry.name+(entry.isDirectory()?'/':''),dir);
    if (entry.isDirectory()) await refreshImports(path);
    else if (/\.(js|html)$/.test(entry.name)) {
      const text = await readFile(path,'utf8');
      await writeFile(path,text.replace(/(\.js\?v=[a-f0-9]+)(?:-aws-[a-f0-9]+)?/g,`$1-aws-${hash}`));
    }
  }
}
await refreshImports(root);
console.log('Configured dedicated AWS quote relay; retained historical/cloud fallback data.');
