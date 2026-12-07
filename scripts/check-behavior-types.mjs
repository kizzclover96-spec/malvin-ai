import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
const require=createRequire(import.meta.url);
let file=process.env.MALVIN_TYPESCRIPT_PATH;
if(!file){try{file=require.resolve('typescript');}catch{file='C:/Users/kizzc/Ale-X_app/node_modules/typescript/lib/typescript.js';}}
if(!existsSync(file))throw Error('Set MALVIN_TYPESCRIPT_PATH to an installed TypeScript compiler; no dependencies are downloaded.');
const ts=require(file),options={noEmit:true,strict:true,skipLibCheck:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,jsx:ts.JsxEmit.ReactJSX,allowImportingTsExtensions:true,resolveJsonModule:true,esModuleInterop:true,types:['vite/client']};
const program=ts.createProgram(['vite-env.d.ts','src/studio/aisdk/index.ts','src/studio/aic/studio.ts','src/pages/assistant/panels/TestPanel.tsx'],options);
const diagnostics=ts.getPreEmitDiagnostics(program);
if(diagnostics.length){console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCanonicalFileName:f=>f,getCurrentDirectory:()=>process.cwd(),getNewLine:()=> '\n'}));process.exitCode=1;}
else console.log(`PASS strict TypeScript ${ts.version}; ${program.getSourceFiles().length} source/library files inspected, no emit.`);
