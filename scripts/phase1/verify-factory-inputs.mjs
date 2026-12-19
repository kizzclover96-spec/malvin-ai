// Operator-only. Never embeds authority secrets, device keys or Firebase records in an app.
import { readFileSync,writeFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import { bytes,b64,hash,publicRoot,validateDevice } from './authority-core.mjs';
import { resolve,dirname } from 'node:path';
const [directory, device, reviewedOwnerPin, reviewedTimePin, reviewedDevicePin, destination]=process.argv.slice(2);
if(!destination)throw Error('directory, device ID, reviewed enrollment/time/device pins and new public output required');
const json=name=>JSON.parse(readFileSync(resolve(directory,name),'utf8'));
const roots=json('public-roots.json');
const now=Date.now(),pins=new Set();
function distinct(pin){if(pins.has(pin)) throw Error('Identity reuse');pins.add(pin);}
if(roots.version!==1||roots.developmentOnly!==true)throw Error('Reviewed development inputs only');
for(const [role,pin] of [['owner',reviewedOwnerPin],['time',reviewedTimePin]]){
  if(!publicRoot(roots[role]).pin.equals(bytes(pin,32)))throw Error('Root does not match independently reviewed pin');
  distinct(pin);
}
function certificate(raw,tls=false){
  const c=new X509Certificate(raw);
  if(!c.verify(c.publicKey)||c.signatureAlgorithmOid!=='1.2.840.10045.4.3.2'||c.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
     now<Date.parse(c.validFrom)||now+122000>Date.parse(c.validTo)||(tls&&!c.checkIP('127.0.0.1')))throw Error('Invalid public certificate');
  distinct(hash(c.publicKey.export({type:'spki',format:'der'})).toString('hex'));
  return c.raw.toString('base64');
}
let previous;
const result={version:1,developmentOnly:true,device,enrollment:reviewedOwnerPin,time:reviewedTimePin};
for(const role of ['factory','time']){
  const file=resolve(directory,role+'.json'),config=json(role+'.json');
  const matches=config.devices.filter(d=>d.device===device);
  if(config.role!==role||!config.developmentOnly||config.clockTrust!=='operator-reviewed-host-clock'||matches.length!==1||
    resolve(dirname(file),config.publicRoots)!==resolve(directory,'public-roots.json'))throw Error('Unreviewed authority or device');
  const entry=matches[0];validateDevice(entry);
  const ledger=json(config.ledger);
  if(ledger.version!==1||!ledger.devices||typeof ledger.devices!=='object'||Array.isArray(ledger.devices)||Object.hasOwn(ledger.devices,device))
    throw Error('Factory preflight requires an unused device ledger. Existing devices require operator recovery.');
  if(entry.revoked||entry.deviceIdentity!==reviewedDevicePin)throw Error('Revoked or wrong device');
  if(previous){
    for(const field of ['device','owner','admin','phone','recovery','timeKey','firebaseUid','certificate','deviceIdentity'])
      if(entry[field]!==previous[field])throw Error('Authority catalogs differ');
  }else{
    result.deviceCertificate=certificate(b64(entry.certificate,1536));
    result.owner=entry.owner;
    for(const f of ['admin','recovery','phone','timeKey'])distinct(entry[f]);
  }
  previous=entry;
  result[role+'Tls']=certificate(readFileSync(resolve(dirname(file),config.tls.cert)),true);
}
const data=Buffer.from(JSON.stringify(result));
writeFileSync(destination,data,{flag:'wx'});
console.log('Public native trust file SHA-256 for independent verification:',hash(data).toString('hex'));
