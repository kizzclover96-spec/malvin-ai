// Public-only factory build input. Never reads a private-key file or changes firmware in place.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash, createPublicKey } from 'node:crypto';
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node prepare-public-roots.mjs public-roots.json isolated/Phase1FactoryAnchors.h');
const roots = JSON.parse(readFileSync(input, 'utf8'));
const pins = ['owner', 'time'].map((role) => {
  const source = roots[role]; if (!source || Object.keys(source).sort().join(',') !== 'sha256,spki') throw new Error('Public metadata only');
  const spki = Buffer.from(source.spki, 'base64'), key = createPublicKey({ key: spki, type: 'spki', format: 'der' });
  if (spki.length !== 91 || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1' || createHash('sha256').update(spki).digest('hex') !== source.sha256) throw new Error('Invalid public root');
  return source.sha256;
});
if (pins[0] === pins[1]) throw new Error('Distinct authority roots required');
const array = (hex) => [...Buffer.from(hex, 'hex')].map((n) => '0x' + n.toString(16).padStart(2, '0')).join(',');
writeFileSync(output, `#pragma once\n// Public SPKI SHA-256 pins only. ${roots.developmentOnly ? 'DEVELOPMENT ONLY; not production trust.' : 'Requires approved factory build.'}\n#define ALEX_PHASE1_FACTORY_ANCHORS 1\nstatic const unsigned char PHASE1_FACTORY_OWNER_ROOT[32]={${array(pins[0])}};\nstatic const unsigned char PHASE1_FACTORY_TIME_ROOT[32]={${array(pins[1])}};\n`, { flag: 'wx' });
console.log('Public-only header prepared; existing output was not overwritten.');
