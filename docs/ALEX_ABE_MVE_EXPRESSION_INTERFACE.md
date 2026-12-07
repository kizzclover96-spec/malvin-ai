# ABE → future MVE / MAP / FBR interface v1

2026-12-06. **Declarative compatibility only. Rendering and actuation are not implemented.** Canonical type: `VisualExpression` in `src/studio/behavior/types.ts`.

```json
{
  "schemaVersion": 1,
  "target": "future_mve",
  "rendered": false,
  "facial": "serious",
  "gaze": "attentive",
  "head": "still",
  "posture": "attentive",
  "gesture": "none",
  "intensity": 0.7,
  "timing": {"anchor": "speech_start", "offsetMs": 0, "maximumMs": 1500},
  "nonverbal": null,
  "map": {"schemaVersion": 1, "category": "still"},
  "fbr": {"schemaVersion": 1, "category": "serious"},
  "authorizesActuation": false
}
```

| Field | v1 permitted meaning |
|---|---|
| facial / fbr.category | neutral, happy, excited, tired, playful, surprised, confused, concerned, impatient, serious, calm |
| gaze | neutral or attentive; no target tracking, biometrics or coordinates |
| head | still or small_nod; reference currently emits still |
| posture | neutral or attentive |
| gesture | none, greeting, acknowledgement; acknowledgement requires a successful acknowledged task |
| intensity | finite [0,1]; current ordinary metadata 0.35, safety 0.7 |
| timing | relative to actual speech start, zero offset, maximum 1,500 ms; not a measured physical synchronization guarantee |
| nonverbal | null/laughter/sigh/yawn only after selected-voice capability and behavior/safety checks |
| map | versioned future Motion Adjustment Pull category, still or acknowledgement; reference emits still |
| fbr | versioned future Facial Body Reaction expression category |
| rendered / authorizesActuation | always false; cannot authorize physical or visual execution |

When simulation is disabled, output is null unless a serious safety indication is necessary. A conceptual facial expression may differ from the actual SpeechStyle expression when the chosen synthesizer supports only neutral speech. The voice fallback warning must remain visible; a visual happy label cannot establish expressive acoustic validation.

Future consumers must validate version, field types/enums, bounds, live owner/epoch and cancellation before use. They must reject arbitrary URLs, scripts, shaders, coordinate streams, model-generated movement instructions, unknown fields/versions and stale requests. No native consumer or runtime validator for a real MVE transport exists yet; the present typed output and contract drift tests are not a wire security claim. Define the actual closed transport schema during separately approved MVE work.

MAP/FBR labels are compatibility placeholders, not assertions that future subsystem implementations already exist. Speech timing should bind to the real playback lifecycle, cancel on interruption/owner change and respect user motion/accessibility preferences. Actuation, if ever introduced, requires an independently registered and authorized AIC tool; it cannot be enabled by this metadata. No renderer, avatar, 3D dependency, facial animation, video recording or actuator was introduced in M7.
