import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {SPEECH_CONTRACT} from '../src/studio/speech/schema.ts';
await mkdir('docs/schemas',{recursive:true});const text=JSON.stringify(SPEECH_CONTRACT,null,2)+'\n',file='docs/schemas/alex-speech-contract-v1.json';
if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==text)throw Error('Speech contract drift');}else await writeFile(file,text);
console.log('Speech host contract '+(process.argv.includes('--check')?'matches source.':'generated.'));
