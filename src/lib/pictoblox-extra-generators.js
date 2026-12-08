/* eslint-disable max-len */
/**
 * Arduino C++ generators for venago-vm/src/devices/common/pictoblox-extra-blocks.js
 * (PictoBlox blocks Puzzle Code was missing) and for the "round () to [] decimals" operator.
 *
 * Libraries (installed in venago-link/tools/Arduino/libraries): MFRC522 (RFID),
 * Adafruit Fingerprint Sensor Library, OneWire + DallasTemperature (DS18B20), AccelStepper (A4988).
 * Tone, timer, keypad, MPU6050 and 28BYJ-48 code is written out in the program itself.
 */

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteFrequency = note => {
    const match = /^([A-G]#?)(\d)$/.exec(String(note));
    if (!match) return 262;
    const midi = ((Number(match[2]) + 1) * 12) + NOTE_NAMES.indexOf(match[1]);
    return Math.round(440 * Math.pow(2, (midi - 69) / 12));
};
const BEAT_MS = {half: 500, quarter: 250, eighth: 125, whole: 1000, double: 2000, zero: 0};

const TIMER = 'unsigned long puzzleCodeTimerStart = 0; // reset timer';

const ESP32_EXTRAS = [
    '#if defined(ESP32) && defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3',
    '#include <esp_mac.h>',
    '#endif',
    '// Built-in hall sensor: only on ESP32 boards with an older core (the 3.x core removed it).',
    'int puzzleCodeHallRead() {',
    '#if defined(ESP32) && (!defined(ESP_ARDUINO_VERSION_MAJOR) || ESP_ARDUINO_VERSION_MAJOR < 3)',
    '  return hallRead();',
    '#else',
    '  return 0;',
    '#endif',
    '}',
    '',
    'String puzzleCodeBluetoothMac() {',
    '  uint8_t mac[6] = {0, 0, 0, 0, 0, 0};',
    '#if defined(ESP32)',
    '  esp_read_mac(mac, ESP_MAC_BT);',
    '#endif',
    '  char text[18];',
    '  snprintf(text, sizeof(text), "%02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);',
    '  return String(text);',
    '}'
].join('\n');

const RFID = [
    '// RFID reader (MFRC522)',
    'MFRC522 *puzzleCodeRfid = nullptr;',
    'String puzzleCodeRfidMaster = "";',
    'String puzzleCodeRfidCurrent = "";',
    '',
    'void puzzleCodeRfidBegin(byte ssPin, byte rstPin) {',
    '  SPI.begin();',
    '  puzzleCodeRfid = new MFRC522(ssPin, rstPin);',
    '  puzzleCodeRfid->PCD_Init();',
    '}',
    '',
    '// Reads a tag if one is held near the reader; true when a tag was read.',
    'bool puzzleCodeRfidScan() {',
    '  if (puzzleCodeRfid == nullptr) return false;',
    '  if (!puzzleCodeRfid->PICC_IsNewCardPresent() || !puzzleCodeRfid->PICC_ReadCardSerial()) return false;',
    '  String id = "";',
    '  for (byte i = 0; i < puzzleCodeRfid->uid.size; i++) {',
    '    if (puzzleCodeRfid->uid.uidByte[i] < 0x10) id += "0";',
    '    id += String(puzzleCodeRfid->uid.uidByte[i], HEX);',
    '    if (i + 1 < puzzleCodeRfid->uid.size) id += " ";',
    '  }',
    '  id.toUpperCase();',
    '  puzzleCodeRfidCurrent = id;',
    '  puzzleCodeRfid->PICC_HaltA();',
    '  return true;',
    '}',
    '',
    '// Waits for a tag and remembers it as the master tag.',
    'void puzzleCodeRfidSetMaster() {',
    '  if (puzzleCodeRfid == nullptr) return;',
    '  while (!puzzleCodeRfidScan()) delay(50);',
    '  puzzleCodeRfidMaster = puzzleCodeRfidCurrent;',
    '}',
    '',
    'bool puzzleCodeRfidIsMaster() {',
    '  return puzzleCodeRfidScan() && puzzleCodeRfidMaster.length() > 0 && puzzleCodeRfidCurrent == puzzleCodeRfidMaster;',
    '}',
    '',
    'String puzzleCodeRfidCurrentTag() {',
    '  puzzleCodeRfidScan();',
    '  return puzzleCodeRfidCurrent;',
    '}'
].join('\n');

const KEYPAD = [
    '// 4x4 keypad',
    'byte puzzleCodeKeypadRows[4] = {9, 8, 7, 6};',
    'byte puzzleCodeKeypadCols[4] = {5, 4, 3, 2};',
    'const char puzzleCodeKeypadKeys[4][4] = {',
    '  {\'1\', \'2\', \'3\', \'A\'}, {\'4\', \'5\', \'6\', \'B\'}, {\'7\', \'8\', \'9\', \'C\'}, {\'*\', \'0\', \'#\', \'D\'}',
    '};',
    'char puzzleCodeKeypadLast = 0;',
    '',
    'void puzzleCodeKeypadBegin(byte r1, byte r2, byte r3, byte r4, byte c1, byte c2, byte c3, byte c4) {',
    '  byte rows[4] = {r1, r2, r3, r4};',
    '  byte cols[4] = {c1, c2, c3, c4};',
    '  for (byte i = 0; i < 4; i++) {',
    '    puzzleCodeKeypadRows[i] = rows[i];',
    '    puzzleCodeKeypadCols[i] = cols[i];',
    '    pinMode(rows[i], OUTPUT);',
    '    digitalWrite(rows[i], HIGH);',
    '    pinMode(cols[i], INPUT_PULLUP);',
    '  }',
    '}',
    '',
    '// The key held down right now (0 = none).',
    'char puzzleCodeKeypadRead() {',
    '  char key = 0;',
    '  for (byte r = 0; r < 4 && key == 0; r++) {',
    '    digitalWrite(puzzleCodeKeypadRows[r], LOW);',
    '    delayMicroseconds(10);',
    '    for (byte c = 0; c < 4; c++) {',
    '      if (digitalRead(puzzleCodeKeypadCols[c]) == LOW) {',
    '        key = puzzleCodeKeypadKeys[r][c];',
    '        break;',
    '      }',
    '    }',
    '    digitalWrite(puzzleCodeKeypadRows[r], HIGH);',
    '  }',
    '  return key;',
    '}',
    '',
    'bool puzzleCodeKeypadIsPressed(char key) {',
    '  return puzzleCodeKeypadRead() == key;',
    '}',
    '',
    '// The key that was just pressed (once per press), or "" when no new key.',
    'String puzzleCodeKeypadGetKey() {',
    '  char key = puzzleCodeKeypadRead();',
    '  if (key == puzzleCodeKeypadLast) return "";',
    '  puzzleCodeKeypadLast = key;',
    '  if (key == 0) return "";',
    '  delay(20);',
    '  return String(key);',
    '}'
].join('\n');

const FINGERPRINT = [
    '// Fingerprint sensor R307 (Adafruit Fingerprint library)',
    '#if defined(ESP32)',
    '#define PUZZLECODE_FP_HARDWARE Serial2',
    '#elif defined(ARDUINO_ARCH_RP2040) || defined(ARDUINO_ARCH_RENESAS)',
    '#define PUZZLECODE_FP_HARDWARE Serial1',
    '#else',
    'SoftwareSerial *puzzleCodeFpSerial = nullptr;',
    '#endif',
    'Adafruit_Fingerprint *puzzleCodeFinger = nullptr;',
    '',
    'void puzzleCodeFingerBegin(int rxPin, int txPin) {',
    '#if defined(ESP32)',
    '  PUZZLECODE_FP_HARDWARE.setPins(rxPin, txPin);',
    '  puzzleCodeFinger = new Adafruit_Fingerprint(&PUZZLECODE_FP_HARDWARE);',
    '#elif defined(ARDUINO_ARCH_RP2040)',
    '  PUZZLECODE_FP_HARDWARE.setRX(rxPin);',
    '  PUZZLECODE_FP_HARDWARE.setTX(txPin);',
    '  puzzleCodeFinger = new Adafruit_Fingerprint(&PUZZLECODE_FP_HARDWARE);',
    '#elif defined(ARDUINO_ARCH_RENESAS)',
    '  puzzleCodeFinger = new Adafruit_Fingerprint(&PUZZLECODE_FP_HARDWARE); // pins 0 (RX) and 1 (TX)',
    '#else',
    '  puzzleCodeFpSerial = new SoftwareSerial(rxPin, txPin);',
    '  puzzleCodeFinger = new Adafruit_Fingerprint(puzzleCodeFpSerial);',
    '#endif',
    '  puzzleCodeFinger->begin(57600);',
    '}',
    '',
    'bool puzzleCodeFingerOk(uint8_t result) {',
    '  return result == FINGERPRINT_OK;',
    '}',
    '',
    'float puzzleCodeFingerOperation(int operation) {',
    '  if (puzzleCodeFinger == nullptr) return 0;',
    '  switch (operation) {',
    '    case 0: return puzzleCodeFingerOk(puzzleCodeFinger->fingerFastSearch()) ? 1 : 0;',
    '    case 1: return puzzleCodeFinger->fingerID;',
    '    case 2: return puzzleCodeFinger->confidence;',
    '    case 3: puzzleCodeFinger->getTemplateCount(); return puzzleCodeFinger->templateCount;',
    '    default: return puzzleCodeFingerOk(puzzleCodeFinger->emptyDatabase()) ? 1 : 0;',
    '  }',
    '}'
].join('\n');

const IMU = [
    '// IMU MPU6050 (I2C address 0x68)',
    'bool puzzleCodeImuReady = false;',
    'unsigned long puzzleCodeImuLast = 0;',
    'float puzzleCodeImuFilteredX = 0, puzzleCodeImuFilteredY = 0, puzzleCodeImuGyroAngleX = 0, puzzleCodeImuGyroAngleY = 0;',
    'int16_t puzzleCodeImuRaw[7];',
    '',
    'void puzzleCodeImuUpdate(float weight) {',
    '  if (!puzzleCodeImuReady) {',
    '    Wire.begin();',
    '    Wire.beginTransmission(0x68);',
    '    Wire.write(0x6B);',
    '    Wire.write(0);',
    '    Wire.endTransmission();',
    '    puzzleCodeImuReady = true;',
    '    puzzleCodeImuLast = micros();',
    '  }',
    '  Wire.beginTransmission(0x68);',
    '  Wire.write(0x3B);',
    '  Wire.endTransmission(false);',
    '  Wire.requestFrom(0x68, 14);',
    '  for (byte i = 0; i < 7; i++) {',
    '    int16_t high = Wire.read();',
    '    puzzleCodeImuRaw[i] = (high << 8) | Wire.read();',
    '  }',
    '  float dt = (micros() - puzzleCodeImuLast) / 1000000.0;',
    '  puzzleCodeImuLast = micros();',
    '  float ax = puzzleCodeImuRaw[0], ay = puzzleCodeImuRaw[1], az = puzzleCodeImuRaw[2];',
    '  float gx = puzzleCodeImuRaw[4] / 131.0, gy = puzzleCodeImuRaw[5] / 131.0;',
    '  float accAngleX = atan2(ay, sqrt(ax * ax + az * az)) * 180.0 / PI;',
    '  float accAngleY = atan2(-ax, sqrt(ay * ay + az * az)) * 180.0 / PI;',
    '  puzzleCodeImuGyroAngleX += gx * dt;',
    '  puzzleCodeImuGyroAngleY += gy * dt;',
    '  puzzleCodeImuFilteredX = weight * (puzzleCodeImuFilteredX + gx * dt) + (1 - weight) * accAngleX;',
    '  puzzleCodeImuFilteredY = weight * (puzzleCodeImuFilteredY + gy * dt) + (1 - weight) * accAngleY;',
    '}',
    '',
    'float puzzleCodeImuGet(int choice, float weight) {',
    '  puzzleCodeImuUpdate(weight);',
    '  float ax = puzzleCodeImuRaw[0], ay = puzzleCodeImuRaw[1], az = puzzleCodeImuRaw[2];',
    '  switch (choice) {',
    '    case 0: return puzzleCodeImuFilteredX;',
    '    case 1: return puzzleCodeImuFilteredY;',
    '    case 2: return puzzleCodeImuRaw[0];',
    '    case 3: return puzzleCodeImuRaw[1];',
    '    case 4: return puzzleCodeImuRaw[2];',
    '    case 5: return puzzleCodeImuRaw[4];',
    '    case 6: return puzzleCodeImuRaw[5];',
    '    case 7: return puzzleCodeImuRaw[6];',
    '    case 8: return atan2(ay, sqrt(ax * ax + az * az)) * 180.0 / PI;',
    '    case 9: return atan2(-ax, sqrt(ay * ay + az * az)) * 180.0 / PI;',
    '    case 10: return puzzleCodeImuGyroAngleX;',
    '    default: return puzzleCodeImuGyroAngleY;',
    '  }',
    '}'
].join('\n');

const DS18B20 = [
    '// DS18B20 temperature sensor (one sensor per pin)',
    'float puzzleCodeDs18b20(int pin) {',
    '  OneWire wire(pin);',
    '  DallasTemperature sensor(&wire);',
    '  sensor.begin();',
    '  sensor.requestTemperatures();',
    '  return sensor.getTempCByIndex(0);',
    '}'
].join('\n');

const STEPPER_A4988 = [
    '// Stepper motors with an A4988 driver (AccelStepper library)',
    'AccelStepper *puzzleCodeStepper[4] = {nullptr, nullptr, nullptr, nullptr};',
    '',
    'void puzzleCodeStepperBegin(int n, int dirPin, int stepPin) {',
    '  puzzleCodeStepper[n] = new AccelStepper(AccelStepper::DRIVER, stepPin, dirPin);',
    '  puzzleCodeStepper[n]->setMaxSpeed(1000);',
    '  puzzleCodeStepper[n]->setAcceleration(500);',
    '}',
    '',
    'void puzzleCodeStepperSet(int n, int what, float value) {',
    '  if (puzzleCodeStepper[n] == nullptr) return;',
    '  if (what == 0) puzzleCodeStepper[n]->setMaxSpeed(value);',
    '  else if (what == 1) puzzleCodeStepper[n]->setSpeed(value);',
    '  else if (what == 2) puzzleCodeStepper[n]->setAcceleration(value);',
    '  else puzzleCodeStepper[n]->setCurrentPosition(value);',
    '}',
    '',
    'void puzzleCodeStepperMove(int n, long steps) {',
    '  if (puzzleCodeStepper[n] != nullptr) puzzleCodeStepper[n]->move(steps);',
    '}',
    '',
    'void puzzleCodeStepperMoveTo(int n, long position) {',
    '  if (puzzleCodeStepper[n] != nullptr) puzzleCodeStepper[n]->moveTo(position);',
    '}',
    '',
    'void puzzleCodeStepperRun(int n, int what) {',
    '  if (puzzleCodeStepper[n] == nullptr) return;',
    '  if (what == 0) puzzleCodeStepper[n]->runToPosition(); // waits until it gets there',
    '  else if (what == 1) puzzleCodeStepper[n]->runSpeed();',
    '  else if (what == 2) puzzleCodeStepper[n]->stop();',
    '  else if (what == 3) puzzleCodeStepper[n]->enableOutputs();',
    '  else puzzleCodeStepper[n]->disableOutputs();',
    '}',
    '',
    'float puzzleCodeStepperGet(int n, int what) {',
    '  if (puzzleCodeStepper[n] == nullptr) return 0;',
    '  if (what == 0) return puzzleCodeStepper[n]->maxSpeed();',
    '  if (what == 1) return puzzleCodeStepper[n]->speed();',
    '  if (what == 2) return puzzleCodeStepper[n]->distanceToGo();',
    '  if (what == 3) return puzzleCodeStepper[n]->targetPosition();',
    '  return puzzleCodeStepper[n]->currentPosition();',
    '}'
].join('\n');

const STEPPER_28BYJ = [
    '// 28BYJ-48 stepper motor with a ULN2003 board (half steps, 4096 per turn)',
    'byte puzzleCodeByjPins[4][4];',
    'byte puzzleCodeByjPhase[4] = {0, 0, 0, 0};',
    '',
    'void puzzleCodeByjBegin(int n, byte in1, byte in2, byte in3, byte in4) {',
    '  byte pins[4] = {in1, in2, in3, in4};',
    '  for (byte i = 0; i < 4; i++) {',
    '    puzzleCodeByjPins[n][i] = pins[i];',
    '    pinMode(pins[i], OUTPUT);',
    '    digitalWrite(pins[i], LOW);',
    '  }',
    '}',
    '',
    'void puzzleCodeByjMove(int n, bool clockwise, float amount, bool degrees, float rpm) {',
    '  const byte sequence[8] = {0b1000, 0b1100, 0b0100, 0b0110, 0b0010, 0b0011, 0b0001, 0b1001};',
    '  long steps = degrees ? (long)(amount * 4096.0 / 360.0) : (long)amount;',
    '  rpm = constrain(rpm, 1, 15);',
    '  unsigned long wait = (unsigned long)(60000000.0 / (4096.0 * rpm));',
    '  for (long s = 0; s < steps; s++) {',
    '    puzzleCodeByjPhase[n] = (puzzleCodeByjPhase[n] + (clockwise ? 1 : 7)) % 8;',
    '    for (byte i = 0; i < 4; i++) digitalWrite(puzzleCodeByjPins[n][i], (sequence[puzzleCodeByjPhase[n]] >> (3 - i)) & 1);',
    '    delayMicroseconds(wait);',
    '  }',
    '  for (byte i = 0; i < 4; i++) digitalWrite(puzzleCodeByjPins[n][i], LOW); // saves power',
    '}'
].join('\n');

const IMU_CHOICES = ['filteredX', 'filteredY', 'accX', 'accY', 'accZ', 'gyroX', 'gyroY', 'gyroZ',
    'accAngleX', 'accAngleY', 'gyroAngleX', 'gyroAngleY'];
const FINGER_OPERATIONS = ['search', 'matchedId', 'confidence', 'count', 'deleteAll'];
const STEPPER_SET = ['maxSpeed', 'speed', 'acceleration', 'currentPosition'];
const STEPPER_RUN = ['runToTarget', 'runSpeed', 'stop', 'enable', 'disable'];
const STEPPER_GET = ['maxSpeed', 'speed', 'distanceToGo', 'targetPosition', 'currentPosition'];

const registerArduino = Arduino => {
    const atomic = Arduino.ORDER_ATOMIC;
    const field = (block, name, fallback) => block.getFieldValue(name) || fallback;
    const value = (block, name, fallback) => Arduino.valueToCode(block, name, Arduino.ORDER_NONE) || fallback;
    const index = (list, item) => Math.max(0, list.indexOf(item));
    const stepper = block => Math.max(0, Number(field(block, 'STEPPER', '1')) - 1);

    const serialPort = block => {
        const port = field(block, 'SERIAL', '0');
        return port === '0' ? 'Serial' : `Serial${port}`;
    };

    Object.assign(Arduino, {
        // Pins
        arduino_pin_pbPlayTone: block => {
            const pin = field(block, 'PIN', '8');
            const ms = BEAT_MS[field(block, 'BEATS', 'half')];
            if (!ms) return `noTone(${pin});\n`;
            return `tone(${pin}, ${noteFrequency(field(block, 'NOTE', 'C4'))}, ${ms});\ndelay(${ms});\n`;
        },
        arduino_pin_pbReadTimer: () => {
            Arduino.definitions_.puzzlecode_timer = TIMER;
            return ['((millis() - puzzleCodeTimerStart) / 1000.0)', atomic];
        },
        arduino_pin_pbResetTimer: () => {
            Arduino.definitions_.puzzlecode_timer = TIMER;
            return 'puzzleCodeTimerStart = millis();\n';
        },
        arduino_pin_pbHallRead: () => {
            Arduino.definitions_.puzzlecode_esp32_extras = ESP32_EXTRAS;
            return ['puzzleCodeHallRead()', atomic];
        },
        arduino_pin_pbMacAddress: () => {
            Arduino.definitions_.puzzlecode_esp32_extras = ESP32_EXTRAS;
            return ['puzzleCodeBluetoothMac()', atomic];
        },

        // Serial
        arduino_serial_pbSerialNumber: block => [`${serialPort(block)}.parseFloat()`, atomic],
        arduino_serial_pbSerialString: block => [`${serialPort(block)}.readString()`, atomic],

        // Advance Sensors: RFID
        arduino_advanceSensor_initialiseRFID: block => {
            Arduino.includes_.puzzlecode_rfid = '#include <SPI.h>\n#include <MFRC522.h>';
            Arduino.definitions_.puzzlecode_rfid = RFID;
            return `puzzleCodeRfidBegin(${field(block, 'SSPIN', '10')}, ${field(block, 'RESETPIN', '9')});\n`;
        },
        arduino_advanceSensor_setMasterRFID: () => {
            Arduino.includes_.puzzlecode_rfid = '#include <SPI.h>\n#include <MFRC522.h>';
            Arduino.definitions_.puzzlecode_rfid = RFID;
            return 'puzzleCodeRfidSetMaster();\n';
        },
        arduino_advanceSensor_isMasterRFID: () => {
            Arduino.includes_.puzzlecode_rfid = '#include <SPI.h>\n#include <MFRC522.h>';
            Arduino.definitions_.puzzlecode_rfid = RFID;
            return ['puzzleCodeRfidIsMaster()', atomic];
        },
        arduino_advanceSensor_getFromRFID: block => {
            Arduino.includes_.puzzlecode_rfid = '#include <SPI.h>\n#include <MFRC522.h>';
            Arduino.definitions_.puzzlecode_rfid = RFID;
            return [field(block, 'RFIDCHOICE', 'current') === 'master' ?
                'puzzleCodeRfidMaster' : 'puzzleCodeRfidCurrentTag()', atomic];
        },

        // Keypad
        arduino_advanceSensor_initialiseKeypad: block => {
            Arduino.definitions_.puzzlecode_keypad = KEYPAD;
            const pins = ['RPIN1', 'RPIN2', 'RPIN3', 'RPIN4', 'CPIN1', 'CPIN2', 'CPIN3', 'CPIN4']
                .map((name, i) => field(block, name, String(9 - i)));
            return `puzzleCodeKeypadBegin(${pins.join(', ')});\n`;
        },
        arduino_advanceSensor_checkKeyPressed: block => {
            Arduino.definitions_.puzzlecode_keypad = KEYPAD;
            const key = String(field(block, 'KEY', '1')).charAt(0);
            return [`puzzleCodeKeypadIsPressed('${key === '\'' ? '\\\'' : key}')`, atomic];
        },
        arduino_advanceSensor_getKeyPressed: () => {
            Arduino.definitions_.puzzlecode_keypad = KEYPAD;
            return ['puzzleCodeKeypadGetKey()', atomic];
        }
    });

    // Fingerprint
    const useFinger = () => {
        Arduino.includes_.puzzlecode_fingerprint = [
            '#include <Adafruit_Fingerprint.h>',
            '#if !defined(ESP32) && !defined(ARDUINO_ARCH_RP2040) && !defined(ARDUINO_ARCH_RENESAS)',
            '#include <SoftwareSerial.h>',
            '#endif'
        ].join('\n');
        Arduino.definitions_.puzzlecode_fingerprint = FINGERPRINT;
    };
    const fingerCheck = code => {
        useFinger();
        return [`(puzzleCodeFinger != nullptr && ${code})`, atomic];
    };
    Object.assign(Arduino, {
        arduino_advanceSensor_initialiseFingerprint: block => {
            useFinger();
            return `puzzleCodeFingerBegin(${field(block, 'RXPIN', '2')}, ${field(block, 'TXPIN', '3')});\n`;
        },
        arduino_advanceSensor_isFingerprintConnected: () => fingerCheck('puzzleCodeFinger->verifyPassword()'),
        arduino_advanceSensor_scanFingerprint: () => fingerCheck('puzzleCodeFingerOk(puzzleCodeFinger->getImage())'),
        arduino_advanceSensor_fingerprintToTemplate: block =>
            fingerCheck(`puzzleCodeFingerOk(puzzleCodeFinger->image2Tz(${field(block, 'SLOT', '1') === '2' ? 2 : 1}))`),
        arduino_advanceSensor_createFingerprintModel: () =>
            fingerCheck('puzzleCodeFingerOk(puzzleCodeFinger->createModel())'),
        arduino_advanceSensor_fingerprintModel: block => {
            const method = {store: 'storeModel', load: 'loadModel', delete: 'deleteModel'}[
                field(block, 'OPERATION', 'store')] || 'storeModel';
            return fingerCheck(`puzzleCodeFingerOk(puzzleCodeFinger->${method}((uint16_t)(${value(block, 'SLOTID', '1')})))`);
        },
        arduino_advanceSensor_fingerprintOperation: block => {
            useFinger();
            return [`puzzleCodeFingerOperation(${index(FINGER_OPERATIONS, field(block, 'OPERATION', 'search'))})`,
                atomic];
        },

        // IMU and DS18B20
        arduino_advanceSensor_getIMUData: block => {
            Arduino.includes_.include_wire = '#include <Wire.h>';
            Arduino.definitions_.puzzlecode_imu = IMU;
            return [`puzzleCodeImuGet(${index(IMU_CHOICES, field(block, 'CHOICE', 'filteredX'))}, ` +
                `${value(block, 'WEIGHT', '0.98')})`, atomic];
        },
        arduino_advanceSensor_getDS18B20: block => {
            Arduino.includes_.puzzlecode_ds18b20 = '#include <OneWire.h>\n#include <DallasTemperature.h>';
            Arduino.definitions_.puzzlecode_ds18b20 = DS18B20;
            return [`puzzleCodeDs18b20(${field(block, 'PIN', '2')})`, atomic];
        }
    });

    // Stepper Motor (U)
    const useA4988 = () => {
        Arduino.includes_.puzzlecode_accelstepper = '#include <AccelStepper.h>';
        Arduino.definitions_.puzzlecode_stepper_a4988 = STEPPER_A4988;
    };
    Object.assign(Arduino, {
        arduino_stepper_initialiseA4988: block => {
            useA4988();
            return `puzzleCodeStepperBegin(${stepper(block)}, ${field(block, 'DIR', '2')}, ${field(block, 'STEP', '3')});\n`;
        },
        arduino_stepper_setA4988: block => {
            useA4988();
            return `puzzleCodeStepperSet(${stepper(block)}, ${index(STEPPER_SET, field(block, 'OPERATION', 'maxSpeed'))}, ` +
                `${value(block, 'POSITION', '0')});\n`;
        },
        arduino_stepper_moveA4988: block => {
            useA4988();
            const sign = field(block, 'DIRECTION', 'clockwise') === 'anticlockwise' ? '-' : '';
            return `puzzleCodeStepperMove(${stepper(block)}, ${sign}(long)(${value(block, 'QUANTITY', '0')}));\n`;
        },
        arduino_stepper_moveA4988To: block => {
            useA4988();
            return `puzzleCodeStepperMoveTo(${stepper(block)}, (long)(${value(block, 'POSITION', '0')}));\n`;
        },
        arduino_stepper_runA4988: block => {
            useA4988();
            return `puzzleCodeStepperRun(${stepper(block)}, ${index(STEPPER_RUN, field(block, 'OPERATION', 'runToTarget'))});\n`;
        },
        arduino_stepper_getA4988: block => {
            useA4988();
            return [`puzzleCodeStepperGet(${stepper(block)}, ` +
                `${index(STEPPER_GET, field(block, 'OPERATION', 'currentPosition'))})`, atomic];
        },
        arduino_stepper_initialise28BYJ: block => {
            Arduino.definitions_.puzzlecode_stepper_28byj = STEPPER_28BYJ;
            const pins = ['IN1', 'IN2', 'IN3', 'IN4'].map((name, i) => field(block, name, String(8 + i)));
            return `puzzleCodeByjBegin(${stepper(block)}, ${pins.join(', ')});\n`;
        },
        arduino_stepper_move28BYJ: block => {
            Arduino.definitions_.puzzlecode_stepper_28byj = STEPPER_28BYJ;
            const clockwise = field(block, 'DIRECTION', 'clockwise') === 'anticlockwise' ? 'false' : 'true';
            const degrees = field(block, 'CHOICE', 'degrees') === 'steps' ? 'false' : 'true';
            return `puzzleCodeByjMove(${stepper(block)}, ${clockwise}, ${value(block, 'QUANTITY', '0')}, ${degrees}, ` +
                `${value(block, 'RPM', '10')});\n`;
        },

        // Operators: round () to [] decimals
        math_to_fixed: block => {
            const places = Number(field(block, 'DECIMALS', '2')) || 0;
            const scale = Math.pow(10, places);
            return [`(round((${value(block, 'NUM', '0')}) * ${scale}.0) / ${scale}.0)`, atomic];
        }
    });
};

const registerPython = Python => {
    Python.math_to_fixed = block => {
        const places = Number(block.getFieldValue('DECIMALS')) || 0;
        const num = Python.valueToCode(block, 'NUM', Python.ORDER_NONE || 99) || '0';
        return [`round(${num}, ${places})`, Python.ORDER_FUNCTION_CALL || Python.ORDER_ATOMIC];
    };
};

/**
 * Register these generators on a ScratchBlocks instance. Safe to call repeatedly.
 * @param {object} ScratchBlocks - the openblock-blocks instance used by the workspace.
 * @return {object} the same ScratchBlocks instance.
 */
const registerPictobloxExtraGenerators = ScratchBlocks => {
    if (ScratchBlocks && ScratchBlocks.Arduino && !ScratchBlocks.Arduino.arduino_pin_pbPlayTone) {
        registerArduino(ScratchBlocks.Arduino);
    }
    if (ScratchBlocks && ScratchBlocks.Python && !ScratchBlocks.Python.math_to_fixed) {
        registerPython(ScratchBlocks.Python);
    }
    return ScratchBlocks;
};

export default registerPictobloxExtraGenerators;
