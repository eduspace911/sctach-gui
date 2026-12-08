/**
 * Arduino C++ generators for the PictoBlox-style "Dabble" category
 * (venago-vm/src/devices/common/dabble-blocks.js), opcodes arduino_dabble_*.
 *
 * Uses the official STEMpedia Dabble libraries bundled in venago-link/tools/Arduino/libraries:
 *   - Dabble       Uno / Nano (HC-05 / HC-06 on pins 2 = RX, 3 = TX), Mega (Serial3),
 *                  other boards on their hardware serial port
 *   - DabbleESP32  ESP32 built-in Bluetooth (the phone sees a device called "Puzzle Code")
 * Only the app modules a program uses are compiled in (CUSTOM_SETTINGS), to save memory.
 */

import {SERVO_INCLUDE} from './board-extra-generators';

const SCOPE_FUNCTION = [
    '// Oscilloscope (U): send one value on a channel to the Dabble app.',
    'void puzzleCodeDabbleScope(uint8_t channel, float value) {',
    '  byte data[4];',
    '  Dabble.convertFloatToBytes(value, data);',
    '  Dabble.sendModuleFrame(0x08, 0, 0x02, 2, new FunctionArg(1, &channel), new FunctionArg(4, data));',
    '}'
].join('\n');

const MODULE_DEFINES = {
    led: 'INCLUDE_LEDCONTROL_MODULE',
    terminal: 'INCLUDE_TERMINAL_MODULE',
    gamepad: 'INCLUDE_GAMEPAD_MODULE',
    pinMonitor: 'INCLUDE_PINMONITOR_MODULE',
    motor: 'INCLUDE_MOTORCONTROL_MODULE',
    inputs: 'INCLUDE_DABBLEINPUTS_MODULE',
    sensor: 'INCLUDE_SENSOR_MODULE',
    camera: 'INCLUDE_CAMERA_MODULE',
    color: 'INCLUDE_COLORDETECTOR_MODULE',
    logger: 'INCLUDE_DATALOGGER_MODULE',
    notify: 'INCLUDE_NOTIFICATION_MODULE',
    music: 'INCLUDE_MUSIC_MODULE'
};

const SENSOR_CALLS = {
    accelerometerX: 'Sensor.getAccelerometerXaxis()',
    accelerometerY: 'Sensor.getAccelerometerYaxis()',
    accelerometerZ: 'Sensor.getAccelerometerZaxis()',
    gyroscopeX: 'Sensor.getGyroscopeXaxis()',
    gyroscopeY: 'Sensor.getGyroscopeYaxis()',
    gyroscopeZ: 'Sensor.getGyroscopeZaxis()',
    magnetometerX: 'Sensor.getMagnetometerXaxis()',
    magnetometerY: 'Sensor.getMagnetometerYaxis()',
    magnetometerZ: 'Sensor.getMagnetometerZaxis()',
    proximity: 'Sensor.getProximityDistance()',
    light: 'Sensor.getLightIntensity()',
    sound: 'Sensor.getSoundDecibels()',
    temperature: 'Sensor.getTemperature()',
    barometer: 'Sensor.getBarometerPressure()',
    longitude: 'Sensor.getGPSlongitude()',
    // The two libraries spell this one differently.
    latitude: 'puzzleCodeDabbleGpsLatitude()'
};

const BUTTON_CALLS = {
    up: 'isUpPressed',
    down: 'isDownPressed',
    left: 'isLeftPressed',
    right: 'isRightPressed',
    start: 'isStartPressed',
    select: 'isSelectPressed',
    triangle: 'isTrianglePressed',
    circle: 'isCirclePressed',
    cross: 'isCrossPressed',
    square: 'isSquarePressed'
};

const JOYSTICK_CALLS = {
    angle: 'GamePad.getAngle()',
    radius: 'GamePad.getRadius()',
    x: 'GamePad.getXaxisData()',
    y: 'GamePad.getYaxisData()'
};

const registerArduino = Arduino => {
    // A drop-down on the block itself, or a purple menu oval (grey "(U)" blocks) plugged into it.
    const field = (block, name, fallback) => {
        const own = block.getFieldValue(name);
        if (own) return own;
        const child = block.getInputTargetBlock && block.getInputTargetBlock(name);
        if (!child) return fallback;
        if (child.isShadow()) {
            for (const input of child.inputList) {
                for (const f of input.fieldRow) {
                    if (f.name && f.getValue()) return f.getValue();
                }
            }
            return fallback;
        }
        // A reporter dropped on the menu: use its value.
        return `(int)(${Arduino.valueToCode(block, name, Arduino.ORDER_NONE) || fallback})`;
    };
    const value = (block, name, fallback) =>
        Arduino.valueToCode(block, name, Arduino.ORDER_NONE) || fallback;
    const str = (block, name, fallback) => `String(${value(block, name, `"${fallback}"`)})`;

    const begin = baud => [
        '#if defined(ESP32)',
        '  Dabble.begin("Puzzle Code"); // Bluetooth name shown in the Dabble app',
        '#else',
        `  Dabble.begin(${baud});`,
        '#endif'
    ].join('\n');
    // Modules used by the program being generated (reset whenever a new generation starts).
    let used = null;
    let usedFor = null;
    const use = module => {
        if (usedFor !== Arduino.definitions_) {
            used = [];
            usedFor = Arduino.definitions_;
        }
        if (module && used.indexOf(module) === -1) used.push(module);
        Arduino.includes_.puzzlecode_dabble = [
            '#define CUSTOM_SETTINGS',
            ...used.map(name => `#define ${MODULE_DEFINES[name]}`),
            '#if defined(ESP32)',
            '#include <DabbleESP32.h>',
            '#define puzzleCodeDabbleGpsLatitude() Sensor.getGPSLatitude()',
            '#define puzzleCodeDabbleMotor1(dir1, dir2, pwm) Controls.runMotor1(pwm, dir1, dir2)',
            '#define puzzleCodeDabbleMotor2(dir1, dir2, pwm) Controls.runMotor2(pwm, dir1, dir2)',
            '#else',
            '#include <Dabble.h>',
            '#define puzzleCodeDabbleGpsLatitude() Sensor.getGPSlatitude()',
            '#define puzzleCodeDabbleMotor1(dir1, dir2, pwm) motorControl.runMotor1(dir1, dir2, pwm)',
            '#define puzzleCodeDabbleMotor2(dir1, dir2, pwm) motorControl.runMotor2(dir1, dir2, pwm)',
            '#endif'
        ].join('\n');
        if (!Arduino.setups_.puzzlecode_dabble) Arduino.setups_.puzzlecode_dabble = begin('9600');
    };
    const call = (module, code) => {
        use(module);
        return code;
    };
    const reporter = (module, code) => [call(module, code), Arduino.ORDER_ATOMIC];

    Object.assign(Arduino, {
        arduino_dabble_dabbleBaud: block => {
            use(null);
            Arduino.setups_.puzzlecode_dabble = begin(field(block, 'BAUD', '9600'));
            return '';
        },
        arduino_dabble_dabbleRefresh: () => call(null, 'Dabble.processInput();\n'),
        // The LED Brightness Control and Pin State Monitor modules run inside processInput().
        arduino_dabble_dabbleLedControl: () => call('led', ''),
        arduino_dabble_dabblePinMonitor: () => call('pinMonitor',
            'PinMonitor.sendDigitalData();\nPinMonitor.sendAnalogData();\n'),

        arduino_dabble_dabbleTerminalIs: block =>
            reporter('terminal', `Terminal.compareString(${str(block, 'TEXT', 'hi')})`),
        arduino_dabble_dabbleTerminalNumber: () => reporter('terminal', 'Terminal.readNumber()'),
        arduino_dabble_dabbleTerminalSend: block =>
            call('terminal', `Terminal.println(${str(block, 'TEXT', 'Hello!')});\n`),

        arduino_dabble_dabbleGamepadPressed: block =>
            reporter('gamepad', `GamePad.${BUTTON_CALLS[field(block, 'BUTTON', 'up')] || 'isUpPressed'}()`),
        arduino_dabble_dabbleGamepadValue: block =>
            reporter('gamepad', JOYSTICK_CALLS[field(block, 'VALUE', 'angle')] || 'GamePad.getAngle()'),

        arduino_dabble_dabbleMotor: block => {
            const motor = field(block, 'MOTOR', '1') === '2' ? '2' : '1';
            const dir1 = field(block, 'DIR1', '4');
            const dir2 = field(block, 'DIR2', '7');
            const pwm = field(block, 'PWM', '5');
            Arduino.setups_[`puzzlecode_dabble_motor_${motor}`] =
                `pinMode(${dir1}, OUTPUT);\n  pinMode(${dir2}, OUTPUT);\n  pinMode(${pwm}, OUTPUT);`;
            return call('motor', `puzzleCodeDabbleMotor${motor}(${dir1}, ${dir2}, ${pwm});\n`);
        },
        arduino_dabble_dabbleServo: block => {
            const servo = field(block, 'SERVO', '1') === '2' ? '2' : '1';
            const pin = field(block, 'PIN', '9');
            use('motor');
            // ESP32: the library drives the servo itself. Other boards: Servo library.
            // Same portable servo code as the Pins / Actuators blocks (works on the Uno R4 too).
            if (!Arduino.includes_.include_servo) {
                Arduino.includes_.include_servo = `#if !defined(ESP32)\n${SERVO_INCLUDE}\n#endif`;
            }
            Arduino.definitions_[`puzzlecode_dabble_servo_${servo}`] =
                `#if !defined(ESP32)\nServo puzzleCodeDabbleServo${servo};\n#endif`;
            Arduino.setups_[`puzzlecode_dabble_servo_${servo}`] =
                `#if !defined(ESP32)\n  puzzleCodeDabbleServo${servo}.attach(${pin}, 544, 2400);\n#endif`;
            return `#if defined(ESP32)\nControls.runServo${servo}(${pin});\n#else\n` +
                `puzzleCodeDabbleServo${servo}.write(motorControl.getServo${servo}Angle());\n#endif\n`;
        },

        arduino_dabble_dabbleTactile: block =>
            reporter('inputs', `Inputs.getTactileSwitch${field(block, 'SWITCH', '1') === '2' ? '2' : '1'}Value()`),
        arduino_dabble_dabbleSlide: block => {
            const position = {left: 1, right: 2, off: 0}[field(block, 'POSITION', 'left')];
            const n = field(block, 'SWITCH', '1') === '2' ? '2' : '1';
            return [call('inputs', `(Inputs.getSlideSwitch${n}Value() == ${position || 0})`),
                Arduino.ORDER_ATOMIC];
        },
        arduino_dabble_dabblePot: block =>
            reporter('inputs', `Inputs.getPot${field(block, 'POT', '1') === '2' ? '2' : '1'}Value()`),

        arduino_dabble_dabbleSensor: block =>
            reporter('sensor', SENSOR_CALLS[field(block, 'SENSOR', 'accelerometerX')] ||
                SENSOR_CALLS.accelerometerX),

        arduino_dabble_dabbleCameraConfig: block => {
            const flash = {on: 1, auto: 2, off: 3}[field(block, 'FLASH', 'on')] || 1;
            const quality = field(block, 'QUALITY', 'high') === 'low' ? 2 : 1;
            const zoom = value(block, 'ZOOM', '0');
            return call('camera', `Camera.cameraConfig(${flash}, ${quality}, constrain((int)(${zoom}), 0, 100));\n`);
        },
        arduino_dabble_dabbleCameraRotate: block =>
            call('camera', `Camera.flipTo(${field(block, 'SIDE', 'rear') === 'front' ? 2 : 1});\n`),
        arduino_dabble_dabbleCameraAction: block => {
            const action = {capture: 1, startVideo: 2, stopVideo: 3}[field(block, 'ACTION', 'capture')] || 1;
            return call('camera', `Camera.cameraAction(${action});\n`);
        },

        arduino_dabble_dabbleColorSettings: block => call('color',
            `ColorDetector.sendSettings(${field(block, 'GRID', '1')}, ${field(block, 'MODE', '1')}, ` +
            `${field(block, 'SCHEME', '1')});\n`),
        // Rows and columns start at 1 on the block, at 0 in the library.
        arduino_dabble_dabbleColorValue: block => reporter('color',
            `ColorDetector.getColorValue(${field(block, 'COLOR', '1')}, ${field(block, 'ROW', '1')} - 1, ` +
            `${field(block, 'COLUMN', '1')} - 1)`),

        arduino_dabble_dabbleLoggerCreate: block => {
            const name = str(block, 'NAME', 'fileName');
            return call('logger', field(block, 'KIND', 'file') === 'column' ?
                `DataLogger.createColumn(${name});\n` : `DataLogger.createFile(${name});\n`);
        },
        arduino_dabble_dabbleLoggerLog: block => call('logger',
            `DataLogger.send(${str(block, 'COLUMN', 'enter column name')}, ${str(block, 'DATA', '0')});\n`),
        arduino_dabble_dabbleLoggerStop: () => call('logger', 'DataLogger.stop();\n'),
        arduino_dabble_dabbleNotify: block => call('notify',
            `Notification.setTitle(${str(block, 'TITLE', 'title')});\n` +
            `Notification.notifyPhone(${str(block, 'MESSAGE', 'message')});\n`),
        arduino_dabble_dabbleNotifyClear: () => call('notify', 'Notification.clear();\n'),

        arduino_dabble_dabbleMusic: block => {
            const file = str(block, 'FILE', 'C4');
            return call('music', field(block, 'ACTION', 'play') === 'queue' ?
                `Music.addToQueue(${file});\n` : `Music.play(${file});\n`);
        },
        arduino_dabble_dabbleMusicStop: () => call('music', 'Music.stop();\n'),

        // Oscilloscope (U): the Dabble library no longer has this module, so the frame is sent
        // directly (module 0x08, function 0x02 as in the library's last oscilloscope code).
        arduino_dabble_dabbleScopeBaud: block => {
            use(null);
            Arduino.setups_.puzzlecode_dabble = begin(field(block, 'BAUD', '9600'));
            return '';
        },
        arduino_dabble_dabbleScopeSend: block => {
            use(null);
            Arduino.definitions_.puzzlecode_dabble_scope = SCOPE_FUNCTION;
            const channel = field(block, 'CHANNEL', '1');
            return `puzzleCodeDabbleScope(${channel}, ${value(block, 'DATA', '0')});\n`;
        }
    });
};

/**
 * Register the Dabble generators on a ScratchBlocks instance. Safe to call repeatedly.
 * @param {object} ScratchBlocks - the openblock-blocks instance used by the workspace.
 * @return {object} the same ScratchBlocks instance.
 */
const registerDabbleGenerators = ScratchBlocks => {
    if (ScratchBlocks && ScratchBlocks.Arduino && !ScratchBlocks.Arduino.arduino_dabble_dabbleRefresh) {
        registerArduino(ScratchBlocks.Arduino);
    }
    return ScratchBlocks;
};

export default registerDabbleGenerators;
