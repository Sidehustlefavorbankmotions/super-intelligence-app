import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const workerPath = resolve('cf/worker-with-site.js');
const homepagePath = resolve('index.html');
const worker = await readFile(workerPath, 'utf8');
const homepage = await readFile(homepagePath, 'utf8');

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
    else if (character === '\\\\') escaped = true;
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

if (assets['/index.html'][1] === homepage) {
  process.stdout.write('Cloudflare Worker homepage asset is already in sync.\\n');
} else {
  assets['/index.html'][1] = homepage;
  const updated = worker.slice(0, objectStart) + JSON.stringify(assets) + worker.slice(objectEnd + 1);
  await writeFile(workerPath, updated, 'utf8');
  process.stdout.write('Synced root index.html into cf/worker-with-site.js.\\n');
}
