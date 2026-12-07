// Bundle the existing TypeScript self-test with the same developer role JSON
// that Vite discovers at build time. This avoids requiring a separate tsx install.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve('src/roles');
const files = ['manifest.json', 'instructions.json', 'commands.json', 'knowledge.json', 'routines.json', 'triggers.json', 'memory.json', 'responses.json', 'capabilities.json', 'onboarding.json'];
const packs = fs.readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.endsWith('-Role'))
  .map((entry) => Object.fromEntries(files.map((file) => [file.replace('.json', ''), JSON.parse(fs.readFileSync(path.join(root, entry.name, file), 'utf8'))])))
  .map((pack) => ({
    manifest: pack.manifest,
    instructions: pack.instructions,
    commands: pack.commands,
    knowledge: pack.knowledge,
    routines: pack.routines,
    triggers: pack.triggers,
    memory: pack.memory,
    responses: pack.responses,
    capabilities: pack.capabilities,
    onboarding: pack.onboarding,
  }));

const roleModule = `
  export const ROLE_PACKS = ${JSON.stringify(packs)};
  export const INVALID_ROLE_PACKS = [];
  export const rolePack = (id) => ROLE_PACKS.find((pack) => pack.manifest.id === id);
  export const roleSetting = (roleId, key) => rolePack(roleId)?.onboarding.fields.find((field) => field.key === key);
`;
const result = await build({
  entryPoints: ['src/studio/selftest.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  define: { 'import.meta.env.DEV': 'false' },
  plugins: [{
    name: 'studio-role-library',
    setup(builder) {
      builder.onResolve({ filter: /roles[\\/]registry$/ }, () => ({ path: 'role-registry', namespace: 'role-library' }));
      builder.onLoad({ filter: /.*/, namespace: 'role-library' }, () => ({ contents: roleModule, loader: 'js' }));
    },
  }],
});

const bundle = result.outputFiles[0].contents;
await import(`data:text/javascript;base64,${Buffer.from(bundle).toString('base64')}`);
