export type MpcModeId = 'spindle_0_2' | 'spindle_0_3';
export type MpcAgreement = {
  modeId: MpcModeId;
  version: string;
  title: string;
  overview: string;
  advantages: string[];
  limitations: string[];
  risks: string[];
  privacy: string[];
  recommendedUsage: string;
  terms: string[];
  capabilityStatus: { available: string[]; beta: string[]; planned: string[] };
};

export const MPC_AGREEMENTS: Record<MpcModeId, MpcAgreement> = {
  spindle_0_2: {
    modeId: 'spindle_0_2', version: 'spindle-0.2-beta-v1', title: 'Spindle 0.02 · Offline Intelligence Agreement',
    overview: 'Spindle 0.02 is designed for smartphone-assisted offline intelligence and practical local workflows. Its actual capabilities depend on the released app, supported phone and installed resources.',
    advantages: ['Can reduce internet dependency for supported local features.', 'Supports local knowledge and configured context when those features are available.', 'Can assist with everyday organisation, study and practical workflows.'],
    limitations: ['Offline reasoning is more limited than cloud-assisted reasoning.', 'Current online information is unavailable while offline.', 'Performance depends on compatible smartphone hardware and installed resources.'],
    risks: ['AI responses may be incorrect or incomplete.', 'Commands can be misunderstood; review consequential actions.', 'Do not rely on automated assistance as the sole basis for important decisions.'],
    privacy: ['Local processing may reduce data sent to online services for features that actually run locally.', 'Connectivity-dependent services may still process data under their own published terms.'],
    recommendedUsage: 'Choose this mode when supported offline assistance, study, personal organisation or everyday local workflows are useful. Basic may be a better fit for simple hardware functions.',
    terms: ['Malvin may update this agreement when capabilities or risks materially change.', 'Acceptance applies only to Malvin Studio selection and creation; it does not add security requirements to a transferred Ale-X.', 'This system does not replace qualified medical, legal, financial or other professional judgement.'],
    capabilityStatus: { available: ['Studio configuration and mode selection are available subject to MSS clearance.'], beta: ['Offline assistant capabilities depend on the current app/firmware and configured local resources.'], planned: ['Any capability not present in the released interface or documentation remains planned and should not be assumed operational.'] },
  },
  spindle_0_3: {
    modeId: 'spindle_0_3', version: 'spindle-0.3-beta-v1', title: 'Spindle 0.3 · Cloud Intelligence Agreement',
    overview: 'Spindle 0.3 is intended for cloud-assisted reasoning and extended workflows. Cloud features require connectivity, available services and applicable Cloud Vin allowance.',
    advantages: ['Supports more complex cloud-assisted reasoning when the provider is available.', 'Can assist with research, planning, analysis and extended conversational workflows.', 'May provide broader context handling than local-only operation.'],
    limitations: ['Cloud processing requires an internet connection and available cloud services.', 'Usage is subject to Cloud Vin allowances and service interruptions.', 'Outputs can be inaccurate, incomplete or out of date.'],
    risks: ['Review AI outputs, especially before consequential actions.', 'Consider the sensitivity of information before using online features.', 'Advanced reasoning does not make automated decisions authoritative.'],
    privacy: ['Cloud requests may be processed by configured online providers under their applicable terms.', 'Avoid submitting sensitive information unless the service is approved for that data.'],
    recommendedUsage: 'Choose this mode for recurring complex reasoning, research, business planning and extended workflows. Do not select it solely because it is the highest mode.',
    terms: ['Spindle 0.3 requires the Malvin account security checks, age threshold and mandatory TOTP configured by Malvin.', 'Malvin may update this agreement when capabilities or risks materially change.', 'This agreement does not waive statutory responsibilities or replace qualified professional judgement.'],
    capabilityStatus: { available: ['Cloud request routing and usage checks are enforced by the Malvin backend when configured.'], beta: ['Assistant experiences and available tools may change during beta.'], planned: ['Unreleased features must not be treated as operational or relied upon.'] },
  },
};

export function getMpcAgreement(modeId: string): MpcAgreement | null {
  return modeId === 'spindle_0_2' || modeId === 'spindle_0_3' ? MPC_AGREEMENTS[modeId] : null;
}
