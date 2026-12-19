import {build} from 'esbuild';
import path from 'node:path';
const args=process.argv.slice(2),index=args.indexOf('--phone-root');
if(index<0||!args[index+1])throw Error('--phone-root required');
const root=path.resolve(args[index+1]);
await build({entryPoints:[path.join(root,'scripts/phase8-android-probe.ts')],outfile:path.join(root,'android/app/src/androidTest/assets/phase8-android-probe.js'),bundle:true,format:'iife',platform:'browser',target:'es2022',legalComments:'inline'});
console.log('Bundled Phase 8 controlled probe into instrumentation assets only.');
