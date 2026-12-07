import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {AKE_CONTRACT,ALE_CONTRACT} from '../src/studio/ake/schema.ts';
await mkdir('docs/schemas',{recursive:true});
for(const [name,value] of [['alex-ake-contract-v1.json',AKE_CONTRACT],['alex-ale-contract-v1.json',ALE_CONTRACT]]){
 const text=JSON.stringify(value,null,2)+'\n',file='docs/schemas/'+name;
 if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==text)throw Error('Contract drift: '+name);}else await writeFile(file,text);
}
console.log('AKE/ALE versioned host contracts '+(process.argv.includes('--check')?'match source.':'generated.'));
