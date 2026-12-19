import {build} from 'esbuild';
import path from 'node:path';
const args=process.argv.slice(2),at=args.indexOf('--phone-root');if(at<0||!args[at+1])throw Error('--phone-root required');
const root=path.resolve(args[at+1]);
await build({entryPoints:[path.join(root,'scripts/phase4-android-probe.ts')],outfile:path.join(root,'android/app/src/androidTest/assets/phase4-intelligence-probe.js'),bundle:true,format:'iife',platform:'browser',target:'es2022',legalComments:'inline'});
console.log('Bundled unchanged AISDK engines and controlled AIM test into instrumentation assets only.');
