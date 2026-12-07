# Voice identity and expression v1

2026-12-06. Portable contract in `src/studio/speech/types.ts` and closed validators in `validation.ts`; AISDK additive contract 0.6.0. This specifies identity/capability data, not proof of voice consistency or a production voice approval.

`VoiceProfile` v1 binds stable profile ID/version/identityId; languages; evaluation/approved status; licensed-catalog rights reference and cloningAllowed=false; optional selected prerecorded pack/version/manifest SHA plus independently pinned response resources; optional offline synthesis engine/speaker/model pin; consistency status/evidence; pronunciation word/phoneme rules; rate/pitch/energy ranges; native expression and nonverbal capabilities. Pins include ID/version, exact bytes/SHA-256 and license/attribution.

Identity equality is necessary but not sufficient for perceptual similarity. An imported JSON field cannot approve itself: only an independently reviewed host catalog may supply approved profiles/resource pins. A consistency `validated` status needs real comparative evidence and a matching selected pack. When both prerecorded and dynamic paths exist, unvalidated pairing blocks dynamic substitution. Engine/model/voice/version/language mismatch fails; no arbitrary OS voice or other pack is silently chosen.

The existing developer-managed `src/voices/*-Voice` folders still determine available recording packs. An optional developer `speech-profile.json` is discovered by `src/voice-scripts/speechProfiles.ts` only for an already complete matching voice pack. Invalid/unapproved/unmatched companions are unavailable and reported in development. Profiles/models remain universal resources outside personalized AIM/ANTP; ordinary users do not upload recordings or clone identities.

## Expression request

The closed `SpeechStyle` fields are expression, intensity (0–1), bounded rate, optional supported pitch/energy, pauseMs (0–2000), optional nonverbal and futureCue. Expressions are **neutral, happy, excited, tired, playful, surprised, confused, concerned, impatient, serious and calm**. Nonverbals are **laughter, sigh and yawn**.

Unsupported native emotion becomes neutral with an explicit warning. Unsupported pitch, energy or nonverbal is rejected. Future facial/body cues produce a metadata-only warning and never invoke an actuator. A rate/pitch transformation alone is not validated emotional speech. A declared capability requires per-engine/per-voice evidence; schema validity does not establish that an adapter implements it. Pronunciation rules are data for a compatible adapter, not arbitrary SSML/code or permission to replace factual numbers.

Default neutral style is intensity 0, rate 1, no pitch/energy override, no pause/nonverbal/body cue. The evaluated Piper voice demonstrated ordinary synthesis and a length-scale variant, not emotional conditioning or nonverbal generation. No production profile is populated with unsupported expressive capabilities.

## Factual and authorization invariants

Expression cannot alter AIC authorization, factual text/quantities, private owner scope, AMI initialization/recording policy or cloud eligibility. Grounded knowledge speaks exact selected evidence/limitations while full citations stay in the returned AIC result. Oversized text fails rather than cutting a number or inventing a summary. Unacknowledged device actions are spoken as proposals, not completed operations. Future ABE may propose a style but cannot bypass profile capability checks, tools, MSS or consent.

No wake phrase is authentication. Repeated audio/utterance fragments are not new authorization; stream binding and request IDs must remain tied to the live owner/session. Real-world likeness consent, perceptual continuity across Spine/phone, pronunciation coverage, expressiveness and subjective quality remain unvalidated. No mass prerecorded pack generation or ABE implementation occurred.
