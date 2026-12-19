import { generateKeyPairSync, createHash } from 'node:crypto';
import { writeFileSync, readdirSync } from 'node:fs';
import { resolve, relative, join } from 'node:path';
import { execFileSync } from 'node:child_process';
const directory = resolve(process.argv[2] ?? '.');
if (!relative(process.cwd(), directory).startsWith('..') || readdirSync(directory).length) throw new Error('Empty protected directory outside source required');
const roots = { version: 1, developmentOnly: true };
for (const role of ['owner', 'time']) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  writeFileSync(join(directory, `${role}-private.pem`), privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 });
  roots[role] = { spki: spki.toString('base64'), sha256: createHash('sha256').update(spki).digest('hex') };
}
writeFileSync(join(directory, 'public-roots.json'), JSON.stringify(roots, null, 2), { flag: 'wx' });
for (const role of ['factory','time']) {
  const tls={cert:role+'.crt',key:role+'-tls.pem'};
  const openssl=process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl';
  execFileSync(openssl,['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes',
    '-sha256','-days','30','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1',
    '-keyout',join(directory,tls.key),'-out',join(directory,tls.cert)],{stdio:'ignore',timeout:15000});
  writeFileSync(join(directory,role+'-ledger.json'),JSON.stringify({version:1,floor:0,devices:{}}),{flag:'wx',mode:0o600});
  writeFileSync(join(directory,role+'.json'),JSON.stringify({developmentOnly:true,role,tls,clockTrust:'UNREVIEWED',privateKey:(role==='factory'?'owner':'time')+'-private.pem',publicRoots:'public-roots.json',ledger:role+'-ledger.json',devices:[]},null,2),{flag:'wx',mode:0o600});
}
