// Actual Chromium UI + real loopback HTTP. Default: synthetic inference fixture.
// --real-model uses the separately running pinned 0.5B runtime on loopback 8189.
// Neither path is a Firebase login or phone integration test.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

const origin = 'http://127.0.0.1:5188';
const realModel = process.argv.includes('--real-model');
let behavior = 'ok', modelRequests = 0, cancellations = 0;
const server = await createServer({
  define: { 'import.meta.env.VITE_ALEX_LOCAL_REASONING_URL': JSON.stringify(realModel ? 'http://127.0.0.1:8189' : origin),
    'import.meta.env.VITE_ALEX_LOCAL_MODEL_ID': JSON.stringify('qwen2.5-0.5b-instruct-q4-k-m') },
  server: { host: '127.0.0.1', port: 5188, strictPort: true, hmr: false }, logLevel: 'error',
  plugins: [{ name: 'intelligence-preview-fixture', enforce: 'pre',
    resolveId(id, importer) {
      if (importer?.endsWith('/aic/studio.ts') && id === '../supabase') return '\0no-cloud';
    },
    load(id) { if (id === '\0no-cloud') return 'export async function chatWithCloud(){window.unexpectedCloudCalls=(window.unexpectedCloudCalls||0)+1;throw Error("No cloud in this UI test")}' ; },
    configureServer(vite) {
      vite.middlewares.use(async (req, res, next) => {
        if (req.url?.startsWith('/v1/')) {
          modelRequests++;
          if (behavior === 'slow') { res.on('close', () => { if (!res.writableFinished) cancellations++; }); return; }
          res.setHeader('Content-Type', 'application/json');
          if (behavior === 'fail') { res.statusCode = 503; res.end('{}'); return; }
          res.end(JSON.stringify(req.url === '/v1/models' ? { data: [{ id: 'qwen2.5-0.5b-instruct-q4-k-m' }] }
            : { choices: [{ message: { content: 'Synthetic browser runtime answer' } }] })); return;
        }
        if (req.url !== '/__intelligence-preview') return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(await vite.transformIndexHtml(req.url, `<html><body><main id="test"></main><script type="module">
          import React from 'react'; import {createRoot} from 'react-dom/client';
          import Panel from '/src/pages/assistant/panels/TestPanel.tsx';
          import {defaultConfig} from '/src/studio/defaults.ts';
          const root=createRoot(document.getElementById('test')); let run=0;
          window.mountPreview=mode=>{const c=defaultConfig();c.intelligenceModeId=mode;c.intelligence={basic:'basic',spindle_0_2:'advanced',spindle_0_3:'connected'}[mode];
            root.render(React.createElement(Panel,{key:++run,config:c,accountId:'synthetic-preview',clips:new Map()}));};
          window.stopPreview=()=>root.unmount(); window.mountPreview('spindle_0_2');
        </script></body></html>`));
      });
    },
  }],
});
await server.listen();
const temp = await realpath(os.tmpdir());
const profile = await mkdtemp(path.join(temp, 'alex-preview-test-'));
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new','--remote-debugging-pipe','--no-first-run','--disable-background-networking','--disable-sync',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore','ignore','pipe','pipe','pipe'], windowsHide: true });
const closed = new Promise(resolve => browser.once('exit', resolve));
const pending = new Map(), errors = [];
const networkTrace=new Map();
let serial = 0, buffer = '', session;
function send(method, params = {}, sessionId = session) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timeout')); }, 20000);
    pending.set(id, response => { clearTimeout(timer); response.error ? reject(Error(method + ' failed')) : resolve(response.result); });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}
browser.stdio[4].setEncoding('utf8');
browser.stdio[4].on('data', data => {
  buffer += data; let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const response = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
    if (response.id) { pending.get(response.id)?.(response); pending.delete(response.id); }
    if (response.method === 'Runtime.exceptionThrown') errors.push(response.params.exceptionDetails.exception?.description || response.params.exceptionDetails.text);
    if(response.method==='Network.requestWillBeSent')networkTrace.set(response.params.requestId,{path:new URL(response.params.request.url).pathname,started:Date.now(),done:false});
    if(response.method==='Network.loadingFinished'||response.method==='Network.loadingFailed'){const row=networkTrace.get(response.params.requestId);if(row){row.done=true;row.wallMs=Date.now()-row.started;row.error=response.params.errorText??null;}}
  }
});
const evaluate = async expression => {
  const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
  return response.result.value;
};
const wait = async predicate => {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (errors.length) throw Error(errors.join('\n'));
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Preview test timed out');
};
const submit = async text => {
  await evaluate(`(()=>{const input=document.querySelector('input[aria-label=Message]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await wait(() => evaluate('!document.querySelector("button[type=submit]").disabled'));
  const point = await evaluate('(()=>{const r=document.querySelector("button[type=submit]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
};
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await send('Page.navigate', { url: origin + '/__intelligence-preview' });
  const bootstrap=Date.now();
  await wait(() => evaluate('!!document.querySelector("input[aria-label=Message]")'));
  console.log('Chromium module bootstrap:',Date.now()-bootstrap,'ms');
  if (realModel) {
    await submit('Write a fictional scene about a clockwork bird in no more than 25 words.');
    await wait(() => evaluate('document.body.innerText.includes("Local · local_reasoning")'));
    assert.equal(modelRequests, 0, 'real model test must not reach synthetic model fixture');
    assert.equal(await evaluate('window.unexpectedCloudCalls||0'), 0);
    assert.equal(errors.length, 0);
    console.log('PASS actual Chromium Preview renders a real local model answer through Studio AIC; cloud calls=0');
    console.log(await evaluate('document.querySelector("[aria-live=polite]").innerText'));
  } else {
  await evaluate('(()=>{const s=document.querySelector("select[aria-label=\\"Behavior preview context\\"]");s.value="unusual";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Preview style").click()');
  await wait(()=>evaluate('document.body.innerText.includes("surprised ·")'));
  console.log('PASS actual behavior preview renders contextual expression metadata without a model call');
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Reset behavior").click()');
  await wait(()=>evaluate('!document.body.innerText.includes("surprised ·")'));
  assert.equal(modelRequests,0);
  console.log('PASS actual behavior reset clears temporary style state without network inference');
  await evaluate('document.querySelector("button[aria-label=\\"Simulated expressions\\"]").click()');
  await wait(()=>evaluate('document.querySelector("button[aria-label=\\"Simulated expressions\\"]").getAttribute("aria-checked")==="false"'));
  await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Preview style").click()');
  await wait(()=>evaluate('document.body.innerText.includes("neutral · neutral")'));
  console.log('PASS actual behavior disablement produces neutral style and remains owner controlled');
  // Deliberately network-only recognizer fixture: actual UI must decline it before construction.
  await evaluate('void Object.defineProperty(window,"SpeechRecognition",{configurable:true,value:class {constructor(){window.unexpectedSpeechConstructors=(window.unexpectedSpeechConstructors||0)+1;}}})');
  const micPoint=await evaluate('(()=>{const r=document.querySelector("button[aria-label=\\"Speak to Ale-X\\"]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...micPoint});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...micPoint});
  await wait(()=>evaluate('document.body.innerText.includes("Network recognition was not started")'));
  assert.equal(await evaluate('window.unexpectedSpeechConstructors||0'),0);
  console.log('PASS actual Preview declines the network-only recognition fixture before construction');
  await submit('define fraction');
  await wait(() => evaluate('document.body.innerText.includes("AKE_EVIDENCE_READY")'));
  assert.equal(modelRequests,0);
  console.log('PASS actual Preview answers installed offline knowledge with provenance and no model request');
  await submit('convert 1 ft to m');
  await wait(() => evaluate('document.body.innerText.includes("0.3048 m")'));
  assert.equal(modelRequests,0);
  console.log('PASS actual Preview deterministic ALE conversion bypasses the model');
  // This suite targets ALR lifecycle, now use a creative intent outside AKE retrieval.
  await submit('Write a fictional scene about a clockwork bird');
  await wait(() => evaluate('document.body.innerText.includes("Synthetic browser runtime answer")'));
  assert.ok(await evaluate('document.body.innerText.includes("local_reasoning")'));
  assert.equal(modelRequests, 2);
  console.log('PASS actual Preview submit reaches configured loopback adapter and renders its labelled synthetic answer');
  const before = modelRequests;
  await submit('what is 5 plus 7');
  await wait(() => evaluate('document.body.innerText.includes("offline.calculate") && !document.body.innerText.includes("Processing…")'));
  assert.equal(modelRequests, before);
  console.log('PASS supported arithmetic stays deterministic without a model request');
  behavior = 'fail'; await evaluate("window.mountPreview('spindle_0_3')");
  await wait(() => evaluate('!document.body.innerText.includes("Synthetic browser runtime answer")'));
  await submit('Write a fictional scene about a clockwork bird');
  await wait(() => evaluate('document.body.innerText.includes("LOCAL_REASONING_UNAVAILABLE")'));
  assert.equal(await evaluate('window.unexpectedCloudCalls||0'), 0);
  console.log('PASS runtime failure is visible without silent cloud escalation');
  await evaluate("window.mountPreview('basic')");
  await wait(() => evaluate('!document.body.innerText.includes("LOCAL_REASONING_UNAVAILABLE")'));
  const basicBefore = modelRequests;
  await submit('Write a fictional scene about a clockwork bird');
  await wait(() => evaluate('document.body.innerText.includes("LOCAL_REASONING_NOT_INSTALLED")'));
  assert.equal(modelRequests, basicBefore);
  console.log('PASS Basic preview does not call the configured reasoning runtime');
  behavior = 'slow'; await evaluate("window.mountPreview('spindle_0_2')");
  await wait(() => evaluate('!!document.querySelector("input[aria-label=Message]") && !document.querySelector("input[aria-label=Message]").value'));
  await submit('Write a fictional scene about a clockwork bird');
  await wait(async () => modelRequests > basicBefore);
  await evaluate('window.stopPreview()');
  await wait(async () => cancellations > 0);
  assert.equal(errors.length, 0);
  console.log('PASS unmount aborts the real pending HTTP request; no browser exceptions');
  }
} catch(error) {
  console.error('Module request diagnostics:',JSON.stringify([...networkTrace.values()].filter(r=>!r.done||r.error||r.wallMs>1000)));
  try { console.error('Preview failure diagnostics:',JSON.stringify(await evaluate('({url:location.href,readyState:document.readyState,body:document.body?.innerText.slice(0,2000),scripts:[...document.scripts].map(s=>s.src)})'))); } catch { /* Original failure remains fatal. */ }
  throw error;
} finally {
  try { await send('Browser.close', {}, undefined); } catch { browser.kill(); }
  await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 1500))]);
  await server.close();
  if (path.dirname(await realpath(profile)) === temp && path.basename(profile).startsWith('alex-preview-test-')) await rm(profile, {recursive:true,maxRetries:3,retryDelay:100});
}
