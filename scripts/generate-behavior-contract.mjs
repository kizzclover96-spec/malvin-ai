import {readFile,writeFile} from 'node:fs/promises';
import {ADAPTIVE_BEHAVIOR_CONTRACT} from '../src/studio/behavior/schema.ts';
const file='docs/schemas/alex-adaptive-behavior-v1.json',text=JSON.stringify(ADAPTIVE_BEHAVIOR_CONTRACT,null,2)+'\n';
if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==text)throw Error('Adaptive/behavior contract drift');}else await writeFile(file,text);
console.log('Adaptive/behavior contract '+(process.argv.includes('--check')?'matches source.':'generated.'));
