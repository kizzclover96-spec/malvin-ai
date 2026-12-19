import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {PROJECTION_PATHS,COMMAND_FIELDS,RULE_FIELDS} from '../src/studio/aim/projection.ts';
import {createIntelligenceManifest} from '../supabase/functions/_shared/intelligence-manifest.ts';
import {makeAimFixtures} from './lib/aim-sync-fixture.mjs';
const args=process.argv.slice(2),check=args.includes('--check');
const get=k=>{const i=args.indexOf(k);if(i<0||!args[i+1])throw Error(`${k} is required`);return path.resolve(args[i+1]);};
const phone=get('--phone-root'),firmware=get('--firmware-root');
const aim=await readFile('supabase/functions/_shared/intelligence-manifest.ts','utf8'),projection=await readFile('src/studio/aim/projection.ts','utf8');
const neuralframe=await readFile('supabase/functions/_shared/neuralframe.ts','utf8');
const generated=text=>`// Generated from Malvin Studio. Edit the primary source and run sync-aim-contracts.mjs.\n// Source SHA-256: ${createHash('sha256').update(text).digest('hex')}\n`+text;
const fixtures=await makeAimFixtures();
const outputs=[
 [path.join(phone,'src/aim/intelligence-manifest.ts'),generated(aim)],
 [path.join(phone,'src/aim/projection.ts'),generated(projection).replaceAll('../../../supabase/functions/_shared/intelligence-manifest.ts','./intelligence-manifest.ts').replaceAll('../../../supabase/functions/_shared/neuralframe.ts','./neuralframe.ts')],
 [path.join(phone,'src/aim/neuralframe.ts'),generated(neuralframe)],
 [path.join(phone,'src/aim/simulation-fixtures.json'),JSON.stringify(fixtures,null,2)+'\n'],
 [path.join(firmware,'Phase3AimProjectionFields.h'),'// Generated from the existing ANTP/AIM projection whitelist.\n#pragma once\n'+
   [['PHASE3_PROJECTION_PATHS',PROJECTION_PATHS],['PHASE3_COMMAND_FIELDS',COMMAND_FIELDS],['PHASE3_RULE_FIELDS',RULE_FIELDS],['PHASE3_AIM_TEMPLATES',['basic','spindle_0_2','spindle_0_3'].map(m=>JSON.stringify(createIntelligenceManifest(m)))]].map(([name,values])=>'static const char* const '+name+'[]={\n'+values.map(p=>'  '+JSON.stringify(p)+',').join('\n')+'\n};\n').join('')],
];
for(const [file,text] of outputs){if(check){if(await readFile(file,'utf8')!==text)throw Error('Contract drift: '+file);}else{await mkdir(path.dirname(file),{recursive:true});await writeFile(file,text);}}
console.log(`${check?'Verified':'Generated'} shared AIM contracts and six real-ANTP synthetic fixtures.`);
for(const f of fixtures)console.log(`${f.mode} revision ${f.revision}: ${f.antpBytes} ANTP bytes -> ${f.projectionBytes} projection bytes`);
