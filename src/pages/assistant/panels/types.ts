import type { AssistantConfig, DeviceInfo, VoiceClip } from '../../../studio/types';

export type TabId =
  | 'overview' | 'profile' | 'identity' | 'intelligence' | 'hardware'
  | 'voice' | 'test' | 'deploy' | 'connect';

export interface PanelProps {
  accountId: string;
  backendReady: boolean;
  modeCleared: boolean;
  confirmedConsent: AssistantConfig['analyticsConsent']['status'] | null;
  setConfirmedConsent: (value: AssistantConfig['analyticsConsent']['status'] | null) => void;
  retrySync: () => void;
  config: AssistantConfig;
  update: (fn: (c: AssistantConfig) => AssistantConfig) => void;
  markInstalled: (device: DeviceInfo) => void;
  clips: Map<string, VoiceClip>;
  setClips: (fn: (m: Map<string, VoiceClip>) => Map<string, VoiceClip>) => void;
  device: DeviceInfo | null;
  setDevice: (d: DeviceInfo | null) => void;
  go: (t: TabId) => void;
  resetAll: () => Promise<void>;
}
