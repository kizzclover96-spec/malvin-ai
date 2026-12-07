import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('src/roles');
const responseManifest = JSON.parse(fs.readFileSync(path.resolve('src/voices/response-manifest.json'), 'utf8'));
const required = ['manifest.json', 'instructions.json', 'commands.json', 'knowledge.json', 'routines.json', 'triggers.json', 'memory.json', 'responses.json', 'capabilities.json', 'onboarding.json'];
const statuses = new Set(['implemented', 'simulated', 'firmware-ready', 'hardware-tested', 'requires-smartphone', 'requires-internet', 'requires-external-integration', 'planned', 'unavailable']);
const responseIds = new Set(responseManifest.responses.map((response) => response.id));
const seenIds = new Set();
const failures = [];
const folders = fs.readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name.endsWith('-Role'));

for (const folder of folders) {
  const dir = path.join(root, folder.name);
  const files = {};
  const errors = [];
  for (const name of required) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) { errors.push(`missing ${name}`); continue; }
    try { files[name] = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { errors.push(`${name} is not valid JSON`); }
  }
  if (errors.length) { failures.push(`${folder.name}: ${errors.join('; ')}`); continue; }
  const manifest = files['manifest.json'];
  const onboarding = files['onboarding.json'];
  const commands = files['commands.json'];
  const id = folder.name.replace(/-Role$/, '').toLowerCase();
  if (manifest.id !== id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manifest.id ?? '')) errors.push('manifest id must match the folder slug');
  if (seenIds.has(manifest.id)) errors.push(`duplicate role id ${manifest.id}`);
  seenIds.add(manifest.id);
  if (!manifest.name?.trim() || !manifest.description?.trim() || !manifest.focus?.trim() || !/^\d+\.\d+\.\d+$/.test(manifest.version ?? '') || manifest.schemaVersion !== 1) errors.push('manifest is incomplete or has an unsupported schema/version');
  const fields = onboarding.fields;
  const queries = commands.settingQueries;
  if (!Array.isArray(fields) || !Array.isArray(queries)) errors.push('onboarding.fields and commands.settingQueries must be arrays');
  if (Array.isArray(fields)) {
    const keys = new Set();
    for (const field of fields) {
      if (!/^[a-z][a-z0-9_]{0,47}$/.test(field.key ?? '') || keys.has(field.key)) errors.push(`invalid or duplicate onboarding key ${field.key}`);
      keys.add(field.key);
      if (!field.label || !field.prompt || !field.help || !Number.isInteger(field.maxLength) || field.maxLength < 1 || field.maxLength > 500 || !['personal', 'health', 'education', 'business'].includes(field.privacyClass)) errors.push(`incomplete onboarding field ${field.key}`);
      if (field.onDeviceDefault !== false || field.cloudDefault !== false) errors.push(`privacy defaults must be false for ${field.key}`);
    }
  }
  if (Array.isArray(queries)) {
    const queryIds = new Set();
    const phrases = new Set();
    for (const query of queries) {
      if (queryIds.has(query.id)) errors.push(`duplicate command id ${query.id}`);
      queryIds.add(query.id);
      if (!fields?.some((field) => field.key === query.settingKey)) errors.push(`unknown setting key ${query.settingKey}`);
      if (!Array.isArray(query.phrases) || !query.phrases.length) errors.push(`command ${query.id} has no phrase array`);
      for (const phrase of query.phrases ?? []) {
        const normalized = String(phrase).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!normalized || phrases.has(normalized)) errors.push(`duplicate or empty query phrase in ${query.id}`);
        phrases.add(normalized);
      }
      if (!responseIds.has(query.unavailableResponseId)) errors.push(`command ${query.id} references unknown voice response ${query.unavailableResponseId}`);
    }
  }
  for (const file of ['instructions.json', 'knowledge.json', 'routines.json', 'triggers.json', 'memory.json', 'responses.json', 'capabilities.json']) {
    if (!files[file] || typeof files[file] !== 'object' || Array.isArray(files[file])) errors.push(`${file} must contain a JSON object`);
  }
  const responses = files['responses.json'];
  if (responses.manifestVersion !== responseManifest.version || !Array.isArray(responses.identifiers)) errors.push('responses.json does not match the shared voice manifest version');
  for (const responseId of responses.identifiers ?? []) if (!responseIds.has(responseId)) errors.push(`unknown response identifier ${responseId}`);
  const capabilities = files['capabilities.json'].items;
  if (!Array.isArray(capabilities)) errors.push('capabilities.items must be an array');
  for (const capability of capabilities ?? []) if (!capability.id || !capability.name || !statuses.has(capability.status)) errors.push(`invalid capability status for ${capability.id ?? 'unnamed item'}`);
  for (const instruction of files['instructions.json'].principles ?? []) if (typeof instruction !== 'string' || instruction.length > 500) errors.push('invalid role principle');
  if (errors.length) failures.push(`${folder.name}: ${errors.join('; ')}`);
}

if (failures.length) {
  console.error(`Role library validation failed (${failures.length} issue${failures.length === 1 ? '' : 's'}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Validated ${folders.length} developer-managed role pack${folders.length === 1 ? '' : 's'}.`);
}
