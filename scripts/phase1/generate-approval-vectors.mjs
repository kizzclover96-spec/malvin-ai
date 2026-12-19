import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const key = publicKey.export({ type: 'spki', format: 'der' }), utc = 1797000000000;
function body(tag, size) { const b=Buffer.alloc(size);b.write(tag);b.fill(0x11,8,24);b.fill(0x22,24,40);b.writeBigUInt64BE(1n,40);b.fill(0x77,48,80);b.writeBigUInt64BE(BigInt(utc-1000),size-16);b.writeBigUInt64BE(BigInt(utc+119000),size-8);return b; }
const install=body('BOOTINS1',132);install.fill(0x88,80,112);install.writeUInt32BE(4096,112);
const cap=body('BOOTCAP1',108);cap.writeBigUInt64BE(7n,80);cap.writeUInt32BE(0x11,88);
const badCap=Buffer.from(cap);badCap.writeUInt32BE(0x08,88);
const values={ADMIN_KEY:key,ADMIN_PIN:createHash('sha256').update(key).digest(),INSTALL_BODY:install,INSTALL_SIG:sign('sha256',install,privateKey),CAP_BODY:cap,CAP_SIG:sign('sha256',cap,privateKey),BAD_CAP_BODY:badCap,BAD_CAP_SIG:sign('sha256',badCap,privateKey)};
writeFileSync(process.argv[2],`#pragma once\nstatic const long long UTC=${utc}LL;\n`+Object.entries(values).map(([name,value])=>`static const unsigned char ${name}[]={${[...value].join(',')}};\n`).join(''),{flag:'wx'});
// Test-only private key existed in process memory, never serialized or distributed.
