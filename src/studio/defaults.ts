import type {
  AssistantConfig,
  CapabilityId,
  Intent,
  OwnerProfile,
  Rule,
} from './types';

/** Placeholders usable in response templates. */
export const VARIABLES: Record<string, { kind: 'text' | 'number' | 'enum'; help: string }> = {
  assistant_name: { kind: 'text', help: 'Your assistant’s name' },
  owner_name: { kind: 'text', help: 'Your preferred name' },
  owner_language: { kind: 'text', help: 'Your language' },
  owner_occupation: { kind: 'text', help: 'Your occupation' },
  owner_interests: { kind: 'text', help: 'Your interests' },
  owner_preferences: { kind: 'text', help: 'Your preferences' },
  owner_routines: { kind: 'text', help: 'Your routines' },
  heart_rate: { kind: 'number', help: 'Measured heart rate (BPM), only when a real reading exists' },
  spo2: { kind: 'number', help: 'Measured blood oxygen (%), only when a real reading exists' },
  device_status: { kind: 'enum', help: 'Overall device status' },
  sensor_report: { kind: 'enum', help: 'Heart rate sensor status' },
};

/** Fixed wording for enumerated variables (recorded once, reused everywhere). */
export const ENUMS: Record<string, Record<string, string>> = {
  device_status: {
    ok: 'all systems are running',
    degraded: 'one or more sensors are unavailable',
  },
  sensor_report: {
    ok: 'the heart rate sensor is online',
    fault: 'the heart rate sensor is not responding',
  },
};

/** Spoken when nothing matches / a feature is off / data is missing. */
export const SYSTEM_PHRASES: Record<string, string> = {
  sys_unknown: 'Sorry, I didn’t catch that.',
  sys_unsupported: 'That isn’t available on this device.',
  sys_unavailable: 'I can’t read that right now.',
  sys_not_saved: 'I don’t have that saved yet.',
};

export const HONEST_LOCK =
  'I can’t calculate that yet. I only report values my sensors actually measure.';

export const CAPABILITY_INFO: Record<
  CapabilityId,
  { label: string; help: string; builtIn: boolean }
> = {
  biometric: {
    label: 'Biometric monitoring',
    help: 'Heart rate from the optical sensor. Only real readings are ever reported.',
    builtIn: true,
  },
  haptics: {
    label: 'Haptic notifications',
    help: 'Vibration motors for alerts and commands.',
    builtIn: true,
  },
  radar: {
    label: 'Radar / presence detection',
    help: 'Presence sensor status and alerts.',
    builtIn: true,
  },
  led: {
    label: 'LED feedback',
    help: 'Light strip colours and status effects.',
    builtIn: true,
  },
  navigation: {
    label: 'Navigation integration',
    help: 'Reserved. No built-in commands yet.',
    builtIn: false,
  },
  emergency: {
    label: 'Emergency commands',
    help: 'Universal emergency policy is included in every package. Contact assignments belong to the smartphone app.',
    builtIn: true,
  },
};

export const defaultProfile = (): OwnerProfile => ({
  preferredName: '',
  registeredLegalName: '',
  language: 'English',
  interests: '',
  preferences: '',
  occupation: '',
  routines: '',
  custom: [],
  onDevice: {
    preferredName: true,
    language: true,
    interests: true,
    preferences: true,
    occupation: true,
    routines: true,
  },
  shareWithCloud: true,
});

export const defaultIntents = (): Intent[] => [
  // ---- Basic conversation -------------------------------------------------
  {
    id: 'chat.hello',
    group: 'conversation',
    label: 'Hello',
    enabled: true,
    phrases: ['hello', 'hi', 'hey', 'hi there', 'hello there'],
    responses: ['Hello {owner_name}.', 'Hi {owner_name}, how can I help?'],
    requires: ['owner_name'],
    unavailable: 'Hello. How can I help?',
  },
  {
    id: 'chat.how_are_you',
    group: 'conversation',
    label: 'How are you?',
    enabled: true,
    phrases: ['how are you', 'how are you doing', 'how is it going', 'are you ok'],
    responses: ['I’m running well, thank you for asking.'],
  },
  {
    id: 'chat.name',
    group: 'conversation',
    label: 'What is your name?',
    enabled: true,
    phrases: ['what is your name', 'what are you called', 'who are you', 'your name'],
    responses: ['I’m {assistant_name}.'],
  },
  {
    id: 'chat.capabilities',
    group: 'conversation',
    label: 'What can you do?',
    enabled: true,
    phrases: ['what can you do', 'help', 'what do you do', 'how can you help'],
    responses: [
      'I can share saved details, report real sensor readings, check device status, and run supported commands.',
      'Offline, I can use saved details, sensor readings, device status, and enabled commands. I can’t look up new information.',
    ],
  },
  {
    id: 'chat.thanks',
    group: 'conversation',
    label: 'Thanks',
    enabled: true,
    phrases: ['thank you', 'thanks', 'thanks a lot', 'that helped', 'thank you so much'],
    responses: ['You’re welcome.', 'Anytime.', 'Glad I could help.'],
  },
  {
    id: 'chat.joke',
    group: 'conversation',
    label: 'Tell a joke',
    enabled: true,
    phrases: ['tell me a joke', 'make me laugh', 'say something funny', 'do you know a joke'],
    responses: [
      'Why did the computer get cold? It left its Windows open.',
      'I tried to write a joke about memory, but I forgot how it ended.',
      'Why do programmers prefer dark mode? Because light attracts bugs.',
    ],
  },
  {
    id: 'chat.encouragement',
    group: 'conversation',
    label: 'Encouragement',
    enabled: true,
    phrases: ['encourage me', 'say something encouraging', 'i need some encouragement', 'cheer me up'],
    responses: [
      'Take it one step at a time. You don’t have to solve everything at once.',
      'You’ve made it this far. Pick one small next step and start there.',
      'A difficult moment doesn’t define the whole day. Give yourself room to reset.',
    ],
  },
  {
    id: 'chat.help',
    group: 'conversation',
    label: 'How to use Ale-X',
    enabled: true,
    phrases: ['what can i ask you', 'how do i use you', 'help me get started', 'show me examples'],
    responses: [
      'Try asking for saved profile details, a real heart-rate reading, device status, or a supported action such as turning on haptics.',
      'You can ask about saved details, available sensor readings, or device controls. For example, say “check my heart rate” or “turn on haptics”.',
    ],
  },
  {
    id: 'chat.morning',
    group: 'conversation',
    label: 'Good morning',
    enabled: true,
    phrases: ['good morning', 'morning'],
    responses: ['Good morning {owner_name}.'],
    requires: ['owner_name'],
    unavailable: 'Good morning.',
  },
  {
    id: 'chat.goodbye',
    group: 'conversation',
    label: 'Goodbye',
    enabled: true,
    phrases: ['goodbye', 'bye', 'see you later', 'good night'],
    responses: ['Goodbye {owner_name}.', 'See you later.'],
    requires: ['owner_name'],
    unavailable: 'Goodbye.',
  },

  // ---- Personal information ----------------------------------------------
  {
    id: 'profile.who_am_i',
    group: 'profile',
    label: 'Who am I?',
    enabled: true,
    phrases: ['who am i', 'what is my name', 'do you know my name', 'what am i called'],
    responses: ['You’re {owner_name}.'],
    requires: ['owner_name'],
    unavailable: 'I don’t have your name saved yet.',
  },
  {
    id: 'profile.occupation',
    group: 'profile',
    label: 'What is my job?',
    enabled: true,
    phrases: ['what is my job', 'what do i do', 'what is my occupation', 'where do i work'],
    responses: ['You work as {owner_occupation}.'],
    requires: ['owner_occupation'],
    unavailable: 'I don’t have that saved yet.',
  },
  {
    id: 'profile.interests',
    group: 'profile',
    label: 'What are my interests?',
    enabled: true,
    phrases: ['what are my interests', 'what do i like', 'what are my hobbies'],
    responses: ['You’re interested in {owner_interests}.'],
    requires: ['owner_interests'],
    unavailable: 'I don’t have that saved yet.',
  },
  {
    id: 'profile.preferences',
    group: 'profile',
    label: 'What do I prefer?',
    enabled: true,
    phrases: ['what are my preferences', 'what do i prefer', 'how do i like things', 'what do i like'],
    responses: ['You prefer {owner_preferences}.'],
    requires: ['owner_preferences'],
    unavailable: 'I don’t have your preferences saved yet.',
  },
  {
    id: 'profile.routines',
    group: 'profile',
    label: 'What is my routine?',
    enabled: true,
    phrases: ['what is my routine', 'what are my routines', 'what is my daily routine'],
    responses: ['You told me your routine is {owner_routines}.'],
    requires: ['owner_routines'],
    unavailable: 'I don’t have your routine saved on this device.',
  },
  {
    id: 'profile.language',
    group: 'profile',
    label: 'What language do I prefer?',
    enabled: true,
    phrases: ['what language do i speak', 'what is my language', 'what language do i prefer'],
    responses: ['Your saved language is {owner_language}.'],
    requires: ['owner_language'],
    unavailable: 'I don’t have your preferred language saved on this device.',
  },

  // ---- Biometrics (real readings only) -----------------------------------
  {
    id: 'bio.heart_rate',
    group: 'biometric',
    label: 'Heart rate',
    enabled: true,
    phrases: [
      'what is my heart rate',
      'heart rate',
      'how fast is my heart beating',
      'check my pulse',
      'read my pulse',
      'measure my heart rate',
    ],
    responses: ['Your heart rate is {heart_rate} beats per minute.', 'I’m reading {heart_rate} beats per minute.', 'Your latest heart-rate reading is {heart_rate} beats per minute.'],
    requires: ['heart_rate'],
    unavailable: 'I can’t read your heart rate right now.',
    capability: 'biometric',
  },
  {
    id: 'bio.spo2',
    group: 'biometric',
    label: 'Blood oxygen',
    enabled: true,
    phrases: ['what is my blood oxygen', 'oxygen level', 'spo2', 'what is my oxygen', 'check my oxygen level', 'read my blood oxygen'],
    responses: ['Your blood oxygen is {spo2} percent.'],
    requires: ['spo2'],
    unavailable: 'I can’t measure your blood oxygen yet.',
    capability: 'biometric',
  },
  {
    id: 'bio.now',
    group: 'biometric',
    label: 'My bio right now',
    enabled: true,
    phrases: ['what is my bio right now', 'my bio', 'my readings', 'what are my readings'],
    responses: ['Right now your heart rate is {heart_rate} beats per minute.'],
    requires: ['heart_rate'],
    unavailable: 'I don’t have a live reading right now.',
    capability: 'biometric',
  },
  {
    id: 'bio.how_am_i',
    group: 'biometric',
    label: 'How am I doing?',
    enabled: true,
    phrases: ['how am i doing', 'how am i', 'how do i look'],
    responses: ['I can only report what I measure. Your heart rate is {heart_rate} beats per minute.'],
    requires: ['heart_rate'],
    unavailable: 'I can’t read your heart rate right now, so I can’t say.',
    capability: 'biometric',
  },
  {
    id: 'bio.stamina',
    group: 'biometric',
    label: 'Stamina level',
    enabled: true,
    phrases: ['what is my stamina level', 'stamina level', 'how is my stamina'],
    responses: ['I can’t calculate that yet. I only report values my sensors actually measure.'],
    locked: 'No validated stamina algorithm yet.',
    capability: 'biometric',
  },
  {
    id: 'bio.wellness',
    group: 'biometric',
    label: 'Wellness summary',
    enabled: true,
    phrases: ['give me my wellness summary', 'wellness summary', 'wellness score'],
    responses: ['I can’t calculate that yet. I only report values my sensors actually measure.'],
    locked: 'No validated wellness algorithm yet.',
    capability: 'biometric',
  },

  // ---- Hardware ------------------------------------------------------------
  {
    id: 'hw.haptics_on',
    group: 'hardware',
    label: 'Activate haptics',
    enabled: true,
    phrases: ['turn on haptics', 'activate haptics', 'enable vibration', 'turn on vibration'],
    responses: ['Haptics on.'],
    action: { type: 'haptics', value: 'on' },
    capability: 'haptics',
  },
  {
    id: 'hw.haptics_off',
    group: 'hardware',
    label: 'Deactivate haptics',
    enabled: true,
    phrases: ['turn off haptics', 'deactivate haptics', 'disable vibration', 'turn off vibration'],
    responses: ['Haptics off.'],
    action: { type: 'haptics', value: 'off' },
    capability: 'haptics',
  },
  {
    id: 'hw.led_on',
    group: 'hardware',
    label: 'LEDs on',
    enabled: true,
    phrases: ['turn on the lights', 'lights on', 'turn on leds', 'turn on the led'],
    responses: ['Lights on.'],
    action: { type: 'led', value: 'on' },
    capability: 'led',
  },
  {
    id: 'hw.led_off',
    group: 'hardware',
    label: 'LEDs off',
    enabled: true,
    phrases: ['turn off the lights', 'lights off', 'turn off leds', 'turn off the led'],
    responses: ['Lights off.'],
    action: { type: 'led', value: 'off' },
    capability: 'led',
  },
  {
    id: 'hw.sensors',
    group: 'hardware',
    label: 'Check sensors',
    enabled: true,
    phrases: ['check sensors', 'are my sensors working', 'sensor status', 'check the sensors'],
    responses: ['Sensor check: {sensor_report}.'],
    action: { type: 'sensors' },
  },
  {
    id: 'hw.status',
    group: 'hardware',
    label: 'Device status',
    enabled: true,
    phrases: ['device status', 'report device status', 'system status', 'status report'],
    responses: ['Device status: {device_status}.'],
    action: { type: 'status' },
  },
];

export const defaultRules = (): Rule[] => [
  {
    id: 'rule.hr_high',
    name: 'Elevated heart rate',
    enabled: false,
    sensor: 'heart_rate',
    op: '>',
    value: 140,
    action: 'say',
    param: 'Your heart rate is {heart_rate} beats per minute.',
    cooldownSec: 300,
  },
  {
    id: 'rule.hr_buzz',
    name: 'Buzz on very high heart rate',
    enabled: false,
    sensor: 'heart_rate',
    op: '>',
    value: 170,
    action: 'haptic',
    param: 'double',
    cooldownSec: 120,
  },
];

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

export const defaultConfig = (): AssistantConfig => {
  const now = new Date().toISOString();
  const id = newId();
  return ({
  schema: 2,
  id,
  ownership: {
    ownerAccountId: `dev-${newId()}`,
    ownerAccountType: 'development',
    ownerAssociationStatus: 'development_unverified',
    deviceId: null,
    deviceAssociationStatus: 'awaiting_device_association',
    smartphoneAuthorizationStatus: 'not_authorized',
    lifecycleStatus: 'created_not_installed',
    configurationVersion: 1,
    packageSchemaVersion: 1,
    createdAt: now,
    lastConfigurationUpdateAt: now,
    installationStatus: 'not_installed',
    installedAt: null,
  },
  packageVersion: '0.2.0',
  identity: {
    name: 'Ale-X',
    voiceGender: 'feminine',
    voicePackId: '',
    voicePackVersion: '',
    voiceType: 'calm',
    personality: 'calm',
    communicationStyle: 'concise',
    speakingSpeed: 1,
    wakeWord: 'Hey Ale-X',
  },
  profile: defaultProfile(),
  role: { id: '', version: '', settingsByRole: {}, proactivity: 'disabled', enabledTriggers: [] },
  intelligence: 'basic',
  intelligenceModeId: 'basic',
  intelligenceModeVersion: '1.0.0',
  vinPolicyVersion: 1,
  analyticsConsent: { status: 'unset', updatedAt: null },
  deviceControl: {
    enabled: false,
    operatingSystem: 'unselected',
    keyboardLayout: 'en_us_qwerty',
    permissions: {
      keyboardTextEntry: false,
      mouseNavigation: false,
      browserSearch: false,
      applicationShortcuts: false,
      mediaPresentation: false,
      multiStepWorkflows: false,
    },
    sessionTimeoutMinutes: 10,
    requireVerbalAuthorization: true,
    requireAdditionalConfirmation: true,
  },
  capabilities: {
    biometric: true,
    haptics: true,
    radar: true,
    led: true,
    navigation: false,
    emergency: false,
  },
  intents: defaultIntents(),
  rules: defaultRules(),
  connected: { backendUrl: '', timeoutMs: 8000 },
  });
};
