import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {AISDK_MANIFEST} from '../src/studio/aisdk/manifest.ts';
import {INTELLIGENCE_RESOURCES} from '../src/studio/intelligence/resources.ts';
import {BUNDLED_KNOWLEDGE_CATALOG} from '../src/studio/ake/bundled.ts';
const speech=JSON.parse(await readFile('docs/benchmarks/milestone-6-speech-resources.json','utf8'));
const roleFolders=(await readdir('src/roles',{withFileTypes:true})).filter(d=>d.isDirectory()&&d.name.endsWith('-Role')).map(d=>d.name).sort();
const voiceFolders=(await readdir('src/voices',{withFileTypes:true})).filter(d=>d.isDirectory()&&d.name.endsWith('-Voice')).map(d=>d.name).sort();
const inventory={schemaVersion:1,scope:'Universal resource cross-reference, not AIM, not a download authorization',
  alr:INTELLIGENCE_RESOURCES,
  knowledge:BUNDLED_KNOWLEDGE_CATALOG,
  speech:speech.resources,
  roles:{source:'src/roles/*-Role/manifest.json',folders:roleFolders,personalizedOnlyByExistingRoleId:true},
  voices:{source:'src/voices/*-Voice',folders:voiceFolders,completenessAuthority:'scripts/validate-voices.mjs',unifiedDynamicIdentityApproved:false},
  nativeDistributionApproved:false};
for(const [file,value] of [['docs/schemas/alex-aisdk-v1.json',AISDK_MANIFEST],['docs/schemas/alex-runtime-resource-inventory-v1.json',inventory]]){
  const text=JSON.stringify(value,null,2)+'\n';if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==text)throw Error('SDK/resource descriptor drift: '+file);}else{await mkdir('docs/schemas',{recursive:true});await writeFile(file,text);}}
console.log('SDK and universal resource descriptors match source.');
