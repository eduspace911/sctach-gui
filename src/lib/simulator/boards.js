/**
 * Puzzle Code Simulator: board profiles.
 *
 * Every Arduino-framework board of the editor can be simulated. The program always runs on a
 * virtual ATmega328P (the Arduino Uno chip). Boards with the Uno pin layout run their pins 1:1;
 * other boards (Mega, ESP32, ESP8266, Pico, K210, Makey Makey) have the pins used by the program
 * translated onto the virtual chip (see sim-code.js), while the canvas shows the real board and
 * its own pin names.
 *
 * A board pin "key" is the pin value used in the generated code: '13', 'A0', '23', 'PD0' ...
 */
import BOARD_PINS from './board-pins.json';

const UNO_LIKE = ['arduinoUno', 'arduinoUnoUltra', 'arduinoUnoSE', 'arduinoLeonardo',
    'arduinoUnoR4Minima', 'arduinoUnoR4Wifi', 'arduinoNano'];

const VISUALS = {
    arduinoUno: 'wokwi-arduino-uno',
    arduinoUnoUltra: 'wokwi-arduino-uno',
    arduinoUnoSE: 'wokwi-arduino-uno',
    arduinoLeonardo: 'wokwi-arduino-uno',
    arduinoUnoR4Minima: 'wokwi-arduino-uno',
    arduinoUnoR4Wifi: 'wokwi-arduino-uno',
    arduinoNano: 'wokwi-arduino-nano',
    arduinoMega2560: 'wokwi-arduino-mega',
    arduinoEsp32: 'wokwi-esp32-devkit-v1'
};

// Approximate drawing sizes (px) used for the first layout, before the element is measured.
export const VISUAL_SIZES = {
    'wokwi-arduino-uno': {w: 274, h: 202},
    'wokwi-arduino-nano': {w: 170, h: 67},
    'wokwi-arduino-mega': {w: 388, h: 202},
    'wokwi-esp32-devkit-v1': {w: 107, h: 192}
};

const BUILTIN_LED = {
    arduinoEsp32: '2',
    arduinoEsp32S3: '48',
    arduinoEsp8266: '2',
    arduinoEsp8266NodeMCU: '2',
    arduinoRaspberryPiPico: '25',
    arduinoRaspberryPiPicoW: '25',
    arduinoRaspberryPiPico2: '25',
    arduinoRaspberryPiPico2W: '25'
};

const ESP32_NAMES = {VP: '36', VN: '39', RX0: '3', TX0: '1', RX2: '16', TX2: '17'};

/**
 * Uno pin number for a pin key on an Uno-layout board.
 * @param {string} key pin key
 * @returns {?number} 0-13, A0-A5 = 14-19, A6/A7 = 20/21 (analog only)
 */
export const unoPinOfKey = key => {
    const k = String(key);
    if (/^\d+$/.test(k)) {
        const n = parseInt(k, 10);
        return n <= 13 ? n : null;
    }
    const m = k.match(/^A([0-7])$/);
    return m ? 14 + parseInt(m[1], 10) : null;
};

/**
 * @param {string} deviceId editor device id, e.g. 'arduinoUno'
 * @param {string} deviceName shown name
 * @param {string} deviceType 'arduino' | 'microbit' ...
 * @returns {object} board profile
 */
export const getBoardProfile = (deviceId, deviceName, deviceType) => {
    const data = BOARD_PINS[deviceId] || BOARD_PINS.arduinoUno;
    const seen = new Set();
    const pins = [];
    data.digital.concat(data.analog.map(v => {
        const d = data.digital.find(x => x[1] === v);
        return d || [v, v];
    })).forEach(([label, key]) => {
        if (seen.has(key)) return;
        seen.add(key);
        pins.push({key, label, analog: data.analog.includes(key)});
    });
    const id = BOARD_PINS[deviceId] ? deviceId : 'arduinoUno';
    const threeVolt = /Esp|Pico|K210/.test(id);
    return {
        id,
        name: deviceName || 'Arduino Uno',
        supported: deviceType === 'arduino' || !deviceType,
        visual: VISUALS[id] || 'generic',
        identity: UNO_LIKE.includes(id),
        pins,
        pwmKeys: data.pwm,
        builtinLed: BUILTIN_LED[id] || '13',
        builtinLedActiveLow: /Esp8266/.test(id),
        ledMatrix: id === 'arduinoUnoR4Wifi',
        // ESP32 reads 0-4095 from analog pins; the virtual chip reads 0-1023.
        adcScale: /Esp32/.test(id) ? 4 : 1,
        vccLabel: threeVolt ? '3V3' : '5V',
        interruptByPin: /Esp|Pico|K210/.test(id),
        label: key => {
            const pin = pins.find(p => p.key === String(key));
            return pin ? pin.label : String(key);
        }
    };
};

/**
 * Meaning of a pin of the board drawing.
 * @param {object} profile board profile
 * @param {string} name pin name of the drawing
 * @returns {?object} {kind: 'io', key} | {kind: 'gnd'} | {kind: 'vcc'} | null
 */
export const boardPinEndpoint = (profile, name) => {
    const n = String(name);
    if (/^GND/i.test(n)) return {kind: 'gnd'};
    if (/^(5V|3\.3V|3V3|VIN|IOREF|VCC|VBUS|VSYS)/i.test(n)) return {kind: 'vcc'};
    if (/^(RESET|AREF|EN|NC)/i.test(n)) return null;
    if (profile.visual === 'generic') return {kind: 'io', key: n};
    if (profile.visual === 'wokwi-esp32-devkit-v1') {
        if (ESP32_NAMES[n]) return {kind: 'io', key: ESP32_NAMES[n]};
        const m = n.match(/^D(\d+)$/);
        return m ? {kind: 'io', key: m[1]} : null;
    }
    if (n === 'SDA') return {kind: 'io', key: profile.visual === 'wokwi-arduino-mega' ? '20' : 'A4'};
    if (n === 'SCL') return {kind: 'io', key: profile.visual === 'wokwi-arduino-mega' ? '21' : 'A5'};
    const base = n.replace(/\.\d+$/, '');
    if (/^\d+$/.test(base) || /^A\d+$/.test(base)) return {kind: 'io', key: base};
    return null;
};

/**
 * Drawing pin name for a pin key (used for automatic wiring).
 * @param {object} profile board profile
 * @param {string} key pin key
 * @param {Array<object>} pinInfo pins of the board drawing
 * @returns {?string} pin name
 */
export const boardPinNameOfKey = (profile, key, pinInfo) => {
    const match = (pinInfo || []).find(p => {
        const e = boardPinEndpoint(profile, p.name);
        return e && e.kind === 'io' && e.key === String(key);
    });
    return match ? match.name : null;
};

/**
 * Pins of a drawn (generic) board: two header rows, with GND and VCC.
 * @param {object} profile board profile
 * @returns {{width, height, pinInfo}} layout
 */
export const genericBoardLayout = profile => {
    const names = profile.pins.map(p => p.key);
    const all = ['GND.1', profile.vccLabel].concat(names, ['GND.2']);
    const half = Math.ceil(all.length / 2);
    const pitch = 16;
    const height = Math.max(140, (half * pitch) + 50);
    const width = 150;
    const pinInfo = all.map((name, i) => {
        const left = i < half;
        const row = left ? i : i - half;
        return {name, x: left ? 0 : width, y: 40 + (row * pitch), left};
    });
    return {width, height, pinInfo};
};
