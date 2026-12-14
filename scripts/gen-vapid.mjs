// Run once: node scripts/gen-vapid.mjs
// Add the two printed values as Cloudflare Worker secrets. Never commit them.
import { webcrypto as c } from 'node:crypto';
const k = await c.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pub = Buffer.from(await c.subtle.exportKey('raw', k.publicKey)).toString('base64url');
const jwk = await c.subtle.exportKey('jwk', k.privateKey);
console.log('VAPID_PUBLIC=' + pub);
console.log('VAPID_PRIVATE_JWK=' + JSON.stringify(jwk));
