/**
 * Arduino C++ generators for the shared "Actuators" category
 * (venago-vm/src/devices/common/actuator-blocks.js, opcodes arduino_actuator_<opcode>).
 * The code is self-contained: it only needs the Servo library (ESP32Servo on ESP32).
 */
import {SERVO_INCLUDE} from './board-extra-generators';

// Servo library for every board: ESP32Servo on ESP32, PwmOut on Uno R4, Servo.h elsewhere.
const ACTUATOR_SERVO_INCLUDE = [
    '#if defined(ESP32)',
    '#include <ESP32Servo.h>',
    '#else',
    SERVO_INCLUDE,
    '#endif'
].join('\n');

const MOTOR_FUNCTIONS = [
    '// DC motor on a driver (L298N / L293D): IN1 and IN2 pins, speed 0-100 %.',
    'void puzzleCodeMotorRun(int in1, int in2, bool forward, int speed) {',
    '  int duty = map(constrain(speed, 0, 100), 0, 100, 0, 255);',
    '  pinMode(in1, OUTPUT);',
    '  pinMode(in2, OUTPUT);',
    '  if (forward) {',
    '    digitalWrite(in2, LOW);',
    '    analogWrite(in1, duty);',
    '  } else {',
    '    digitalWrite(in1, LOW);',
    '    analogWrite(in2, duty);',
    '  }',
    '}',
    'void puzzleCodeMotorStop(int in1, int in2) {',
    '  pinMode(in1, OUTPUT);',
    '  pinMode(in2, OUTPUT);',
    '  digitalWrite(in1, LOW);',
    '  digitalWrite(in2, LOW);',
    '}'
].join('\n');

// Motors 1-4 on a driver (L298N / L293D): two direction pins and a PWM (enable) pin.
const MOTOR_DRIVER_FUNCTIONS = [
    'int puzzleCodeMotorDir1[5] = {-1, -1, -1, -1, -1};',
    'int puzzleCodeMotorDir2[5] = {-1, -1, -1, -1, -1};',
    'int puzzleCodeMotorPwm[5] = {-1, -1, -1, -1, -1};',
    'void puzzleCodeMotorConnect(int motor, int dir1, int dir2, int pwm) {',
    '  if (motor < 1 || motor > 4) return;',
    '  puzzleCodeMotorDir1[motor] = dir1;',
    '  puzzleCodeMotorDir2[motor] = dir2;',
    '  puzzleCodeMotorPwm[motor] = pwm;',
    '  pinMode(dir1, OUTPUT);',
    '  pinMode(dir2, OUTPUT);',
    '  pinMode(pwm, OUTPUT);',
    '}',
    '// forward: 1, backward: -1. Speed 0-100 %.',
    'void puzzleCodeMotorDrive(int motor, int direction, int speed) {',
    '  if (motor < 1 || motor > 4 || puzzleCodeMotorPwm[motor] < 0) return;',
    '  digitalWrite(puzzleCodeMotorDir1[motor], direction > 0 ? HIGH : LOW);',
    '  digitalWrite(puzzleCodeMotorDir2[motor], direction > 0 ? LOW : HIGH);',
    '  analogWrite(puzzleCodeMotorPwm[motor], map(constrain(speed, 0, 100), 0, 100, 0, 255));',
    '}',
    '// free: the motor coasts; brake: it stops at once.',
    'void puzzleCodeMotorHalt(int motor, bool brake) {',
    '  if (motor < 1 || motor > 4 || puzzleCodeMotorPwm[motor] < 0) return;',
    '  digitalWrite(puzzleCodeMotorDir1[motor], brake ? HIGH : LOW);',
    '  digitalWrite(puzzleCodeMotorDir2[motor], brake ? HIGH : LOW);',
    '  analogWrite(puzzleCodeMotorPwm[motor], brake ? 255 : 0);',
    '}'
].join('\n');

// L293D motor driver shield (Adafruit Motor Shield v1 layout): a 74HC595 sets the
// directions (latch 12, clock 4, enable 7, data 8), PWM on 11 (M1), 3 (M2), 6 (M3), 5 (M4).
const SHIELD_FUNCTIONS = [
    'uint8_t puzzleCodeShieldState = 0;',
    'bool puzzleCodeShieldReady = false;',
    'void puzzleCodeShieldLatch() {',
    '  digitalWrite(12, LOW);',
    '  shiftOut(8, 4, MSBFIRST, puzzleCodeShieldState);',
    '  digitalWrite(12, HIGH);',
    '}',
    'void puzzleCodeShieldBegin() {',
    '  if (puzzleCodeShieldReady) return;',
    '  puzzleCodeShieldReady = true;',
    '  pinMode(12, OUTPUT);',
    '  pinMode(4, OUTPUT);',
    '  pinMode(7, OUTPUT);',
    '  pinMode(8, OUTPUT);',
    '  puzzleCodeShieldState = 0;',
    '  puzzleCodeShieldLatch();',
    '  digitalWrite(7, LOW);',
    '}',
    '// direction: 1 forward, -1 backward, 0 free, 2 brake. Speed 0-100 %.',
    'void puzzleCodeShieldMotor(int motor, int direction, int speed) {',
    '  const uint8_t bitA[5] = {0, 2, 1, 5, 0};',
    '  const uint8_t bitB[5] = {0, 3, 4, 7, 6};',
    '  const uint8_t pwmPin[5] = {0, 11, 3, 6, 5};',
    '  if (motor < 1 || motor > 4) return;',
    '  puzzleCodeShieldBegin();',
    '  uint8_t a = 1 << bitA[motor];',
    '  uint8_t b = 1 << bitB[motor];',
    '  puzzleCodeShieldState &= ~(a | b);',
    '  if (direction == 1) puzzleCodeShieldState |= a;',
    '  if (direction == -1) puzzleCodeShieldState |= b;',
    '  if (direction == 2) puzzleCodeShieldState |= a | b;',
    '  puzzleCodeShieldLatch();',
    '  pinMode(pwmPin[motor], OUTPUT);',
    '  analogWrite(pwmPin[motor], direction == 0 ? 0 : (direction == 2 ? 255 :',
    '    map(constrain(speed, 0, 100), 0, 100, 0, 255)));',
    '}'
].join('\n');

const registerArduino = Arduino => {
    const field = (block, name, fallback) => block.getFieldValue(name) || fallback;
    const value = (block, name, fallback) =>
        Arduino.valueToCode(block, name, Arduino.ORDER_NONE) || fallback;

    Arduino.arduino_actuator_setServo = block => {
        const pin = field(block, 'PIN', '9');
        const angle = value(block, 'ANGLE', '90');
        // Same names as the Pins category servo block, so both can drive the same servo.
        Arduino.includes_.include_servo = ACTUATOR_SERVO_INCLUDE;
        Arduino.definitions_[`definitions_servo${pin}`] = `Servo servo_${pin};`;
        Arduino.setups_[`setups_servo${pin}`] = `servo_${pin}.attach(${pin}, 544, 2400);`;
        return `servo_${pin}.write(constrain((int)(${angle}), 0, 180));\n`;
    };

    Arduino.arduino_actuator_runMotor = block => {
        Arduino.definitions_.puzzlecode_motor = MOTOR_FUNCTIONS;
        const forward = field(block, 'DIRECTION', 'forward') === 'backward' ? 'false' : 'true';
        return `puzzleCodeMotorRun(${field(block, 'IN1', '5')}, ${field(block, 'IN2', '6')}, ${forward}, ` +
            `${value(block, 'SPEED', '100')});\n`;
    };

    Arduino.arduino_actuator_stopMotor = block => {
        Arduino.definitions_.puzzlecode_motor = MOTOR_FUNCTIONS;
        return `puzzleCodeMotorStop(${field(block, 'IN1', '5')}, ${field(block, 'IN2', '6')});\n`;
    };

    Arduino.arduino_actuator_setRelay = block => {
        const pin = field(block, 'PIN', '7');
        Arduino.setups_[`puzzlecode_output_${pin}`] = `pinMode(${pin}, OUTPUT);`;
        return `digitalWrite(${pin}, ${field(block, 'STATE', 'on') === 'off' ? 'LOW' : 'HIGH'});\n`;
    };

    Arduino.arduino_actuator_playTone = block => {
        const pin = field(block, 'PIN', '8');
        const duration = value(block, 'DURATION', '500');
        return `tone(${pin}, ${value(block, 'FREQ', '440')});\ndelay(${duration});\nnoTone(${pin});\n`;
    };

    Arduino.arduino_actuator_stopTone = block => `noTone(${field(block, 'PIN', '8')});\n`;

    /* ---- PictoBlox-style actuator blocks ---- */
    const motor = block => field(block, 'MOTOR', '1');

    Arduino.arduino_actuator_connectMotor = block => {
        Arduino.definitions_.puzzlecode_motor_driver = MOTOR_DRIVER_FUNCTIONS;
        return `puzzleCodeMotorConnect(${motor(block)}, ${field(block, 'DIR1', '2')}, ${field(block, 'DIR2', '4')}, ` +
            `${field(block, 'PWM', '3')});\n`;
    };

    Arduino.arduino_actuator_runMotorDirection = block => {
        Arduino.definitions_.puzzlecode_motor_driver = MOTOR_DRIVER_FUNCTIONS;
        const direction = field(block, 'DIRECTION', 'forward') === 'backward' ? -1 : 1;
        return `puzzleCodeMotorDrive(${motor(block)}, ${direction}, ${value(block, 'SPEED', '100')});\n`;
    };

    Arduino.arduino_actuator_stopMotorMode = block => {
        Arduino.definitions_.puzzlecode_motor_driver = MOTOR_DRIVER_FUNCTIONS;
        const brake = field(block, 'MODE', 'free') === 'brake' ? 'true' : 'false';
        return `puzzleCodeMotorHalt(${motor(block)}, ${brake});\n`;
    };

    Arduino.arduino_actuator_setServoAngle = block => {
        const pin = field(block, 'PIN', '11');
        const angle = value(block, 'ANGLE', '30');
        Arduino.includes_.include_servo = ACTUATOR_SERVO_INCLUDE;
        Arduino.definitions_[`definitions_servo${pin}`] = `Servo servo_${pin};`;
        Arduino.setups_[`setups_servo${pin}`] = `servo_${pin}.attach(${pin}, 544, 2400);`;
        return `servo_${pin}.write(constrain((int)(${angle}), 0, 180));\n`;
    };

    // BLDC motor through its ESC: 1000 us = stopped, 2000 us = full speed.
    Arduino.arduino_actuator_runBldc = block => {
        const pin = field(block, 'PIN', '11');
        Arduino.includes_.include_servo = ACTUATOR_SERVO_INCLUDE;
        Arduino.definitions_[`definitions_bldc${pin}`] = `Servo bldc_${pin};`;
        Arduino.setups_[`setups_bldc${pin}`] =
            `bldc_${pin}.attach(${pin}, 1000, 2000);\n  bldc_${pin}.writeMicroseconds(1000);`;
        return `bldc_${pin}.writeMicroseconds(map(constrain((int)(${value(block, 'SPEED', '30')}), 0, 100), ` +
            '0, 100, 1000, 2000));\n';
    };

    Arduino.arduino_motorShield_shieldRunMotor = block => {
        Arduino.definitions_.puzzlecode_motor_shield = SHIELD_FUNCTIONS;
        const direction = field(block, 'DIRECTION', 'forward') === 'backward' ? -1 : 1;
        return `puzzleCodeShieldMotor(${motor(block)}, ${direction}, ${value(block, 'SPEED', '90')});\n`;
    };

    Arduino.arduino_motorShield_shieldStopMotor = block => {
        Arduino.definitions_.puzzlecode_motor_shield = SHIELD_FUNCTIONS;
        const mode = field(block, 'MODE', 'free') === 'brake' ? 2 : 0;
        return `puzzleCodeShieldMotor(${motor(block)}, ${mode}, 0);\n`;
    };
};

/**
 * Register the actuator generators on a ScratchBlocks instance. Safe to call repeatedly.
 * @param {object} ScratchBlocks - the openblock-blocks instance used by the workspace.
 * @return {object} the same ScratchBlocks instance.
 */
const registerActuatorGenerators = ScratchBlocks => {
    if (ScratchBlocks && ScratchBlocks.Arduino && !ScratchBlocks.Arduino.arduino_actuator_connectMotor) {
        registerArduino(ScratchBlocks.Arduino);
    }
    return ScratchBlocks;
};

export default registerActuatorGenerators;
