export type CapabilityStatus =
  | 'implemented'
  | 'simulated'
  | 'firmware-ready'
  | 'hardware-tested'
  | 'requires-smartphone'
  | 'requires-internet'
  | 'requires-external-integration'
  | 'planned'
  | 'unavailable';

export interface RoleManifest {
  id: string;
  name: string;
  description: string;
  version: string;
  schemaVersion: 1;
  focus: string;
}

export interface RolePack {
  manifest: RoleManifest;
  instructions: { focus: string; principles: string[]; boundaries: string[] };
  commands: {
    settingQueries: {
      id: string;
      settingKey: string;
      label: string;
      phrases: string[];
      response: string;
      unavailableResponseId: string;
    }[];
  };
  knowledge: { offlineSummary: string; onlineTopics: string[]; status: CapabilityStatus };
  routines: { templates: { id: string; name: string; description: string; status: CapabilityStatus }[] };
  triggers: { status: CapabilityStatus; categories: { id: string; name: string; description: string; status: CapabilityStatus }[] };
  memory: { priorities: string[]; storage: 'local-by-default'; structuredRecords: string[] };
  responses: { manifestVersion: number; identifiers: string[] };
  capabilities: { items: { id: string; name: string; status: CapabilityStatus; dependencies: string[] }[] };
  onboarding: {
    fields: {
      key: string;
      label: string;
      prompt: string;
      help: string;
      maxLength: number;
      privacyClass: 'personal' | 'health' | 'education' | 'business';
      onDeviceDefault: false;
      cloudDefault: false;
    }[];
  };
}

export interface RoleSettingValue {
  value: string;
  onDevice: boolean;
  shareWithCloud: boolean;
}

export interface RoleConfiguration {
  id: string;
  version: string;
  settingsByRole: Record<string, Record<string, RoleSettingValue>>;
  proactivity: 'disabled' | 'minimal' | 'balanced' | 'active';
  enabledTriggers: string[];
}
