// Fixture transport only. Android's compiled installer + real Studio package, framing and mock staging.
import { makeAimFixtures } from '../../lib/aim-sync-fixture.mjs';
import { build } from 'esbuild';
import { MSG, encodeFrame, FrameParser, jsonBytes } from '../../../src/studio/transfer/protocol.ts';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { join, delimiter } from 'node:path';
import { mkdtempSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const work='.local/p1prep', javabin=join(process.env.JAVA_HOME,'bin');
const classes=join(work,'android-out/app/intermediates/javac/debug/compileDebugJavaWithJavac/classes');
const dest=mkdtempSync(join(work,'fixture-'));
const path=[classes,process.env.TEST_JSON_JAR,dest].join(delimiter);
execFileSync(join(javabin,'javac'),['-cp',path,'-d',dest,'scripts/phase1/bench/AntpFixture.java']);
const buildResult=await build({entryPoints:['src/studio/transfer/mockDevice.ts'],bundle:true,
  write:false,platform:'node',format:'esm',plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/roles[\\/]registry$/},()=>({path:'roles',namespace:'empty'}));
    b.onLoad({filter:/.*/,namespace:'empty'},()=>({contents:'export const rolePack=id=>undefined;'}));
  }}]});
const {MockDevice,simulatedInfo}=await import('data:text/javascript;base64,'+Buffer.from(buildResult.outputFiles[0].contents).toString('base64'));
const fixtures=await makeAimFixtures({includePackages:true});
for (const {mode,revision,package:pkg} of fixtures) {
  if(revision!==1)continue;
  test('Studio to Android JVM to simulated installer: '+mode, {timeout:30000}, async()=>{
    const info=simulatedInfo({fw:'9.0.3',audio:{in:true,out:true,codecs:['pcm_s16le','mp3']}});
    Object.assign(info.storage,{mounted:true,metadataReady:true});
    const mock=new MockDevice(info);
    const child=spawn(join(javabin,'java'),['-cp',path,'com.malvin.anthonyconsole.AntpFixture',
      pkg.sha256,pkg.manifest.assistantId],{stdio:['pipe','pipe','inherit'],timeout:25000});
    const exit=once(child,'exit');
    try{
      child.stdin.write(Buffer.from(pkg.bytes).toString('base64')+'\n');
      let seq=0;
      for await (const line of createInterface({input:child.stdout})){
        const frame=Buffer.from(line,'base64');
        const [request]=new FrameParser().push(frame);
        assert.equal(request.seq,seq++ & 255);
        const answer=await new Promise((ok,fail)=>{mock.setReceiver(ok);mock.write(frame).catch(fail);});
        const [reply]=new FrameParser().push(answer);
        assert.equal(reply.type,request.type+128);
        // Studio's generic mock uses seq=0 and a short STATUS. The actual firmware echoes
        // the transaction sequence and uses deviceInfoJson for both HELLO and STATUS.
        const payload=reply.type===MSG.STATUS_ACK?jsonBytes(mock.info):reply.payload;
        child.stdin.write(Buffer.from(encodeFrame(reply.type,request.seq,payload)).toString('base64')+'\n');
      }
      assert.equal((await exit)[0],0);
      assert.deepEqual(Buffer.from(mock.active),Buffer.from(pkg.bytes));
      assert.equal(mock.info.installed.sha256,pkg.sha256);
      console.log(mode,pkg.bytes.length,'bytes,',seq,'frames');
    }finally{child.stdin.end();await mock.close();}
  });
}
