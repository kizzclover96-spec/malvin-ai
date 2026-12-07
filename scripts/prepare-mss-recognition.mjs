import { cp, mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const generated = resolve(root, 'public/mss-recognition');

if (process.argv[2] === 'clean') {
  const expected = resolve(root, 'public/mss-recognition');
  if (generated !== expected || !generated.startsWith(root)) throw new Error('Refusing to clean an unexpected path.');
  await rm(generated, { recursive: true, force: true });
  process.exit(0);
}

const copy = async (from, to) => {
  const source = resolve(root, from);
  const target = resolve(generated, to);
  if (!source.startsWith(root) || !target.startsWith(generated)) throw new Error('Recognition asset path escaped the workspace.');
  await mkdir(resolve(target, '..'), { recursive: true });
  await cp(source, target, { recursive: true });
};

await copy('src/studio/security/assets/face_landmarker.task', 'models/face_landmarker.task');
await copy('node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.js');
await copy('node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_internal.wasm');
await copy('node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js', 'wasm/vision_wasm_module_internal.js');
await copy('node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm', 'wasm/vision_wasm_module_internal.wasm');
await copy('src/studio/security/mav-profiles/synthetic/synthetic-id.svg', 'synthetic-id.svg');
await copy('src/studio/security/mav-profiles/synthetic/demo-logo.svg', 'templates/demo-logo.svg');
await copy('src/studio/security/mav-profiles/synthetic/demo-emblem.svg', 'templates/demo-emblem.svg');
console.log('Prepared local-only MSS recognition demo assets.');
