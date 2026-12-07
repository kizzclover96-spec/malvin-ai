/*
  ANTHONY SPINE VIII  -  merged firmware (v8.1)
  Board : ESP32-S3 Dev Module (N16R8)
          Tools > PSRAM = "OPI PSRAM", USB CDC On Boot = "Enabled",
          Flash size = 16MB. Arduino-ESP32 core 3.3.8+ (required for built-in ESP_SR offline command recognition).
  MP3 voice playback is enabled only when the core provides mp3dec.h; otherwise the firmware
  reports no MP3 codec and the installer refuses compressed voice packs.

  Libraries (Library Manager):
    - Adafruit NeoPixel
    - SparkFun MAX3010x Pulse and Proximity Sensor Library
    - IRremoteESP8266
  Required libraries: ESP_SR (Arduino-ESP32 3.3.8+), ArduinoJson 6, Adafruit NeoPixel,
    SparkFun MAX3010x, IRremoteESP8266. SPIFFS stores the assistant package.
  Tools > Partition Scheme must use an ESP SR 16M scheme with a model partition;
  the ESP_SR speech models are flashed into that partition with the sketch.

  Legacy BLE service is advertised; encrypted Nordic UART is discoverable after connection.
  GPIO0 is the BOOT call button. Local voice commands use Espressif ESP_SR.
  Wake with the firmware model's configured wake phrase (the stock model says “Hey Alex”),
  then speak one of the listed commands. This is command recognition, not dictation.
  Use rated motor supply and drivers; PWM does not make a 5 V rail safe for 3 V motors.
  Every part has its OWN GPIO. Nothing shares a pin.

  I2C bus 0 : MAX30102  SDA 8  SCL 9   INT 41 (optional)
  I2C bus 1 : MPU6050   SDA 1  SCL 2   INT 42 (optional)
  Radar     : ESP RX 17 (radar TX), ESP TX 18 (radar RX), OUT 21
  Mic       : SCK 4, WS 5, SD 6            (I2S port 0, mic sits on the NECKLACE)
  Amp       : BCLK 15, LRC 16, DIN 7       (I2S port 1)
  IR        : receiver 10 (stays on the Spine), sender driver 11 (LEDs on the NECKLACE)
  LED strip : data 12 (via 330 ohm)
  Motors    : 1=13  2=14  3=38  4=39   (each via 2N2222 + diode)
  Spare     : 40, 47

  Radar parser is written for an LD2410-style UART radar (256000 baud).
  If your radar is a different model, set RADAR_ENABLED to false or tell
  me the exact name and the parser gets swapped.

  Control: text commands over BLE (Nordic UART service) or USB serial.
  Type "help" in the serial monitor (921600 baud).
  USB transfer: Ale-X Studio > Deploy > USB cable; package data is stored in SPIFFS.

  PROTOTYPE ONLY. The stress / distress logic is not a medical device and
  the thresholds below are placeholders. Do not rely on it for safety.
*/

#include <Arduino.h>
#include <Wire.h>
#include <Preferences.h>
#include <SPIFFS.h>
#include <ArduinoJson.h>
#include <mbedtls/sha256.h>
#include <math.h>
#include <Adafruit_NeoPixel.h>
#include <MAX30105.h>
#include <heartRate.h>
#include <IRremoteESP8266.h>
#include <IRrecv.h>
#include <IRsend.h>
#include <IRutils.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include "driver/i2s.h"
#include "ESP_I2S.h"
#include "ESP_SR.h"
#include <BLESecurity.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <strings.h>
#include <stdarg.h>
#include <esp_arduino_version.h>
#include <esp_heap_caps.h>

#ifndef ESP_ARDUINO_VERSION_MAJOR
#define ESP_ARDUINO_VERSION_MAJOR 2
#endif

// ------------------------------------------------------------------
//  PINS
// ------------------------------------------------------------------
const int PIN_HR_SDA = 8;
const int PIN_HR_SCL = 9;
const int PIN_HR_INT = 41;
const int PIN_IMU_SDA = 1;
const int PIN_IMU_SCL = 2;
const int PIN_IMU_INT = 42;
const int PIN_RADAR_ESP_RX = 17;
const int PIN_RADAR_ESP_TX = 18;
const int PIN_RADAR_OUT = 21;
const int PIN_MIC_SCK = 4;
const int PIN_MIC_WS = 5;
const int PIN_MIC_SD = 6;
const int PIN_AMP_BCLK = 15;
const int PIN_AMP_LRC = 16;
const int PIN_AMP_DIN = 7;
const int PIN_IR_RX = 10;
const int PIN_IR_NECKLACE = 11;
const int PIN_LED = 12;
const int PIN_MOTOR[4] = {13, 14, 38, 39};

// ------------------------------------------------------------------
//  SETTINGS
// ------------------------------------------------------------------
const bool RADAR_ENABLED = true;
const uint32_t RADAR_BAUD = 256000;

const int LED_COUNT = 60;
const uint8_t LED_MAX_BRIGHT = 77;       // ~30%. Raise only after measuring current.

const uint32_t PWM_FREQ = 2000;
const uint8_t PWM_BITS = 8;
const uint8_t MOTOR_MAX_DUTY = 153;      // ~60% of 255 (3 V coin motors on 5 V)

const long HR_TOUCH_MIN_IR = 30000;      // below this = no skin contact
const bool ENABLE_EXPERIMENTAL_HR_ALERTS = false; // opt in only after validation
const int STRESS_HR = 100;               // placeholder thresholds
const uint32_t STRESS_HOLD_MS = 15000;
const int DISTRESS_HR = 140;
const uint32_t DISTRESS_HOLD_MS = 20000;

const float POSTURE_LIMIT_DEG = 20.0f;
const uint32_t POSTURE_HOLD_MS = 5000;
const uint32_t POSTURE_COOLDOWN_MS = 20000;

const char* BLE_NAME = "ANTHONY_SPINE_v3.1";
const int BUTTON_PIN = 0; // BOOT button; do not hold during reset
#define SERVICE_UUID \
"4fafc201-1fb5-459e-8fcc-c5c9c331914b"

#define BIO_CHARACTERISTIC_UUID \
"beb5483e-36e1-4688-b7f5-ea07361b26a8"

#define DIAG_CHARACTERISTIC_UUID \
"d91e3e23-7fa3-43ef-bc28-98e3fb242bb5"

// phone -> device (write): "N:<app>|<title>", "C:R" / "C:A" / "C:I"
#define PHONE_CHARACTERISTIC_UUID \
"a3c87501-8ed3-4bdf-8a39-a01bebede295"

// device -> phone (notify): "ANSWER", "HANGUP", "CALL:<name>", "SMS:<name>|<text>", "DIAL:1".."DIAL:3"
#define CMD_CHARACTERISTIC_UUID \
"a3c87502-8ed3-4bdf-8a39-a01bebede295"


#define UART_SERVICE_UUID "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define RX_UUID      "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"
#define TX_UUID      "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"

// ------------------------------------------------------------------
//  PWM helper (core 2.x and 3.x)
// ------------------------------------------------------------------
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  #define PWM_ATTACH(i)       ledcAttach(PIN_MOTOR[i], PWM_FREQ, PWM_BITS)
  #define PWM_WRITE(i, duty)  ledcWrite(PIN_MOTOR[i], duty)
#else
  #define PWM_ATTACH(i)       do { ledcSetup(i, PWM_FREQ, PWM_BITS); ledcAttachPin(PIN_MOTOR[i], i); } while (0)
  #define PWM_WRITE(i, duty)  ledcWrite(i, duty)
#endif

// ------------------------------------------------------------------
//  GLOBALS
// ------------------------------------------------------------------
Adafruit_NeoPixel strip(LED_COUNT, PIN_LED, NEO_GRB + NEO_KHZ800);
MAX30105 hrSensor;
HardwareSerial RadarSerial(1);
Preferences prefs;

IRsend irSend(PIN_IR_NECKLACE);
IRrecv irrecv(PIN_IR_RX, 1024, 50, true);
decode_results irResults;

bool hrOk = false, imuOk = false, micOk = false, voiceOk = false, ampOk = false;

// BLE
BLEServer* bleServer = nullptr;
BLECharacteristic* txChar = nullptr;
volatile bool bleConnected = false;
struct Packet { char text[183]; bool phone; };
QueueHandle_t packetQueue = nullptr;
BLECharacteristic *pBioCharacteristic = nullptr, *pDiagCharacteristic = nullptr,
                  *pPhoneCharacteristic = nullptr, *pCmdCharacteristic = nullptr;
#define deviceConnected bleConnected
enum CallState { CALL_IDLE, CALL_RINGING, CALL_ACTIVE };
enum ButtonEvent { BTN_SHORT, BTN_LONG, BTN_DOUBLE };
volatile CallState callState = CALL_IDLE;
bool notificationPending = false;
char lastNotification[96] = "";
uint32_t notificationAt = 0;
bool notificationActive = false;
const unsigned long BUTTON_DEBOUNCE_MS = 30, LONG_PRESS_MS = 1500, DOUBLE_TAP_MS = 400;
void handleCommand(String line);
void handleSerialLine(char *line);
void sendStatus();
void saySystem(const String& key);
void runAssistantIntent(int intentIndex);
bool loadAssistantPackage(const char* path, bool activate);
bool handleTransferFrame(uint8_t type, uint8_t seq, const uint8_t* payload, uint16_t len);
uint16_t crc16Ccitt(const uint8_t* data, size_t len);
static const uint8_t FRAME_SOF0 = 0xA5, FRAME_SOF1 = 0x5A;


// haptics
uint32_t motorUntil[4] = {0, 0, 0, 0};

// heart rate
const byte RATE_SIZE = 4;
byte rates[RATE_SIZE];
byte rateSpot = 0, rateCount = 0;
long lastBeat = 0;
int hrAvg = 0;
bool skinTouch = false;
uint32_t lastBeatSeen = 0;

// imu / posture
float gx = 0, gy = 0, gz = 1;            // filtered gravity vector
float bx = 0, by = 0, bz = 1;            // calibrated upright vector
bool calibrated = false;
float tiltDeg = 0;
uint32_t slouchSince = 0;
uint32_t lastPostureBuzz = 0;

// radar
int radarState = 0;                      // 0 none, 1 moving, 2 still, 3 both
int radarDist = 0;                       // cm
uint8_t rbuf[64];
uint8_t rlen = 0;

// mic + offline speech recognition
I2SClass voiceI2S;
I2SClass ampI2S;
volatile int pendingVoiceCommand = -1;
volatile bool pendingWakeNotice = false;
portMUX_TYPE voiceCommandMux = portMUX_INITIALIZER_UNLOCKED;
static const size_t MAX_VOICE_PHRASES = 200;
sr_cmd_t voiceCommands[MAX_VOICE_PHRASES];
String voiceCommandPhrases[MAX_VOICE_PHRASES];
size_t voiceCommandCount = 0;
DynamicJsonDocument alexManifestDoc(256 * 1024);
JsonObject alexAssistant;
String alexAssistantId, alexPackageVersion, alexPackageSha;
bool alexPackageInstalled = false;
bool fsOk = false;
File transferFile;
uint32_t transferExpectedSize = 0, transferNextOffset = 0;
String transferExpectedSha;
bool transferActive = false, transferVerified = false;
uint32_t transferLastFrameAt = 0;
String lastIntentId;
int lastIntentIndex = -1;
uint32_t responseVariant = 0;
String firedRuleIds[64];
uint32_t firedRuleAt[64] = {0};
uint32_t lastRuleCheckAt = 0;


// stress / distress
uint32_t stressSince = 0;
uint32_t distressSince = 0;
uint32_t calmUntil = 0;
bool distressActive = false;
uint32_t lastDistressMsg = 0;

// led
uint8_t ledMode = 0;                     // 0 idle, 1 solid, 2 off
uint8_t lr = 0, lg = 0, lb = 0;

// ir learn
bool irLearning = false;
String irLearnName = "";
uint32_t irLearnUntil = 0;

// ------------------------------------------------------------------
//  OUTPUT HELPERS
// ------------------------------------------------------------------
void handlePhonePacket(const char *packet) {

  if (packet[0] == 'N' && packet[1] == ':') {
    strlcpy(lastNotification, packet + 2, sizeof(lastNotification));
    notificationPending = true;
    Serial.print("NOTIFICATION: ");
    Serial.println(lastNotification);
    return;
  }

  if (packet[0] == 'C' && packet[1] == ':') {
    switch (packet[2]) {
      case 'R': callState = CALL_RINGING; break;
      case 'A': callState = CALL_ACTIVE;  break;
      case 'I': callState = CALL_IDLE;    break;
      default: return;
    }
    Serial.print("CALL STATE: ");
    Serial.println(packet[2]);
    return;
  }

  // Result of a command we sent, e.g. "R:CALL_OK|John Smith", "R:NOT_FOUND",
  // "R:AMBIGUOUS", "R:NO_PERMISSION", "R:DISABLED", "R:BUSY", "R:SMS_QUEUED|..."
  if (packet[0] == 'R' && packet[1] == ':') {
    Serial.print("PHONE REPLY: ");
    Serial.println(packet + 2);
    return;
  }
}

void sendCommand(const char *command) {

  if (!deviceConnected || !pCmdCharacteristic) {
    Serial.println("PHONE NOT CONNECTED");
    return;
  }

  pCmdCharacteristic->setValue((uint8_t *)command, strlen(command));
  pCmdCharacteristic->notify();

  Serial.print("COMMAND SENT: ");
  Serial.println(command);
}

void sendCommandf(const char *format, ...) {

  char buffer[170];   // stays under the 182-byte notify limit (MTU 185)

  va_list args;
  va_start(args, format);
  vsnprintf(buffer, sizeof(buffer), format, args);
  va_end(args);

  sendCommand(buffer);
}

// ---- Call/text requests by contact name -------------------------------
// The phone resolves the name against its own contacts. No numbers are ever
// sent from this device and the contact list never leaves the phone.

void requestCall(const char *name)  { sendCommandf("CALL:%s", name); }
void requestText(const char *name, const char *message) { sendCommandf("SMS:%s|%s", name, message); }
void requestEndCall()               { sendCommand("HANGUP"); }
void requestAnswer()                { sendCommand("ANSWER"); }

void handleSerialLine(char *line) {

  while (*line == ' ') line++;

  if (strncasecmp(line, "call ", 5) == 0) {
    requestCall(line + 5);
  }
  else if (strncasecmp(line, "text ", 5) == 0) {

    char *name = line + 5;
    char *separator = strchr(name, ':');

    if (separator == nullptr) {
      Serial.println("Usage: text <name>: <message>");
      return;
    }

    *separator = '\0';

    size_t n = strlen(name);
    while (n > 0 && name[n - 1] == ' ') name[--n] = '\0';

    char *message = separator + 1;
    while (*message == ' ') message++;

    requestText(name, message);
  }
  else if (strcasecmp(line, "end") == 0 || strcasecmp(line, "hangup") == 0) {
    requestEndCall();
  }
  else if (strcasecmp(line, "answer") == 0) {
    requestAnswer();
  }
  else {
    handleCommand(String(line));
  }
}

void serialTextByte(uint8_t c) {
  static char buffer[150]; static size_t length=0; static bool overflow=false;
  if(c=='\r')return;
  if(c=='\n') { buffer[length]=0; if(!overflow&&length)handleSerialLine(buffer); if(overflow&&!transferActive)Serial.println("Serial command too long"); overflow=false; length=0; return; }
  if(c>=32&&c<127) { if(length<sizeof(buffer)-1)buffer[length++]=(char)c; else overflow=true; }
}
void serialInputByte(uint8_t c) {
  static uint8_t frame[1032]; static size_t used=0; static size_t frameSize=0;
  if(used==0) { if(c==FRAME_SOF0){frame[used++]=c;return;} serialTextByte(c);return; }
  if(used==1) {
    if(c==FRAME_SOF1){frame[used++]=c;return;}
    serialTextByte(frame[0]); used=0; serialInputByte(c); return;
  }
  if(used>=sizeof(frame)){used=frameSize=0;return;}
  frame[used++]=c;
  if(used==6) { uint16_t len=(uint16_t)frame[4]|((uint16_t)frame[5]<<8); if(len>1024){used=frameSize=0;return;} frameSize=8+len; }
  if(frameSize&&used==frameSize) {
    uint16_t got=(uint16_t)frame[used-2]|((uint16_t)frame[used-1]<<8);
    uint16_t want=crc16Ccitt(frame+2,used-4);
    if(got==want)handleTransferFrame(frame[2],frame[3],frame+6,(uint16_t)(used-8));
    used=frameSize=0;
  }
}
void updateSerialCommands() { while(Serial.available()) serialInputByte((uint8_t)Serial.read()); }

void handleButton(ButtonEvent event) {

  if (callState == CALL_RINGING) {
    if (event == BTN_SHORT) sendCommand("ANSWER");
    if (event == BTN_LONG)  sendCommand("HANGUP");
    return;
  }

  if (callState == CALL_ACTIVE) {
    sendCommand("HANGUP");
    return;
  }

  // Idle: dialing needs a deliberate gesture so a pocket press can't call.
  if (event == BTN_LONG)   sendCommand("DIAL:1");
  if (event == BTN_DOUBLE) sendCommand("DIAL:2");
}

void updateButton(unsigned long now) {

  static bool wasDown = false;
  static unsigned long downAt = 0;
  static unsigned long shortAt = 0;   // time of a pending single tap

  bool isDown = (digitalRead(BUTTON_PIN) == LOW);

  if (isDown && !wasDown) {
    downAt = now;
  }

  if (!isDown && wasDown) {

    unsigned long held = now - downAt;

    if (held >= LONG_PRESS_MS) {
      shortAt = 0;
      handleButton(BTN_LONG);
    }
    else if (held >= BUTTON_DEBOUNCE_MS) {
      if (shortAt != 0 && now - shortAt < DOUBLE_TAP_MS) {
        shortAt = 0;
        handleButton(BTN_DOUBLE);
      } else {
        shortAt = now;   // wait to see if a second tap follows
      }
    }
  }

  wasDown = isDown;

  if (shortAt != 0 && !isDown && now - shortAt >= DOUBLE_TAP_MS) {
    shortAt = 0;
    handleButton(BTN_SHORT);
  }
}

void reply(const String& s) {
  Serial.println(s);
  if (bleConnected && txChar) {
    String t = s;
    if (t.length() > 180) t = t.substring(0, 180);
    txChar->setValue((uint8_t*)t.c_str(), t.length());
    txChar->notify();
  }
}

// ------------------------------------------------------------------
//  HAPTICS
// ------------------------------------------------------------------
void motorSet(int i, uint8_t pct) {
  if (pct > 100) pct = 100;
  uint8_t duty = (uint8_t)((uint32_t)pct * MOTOR_MAX_DUTY / 100);
  PWM_WRITE(i, duty);
}

void buzz(int i, uint8_t pct, uint16_t ms) {
  motorSet(i, pct);
  motorUntil[i] = millis() + ms;
  if (motorUntil[i] == 0) motorUntil[i] = 1;
}

void hapticsUpdate() {
  uint32_t now = millis();
  static bool wasOverride = false;
  if (notificationPending) { notificationPending = false; notificationActive = true; notificationAt = now; }
  if (notificationActive && now - notificationAt >= 450) notificationActive = false;
  bool calm = calmUntil && (int32_t)(now - calmUntil) < 0;
  if (!calm) calmUntil = 0;
  bool overrideActive = distressActive || callState == CALL_RINGING || notificationActive || calm;
  if (overrideActive || wasOverride) {
    for (int i=0;i<4;i++) { motorUntil[i]=0; motorSet(i,0); }
  }
  wasOverride = overrideActive;
  if (distressActive || callState == CALL_RINGING || notificationActive) {
    uint32_t t = now - notificationAt;
    bool on = distressActive ? ((now / 300) % 2 == 0) : callState == CALL_RINGING ? (now % 1000 < 400) : (t < 150 || (t >= 300 && t < 450));
    for(int i=0;i<4;i++) motorSet(i,on ? 100 : 0);
  } else if (calm) {
    float phase = (float)(now % 10000) / 10000.0f;
    uint8_t pct = (uint8_t)((phase < 0.4f ? phase/0.4f : (1-phase)/0.6f)*60);
    motorSet(0,pct); motorSet(1,pct);
  } else {
    for(int i=0;i<4;i++) if(motorUntil[i] && (int32_t)(now-motorUntil[i])>=0) { motorSet(i,0); motorUntil[i]=0; }
  }
}

// ------------------------------------------------------------------
//  LED STRIP
// ------------------------------------------------------------------
void ledUpdate() {
  static uint32_t t = 0;
  uint32_t now = millis();
  if (now - t < 30) return;
  t = now;
  uint8_t r = 0, g = 0, b = 0;
  if (distressActive) {
    bool on = ((now / 300) % 2) == 0;
    r = on ? 255 : 0;
  } else if (callState == CALL_RINGING) {
    g = now % 1000 < 400 ? 255 : 40;
  } else if (notificationActive) {
    r = 255; g = 160;
  } else if (calmUntil) {
    float phase = (float)(now % 10000) / 10000.0f;
    float level = phase < 0.4f ? phase / 0.4f : 1.0f - (phase - 0.4f) / 0.6f;
    g = (uint8_t)(40 + level * 160);
    b = (uint8_t)(40 + level * 120);
  } else if (ledMode == 1) {
    r = lr; g = lg; b = lb;
  } else if (ledMode == 0) {
    float s = (sinf(now / 1200.0f) + 1.0f) * 0.5f;
    b = (uint8_t)(10 + s * 70);
    g = (uint8_t)(s * 20);
  }
  strip.fill(strip.Color(r, g, b));
  strip.show();
}

// ------------------------------------------------------------------
//  AUDIO (mic in, amp out)
// ------------------------------------------------------------------
void onVoiceEvent(sr_event_t event, int commandId, int phraseId) {
  (void)phraseId;
  switch (event) {
    case SR_EVENT_WAKEWORD:
    case SR_EVENT_WAKEWORD_CHANNEL:
      portENTER_CRITICAL(&voiceCommandMux);
      pendingWakeNotice = true;
      portEXIT_CRITICAL(&voiceCommandMux);
      ESP_SR.setMode(SR_MODE_COMMAND);
      break;
    case SR_EVENT_TIMEOUT:
      ESP_SR.setMode(SR_MODE_WAKEWORD);
      break;
    case SR_EVENT_COMMAND:
      portENTER_CRITICAL(&voiceCommandMux);
      pendingVoiceCommand = commandId;
      portEXIT_CRITICAL(&voiceCommandMux);
      ESP_SR.setMode(SR_MODE_COMMAND);
      break;
    default:
      break;
  }
}

bool micInit() {
  // ESP_SR owns this microphone I2S stream once an assistant package is loaded.
  voiceI2S.setTimeout(1000);
  voiceI2S.setPins(PIN_MIC_SCK, PIN_MIC_WS, -1, PIN_MIC_SD);
  if (!voiceI2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT,
                      I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)) return false;
  return voiceI2S.configureRX(16000, I2S_DATA_BIT_WIDTH_32BIT,
                              I2S_SLOT_MODE_MONO, I2S_RX_TRANSFORM_32_TO_16);
}

bool ampInit() {
  ampI2S.setPins(PIN_AMP_BCLK, PIN_AMP_LRC, PIN_AMP_DIN, -1);
  return ampI2S.begin(I2S_MODE_STD, 24000, I2S_DATA_BIT_WIDTH_16BIT,
                      I2S_SLOT_MODE_STEREO);
}

void beep(int freq, int ms) {
  if (!ampOk) { reply("amp not ready"); return; }
  const int SR = 24000;
  int total = SR * ms / 1000;
  int16_t frames[128 * 2];
  float ph = 0;
  float inc = 2.0f * PI * freq / SR;
  int done = 0;
  while (done < total) {
    int n = min(128, total - done);
    for (int i = 0; i < n; i++) {
      int16_t s = (int16_t)(sinf(ph) * 6000);
      ph += inc;
      if (ph > 2.0f * PI) ph -= 2.0f * PI;
      frames[2 * i] = s;
      frames[2 * i + 1] = s;
    }
    ampI2S.write((const uint8_t*)frames, n * 4);
    done += n;
  }
}

void micPoll() {
  // ESP_SR runs the mic capture and speech recognition in its own task.
  // Do not read the I2S stream here; a second reader would steal audio frames.
} 

void voiceCommandsPoll() {
  int commandId;
  bool wakeNotice;
  portENTER_CRITICAL(&voiceCommandMux);
  commandId = pendingVoiceCommand;
  pendingVoiceCommand = -1;
  wakeNotice = pendingWakeNotice;
  pendingWakeNotice = false;
  portEXIT_CRITICAL(&voiceCommandMux);
  if (wakeNotice && alexPackageInstalled) reply("Listening for a command.");
  if (commandId < 1 || !alexPackageInstalled) return;
  if(commandId==(int)alexAssistant["intents"].as<JsonArray>().size()+1) {
    if(alexAssistant["intelligence"]!="basic"&&lastIntentIndex>=0)runAssistantIntent(lastIntentIndex);
    else saySystem("sys_unknown");
    return;
  }
  runAssistantIntent(commandId - 1);
}



// ------------------------------------------------------------------
//  ALE-X PACKAGE STORAGE, TRANSFER AND OFFLINE RESPONSE
// ------------------------------------------------------------------
static const char* ACTIVE_PACKAGE = "/alex.antp";
static const char* STAGE_PACKAGE = "/stage.antp";
static const char* BACKUP_PACKAGE = "/backup.antp";
static const uint32_t MAX_PACKAGE_BYTES = 6 * 1024 * 1024;
static const uint8_t MSG_HELLO=0x01, MSG_BEGIN=0x02, MSG_DATA=0x03, MSG_END=0x04,
  MSG_COMMIT=0x05, MSG_ABORT=0x06, MSG_STATUS=0x07, MSG_HELLO_ACK=0x81,
  MSG_BEGIN_ACK=0x82, MSG_ACK=0x83, MSG_VERIFY=0x84, MSG_COMMIT_ACK=0x85,
  MSG_ABORT_ACK=0x86, MSG_STATUS_ACK=0x87, MSG_ERROR=0xFF;
static uint32_t activeDataStart = 0;

uint16_t crc16Ccitt(const uint8_t* data, size_t len) {
  uint16_t crc = 0xFFFF;
  for (size_t i=0; i<len; ++i) {
    crc ^= (uint16_t)data[i] << 8;
    for (uint8_t b=0; b<8; ++b) crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}
void sendTransferFrame(uint8_t type, uint8_t seq, const uint8_t* payload=nullptr, uint16_t len=0) {
  if (len > 1024) return;
  uint8_t hdr[6] = {FRAME_SOF0, FRAME_SOF1, type, seq, (uint8_t)len, (uint8_t)(len >> 8)};
  uint16_t crc = 0xFFFF;
  for (uint8_t i=2; i<6; ++i) { crc ^= (uint16_t)hdr[i] << 8; for (uint8_t b=0;b<8;++b) crc=(crc&0x8000)?(uint16_t)((crc<<1)^0x1021):(uint16_t)(crc<<1); }
  for (uint16_t i=0;i<len;++i) { crc ^= (uint16_t)payload[i] << 8; for (uint8_t b=0;b<8;++b) crc=(crc&0x8000)?(uint16_t)((crc<<1)^0x1021):(uint16_t)(crc<<1); }
  Serial.write(hdr, sizeof(hdr));
  if (len) Serial.write(payload, len);
  Serial.write((uint8_t)(crc & 0xFF)); Serial.write((uint8_t)(crc >> 8)); Serial.flush();
}
void sendTransferJson(uint8_t type, uint8_t seq, const char* json) {
  sendTransferFrame(type, seq, (const uint8_t*)json, (uint16_t)strlen(json));
}
void sendTransferError(uint8_t seq, const char* code, const char* message) {
  char out[240]; snprintf(out,sizeof(out),"{\"code\":\"%s\",\"message\":\"%s\"}",code,message);
  sendTransferJson(MSG_ERROR,seq,out);
}
uint32_t getU32(const uint8_t* b) { return (uint32_t)b[0] | ((uint32_t)b[1]<<8) | ((uint32_t)b[2]<<16) | ((uint32_t)b[3]<<24); }
void putU32(uint8_t* b,uint32_t v) { b[0]=v&255; b[1]=(v>>8)&255; b[2]=(v>>16)&255; b[3]=(v>>24)&255; }
String hexBytes(const uint8_t* b,size_t n) { const char* h="0123456789abcdef"; String s; s.reserve(n*2); for(size_t i=0;i<n;++i){s+=h[b[i]>>4];s+=h[b[i]&15];} return s; }
uint32_t pad4u32(uint32_t n) { return (n+3u)&~3u; }

bool hashFileRange(File& f, uint32_t offset, uint32_t size, String& out) {
  if (!f.seek(offset)) return false;
  mbedtls_sha256_context ctx; mbedtls_sha256_init(&ctx);
  bool ok = mbedtls_sha256_starts_ret(&ctx,0)==0;
  uint8_t buf[1024]; uint32_t left=size;
  while (ok && left) {
    size_t n=f.read(buf,min((uint32_t)sizeof(buf),left)); if (!n) {ok=false;break;}
    ok = mbedtls_sha256_update_ret(&ctx,buf,n)==0; left -= n;
  }
  uint8_t digest[32]; if (ok) ok=mbedtls_sha256_finish_ret(&ctx,digest)==0;
  mbedtls_sha256_free(&ctx); if (!ok) return false;
  out=hexBytes(digest,sizeof(digest)); return true;
}
bool packageHash(File& f, uint32_t bodySize, String& out) { return hashFileRange(f,0,bodySize,out); }
bool hasCapability(JsonArray caps,const char* cap) { for(JsonVariant v:caps) if(v.as<const char*>() && !strcmp(v.as<const char*>(),cap)) return true; return false; }
bool firmwareAtLeast(const char* needed) {
  if (!needed) return false;
  int a=0,b=0,c=0; if(sscanf(needed,"%d.%d.%d",&a,&b,&c)!=3) return false;
  if (0 != a) return 0 > a;
  if (3 != b) return 3 > b;
  return 0 >= c;
}

bool validatePackageFile(File& f, const String& expectedSha, bool checkHardware) {
  if (!f || f.size()<48 || f.size()>MAX_PACKAGE_BYTES) return false;
  uint8_t h[16]; if(f.read(h,sizeof(h))!=sizeof(h)) return false;
  if(h[0]!='A'||h[1]!='N'||h[2]!='T'||h[3]!='P'||h[4]!=1||h[5]!=0) return false;
  uint32_t manifestLen=getU32(h+8), dataLen=getU32(h+12);
  uint32_t dataStart=16+pad4u32(manifestLen);
  uint64_t expectedSize=(uint64_t)dataStart+dataLen+32;
  if(!manifestLen || manifestLen>192*1024 || expectedSize!=f.size()) return false;
  String bodySha; if(!packageHash(f,(uint32_t)f.size()-32,bodySha)) return false;
  uint8_t trailer[32]; if(!f.seek(f.size()-32)||f.read(trailer,32)!=32) return false;
  if(bodySha!=hexBytes(trailer,32) || (expectedSha.length() && bodySha!=expectedSha)) return false;
  char* json=(char*)malloc(manifestLen+1); if(!json) return false;
  bool readOk=f.seek(16) && f.read((uint8_t*)json,manifestLen)==manifestLen; json[manifestLen]=0;
  if(!readOk) { free(json); return false; }
  alexManifestDoc.clear(); DeserializationError de=deserializeJson(alexManifestDoc,json,manifestLen);
  free(json); if(de || alexManifestDoc["format"]!="anthony-package" || alexManifestDoc["formatVersion"]!=1) return false;
  JsonObject root=alexManifestDoc.as<JsonObject>();
  if(!root["assistant"].is<JsonObject>() || !root["requires"].is<JsonObject>() || !root["resources"].is<JsonArray>()) return false;
  JsonObject selectedVoice=root["assistant"]["voice"].as<JsonObject>();
  JsonObject voiceManifest=root["voiceManifest"].as<JsonObject>();
  if(selectedVoice.isNull() || !selectedVoice["packId"].as<String>().length() ||
     !selectedVoice["packVersion"].as<String>().length() || voiceManifest["version"]!=1 ||
     !voiceManifest["responses"].is<JsonArray>()) return false;
  if(voiceManifest["responses"].size()!=root["resources"].as<JsonArray>().size()) return false;
  JsonObject req=root["requires"];
  if(req["protocol"]!=1 || !firmwareAtLeast(req["minFirmware"].as<const char*>())) return false;
  if(checkHardware) {
    bool hw=false; for(JsonVariant v:req["hardware"].as<JsonArray>()) if(v.as<const char*>() && !strcmp(v.as<const char*>(),"neuralspine-s3-n16r8")) hw=true;
    if(!hw) return false;
    JsonArray caps=req["capabilities"].as<JsonArray>();
    for(JsonVariant v:caps) {
      const char* cap=v.as<const char*>();
      if(!cap || (strcmp(cap,"biometric")&&strcmp(cap,"haptics")&&strcmp(cap,"radar")&&strcmp(cap,"led"))) return false;
    }
  }
  for(JsonObject r:root["resources"].as<JsonArray>()) {
    uint32_t off=r["offset"]|0, size=r["size"]|0;
    String format=r["format"].as<String>();
    bool audioFormatOk=false;
    if(format=="pcm_s16le") audioFormatOk=(r["rate"]==16000 && r["channels"]==1 && r["bits"]==16);
#ifdef ARDUINO_HAS_MP3_DECODER
    if(format=="mp3") audioFormatOk=(r["rate"]==24000 && r["channels"]==1 && r["bits"]==16);
#endif
    String id=r["id"].as<String>(); bool listed=false;
    for(JsonObject response:voiceManifest["responses"].as<JsonArray>()) {
      if(response["id"].as<String>()==id && response["format"].as<String>()==format) listed=true;
    }
    if((uint64_t)off+size>dataLen || !size || !audioFormatOk || !listed ||
       r["voicePackId"].as<String>()!=selectedVoice["packId"].as<String>()) return false;
    String hash; if(!hashFileRange(f,dataStart+off,size,hash) || hash!=r["sha256"].as<String>()) return false;
  }
  const char* coreVoiceIds[]={"hello","understood","battery_low","device_connected","command_failed","goodbye","sys_unknown","sys_unsupported","sys_unavailable","sys_not_saved"};
  for(const char* id:coreVoiceIds) {
    bool found=false; for(JsonObject r:root["resources"].as<JsonArray>()) if(r["id"].as<String>()==id) found=true;
    if(!found) return false;
  }
  activeDataStart=dataStart;
  return true;
}

String recognizerPhrase(const char* phrase) {
  String raw=phrase?String(phrase):String(); raw.toLowerCase(); raw.replace("spo2","oxygen");
  String out; bool pendingSpace=false;
  for(size_t i=0;i<raw.length();++i){char c=raw[i];if(c>='a'&&c<='z'){if(pendingSpace&&out.length())out+=' ';pendingSpace=false;out+=c;}else if(c==' '||c=='\t'||c=='\r'||c=='\n'||c=='\''||c=='-'){pendingSpace=out.length()>0;}else return String();}
  out.trim(); return out;
}
bool buildSpeechCommands() {
  voiceCommandCount=0;
  JsonArray intents=alexAssistant["intents"].as<JsonArray>();
  for(size_t i=0;i<intents.size();++i) {
    JsonObject intent=intents[i]; if(intent["enabled"]==false) continue;
    JsonArray phrases=intent["phrases"].as<JsonArray>();
    for(JsonVariant p:phrases) {
      const char* phrase=p.as<const char*>(); if(!phrase || !*phrase) continue;
      if(voiceCommandCount>=MAX_VOICE_PHRASES) return false;
      voiceCommandPhrases[voiceCommandCount]=recognizerPhrase(phrase);
      if(!voiceCommandPhrases[voiceCommandCount].length()) return false;
      voiceCommands[voiceCommandCount]={(int)i+1,voiceCommandPhrases[voiceCommandCount].c_str()};
      ++voiceCommandCount;
    }
  }
  if(alexAssistant["intelligence"]!="basic") {
    const char* repeatPhrases[]={"again","repeat that","check again","one more time"};
    for(const char* phrase:repeatPhrases) {
      if(voiceCommandCount>=MAX_VOICE_PHRASES) return false;
      voiceCommandPhrases[voiceCommandCount]=phrase;
      voiceCommands[voiceCommandCount]={(int)intents.size()+1,voiceCommandPhrases[voiceCommandCount].c_str()};
      ++voiceCommandCount;
    }
  }
  return voiceCommandCount>0;
}

bool loadAssistantPackage(const char* path, bool activate) {
  if(!fsOk) return false;
  File f=SPIFFS.open(path,"r"); if(!f) return false;
  bool ok=validatePackageFile(f,"",true);
  if(ok) {
    JsonObject root=alexManifestDoc.as<JsonObject>();
    alexAssistant=root["assistant"].as<JsonObject>();
    alexAssistantId=root["assistantId"].as<String>();
    alexPackageVersion=root["packageVersion"].as<String>();
    alexPackageSha=""; hashFileRange(f,0,f.size()-32,alexPackageSha);
    alexPackageInstalled=true;
    if(activate) {
      if(voiceOk) ESP_SR.end();
      voiceOk=false;
      if(buildSpeechCommands()) {
        ESP_SR.onEvent(onVoiceEvent);
        voiceOk=ESP_SR.begin(voiceI2S,voiceCommands,voiceCommandCount,SR_CHANNELS_MONO,SR_MODE_WAKEWORD,"M");
      }
      if(!voiceOk) alexPackageInstalled=false;
    }
  }
  f.close();
  if(!ok) { alexPackageInstalled=false; voiceOk=false; }
  return ok && (!activate || voiceOk);
}

JsonObject deviceInfoJson(JsonDocument& d) {
  JsonObject o=d.to<JsonObject>(); o["proto"]=1; o["fw"]="0.3.0"; o["hw"]="neuralspine-s3-n16r8";
  JsonArray caps=o["caps"].to<JsonArray>(); caps.add("biometric"); caps.add("haptics"); caps.add("radar"); caps.add("led");
  JsonObject audio=o["audio"].to<JsonObject>(); audio["in"]=micOk; audio["out"]=ampOk;
  JsonArray codecs=audio["codecs"].to<JsonArray>();
#ifdef ARDUINO_HAS_MP3_DECODER
  codecs.add("mp3");
#endif
  uint32_t total=fsOk?SPIFFS.totalBytes():0;
  JsonObject storage=o["storage"].to<JsonObject>(); storage["free"]=fsOk?total-SPIFFS.usedBytes():0; storage["max"]=min(total,MAX_PACKAGE_BYTES);
  if(alexPackageInstalled) { JsonObject installed=o["installed"].to<JsonObject>(); installed["assistantId"]=alexAssistantId; installed["packageVersion"]=alexPackageVersion; installed["sha256"]=alexPackageSha; }
  else o["installed"]=nullptr;
  return o;
}
void replyTransferJson(uint8_t type,uint8_t seq,JsonDocument& d) { char out[768]; size_t n=serializeJson(d,out,sizeof(out)); sendTransferFrame(type,seq,(const uint8_t*)out,(uint16_t)n); }

bool handleTransferFrame(uint8_t type,uint8_t seq,const uint8_t* payload,uint16_t len) {
  transferActive=true; transferLastFrameAt=millis();
  if(type==MSG_HELLO || type==MSG_STATUS) {
    StaticJsonDocument<512> d; deviceInfoJson(d);
    replyTransferJson(type==MSG_HELLO?MSG_HELLO_ACK:MSG_STATUS_ACK,seq,d); return true;
  }
  if(type==MSG_BEGIN) {
    StaticJsonDocument<512> req; if(deserializeJson(req,payload,len)) {sendTransferError(seq,"BAD_JSON","Invalid BEGIN payload.");return true;}
    uint32_t size=req["size"]|0; String sha=req["sha256"]|"";
    uint32_t free=fsOk?SPIFFS.totalBytes()-SPIFFS.usedBytes():0;
    if(!fsOk||!size||size>MAX_PACKAGE_BYTES||size>free) {
      StaticJsonDocument<256> d; d["ok"]=false; d["code"]="NO_SPACE"; d["message"]="Package does not fit in Spine storage.";
      replyTransferJson(MSG_BEGIN_ACK,seq,d); return true;
    }
    if(transferFile) transferFile.close(); SPIFFS.remove(STAGE_PACKAGE);
    transferFile=SPIFFS.open(STAGE_PACKAGE,"w"); transferExpectedSize=size; transferExpectedSha=sha;
    transferNextOffset=0; transferVerified=false;
    StaticJsonDocument<128> d; d["ok"]=(bool)transferFile; d["resumeOffset"]=0;
    if(!transferFile) {d["code"]="STORAGE";d["message"]="Could not create the staging file.";}
    replyTransferJson(MSG_BEGIN_ACK,seq,d); return true;
  }
  if(type==MSG_DATA) {
    if(!transferFile || len<4) {sendTransferError(seq,"NO_SESSION","No assistant transfer is active.");return true;}
    uint32_t off=getU32(payload); uint16_t n=len-4;
    if(off==transferNextOffset && transferNextOffset+n<=transferExpectedSize) {
      size_t wrote=transferFile.write(payload+4,n); if(wrote==n) transferNextOffset+=n;
    }
    transferFile.flush(); uint8_t ack[4]; putU32(ack,transferNextOffset); sendTransferFrame(MSG_ACK,seq,ack,sizeof(ack)); return true;
  }
  if(type==MSG_END) {
    if(transferFile) transferFile.flush();
    bool ok=transferFile && transferNextOffset==transferExpectedSize;
    if(transferFile) transferFile.close();
    File f=SPIFFS.open(STAGE_PACKAGE,"r"); ok=ok && validatePackageFile(f,transferExpectedSha,true); if(f)f.close();
    if(SPIFFS.exists(ACTIVE_PACKAGE)) loadAssistantPackage(ACTIVE_PACKAGE,false);
    transferVerified=ok;
    StaticJsonDocument<256> d; d["ok"]=ok; if(!ok){d["code"]="BAD_PACKAGE";d["detail"]="The package is incomplete, damaged, incompatible, or uses unsupported hardware capabilities.";}
    replyTransferJson(MSG_VERIFY,seq,d); return true;
  }
  if(type==MSG_COMMIT) {
    StaticJsonDocument<256> d; bool ok=transferVerified, oldMoved=false, newMoved=false;
    SPIFFS.remove(BACKUP_PACKAGE);
    bool had=SPIFFS.exists(ACTIVE_PACKAGE);
    if(ok && had) { oldMoved=SPIFFS.rename(ACTIVE_PACKAGE,BACKUP_PACKAGE); ok=oldMoved; }
    if(ok) { newMoved=SPIFFS.rename(STAGE_PACKAGE,ACTIVE_PACKAGE); ok=newMoved; }
    if(ok) ok=loadAssistantPackage(ACTIVE_PACKAGE,true);
    if(ok) {SPIFFS.remove(BACKUP_PACKAGE); d["ok"]=true; JsonObject installed=d["installed"].to<JsonObject>(); installed["assistantId"]=alexAssistantId; installed["packageVersion"]=alexPackageVersion; installed["sha256"]=alexPackageSha;}
    else { if(newMoved&&SPIFFS.exists(ACTIVE_PACKAGE)) SPIFFS.remove(ACTIVE_PACKAGE); if(oldMoved&&SPIFFS.exists(BACKUP_PACKAGE))SPIFFS.rename(BACKUP_PACKAGE,ACTIVE_PACKAGE); if(SPIFFS.exists(ACTIVE_PACKAGE))loadAssistantPackage(ACTIVE_PACKAGE,true); d["ok"]=false; d["code"]="COMMIT_FAILED"; d["detail"]="Could not activate the new assistant; restored the previous package."; }
    transferVerified=false; replyTransferJson(MSG_COMMIT_ACK,seq,d); return true;
  }
  if(type==MSG_ABORT) { if(transferFile)transferFile.close(); SPIFFS.remove(STAGE_PACKAGE); transferExpectedSize=transferNextOffset=0; transferVerified=false; sendTransferFrame(MSG_ABORT_ACK,seq); return true; }
  sendTransferError(seq,"UNKNOWN_MESSAGE","Unknown transfer message."); return true;
}

// Respond to the recognized packaged phrase and play its prerecorded response.
String systemText(const String& key) {
  if(key=="sys_unknown")return "Sorry, I didn’t catch that.";
  if(key=="sys_unsupported")return "That isn’t available on this device.";
  if(key=="sys_unavailable")return "I can’t read that right now.";
  if(key=="sys_not_saved")return "I don’t have that saved yet.";
  return "I can’t read that right now.";
}
String phraseText(const String& id) {
  JsonArray rs=alexManifestDoc["resources"].as<JsonArray>();
  for(JsonObject r:rs) if(r["id"].as<String>()==id) return r["id"].as<String>();
  return String();
}
void playResource(const String& id) {
  if(!ampOk || !fsOk || !alexPackageInstalled) return;
  JsonArray rs=alexManifestDoc["resources"].as<JsonArray>(); JsonObject found;
  for(JsonObject r:rs) if(r["id"].as<String>()==id){found=r;break;}
  if(found.isNull()) return;
  uint32_t off=activeDataStart+found["offset"].as<uint32_t>(), bytes=found["size"].as<uint32_t>();
  File f=SPIFFS.open(ACTIVE_PACKAGE,"r"); if(!f||!f.seek(off)){if(f)f.close();return;}
  if(found["format"]=="mp3") {
#ifdef ARDUINO_HAS_MP3_DECODER
    uint8_t* encoded=(uint8_t*)heap_caps_malloc(bytes,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!encoded) encoded=(uint8_t*)malloc(bytes);
    if(encoded) {
      if(f.read(encoded,bytes)==bytes) {
        ampI2S.configureTX(24000,I2S_DATA_BIT_WIDTH_16BIT,I2S_SLOT_MODE_STEREO);
        ampI2S.playMP3(encoded,bytes);
      }
      free(encoded);
    }
#endif
    f.close(); return;
  }
  ampI2S.configureTX(16000,I2S_DATA_BIT_WIDTH_16BIT,I2S_SLOT_MODE_STEREO);
  int16_t mono[128], stereo[256]; uint32_t samples=bytes/2;
  while(samples) {
    uint16_t n=min((uint32_t)128,samples); if(f.read((uint8_t*)mono,n*2)!=(size_t)n*2)break;
    for(uint16_t i=0;i<n;++i){stereo[i*2]=mono[i];stereo[i*2+1]=mono[i];}
    ampI2S.write((const uint8_t*)stereo,n*4); samples-=n;
  }
  ampI2S.configureTX(24000,I2S_DATA_BIT_WIDTH_16BIT,I2S_SLOT_MODE_STEREO);
  f.close();
}
String normalizeLocal(String t) {
  t.toLowerCase(); t.replace("’", "'"); t.replace("'", "");
  String out; bool space=true;
  for(size_t i=0;i<t.length();++i){char c=t[i]; if((c>='a'&&c<='z')||(c>='0'&&c<='9')){out+=c;space=false;}else if(c==' '||c=='\t'||c=='\n'||c=='\r'){if(!space){out+=' ';space=true;}}else if(!space){out+=' ';space=true;}}
  out.trim(); return out;
}
void fnvChar16(uint32_t& h,uint16_t c) { h^=c; h*=0x01000193; }
String textClipId(String text) {
  text.trim(); String compact; bool pendingSpace=false;
  for(size_t i=0;i<text.length();++i){char c=text[i];if(c==' '||c=='\t'||c=='\r'||c=='\n'){if(compact.length())pendingSpace=true;}else{if(pendingSpace){compact+=' ';pendingSpace=false;}compact+=c;}}
  uint32_t h=0x811C9DC5;
  for(size_t i=0;i<compact.length();) {
    uint8_t c=(uint8_t)compact[i++]; uint32_t cp=c;
    if(c>=0xF0&&i+2<compact.length()){cp=((c&7)<<18)|(((uint8_t)compact[i]&63)<<12)|(((uint8_t)compact[i+1]&63)<<6)|((uint8_t)compact[i+2]&63);i+=3;}
    else if(c>=0xE0&&i+1<compact.length()){cp=((c&15)<<12)|(((uint8_t)compact[i]&63)<<6)|((uint8_t)compact[i+1]&63);i+=2;}
    else if(c>=0xC0&&i<compact.length()){cp=((c&31)<<6)|((uint8_t)compact[i]&63);i++;}
    if(cp<=0xFFFF)fnvChar16(h,(uint16_t)cp);else{cp-=0x10000;fnvChar16(h,(uint16_t)(0xD800+(cp>>10)));fnvChar16(h,(uint16_t)(0xDC00+(cp&0x3FF)));}
  }
  char b[11]; snprintf(b,sizeof(b),"s_%08lx",(unsigned long)h); return String(b);
}
void speakPiece(const String& id,const String& text,String& output) {
  if(output.length())output+=' ';
  output+=text;
  playResource(id);
}
String ownerValue(const String& name) {
  if(name=="assistant_name")return alexAssistant["name"].as<String>();
  JsonObject owner=alexAssistant["owner"].as<JsonObject>();
  if(name=="owner_name")return owner["preferredName"].as<String>();
  if(name=="owner_language")return owner["language"].as<String>();
  if(name=="owner_interests")return owner["interests"].as<String>();
  if(name=="owner_preferences")return owner["preferences"].as<String>();
  if(name=="owner_occupation")return owner["occupation"].as<String>();
  if(name=="owner_routines")return owner["routines"].as<String>();
  return String();
}
String numberWordLocal(int n) {
  const char* ones[]={"zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"};
  const char* tens[]={"","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"};
  if(n==100)return "hundred"; if(n>=0&&n<20)return ones[n]; if(n>=20&&n<=90&&n%10==0)return tens[n/10]; return String();
}
void renderTemplateAndSpeak(const String& templ) {
  String output; int at=0;
  while(at<(int)templ.length()) {
    int open=templ.indexOf('{',at);
    if(open<0){String t=templ.substring(at);t.trim();if(t.length())speakPiece(textClipId(t),t,output);break;}
    if(open>at){String t=templ.substring(at,open);t.trim();if(t.length())speakPiece(textClipId(t),t,output);}
    int close=templ.indexOf('}',open+1); if(close<0)break;
    String var=templ.substring(open+1,close); String val;
    if(var=="heart_rate"||var=="spo2") {
      int n=var=="heart_rate"?hrAvg:-1; bool valid=(n>=30&&n<=230&&skinTouch&&hrOk);
      if(var=="spo2")valid=false;
      if(valid){val=String(n);int rem=n;if(rem>=100){speakPiece("n_"+String(rem/100),numberWordLocal(rem/100),output);speakPiece("n_100","hundred",output);rem%=100;}if(rem>0){if(rem>=20){int t=rem-rem%10;speakPiece("n_"+String(t),numberWordLocal(t),output);rem%=10;}if(rem>0)speakPiece("n_"+String(rem),numberWordLocal(rem),output);}}
    } else if(var=="device_status"||var=="sensor_report") {
      String state=(var=="device_status"?(hrOk&&imuOk?"ok":"degraded"):(hrOk?"ok":"fault"));
      String phrase=var=="device_status"?(state=="ok"?"all systems are running":"one or more sensors are unavailable"):(state=="ok"?"the heart rate sensor is online":"the heart rate sensor is not responding");
      val=phrase; speakPiece("enum_"+var+"_"+state,phrase,output);
    } else {val=ownerValue(var);if(val.length())speakPiece("var_"+var,val,output);}
    if(!val.length()){val=systemText("sys_not_saved");speakPiece("sys_not_saved",val,output);}
    if(output.length() && output[output.length()-1]==' ')output.remove(output.length()-1);
    output+=' '; at=close+1;
  }
  output.trim(); output.replace(" .","."); output.replace(" ,",","); output.replace(" !","!"); output.replace(" ?","?"); if(output.length())reply(output);
}
void saySystem(const String& key) { String t=systemText(key); playResource(key); reply(t); }
void setLedColorName(const String& color) {
  ledMode=1;
  if(color=="red"){lr=255;lg=0;lb=0;}
  else if(color=="green"){lr=0;lg=255;lb=0;}
  else if(color=="blue"){lr=0;lg=0;lb=255;}
  else if(color=="amber"||color=="yellow"){lr=255;lg=150;lb=0;}
  else if(color=="purple"){lr=120;lg=0;lb=180;}
  else if(color=="white"){lr=180;lg=180;lb=180;}
  else {ledMode=0;}
}
void runAssistantIntent(int intentIndex) {
  JsonArray intents=alexAssistant["intents"].as<JsonArray>(); if(intentIndex<0||intentIndex>=(int)intents.size()){saySystem("sys_unknown");return;}
  JsonObject intent=intents[intentIndex];
  const char* capability=intent["capability"]|"";
  if(*capability && !hasCapability(alexAssistant["capabilities"].as<JsonArray>(),capability)){saySystem("sys_unsupported");return;}
  String response;
  if(intent["locked"].is<const char*>()) response=intent["responses"][0].as<String>();
  else {
    JsonArray required=intent["requires"].as<JsonArray>();
    bool unavailable=false;
    for(JsonVariant v:required){String name=v.as<String>();if(name=="heart_rate"&&(!hrOk||!skinTouch||hrAvg<30||hrAvg>230))unavailable=true;else if(name=="spo2")unavailable=true;else if((name.startsWith("owner_")||name=="assistant_name")&&!ownerValue(name).length())unavailable=true;}
    if(unavailable)response=intent["unavailable"].as<String>();
    if(unavailable&&!response.length()){saySystem("sys_unavailable");return;}
    if(!unavailable){JsonArray choices=intent["responses"].as<JsonArray>();if(choices.size())response=choices[responseVariant++%choices.size()].as<String>();}
  }
  if(!response.length()){saySystem("sys_unavailable");return;}
  renderTemplateAndSpeak(response);
  lastIntentId=intent["id"].as<String>();
  lastIntentIndex=intentIndex;
  JsonObject action=intent["action"].as<JsonObject>(); const char* type=action["type"]|""; const char* value=action["value"]|"";
  if(!strcmp(type,"status"))sendStatus();
  else if(!strcmp(type,"sensors"))sendStatus();
  else if(!strcmp(type,"haptics")){if(!strcmp(value,"off")){for(int i=0;i<4;i++){motorUntil[i]=0;motorSet(i,0);}}else for(int i=0;i<4;i++)buzz(i,60,250);}
  else if(!strcmp(type,"led")){if(!strcmp(value,"off"))ledMode=2;else ledMode=0;}
}

void evaluateAssistantRules() {
  if(!alexPackageInstalled || alexAssistant["intelligence"]=="basic" || millis()-lastRuleCheckAt<1000) return;
  lastRuleCheckAt=millis(); JsonArray rules=alexAssistant["rules"].as<JsonArray>();
  for(JsonObject rule:rules) {
    if(rule["enabled"]==false)continue;
    String sensor=rule["sensor"].as<String>(); if(sensor!="heart_rate")continue;
    if(!hrOk||!skinTouch||hrAvg<30||hrAvg>230)continue;
    String op=rule["op"].as<String>(); float threshold=rule["value"]|0.0f;
    bool hit=op==">"?hrAvg>threshold:hrAvg<threshold; if(!hit)continue;
    String id=rule["id"].as<String>(); size_t slot=64;
    for(size_t i=0;i<64;i++){if(firedRuleIds[i]==id){slot=i;break;}if(!firedRuleIds[i].length()&&slot==64)slot=i;}
    if(slot==64)continue;
    uint32_t cooldown=(rule["cooldownSec"]|300)*1000UL, now=millis();
    if(firedRuleIds[slot]==id&&now-firedRuleAt[slot]<cooldown)continue;
    firedRuleIds[slot]=id; firedRuleAt[slot]=now;
    String action=rule["action"].as<String>(), param=rule["param"].as<String>();
    if(action=="haptic"){for(int i=0;i<4;i++)buzz(i,60,350);}
    else if(action=="led"){if(param=="off")ledMode=2;else setLedColorName(param);}
    else if(action=="say")renderTemplateAndSpeak(param);
  }
}

// ------------------------------------------------------------------
//  HEART RATE (MAX30102)
// ------------------------------------------------------------------
bool hrInit() {
  Wire.begin(PIN_HR_SDA, PIN_HR_SCL, 400000);
  if (!hrSensor.begin(Wire, I2C_SPEED_FAST)) return false;
  hrSensor.setup(0x3F, 4, 2, 400, 411, 4096);
  hrSensor.setPulseAmplitudeRed(0x1F);
  hrSensor.setPulseAmplitudeGreen(0);
  return true;
}

void hrPoll() {
  if (!hrOk) return;
  hrSensor.check();
  while (hrSensor.available()) {
    long ir = hrSensor.getFIFOIR();
    hrSensor.nextSample();
    skinTouch = ir > HR_TOUCH_MIN_IR;
    if (!skinTouch) {
      hrAvg = 0; lastBeat = 0; rateCount = 0; rateSpot = 0;
      continue;
    }
    if (checkForBeat(ir)) {
      if (!lastBeat) { lastBeat = millis(); continue; }
      long delta = millis() - lastBeat;
      lastBeat = millis();
      float bpm = 60.0f / (delta / 1000.0f);
      if (bpm > 30 && bpm < 220) {
        rates[rateSpot++ % RATE_SIZE] = (byte)bpm;
        if (rateCount < RATE_SIZE) rateCount++;
        int sum = 0;
        for (byte i = 0; i < rateCount; i++) sum += rates[i];
        hrAvg = sum / rateCount;
        lastBeatSeen = millis();
      }
    }
  }
  if (hrAvg && millis() - lastBeatSeen > 6000) hrAvg = 0;   // lost the signal
}

// ------------------------------------------------------------------
//  IMU (MPU6050 on its own bus)
// ------------------------------------------------------------------
bool imuInit() {
  Wire1.begin(PIN_IMU_SDA, PIN_IMU_SCL, 400000);
  Wire1.beginTransmission(0x68);
  Wire1.write(0x6B);
  Wire1.write(0);
  return Wire1.endTransmission() == 0;
}

bool imuRead(float& ax, float& ay, float& az) {
  Wire1.beginTransmission(0x68);
  Wire1.write(0x3B);
  if (Wire1.endTransmission(false) != 0) return false;
  if (Wire1.requestFrom(0x68, 6) != 6) return false;
  int16_t x = (Wire1.read() << 8) | Wire1.read();
  int16_t y = (Wire1.read() << 8) | Wire1.read();
  int16_t z = (Wire1.read() << 8) | Wire1.read();
  ax = x / 16384.0f;
  ay = y / 16384.0f;
  az = z / 16384.0f;
  return true;
}

void normalize(float& x, float& y, float& z) {
  float m = sqrtf(x * x + y * y + z * z);
  if (m < 0.001f) return;
  x /= m; y /= m; z /= m;
}

void calibrate() {
  bx = gx; by = gy; bz = gz;
  normalize(bx, by, bz);
  calibrated = true;
  prefs.putFloat("cx", bx);
  prefs.putFloat("cy", by);
  prefs.putFloat("cz", bz);
  reply("upright saved");
}

void imuPoll() {
  if (!imuOk) return;
  static uint32_t t = 0;
  if (millis() - t < 50) return;
  t = millis();
  float ax, ay, az;
  if (!imuRead(ax, ay, az)) return;
  gx = gx * 0.9f + ax * 0.1f;
  gy = gy * 0.9f + ay * 0.1f;
  gz = gz * 0.9f + az * 0.1f;
  if (!calibrated) return;
  float cx = gx, cy = gy, cz = gz;
  normalize(cx, cy, cz);
  float dot = cx * bx + cy * by + cz * bz;
  dot = constrain(dot, -1.0f, 1.0f);
  tiltDeg = acosf(dot) * 57.2958f;
}

void postureLogic() {
  if (!calibrated || !imuOk) return;
  uint32_t now = millis();
  if (tiltDeg > POSTURE_LIMIT_DEG) {
    if (!slouchSince) slouchSince = now;
    if (now - slouchSince > POSTURE_HOLD_MS && now - lastPostureBuzz > POSTURE_COOLDOWN_MS) {
      lastPostureBuzz = now;
      buzz(2, 70, 400);          // lower motors = posture cue
      buzz(3, 70, 400);
      reply("POSTURE");
    }
  } else {
    slouchSince = 0;
  }
}

// ------------------------------------------------------------------
//  RADAR (LD2410-style UART frames)
// ------------------------------------------------------------------
void radarPoll() {
  if (!RADAR_ENABLED) return;
  while (RadarSerial.available()) {
    uint8_t b = RadarSerial.read();
    const uint8_t H[4] = {0xF4, 0xF3, 0xF2, 0xF1};
    if (rlen < 4) {
      if (b == H[rlen]) {
        rbuf[rlen++] = b;
      } else {
        rlen = (b == H[0]) ? 1 : 0;
        if (rlen == 1) rbuf[0] = b;
      }
      continue;
    }
    if (rlen < sizeof(rbuf)) rbuf[rlen++] = b; else { rlen = 0; continue; }
    if (rlen >= 6) {
      uint16_t dl = rbuf[4] | (rbuf[5] << 8);
      if (dl > 40) { rlen = 0; continue; }
      if (rlen == (uint8_t)(10 + dl)) {
        bool tailOk = rbuf[rlen - 4] == 0xF8 && rbuf[rlen - 3] == 0xF7 &&
                      rbuf[rlen - 2] == 0xF6 && rbuf[rlen - 1] == 0xF5;
        if (dl >= 13 && tailOk && rbuf[6] == 0x02 && rbuf[7] == 0xAA) {
          radarState = rbuf[8];
          radarDist = rbuf[15] | (rbuf[16] << 8);
        }
        rlen = 0;
      }
    }
  }
}

// ------------------------------------------------------------------
//  IR (learn / send, stored in flash)
// ------------------------------------------------------------------
String irNames() { return prefs.getString("_names", ""); }

void irAddName(const String& n) {
  String l = irNames();
  if (l == "") l = ",";
  if (l.indexOf("," + n + ",") < 0) {
    l += n + ",";
    prefs.putString("_names", l);
  }
}

String cleanName(String n) {
  n.trim();
  n.toLowerCase();
  String o = "";
  for (unsigned i = 0; i < n.length() && o.length() < 15; i++) {
    char c = n[i];
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_') o += c;
  }
  return o;
}

void irStartLearn(String name) {
  name = cleanName(name);
  if (name == "") { reply("ir learn <name>"); return; }
  irLearnName = name;
  irLearning = true;
  irLearnUntil = millis() + 15000;
  irrecv.enableIRIn();
  reply("point the remote at the receiver and press the button (15 s)");
}

void irPoll() {
  if (!irLearning) return;
  if ((int32_t)(millis() - irLearnUntil) >= 0) {
    irrecv.disableIRIn();
    irLearning = false;
    reply("learn timeout");
    return;
  }
  if (irrecv.decode(&irResults)) {
    if (irResults.decode_type == UNKNOWN || irResults.bits == 0) {
      reply("unknown protocol, try again");
    } else if (irResults.bits > 64) {
      reply("AC-style remote, not supported yet");
      irrecv.disableIRIn();
      irLearning = false;
    } else {
      String v = String((int)irResults.decode_type) + ":" +
                 uint64ToString(irResults.value, 16) + ":" + String(irResults.bits);
      prefs.putString(irLearnName.c_str(), v);
      irAddName(irLearnName);
      reply("learned " + irLearnName + " (" + typeToString(irResults.decode_type) + ")");
      irrecv.disableIRIn();
      irLearning = false;
    }
    irrecv.resume();
  }
}

void irSendName(String name) {
  name = cleanName(name);
  String v = prefs.getString(name.c_str(), "");
  if (v == "") { reply("no such code: " + name); return; }
  int a = v.indexOf(':');
  int b = v.indexOf(':', a + 1);
  decode_type_t t = (decode_type_t)v.substring(0, a).toInt();
  uint64_t val = strtoull(v.substring(a + 1, b).c_str(), nullptr, 16);
  uint16_t bits = v.substring(b + 1).toInt();
  irSend.send(t, val, bits);
  reply("sent " + name);
}

void irList() {
  String l = irNames();
  l.replace(",", " ");
  l.trim();
  reply(l == "" ? "no codes saved" : "codes: " + l);
}

void irDelete(String name) {
  name = cleanName(name);
  String l = irNames();
  l.replace("," + name + ",", ",");
  prefs.putString("_names", l);
  prefs.remove(name.c_str());
  reply("deleted " + name);
}

// ------------------------------------------------------------------
//  STRESS / DISTRESS
// ------------------------------------------------------------------
void stressLogic() {
  if (!ENABLE_EXPERIMENTAL_HR_ALERTS) return;
  uint32_t now = millis();
  if (!hrAvg || !skinTouch) {
    distressActive = false;
    stressSince = 0;
    distressSince = 0;
    return;
  }
  if (hrAvg >= DISTRESS_HR) { if (!distressSince) distressSince = now; } else distressSince = 0;
  if (hrAvg >= STRESS_HR)   { if (!stressSince) stressSince = now; }     else stressSince = 0;

  if (!distressActive && distressSince && now - distressSince > DISTRESS_HOLD_MS) {
    distressActive = true;
    lastDistressMsg = 0;
  }
  if (distressActive) {
    if (hrAvg < DISTRESS_HR - 10) {
      distressActive = false;
      for (int i = 0; i < 4; i++) motorSet(i, 0);
      reply("distress cleared");
    } else if (now - lastDistressMsg > 5000) {
      lastDistressMsg = now;
      reply("DISTRESS");
    }
    return;
  }
  if (!calmUntil && stressSince && now - stressSince > STRESS_HOLD_MS) {
    calmUntil = now + 60000;
    stressSince = 0;
    reply("STRESS");
  }
}

// ------------------------------------------------------------------
//  COMMANDS
// ------------------------------------------------------------------
String popToken(String& s) {
  s.trim();
  int i = s.indexOf(' ');
  String t;
  if (i < 0) { t = s; s = ""; }
  else { t = s.substring(0, i); s = s.substring(i + 1); s.trim(); }
  return t;
}

void sendStatus() {
  char b[180];
  snprintf(b, sizeof(b),
           "{\"hr\":%d,\"touch\":%d,\"tilt\":%.1f,\"rad\":%d,\"rs\":%d,\"voice\":%d,\"cal\":%d}",
           hrAvg, skinTouch ? 1 : 0, tiltDeg, radarDist, radarState, voiceOk ? 1 : 0, calibrated ? 1 : 0);
  reply(String(b));
}

void selfTest() {
  reply("self test");
  reply(String("hr:") + (hrOk ? "ok" : "FAIL") + " imu:" + (imuOk ? "ok" : "FAIL") +
        " mic:" + (micOk ? "ok" : "FAIL") + " amp:" + (ampOk ? "ok" : "FAIL"));
  uint8_t r[3] = {80, 0, 0};
  for (int c = 0; c < 3; c++) {
    strip.fill(strip.Color(r[c % 3], c == 1 ? 80 : 0, c == 2 ? 80 : 0));
    strip.show();
    delay(250);
  }
  for (int i = 0; i < 4; i++) { motorSet(i, 80); delay(250); motorSet(i, 0); delay(100); }
  beep(880, 150);
  reply("self test done");
}

void handleCommand(String line) {
  line.trim();
  if (!line.length()) return;
  String cmd = popToken(line);
  cmd.toLowerCase();

  if (cmd == "calc") {
    double a,b; char op, extra;
    if (sscanf(line.c_str(), "%lf %c %lf %c", &a,&op,&b,&extra)!=3 || !isfinite(a) || !isfinite(b)) { reply("usage: calc 12 * 3"); return; }
    double result;
    switch(op) { case '+': result=a+b; break; case '-': result=a-b; break; case '*': result=a*b; break; case '/': if(b==0) { reply("division by zero"); return; } result=a/b; break; default: reply("unsupported operator"); return; }
    if (!isfinite(result)) { reply("result out of range"); return; }
    reply(String(result,6));
  } else if (cmd == "help") {
    reply("calc <number> <+|-|*|/> <number> | call <name> | text <name>: <message> | answer | end");
    reply("status | calib | calm | cancel | test");
    reply("voice: use the wake phrase, then one of the phrases configured in Ale-X Studio");
    reply("m <1-4> <0-100> <ms> | led <r g b>|off|idle | beep [hz] [ms]");
    reply("ir learn <name> | ir send <name> | ir list | ir del <name>");
  } else if (cmd == "status") {
    sendStatus();
  } else if (cmd == "m") {
    int i = popToken(line).toInt();
    int pct = popToken(line).toInt();
    int ms = popToken(line).toInt();
    if (i < 1 || i > 4) { reply("m <1-4> <0-100> <ms>"); return; }
    if (ms <= 0) ms = 300;
    buzz(i - 1, constrain(pct, 0, 100), constrain(ms, 1, 2000));
    reply("ok");
  } else if (cmd == "led") {
    String a = popToken(line);
    a.toLowerCase();
    if (a == "off") ledMode = 2;
    else if (a == "idle") ledMode = 0;
    else {
      lr = constrain(a.toInt(), 0L, 255L);
      lg = constrain(popToken(line).toInt(), 0L, 255L);
      lb = constrain(popToken(line).toInt(), 0L, 255L);
      ledMode = 1;
    }
    reply("ok");
  } else if (cmd == "ir") {
    String sub = popToken(line);
    sub.toLowerCase();
    if (sub == "learn") irStartLearn(popToken(line));
    else if (sub == "send") irSendName(popToken(line));
    else if (sub == "list") irList();
    else if (sub == "del") irDelete(popToken(line));
    else reply("ir learn|send|list|del");
  } else if (cmd == "beep") {
    int f = popToken(line).toInt();
    int ms = popToken(line).toInt();
    if (f <= 0) f = 880;
    if (ms <= 0) ms = 200;
    beep(constrain(f, 100, 4000), min(ms, 2000));
    reply("ok");
  } else if (cmd == "calib") {
    calibrate();
  } else if (cmd == "calm") {
    calmUntil = millis() + 30000;
    reply("calming pulse 30 s");
  } else if (cmd == "cancel") {
    distressActive = false;
    calmUntil = 0;
    for (int i = 0; i < 4; i++) { motorUntil[i]=0; motorSet(i, 0); }
    reply("ok");
  } else if (cmd == "test") {
    selfTest();
  } else {
    reply("? (type help)");
  }
}

// ------------------------------------------------------------------
//  BLE
// ------------------------------------------------------------------
class ServerCB : public BLEServerCallbacks {
  void onConnect(BLEServer* s) override { bleConnected = true; callState = CALL_IDLE; }
  void onDisconnect(BLEServer* s) override { bleConnected = false; callState = CALL_IDLE; BLEDevice::startAdvertising(); }
};
class PacketCB : public BLECharacteristicCallbacks {
  bool phone;
 public:
  explicit PacketCB(bool isPhone): phone(isPhone) {}
  void onWrite(BLECharacteristic* c) override {
    auto v = c->getValue();
    if (!packetQueue || !v.length() || v.length() >= 183) return;
    Packet p = {}; p.phone = phone;
    memcpy(p.text,v.c_str(),v.length());
    if (xQueueSend(packetQueue,&p,0) != pdTRUE) Serial.println("BLE RX queue full");
  }
};
void bleInit() {

  Serial.println("Starting BLE server...");

  // Keep the advertised name so the app's existing filters still match.
  BLEDevice::init(BLE_NAME);

  // Larger MTU so notification text fits in one packet.
  BLEDevice::setMTU(185);

  // Pairing: bonded, "Just Works" (no display/keyboard on this board).
  // Link is encrypted but NOT protected against an active man-in-the-middle
  // during the one-time pairing. Pair in a place you trust.
  // Encryption is enforced by the *_ENCRYPTED permissions on the
  // characteristics below, which makes the phone pair on first use.
  BLESecurity *pSecurity = new BLESecurity();
  pSecurity->setAuthenticationMode(ESP_LE_AUTH_BOND);
  pSecurity->setCapability(ESP_IO_CAP_NONE);
  pSecurity->setInitEncryptionKey(ESP_BLE_ENC_KEY_MASK | ESP_BLE_ID_KEY_MASK);

  bleServer = BLEDevice::createServer();
  bleServer->setCallbacks(new ServerCB());

  BLEService *pService = bleServer->createService(SERVICE_UUID, 24);

  const esp_gatt_perm_t ENC_READ  = ESP_GATT_PERM_READ_ENCRYPTED;
  const esp_gatt_perm_t ENC_WRITE = ESP_GATT_PERM_WRITE_ENCRYPTED;

  // BIOMETRIC (notify)
  pBioCharacteristic = pService->createCharacteristic(
    BIO_CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pBioCharacteristic->setAccessPermissions(ENC_READ);
  BLE2902 *bioCccd = new BLE2902();
  bioCccd->setAccessPermissions((esp_gatt_perm_t)(ENC_READ | ENC_WRITE));
  pBioCharacteristic->addDescriptor(bioCccd);

  // DIAGNOSTIC (notify)
  pDiagCharacteristic = pService->createCharacteristic(
    DIAG_CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pDiagCharacteristic->setAccessPermissions(ENC_READ);
  BLE2902 *diagCccd = new BLE2902();
  diagCccd->setAccessPermissions((esp_gatt_perm_t)(ENC_READ | ENC_WRITE));
  pDiagCharacteristic->addDescriptor(diagCccd);

  // PHONE -> DEVICE (write)
  pPhoneCharacteristic = pService->createCharacteristic(
    PHONE_CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_WRITE
  );
  pPhoneCharacteristic->setAccessPermissions(ENC_WRITE);
  pPhoneCharacteristic->setCallbacks(new PacketCB(true));

  // DEVICE -> PHONE (notify)
  pCmdCharacteristic = pService->createCharacteristic(
    CMD_CHARACTERISTIC_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY
  );
  pCmdCharacteristic->setAccessPermissions(ENC_READ);
  BLE2902 *cmdCccd = new BLE2902();
  cmdCccd->setAccessPermissions((esp_gatt_perm_t)(ENC_READ | ENC_WRITE));
  pCmdCharacteristic->addDescriptor(cmdCccd);

  pService->start();
  BLEService* uart = bleServer->createService(UART_SERVICE_UUID);
  txChar = uart->createCharacteristic(TX_UUID, BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ);
  txChar->setAccessPermissions(ENC_READ);
  BLE2902* uartCccd = new BLE2902();
  uartCccd->setAccessPermissions((esp_gatt_perm_t)(ENC_READ | ENC_WRITE));
  txChar->addDescriptor(uartCccd);
  BLECharacteristic* rx = uart->createCharacteristic(RX_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rx->setAccessPermissions(ENC_WRITE);
  rx->setCallbacks(new PacketCB(false));
  uart->start();

  BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);

  BLEDevice::startAdvertising();

  Serial.println("BLE: ADVERTISING");
}

void legacyTelemetry(uint32_t now) {
  static uint32_t last = 0;
  if (!bleConnected || now-last < 500) return;
  last=now;
  char b[24];
  snprintf(b,sizeof(b),"%d,0",hrAvg);
  pBioCharacteristic->setValue((uint8_t*)b,strlen(b)); pBioCharacteristic->notify();
  snprintf(b,sizeof(b),"SENSOR:%s,P:%d",hrOk?"OK":"ERR",digitalRead(PIN_RADAR_OUT)?1:0);
  pDiagCharacteristic->setValue((uint8_t*)b,strlen(b)); pDiagCharacteristic->notify();
}

// ------------------------------------------------------------------
//  SETUP / LOOP
// ------------------------------------------------------------------
void setup() {
  Serial.setRxBufferSize(8192);
  Serial.begin(921600);
  delay(300);
  Serial.println("\nALE-X SPINE VIII v8.1 booting");

  prefs.begin("spine", false);
  bx = prefs.getFloat("cx", 0);
  by = prefs.getFloat("cy", 0);
  bz = prefs.getFloat("cz", 1);
  calibrated = prefs.isKey("cx");

  for (int i = 0; i < 4; i++) {
    PWM_ATTACH(i);
    PWM_WRITE(i, 0);
  }

  strip.begin();
  strip.setBrightness(LED_MAX_BRIGHT);
  strip.fill(strip.Color(0, 0, 40));
  strip.show();

  pinMode(PIN_HR_INT, INPUT);
  pinMode(PIN_IMU_INT, INPUT);
  pinMode(PIN_RADAR_OUT, INPUT);

  fsOk = SPIFFS.begin(false);
  hrOk = hrInit();
  imuOk = imuInit();
  if (RADAR_ENABLED) RadarSerial.begin(RADAR_BAUD, SERIAL_8N1, PIN_RADAR_ESP_RX, PIN_RADAR_ESP_TX);
  micOk = micInit();
  ampOk = ampInit();
  if (fsOk) {
    bool loaded=false;
    if(SPIFFS.exists(ACTIVE_PACKAGE)) loaded=loadAssistantPackage(ACTIVE_PACKAGE,true);
    if(!loaded && SPIFFS.exists(BACKUP_PACKAGE)) {
      SPIFFS.remove(ACTIVE_PACKAGE);
      if(SPIFFS.rename(BACKUP_PACKAGE,ACTIVE_PACKAGE)) loaded=loadAssistantPackage(ACTIVE_PACKAGE,true);
    }
    if(loaded) {
      SPIFFS.remove(BACKUP_PACKAGE); SPIFFS.remove(STAGE_PACKAGE);
      Serial.printf("Ale-X loaded: %s v%s\n", alexAssistant["name"].as<const char*>(), alexPackageVersion.c_str());
    } else if(SPIFFS.exists(ACTIVE_PACKAGE)) Serial.println("Ale-X package found but could not be activated");
  } else Serial.println("SPIFFS unavailable; connect the Spine to Ale-X Studio and check the partition scheme");
  voiceOk = voiceOk && micOk;

  irSend.begin();

  pinMode(BUTTON_PIN, INPUT_PULLUP);
  packetQueue = xQueueCreate(12, sizeof(Packet));
  bleInit();

  Serial.printf("hr:%d imu:%d mic:%d voice:%d amp:%d\n", hrOk, imuOk, micOk, voiceOk, ampOk);
  Serial.println("type help");
}

void loop() {
  Packet packet;
  for (int i=0; i<4 && packetQueue && xQueueReceive(packetQueue,&packet,0)==pdTRUE; i++) {
    if (packet.phone) handlePhonePacket(packet.text);
    else handleSerialLine(packet.text);
  }
  updateSerialCommands();
  if(transferActive) {
    uint32_t idle=millis()-transferLastFrameAt;
    if(transferFile && idle>30000) { transferFile.close(); SPIFFS.remove(STAGE_PACKAGE); transferExpectedSize=transferNextOffset=0; transferVerified=false; transferActive=false; }
    else if(!transferFile && idle>1000) transferActive=false;
    if(transferActive) return;
  }
  updateButton(millis());
  legacyTelemetry(millis());

  hrPoll();
  imuPoll();
  radarPoll();
  micPoll();
  voiceCommandsPoll();
  evaluateAssistantRules();
  irPoll();

  postureLogic();
  stressLogic();
  hapticsUpdate();
  ledUpdate();

  // telemetry once a second while a phone is connected
  static uint32_t tTel = 0;
  if (bleConnected && millis() - tTel > 1000) {
    tTel = millis();
    sendStatus();
  }
}
