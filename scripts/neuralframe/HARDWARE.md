# NeuralFrame candidate hardware

The owner supplied the rebuilt map and reconfirmed the GPIO47 security button on 17 December 2026. Changes apply only through the existing candidate workflow. The factory sketch is preserved.

| GPIO | Connection |
| --- | --- |
| 1 / 2 | MPU6050 SDA / SCL, Wire1 at 400 kHz |
| 38 / 9 | MAX30102 SDA / SCL, Wire at 400 kHz |
| 41 / 42 | MAX30102 INT / MPU6050 INT |
| 4 / 5 / 6 | INMP441 SCK / WS / SD |
| 7 / 15 / 16 | MAX98357A DIN / BCLK / LRC |
| 12 | WS2812B data through owner's 330 Ω series resistor |
| 13 / 14 | Left / right motor transistor controls |
| 10 / 11 | IR receiver / transmitter transistor control |
| 17 / 18 / 21 | LD2410 TX to ESP RX / LD2410 RX from ESP TX / OUT |
| 19 / 20 | Native USB, reserved |
| 39 / 40 | Reserved / spare, not driven |
| 47 | Existing active-LOW physical confirmation button to GND |

GPIO38 is now exclusively MAX SDA. Motor 3 and motor 4 are unconnected reservations. Their driver pins are disabled. Existing posture cues formerly sent to lower motors now use the two physically fitted left/right motors. Other haptic timing and safety logic are unchanged.

No additional clock wire or GPIO approval is needed for this supplied map. Wire and Wire1 already initialize independently, and remain independent. Two separate data lines must not be operated with a common clock through independent hardware controllers. Both sensors would see the other's clock transitions without a shared SDA arbitration context. The supplied SCL9 and SCL2 allocation avoids that problem.

The MAX setup remains 400 samples/second, four-sample averaging, two-channel configuration, 411 μs pulse width and ADC range 4096. MPU sampling and calibration formulas are unchanged. Optical accuracy still needs physical validation after rewiring.

Inspect the actual breakout modules' pull-up voltages and resistances. Do not assume their fitted resistors or internal ESP pull-ups are adequate. Check each separate SDA/SCL pair against both modules' and ESP32-S3 I/O limits, bus capacitance and rise time at 400 kHz. A module wired to a supply rail may have pull-ups tied to that rail. Validate logic levels before connection.

References inspected

- https://docs.espressif.com/projects/esp-idf/en/release-v5.5/esp32s3/api-reference/peripherals/i2c.html
- https://www.analog.com/media/en/technical-documentation/data-sheets/max30102.pdf

## Physical lighting gate

The installed LED count has not been counted. PhysicalLedCount is therefore zero and LedWiringConfirmed is false in NeuralFrameHardware.h. These are developer settings, not app controls. Do not substitute the 67–68 estimate. Once counted, review the first-pixel/top orientation and set the verified count, then build a fresh candidate.

The renderer supports up to 128 LEDs. Its provisional LED-only budget is 100 mA at the LED supply, including an estimated 1 mA idle per configured LED and 20 mA per RGB channel at full scale. Default ambient brightness is 6%, user maximum 10%, and all patterns including white/emergency output remain below the global software current estimate. This is a conservative development allocation, not a measured supply rating. The 3.7 V battery, booster, wiring, ESP32, radar, haptics and amplifier simultaneous load budget is unknown. Physical output stays gated.

Measure LED supply voltage, LED current at worst-case white, battery/boost current, ripple and brownout margin while audio and both motors operate. Establish a developer LED allocation after reserving measured headroom for those loads. Software estimation cannot establish electrical safety. LED-off and sleep do not remove the strip chips' idle current.

## Event and configuration boundaries

The pure renderer supports startup RGB sweeps and white double confirmation, all eight ambient patterns, real-heartbeat gating, listening/processing/speaking, installation results, connection activity, battery/charging, optional movement/environment, security and emergency patterns. All events expire while masked. Only normal operational time contributes to the initial 60-second blue stage.

Native bindings consume verified installation state, owner-authorized installer operations, validated receipts, current authenticated links, recognizer events, actual PCM/ADPCM playback, existing posture alerts, sensor-loss transitions and the original physical confirmation feedback. Security/physical/SOS feedback survives decorative LEDs-off preferences, subject to the hardware gate.

No battery/charging sensor exists in the current inventory, and no native fall or proximity-alert producer is installed. Their controller inputs stay unavailable. The BLE server waiting for a phone is not an active connection attempt. No yellow attempt, fabricated heartbeat, fall, battery or charging state is produced from USB or a bare BLE connection.

Studio persists optional validated preferences with the local configuration and ANTP. AIM projects them to compatible mobile clients. Mobile stores an owner/assistant-scoped draft in existing IndexedDB. Its live apply adapter requires the existing channel, an explicit hardware.lighting permission and matching owner/device identities. The current native channel remains gated; local saving is not represented as a successful device update.

The main-loop renderer is capped near 30 Hz, or 12.5 Hz in power-saving mode, uses fixed arrays and adds no delays or allocation per frame. PCM/ADPCM chunks supply temporary amplitude estimates without retaining audio. MP3 uses the existing synchronous decoder without an amplitude callback, so its speaking indication has no claimed amplitude synchronization and display refresh during that blocking provider is limited.

Priority is SOS, critical hardware/security/battery and physical confirmation, installation, authenticated Studio session, actual connection activity, voice, power notifications, optional movement/environment, then normal/quiet/sleep. Physical confirmation keeps its original request-dependent colours. Reduced motion removes moving and flashing effects, including safer static alternatives for critical signals.
