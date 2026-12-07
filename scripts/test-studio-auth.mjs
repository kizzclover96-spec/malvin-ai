import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const [gate, login, studio, supabase, backend, storage, app] = await Promise.all([
  read('src/pages/assistant/StudioAuthGate.tsx'),
  read('src/pages/assistant/AssistantLogin.tsx'),
  read('src/pages/assistant/AssistantStudio.tsx'),
  read('src/studio/supabase.ts'),
  read('malvinbackend/src/index.ts'),
  read('src/studio/storage.ts'),
  read('src/App.jsx'),
]);

assert.match(app, /StudioAuthGate/);
assert.match(gate, /onAuthStateChanged\(auth/);
assert.match(gate, /user\.isAnonymous/);
assert.match(gate, /Navigate to="\/assistant\/login"/);
assert.match(gate, /import\.meta\.env\.DEV && import\.meta\.env\.VITE_STUDIO_LOCAL_DEMO === 'true'/);
assert.match(gate, /checkSupabaseConnection/);
assert.match(gate, /key=\{accountId\}/);
assert.doesNotMatch(gate, /httpsCallable|setCustomUserClaims/);
assert.doesNotMatch(gate, /getIdTokenResult|claims\.role/);
assert.match(login, /import Login from '\.\.\/auth\/loginscreen'/);
assert.doesNotMatch(login, /startSession|sessionStorage/);
assert.match(supabase, /await auth\.authStateReady\(\)/);
assert.match(supabase, /user\.getIdToken\(false\)/);
assert.doesNotMatch(supabase, /claims\.role|SUPABASE_ROLE_REQUIRED/);
assert.match(supabase, /user\.getIdToken\(false\)/);
assert.doesNotMatch(backend, /ensureSupabaseAuthenticatedRole/);
assert.doesNotMatch(backend, /setCustomUserClaims\([\s\S]{0,160}role:\s*["']authenticated["']/);
assert.doesNotMatch(studio, /getSession|endSession/);
assert.doesNotMatch(storage, /StudioSession|SESSION_KEY|startSession/);

// Follow static and lazy imports from the real web entry point.
const graph = await build({ entryPoints: ['src/main.jsx'], bundle: true, packages: 'external',
  write: false, metafile: true, format: 'esm', outdir: 'dist', logLevel: 'silent' });
const files = Object.keys(graph.metafile.inputs).map(file => file.replaceAll('\\', '/'));
assert.ok(files.includes('src/pages/auth/loginscreen.tsx') && files.includes('src/studio/firebase-auth.ts'));
for (const path of files) {
  assert.doesNotMatch(path, /^(legacy\/|malvinbackend\/|src\/(firebase\.ts|components\/(business|team|customer|vinback)\/|services\/(initializeUser|pushNotifications|storefrontAuth)|hooks\/useAdminRole))/);
}
for (const input of Object.values(graph.metafile.inputs)) {
  for (const dep of input.imports) {
    if (dep.path.startsWith('firebase/')) assert.ok(['firebase/auth','firebase/app'].includes(dep.path), dep.path);
  }
}
const [screen, startup, firebaseConfig, worker] = await Promise.all([
  read('src/pages/auth/loginscreen.tsx'), read('src/main.jsx'), read('firebase.json'), read('public/firebase-messaging-sw.js'),
]);
for (const method of ['signInWithPopup', 'signInWithEmailAndPassword', 'createUserWithEmailAndPassword', 'sendPasswordResetEmail']) {
  assert.match(screen, new RegExp(method + '\\(\\s*auth,'), method);
}
assert.doesNotMatch(startup, /serviceWorker\.register\(/);
assert.doesNotMatch(worker, /importScripts|initializeApp/);
assert.doesNotMatch(backend, /beforeUserCreated|beforeUserSignedIn|blockAbusiveSignups|guardSignIns/);
const deployment = JSON.parse(firebaseConfig);
assert.equal(deployment.functions, undefined);
assert.deepEqual(deployment.hosting.map(host => host.target), ['app']);
console.log(`Active module graph checked (${files.length} files including lazy routes).`);
console.log('Studio Firebase auth checks passed.');
