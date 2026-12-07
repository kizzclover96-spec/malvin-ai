import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {AMI_COMMAND_SCHEMA} from '../src/studio/ami/schema.ts';
const file='docs/schemas/alex-ami-command-v1.schema.json';const value=JSON.stringify(AMI_COMMAND_SCHEMA,null,2)+'\n';
if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==value)throw Error('AMI command schema is stale');}
else{await mkdir('docs/schemas',{recursive:true});await writeFile(file,value);}
console.log('AMI command schema matches versioned source.');
