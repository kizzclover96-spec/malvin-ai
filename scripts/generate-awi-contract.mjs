import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {AWI_RESULT_SCHEMA,AWI_CONTRACT} from '../src/studio/awi/schema.ts';
for(const [file,value]of [['docs/schemas/alex-awi-result-v1.schema.json',AWI_RESULT_SCHEMA],['docs/schemas/alex-awi-contract-v1.json',AWI_CONTRACT]]){
  const contents=JSON.stringify(value,null,2)+'\n';if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==contents)throw Error(file+' is stale');}
  else{await mkdir('docs/schemas',{recursive:true});await writeFile(file,contents);}
}console.log('AWI schema and host contract match versioned source.');
