import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const workerPath = resolve('cf/worker-with-site.js');
const homepagePath = resolve('index.html');
let worker = await readFile(workerPath, 'utf8');
const homepage = await readFile(homepagePath, 'utf8');
const serviceWorker = await readFile(resolve('sw.js'), 'utf8');

const marker = 'const ASSETS =';
const markerAt = worker.indexOf(marker);
const objectStart = worker.indexOf('{', markerAt + marker.length);
if (markerAt < 0 || objectStart < 0) {
  throw new Error('Could not locate the Cloudflare Worker ASSETS object.');
}

let depth = 0;
let quoted = false;
let escaped = false;
let objectEnd = -1;

for (let i = objectStart; i < worker.length; i += 1) {
  const character = worker[i];
  if (quoted) {
    if (escaped) escaped = false;
    else if (character === '\\') escaped = true;
    else if (character === '"') quoted = false;
    continue;
  }
  if (character === '"') {
    quoted = true;
    continue;
  }
  if (character === '{') depth += 1;
  else if (character === '}') {
    depth -= 1;
    if (depth === 0) {
      objectEnd = i;
      break;
    }
  }
}

if (objectEnd < 0) {
  throw new Error('Could not find the end of the Cloudflare Worker ASSETS object.');
}

let assets;
try {
  assets = JSON.parse(worker.slice(objectStart, objectEnd + 1));
} catch (error) {
  throw new Error('Cloudflare Worker ASSETS object is not valid JSON: ' + error.message);
}

if (!Array.isArray(assets['/index.html']) || assets['/index.html'].length !== 2) {
  throw new Error('The embedded /index.html asset is missing or has an unexpected format.');
}

// Every page the Worker serves is embedded from its own file, so the live site cannot drift from the repo.
const pages = [['/index.html', 'index.html'], ['/option2.html', 'option2.html'], ['/signals-bots.html', 'signals-bots.html'], ['/synthesis.html', 'synthesis.html'], ['/crypto.html', 'crypto.html'], ['/legal.html', 'legal.html'], ['/whitepaper.html', 'whitepaper.html']];
let changed = [];
for (const [route, file] of pages) {
  let text;
  try { text = await readFile(resolve(file), 'utf8'); } catch (e) { continue; }
  if (!assets[route] || assets[route][1] !== text) { assets[route] = ['text/html; charset=utf-8', text]; changed.push(route); }
}
let output = worker;
if (changed.length) {
  output = worker.slice(0, objectStart) + JSON.stringify(assets) + worker.slice(objectEnd + 1);
}

const pwaMarker = 'const PWA =';
const pwaMarkerAt = output.indexOf(pwaMarker);
if (pwaMarkerAt < 0) {
  throw new Error('Could not locate the embedded Cloudflare Worker PWA assets.');
}
const pwaSource = output.slice(pwaMarkerAt);
const swEntryPattern = /(['"]\/sw\.js['"]\s*:\s*\['application\/javascript; charset=utf-8',\s*)("(?:\\.|[^"\\])*")(?=\s*\])/s;
const swEntry = swEntryPattern.exec(pwaSource);
if (!swEntry) {
  throw new Error('Could not locate the embedded /sw.js PWA asset.');
}
let pwaChanged = false;
if (JSON.parse(swEntry[2]) !== serviceWorker) {
  const replacement = swEntry[1] + JSON.stringify(serviceWorker);
  output = output.slice(0, pwaMarkerAt) + pwaSource.replace(swEntry[0], replacement);
  pwaChanged = true;
}

const artPath = resolve('signals-bots-illustrations.svg');
const artSvg = await readFile(artPath, 'utf8');
const artBase64 = Buffer.from(artSvg, 'utf8').toString('base64');
const pwaIndex = output.indexOf('const PWA =');
const nextPwaDecl = output.indexOf('const perfBtX', pwaIndex);
const pwaClose = nextPwaDecl >= 0 ? output.lastIndexOf('}', nextPwaDecl) : -1;
if (pwaIndex < 0 || pwaClose < 0) throw new Error('Could not locate the PWA asset map for the Signals & Bots illustration sprite.');
const artKey = "'/signals-bots-illustrations.svg':";
const artEntry = artKey + " ['image/svg+xml; charset=utf-8', '', " + JSON.stringify(artBase64) + "]";
const existingArt = output.indexOf(artKey, pwaIndex);
if (existingArt >= 0) {
  const entryEnd = output.indexOf(']', existingArt);
  if (entryEnd < 0) throw new Error('Could not locate the existing Signals & Bots illustration entry.');
  output = output.slice(0, existingArt) + artEntry + output.slice(entryEnd + 1);
} else {
  const prefix = output.slice(0, pwaClose).replace(/\\s*$/, '');
  const separator = prefix.endsWith('{') ? '' : ',';
  output = prefix + separator + ' ' + artEntry + ' ' + output.slice(pwaClose);
}

const aiArtPath = resolve('signals-bots-ai-art.webp');
const aiArtBuffer = await readFile(aiArtPath);
const aiArtBase64 = aiArtBuffer.toString('base64');
const pwaIndex2 = output.indexOf('const PWA =');
const nextPwaDecl2 = output.indexOf('const perfBtX', pwaIndex2);
const pwaClose2 = nextPwaDecl2 >= 0 ? output.lastIndexOf('}', nextPwaDecl2) : -1;
if (pwaIndex2 < 0 || pwaClose2 < 0) throw new Error('Could not locate the PWA map for the AI illustration asset.');
const aiArtKey = "'/signals-bots-ai-art.webp':";
const aiArtEntry = aiArtKey + " ['image/webp', '', " + JSON.stringify(aiArtBase64) + "]";
const existingAiArt = output.indexOf(aiArtKey, pwaIndex2);
if (existingAiArt >= 0) {
  const aiArtEnd = output.indexOf(']', existingAiArt);
  if (aiArtEnd < 0) throw new Error('Could not locate the existing AI illustration entry.');
  output = output.slice(0, existingAiArt) + aiArtEntry + output.slice(aiArtEnd + 1);
} else {
  const aiArtPrefix = output.slice(0, pwaClose2).replace(/\\s*$/, '');
  const aiArtSeparator = aiArtPrefix.endsWith('{') ? '' : ',';
  output = aiArtPrefix + aiArtSeparator + ' ' + aiArtEntry + ' ' + output.slice(pwaClose2);
}
pwaChanged = true;

if (changed.length || pwaChanged) {
  await writeFile(workerPath, output, 'utf8');
  const parts = [];
  if (changed.length) parts.push('pages: ' + changed.join(', '));
  if (pwaChanged) parts.push('PWA: /sw.js');
  process.stdout.write('Synced into cf/worker-with-site.js: ' + parts.join('; ') + '\n');
} else {
  process.stdout.write('Cloudflare Worker page and PWA assets are already in sync.\\n');
}
