// Offline manufacturing preparation only. Produces a SENSITIVE, unencrypted input CSV
// for the official Espressif NVS encryption tool; never flashes or burns eFuses.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { X509Certificate, createPublicKey } from 'node:crypto';
import { bytes, keyPair, hash, b64 } from './authority-core.mjs';
const [layoutPath, publicRootsPath, identityPath, outputPath] = process.argv.slice(2);
if (!outputPath || !isAbsolute(outputPath) || !relative(process.cwd(), resolve(outputPath)).startsWith('..')) throw new Error('Sensitive factory CSV output must be outside source.');
const spec = JSON.parse(readFileSync(layoutPath, 'utf8')), roots = JSON.parse(readFileSync(publicRootsPath, 'utf8')), identity = JSON.parse(readFileSync(identityPath, 'utf8'));
if (spec.version !== 1 || spec.target !== 'esp32s3-xtensa' || roots.version !== 1 || roots.developmentOnly !== true || identity.developmentOnly !== true) throw new Error('Development-only target layout, roots and identity required. Production provisioning needs separate approval.');
const layout = spec.layout;
if (!Number.isSafeInteger(layout.recordBytes) || layout.recordBytes < 3000 || layout.recordBytes > 8192) throw new Error('Invalid target layout');
const certificate = new X509Certificate(b64(identity.certificate, 1536));
if (typeof identity.privateKey !== 'string' || !isAbsolute(identity.privateKey) || !relative(process.cwd(), resolve(identity.privateKey)).startsWith('..')) throw new Error('Device private key must remain outside source.');
const key = keyPair(readFileSync(identity.privateKey)), encodedKey = key.privateKey.export({ type: 'pkcs8', format: 'der' });
if (encodedKey.length > 512 || certificate.signatureAlgorithmOid !== '1.2.840.10045.4.3.2' || !certificate.verify(certificate.publicKey) || !key.publicKey.equals(certificate.publicKey.export({ type: 'spki', format: 'der' }))) throw new Error('Self-signed matching P256/SHA256 device identity required (Node 24.9+).');
const record = Buffer.alloc(layout.recordBytes);
const put = (field, value) => {
  const offset = layout[field]; if (!Number.isSafeInteger(offset) || offset < 0 || offset + value.length > record.length) throw new Error('Invalid field layout');
  value.copy(record, offset);
};
const u16 = (n) => {const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
for (const role of ['owner','time']) {
  const root = roots[role], spki = b64(root.spki, 91), publicKey = createPublicKey({ key: spki, type: 'spki', format: 'der' });
  if (publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1' || hash(spki).toString('hex') !== root.sha256) throw new Error('Invalid public root');
  put(role+'Root', bytes(root.sha256,32));
}
if (roots.owner.sha256 === roots.time.sha256) throw new Error('Separate authorities required');
put('version',Buffer.from([1,0,0,0]));put('device',bytes(identity.device,16));put('deviceIdentity',hash(certificate.raw));
put('certificateSize',u16(certificate.raw.length));put('keySize',u16(encodedKey.length));put('certificate',certificate.raw);put('key',encodedKey);
try { writeFileSync(outputPath,`key,type,encoding,value\nphase1,namespace,,\nrecord,data,base64,${record.toString('base64')}\n`,{flag:'wx',mode:0o600}); }
finally { record.fill(0);encodedKey.fill(0); }
console.log('Prepared development-only sensitive factory CSV outside source. Encrypt with the official NVS generator; no provisioning performed.');
