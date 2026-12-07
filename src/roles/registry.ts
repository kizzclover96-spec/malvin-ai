import roleSchema from './schema.json';
import responseManifest from '../voices/response-manifest.json';
import type { RolePack } from './types';

type RoleFileName = (typeof roleSchema.requiredFiles)[number];
const roleFiles = import.meta.glob<unknown>('./*-Role/*.json', { eager: true, import: 'default' });
const folders = new Map<string, Partial<Record<RoleFileName, unknown>>>();
for (const [path, content] of Object.entries(roleFiles)) {
  const parts = path.split('/');
  const folder = parts.at(-2) ?? '';
  const file = parts.at(-1) as RoleFileName;
  const pack = folders.get(folder) ?? {};
  pack[file] = content;
  folders.set(folder, pack);
}

const semver = /^\d+\.\d+\.\d+$/;
const responseIds = new Set(responseManifest.responses.map((response) => response.id));
const statuses = new Set<string>(roleSchema.capabilityStatuses);
const normalizePhrase = (phrase: string) => phrase.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');

function validatePack(folder: string, files: Partial<Record<RoleFileName, unknown>>): string[] {
  const errors = roleSchema.requiredFiles.filter((file) => !files[file]).map((file) => `missing ${file}`);
  if (errors.length) return errors;
  const manifest = files['manifest.json'] as RolePack['manifest'];
  const commands = files['commands.json'] as RolePack['commands'];
  const onboarding = files['onboarding.json'] as RolePack['onboarding'];
  const responses = files['responses.json'] as RolePack['responses'];
  const capabilities = files['capabilities.json'] as RolePack['capabilities'];
  const intents = commands?.settingQueries ?? [];
  const fields = onboarding?.fields ?? [];
  if (!folder.endsWith('-Role')) errors.push('folder must end in -Role');
  if (!manifest || manifest.id !== folder.replace(/-Role$/, '').toLowerCase()) errors.push('manifest id must match the folder slug');
  if (!manifest || !semver.test(manifest.version ?? '') || manifest.schemaVersion !== 1 || !manifest.name?.trim() || !manifest.description?.trim() || !manifest.focus?.trim()) errors.push('manifest is incomplete or has an unsupported schema/version');
  if (!Array.isArray(intents) || !Array.isArray(fields) || !Array.isArray(responses?.identifiers) || !Array.isArray(capabilities?.items)) errors.push('commands, onboarding, responses, or capabilities has an invalid shape');
  const fieldKeys = new Set(fields.map((field) => field.key));
  if (fieldKeys.size !== fields.length) errors.push('duplicate onboarding field key');
  const commandIds = new Set(intents.map((intent) => intent.id));
  if (commandIds.size !== intents.length) errors.push('duplicate command id');
  const phrases = intents.flatMap((intent) => intent.phrases.map(normalizePhrase));
  if (new Set(phrases).size !== phrases.length) errors.push('duplicate setting-query phrase');
  for (const intent of intents) {
    if (!fieldKeys.has(intent.settingKey)) errors.push(`command ${intent.id} references unknown onboarding setting ${intent.settingKey}`);
    if (!intent.unavailableResponseId || !responseIds.has(intent.unavailableResponseId)) errors.push(`command ${intent.id} references an unresolved voice response`);
  }
  for (const id of responses?.identifiers ?? []) if (!responseIds.has(id)) errors.push(`unresolved response id ${id}`);
  for (const item of capabilities?.items ?? []) if (!statuses.has(item.status)) errors.push(`capability ${item.id} has an invalid status`);
  for (const file of ['instructions.json', 'knowledge.json', 'routines.json', 'triggers.json', 'memory.json'] as const) {
    if (!files[file] || typeof files[file] !== 'object') errors.push(`${file} has an invalid shape`);
  }
  return errors;
}

export const INVALID_ROLE_PACKS = [...folders].flatMap(([folder, files]) => {
  const issues = validatePack(folder, files);
  return issues.length ? [{ folder, issues }] : [];
});

const candidates: RolePack[] = [...folders]
  .filter(([folder, files]) => validatePack(folder, files).length === 0)
  .map(([, files]) => ({
    manifest: files['manifest.json'] as RolePack['manifest'],
    instructions: files['instructions.json'] as RolePack['instructions'],
    commands: files['commands.json'] as RolePack['commands'],
    knowledge: files['knowledge.json'] as RolePack['knowledge'],
    routines: files['routines.json'] as RolePack['routines'],
    triggers: files['triggers.json'] as RolePack['triggers'],
    memory: files['memory.json'] as RolePack['memory'],
    responses: files['responses.json'] as RolePack['responses'],
    capabilities: files['capabilities.json'] as RolePack['capabilities'],
    onboarding: files['onboarding.json'] as RolePack['onboarding'],
  }))
  .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name));

const ids = new Set<string>();
export const ROLE_PACKS = candidates.filter((pack) => {
  if (ids.has(pack.manifest.id)) return false;
  ids.add(pack.manifest.id);
  return true;
});
export const rolePack = (id: string) => ROLE_PACKS.find((pack) => pack.manifest.id === id);
export const roleSetting = (roleId: string, key: string) => rolePack(roleId)?.onboarding.fields.find((field) => field.key === key);

if (import.meta.env.DEV) {
  for (const invalid of INVALID_ROLE_PACKS) console.warn(`[role library] ${invalid.folder} is hidden: ${invalid.issues.join('; ')}`);
}
