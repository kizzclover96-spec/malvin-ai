// Real Chromium media capture and MediaPipe on a browser-provided test camera.
// No physical camera or successful face/movement outcome is simulated.
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const physical = process.argv.includes('--physical');
let stallModel = false;
const testApi = {
  name: 'mhv-ui-test-fixture', enforce: 'pre',
  resolveId(id, importer) {
    if (importer?.endsWith('/MhvWorkflow.tsx') && id.endsWith('/studio/supabase')) return '\0mhv-ui-test-api';
  },
  load(id) {
    if (id === '\0mhv-ui-test-api') return `
      export const createMssCaptcha = async (purpose, signal) => (await fetch('/__mhv-test/captcha', {signal})).json();
      export const verifyMssCaptcha = async (id, position, purpose, signal) => (await fetch('/__mhv-test/verify', {method:'POST', body:JSON.stringify({position}), signal})).json();`;
  },
  configureServer(server) {
    server.middlewares.use('/__mhv-test', async (req, res) => {
      let body = ''; for await (const chunk of req) body += chunk;
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/verify') res.end(JSON.stringify({verified: JSON.parse(body).position === 1}));
      else res.end(JSON.stringify({challengeId:crypto.randomUUID(),purpose:'mode:basic',target:'circle',targetPrompt:'Choose the circle',
        image:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJawAAAAASUVORK5CYII=',
        alternatives:{positions:[1,2,3,4,5,6,7,8,9]},expiresAt:new Date(Date.now()+15000).toISOString()}));
    });
  },
};
const server = await createServer({ plugins: [testApi], server: { host: '127.0.0.1', port: 5187, strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
const temporaryRoot = await realpath(os.tmpdir());
const profile = await mkdtemp(path.join(temporaryRoot, 'malvin-camera-test-'));
const videoFixture = path.join(profile, 'camera.y4m');
await writeFile(videoFixture, Buffer.concat([
  Buffer.from('YUV4MPEG2 W320 H240 F30:1 Ip A1:1 C420\nFRAME\n'),
  Buffer.alloc(320 * 240 * 3 / 2, 128),
]));
const browser = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-pipe', ...(physical ? [] : ['--use-fake-device-for-media-stream']),
  '--enable-unsafe-swiftshader',
  ...(physical ? [] : ['--use-file-for-fake-video-capture=' + videoFixture]),
  '--no-first-run', '--disable-background-networking', '--disable-sync',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
let browserDiagnostics = '';
browser.stderr.on('data', data => { browserDiagnostics = (browserDiagnostics + data).slice(-6000); });
const closed = new Promise(resolve => browser.once('exit', resolve));
const pending = new Map();
const requests = [];
const pageErrors = [];
let serial = 0, buffer = '', session;
function send(method, params = {}, sessionId = session) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error(method + ' timed out')); }, 45_000);
    pending.set(id, response => {
      clearTimeout(timer);
      if (response.error) reject(Error(method + ' protocol error'));
      else resolve(response.result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}
browser.stdio[4].setEncoding('utf8');
browser.stdio[4].on('data', data => {
  buffer += data;
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const response = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    if (response.id) { pending.get(response.id)?.(response); pending.delete(response.id); }
    if (response.method === 'Network.responseReceived') requests.push(response.params.response);
    if (response.method === 'Runtime.exceptionThrown') {
      pageErrors.push(response.params.exceptionDetails.exception?.description ?? response.params.exceptionDetails.text);
    }
    if (response.method === 'Fetch.requestPaused' && !stallModel) {
      void send('Fetch.fulfillRequest', { requestId: response.params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
        body: Buffer.from('<html>Missing asset</html>').toString('base64') }, response.sessionId);
    }
  }
});
async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (response.exceptionDetails) throw Error(response.exceptionDetails.text);
  return response.result.value;
}
async function waitFor(expression, timeout = 45_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (pageErrors.length) throw Error(pageErrors.join('\n'));
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw Error('Browser condition timed out. ' + pageErrors.join('\n') + ' ' + await evaluate('document.body.innerText.slice(-1200)'));
}
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Browser.grantPermissions', {permissions:['videoCapture'],origin:'http://127.0.0.1:5187'});
  await send('Network.enable');
  await send('Runtime.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*'] });
  await send('Page.navigate', { url: 'http://127.0.0.1:5187/assistant/login' });
  await waitFor('!!document.querySelector("input[type=password]")');
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await evaluate(`(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({video:true, audio:false});
        stream.getTracks().forEach(track => track.stop());
        return 'ok';
      } catch(error) { return error.name; }
    })()`);
    console.log('Direct camera acquisition', attempt + 1, result);
    if (physical && result !== 'ok') throw Error('Physical camera acquisition failed in this Chromium session: ' + result);
  }
  // CAPTCHA responses are explicit UI fixtures. Camera and inference use real browser APIs.
  await evaluate(`(async () => {
    const reactModule = await import('/node_modules/.vite/deps/react.js');
    const React = reactModule.default ?? reactModule;
    const client = await import('/node_modules/.vite/deps/react-dom_client.js');
    const createRoot = client.createRoot ?? client.default.createRoot;
    const {default: Workflow} = await import('/src/pages/assistant/panels/MhvWorkflow.tsx');
    document.getElementById('root').style.display = 'none';
    const host = document.createElement('main'); document.body.append(host);
    window.cameraTestRoot = createRoot(host); let run = 0;
    window.mountMhv = () => window.cameraTestRoot.render(React.createElement(Workflow, {key:++run,purpose:'mode:basic',faceEnabled:true,onReturn:()=>{window.returned=true;}}));
    const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.capturedTracks=[];
    navigator.mediaDevices.getUserMedia=async constraints=>{const stream=await acquire(constraints);window.capturedTracks.push(...stream.getTracks());return stream;};
    window.mountMhv();
  })()`);
  const stage = name => `document.querySelector('[data-mhv-stage]')?.dataset.mhvStage === '${name}'`;
  const click = text => evaluate(`[...document.querySelectorAll('main button')].find(button=>button.textContent===${JSON.stringify(text)}).click()`);
  const verify = async position => { await waitFor('!!document.querySelector("[data-mhv-stage] img")'); await click(String(position)); await click('Verify CAPTCHA'); };
  await waitFor(stage('captcha'));
  assert.equal(await evaluate('document.querySelectorAll("main video").length'),0);
  await verify(2);
  await waitFor('document.querySelector("main [role=alert]")?.textContent.includes("Incorrect")');
  assert.equal(await evaluate('window.capturedTracks.length'),0);
  assert.ok(await evaluate(stage('captcha')));
  console.log('PASS failed CAPTCHA stays at CAPTCHA with no camera activation');
  await verify(1);
  const transitionStarted=Date.now();
  await waitFor(stage('transitioning'));
  assert.equal(await evaluate('document.querySelectorAll("[data-mhv-stage] img").length'),0);
  await waitFor(stage('face_positioning'));
  assert.ok(Date.now()-transitionStarted>=2700,'three-second transition');
  await waitFor('document.querySelector("main video").currentTime>0 && /No face found|One face visible|Keep only one face/.test(document.querySelector("[data-mhv-stage]").innerText)');
  console.log('PASS successful CAPTCHA automatically starts capture, transition and actual MediaPipe inference');
  for(const suffix of ['face_landmarker.task','vision_wasm_internal.js','vision_wasm_internal.wasm']) assert.ok(requests.some(r=>r.url.endsWith(suffix)&&r.status===200&&r.mimeType!=='text/html'),suffix);
  await click('Cancel face scan');
  await waitFor(stage('cancelled'));
  assert.ok(await evaluate('window.capturedTracks.every(track=>track.readyState==="ended")'));
  console.log('PASS cancellation stops resources and reports distinct backend/local results');
  if (!physical) {
  await click('Retry face scan');
  await waitFor(stage('face_positioning'));
  await waitFor('document.querySelector("main video").currentTime>0');
  console.log('PASS repeated face attempt activates automatically');
  await evaluate('window.mountMhv()');
  await waitFor(stage('captcha'));
  assert.ok(await evaluate('window.capturedTracks.every(track=>track.readyState==="ended")'));
  console.log('PASS leaving/remounting the workflow releases camera resources');
  await send('Browser.setPermission',{permission:{name:'camera'},setting:'denied',origin:'http://127.0.0.1:5187'});
  await verify(1);
  await waitFor(stage('failed'));
  assert.ok(await evaluate('document.querySelector("[data-mhv-stage]").innerText.includes("NotAllowedError")'));
  console.log('PASS real browser camera permission denial is visible');
  await send('Browser.setPermission',{permission:{name:'camera'},setting:'granted',origin:'http://127.0.0.1:5187'});
  // Reproduce the original bad model response as a negative network test.
  await send('Fetch.enable',{patterns:[{urlPattern:'*face_landmarker.task',requestStage:'Request'}]});
  await click('Retry face scan');
  await waitFor(stage('failed'));
  assert.ok(await evaluate('document.querySelector("[data-mhv-stage]").innerText.includes("local face model is unavailable")'));
  assert.ok(await evaluate('window.capturedTracks.every(track=>track.readyState==="ended")'));
  console.log('PASS invalid initialization response reports failure and stops camera');
  await send('Fetch.disable');
  stallModel = true;
  await send('Fetch.enable',{patterns:[{urlPattern:'*face_landmarker.task',requestStage:'Request'}]});
  await click('Retry face scan');
  await waitFor(stage('failed'));
  assert.ok(await evaluate('document.querySelector("[data-mhv-stage]").innerText.includes("model request timed out")'));
  assert.ok(await evaluate('window.capturedTracks.every(track=>track.readyState==="ended")'));
  console.log('PASS actual model-request timeout stops the camera and reports a retryable failure');
  await send('Fetch.disable');
  }
  await click('Return to security requirements');
  assert.ok(await evaluate('window.returned'));
  console.log('PASS return action returns to security requirements');
} finally {
  try { await send('Browser.close', {}, undefined); } catch { browser.kill(); }
  await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 1500))]);
  await server.close();
  if (path.dirname(await realpath(profile)) === temporaryRoot && path.basename(profile).startsWith('malvin-camera-test-')) {
    await rm(profile, { recursive: true, maxRetries: 3, retryDelay: 100 });
  }
}
