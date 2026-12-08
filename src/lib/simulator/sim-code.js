/**
 * Puzzle Code Simulator: prepare a board's program for the virtual ATmega328P.
 *
 * - Uno-layout boards (Uno, Nano, Leonardo, Uno R4 ...) keep their pins: pinMap is 1:1.
 * - Other boards: every pin the program uses is given a pin of the virtual chip (analog inputs on
 *   A0-A5, PWM outputs on PWM pins, interrupts on 2/3 ...) and the Arduino pin functions are
 *   redirected with macros, so the program runs unchanged.
 */
import {unoPinOfKey} from './boards';

const ANALOG_UNO = [14, 15, 16, 17, 18, 19, 20, 21];
const PWM_UNO = [3, 5, 6, 9, 10, 11];
const INTERRUPT_UNO = [2, 3];
const DIGITAL_UNO = [2, 4, 7, 8, 12, 13, 3, 5, 6, 9, 10, 11, 14, 15, 16, 17, 18, 19];

const stripComments = code => code.replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');

/**
 * Names that stand for numbers: #define NAME value / const int NAME = value;
 * @param {string} code program
 * @returns {object} name -> value text
 */
export const constantNames = code => {
    const names = {};
    let m;
    const def = /^\s*#define\s+(\w+)\s+(\w+)\s*$/gm;
    while ((m = def.exec(code))) names[m[1]] = m[2];
    const decl = /\b(?:const\s+)?(?:int|byte|uint8_t|long|short)\s+(\w+)\s*=\s*(A?\d+)\s*;/g;
    while ((m = decl.exec(code))) {
        if (!(m[1] in names)) names[m[1]] = m[2];
    }
    return names;
};

// [regular expression, roles of the captured pin arguments]
const PIN_USES = [
    [/\banalogRead\s*\(([^()]+)\)/g, ['analog']],
    [/\bpuzzleCodeLm35Celsius\s*\(([^()]+)\)/g, ['analog']],
    [/\btouchRead\s*\(([^()]+)\)/g, ['analog']],
    [/\banalogWrite\s*\(([^,()]+),/g, ['pwm']],
    [/\bdacWrite\s*\(([^,()]+),/g, ['pwm']],
    [/\.attachPin\s*\(([^,()]+)/g, ['pwm']],
    [/\b(?:digitalWrite|digitalRead|pinMode|pulseIn|pulseInLong|tone|noTone)\s*\(([^,()]+)/g, ['digital']],
    [/\.attach\s*\(([^,()]+)/g, ['digital']],
    [/\bshiftOut\s*\(([^,()]+),([^,()]+)/g, ['digital', 'digital']],
    [/\bpuzzleCodeUltrasonicCm\s*\(([^,()]+),([^,()]+)\)/g, ['digital', 'digital']],
    [/\bpuzzleCodeReadDHT\s*\(([^,()]+)/g, ['digital']],
    [/\bdigitalPinToInterrupt\s*\(([^()]+)\)/g, ['interrupt']],
    [/\battachInterrupt\s*\(\s*(\w+)\s*,/g, ['interrupt']],
    [/\bSoftwareSerial\s+\w+\s*\(([^,()]+),([^,()]+)\)/g, ['digital', 'digital']],
    [/^\s*#define\s+PUZZLECODE_MX_(?:DIN|CS|CLK)\s+(\w+)/gm, ['digital']]
];

/**
 * Pins used by the program and how.
 * @param {string} code program
 * @param {object} profile board profile
 * @returns {Array<{key, role}>} uses
 */
export const pinUses = (code, profile) => {
    const clean = stripComments(code);
    const names = constantNames(clean);
    const keys = new Set(profile.pins.map(p => p.key));
    const resolve = text => {
        let t = String(text).trim()
            .replace(/^\(+|\)+$/g, '');
        if (names[t]) t = names[t];
        return keys.has(t) ? t : null;
    };
    const uses = [];
    PIN_USES.forEach(([re, roles]) => {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(clean))) {
            roles.forEach((role, i) => {
                const key = resolve(m[i + 1]);
                if (key !== null) uses.push({key, role});
            });
        }
    });
    return uses;
};

/**
 * Give every used pin a pin of the virtual chip.
 * @param {Array<{key, role}>} uses pin uses
 * @param {object} profile board profile
 * @returns {{pinMap: object, overflow: Array<string>}} key -> uno pin
 */
const assignPins = (uses, profile) => {
    const pinMap = {};
    const taken = new Set();
    const overflow = [];
    const rank = {analog: 0, interrupt: 1, pwm: 2, digital: 3};
    const byKey = {};
    uses.forEach(u => {
        if (!byKey[u.key] || rank[u.role] < rank[byKey[u.key]]) byKey[u.key] = u.role;
    });
    // Built-in LED on pin 13 so the board's own LED blinks.
    if (byKey[profile.builtinLed] === 'digital') {
        pinMap[profile.builtinLed] = 13;
        taken.add(13);
    }
    Object.keys(byKey).sort((a, b) => rank[byKey[a]] - rank[byKey[b]])
        .forEach(key => {
            if (key in pinMap) return;
            const role = byKey[key];
            const pools = {
                analog: ANALOG_UNO,
                interrupt: INTERRUPT_UNO.concat(DIGITAL_UNO),
                pwm: PWM_UNO.concat(DIGITAL_UNO),
                digital: DIGITAL_UNO
            }[role];
            const pin = pools.find(p => !taken.has(p));
            if (typeof pin === 'number') {
                pinMap[key] = pin;
                taken.add(pin);
            } else {
                overflow.push(key);
            }
        });
    return {pinMap, overflow};
};

/**
 * Numeric value used in the program for a pin key (keys like A8 or PD0 do not exist on the
 * virtual chip, so they become numbers the pin macros understand).
 * @param {string} key pin key
 * @param {Array<string>} identifiers non-numeric, non-A keys
 * @returns {number} id
 */
const numericId = (key, identifiers) => {
    if (/^\d+$/.test(key)) return parseInt(key, 10);
    const a = key.match(/^A(\d+)$/);
    if (a) return 100 + parseInt(a[1], 10);
    return 150 + identifiers.indexOf(key);
};

const COMPAT = [
    '// ---- Puzzle Code simulator: compatibility with the virtual board ----',
    '#ifndef IRAM_ATTR',
    '#define IRAM_ATTR',
    '#endif',
    '#ifndef ICACHE_RAM_ATTR',
    '#define ICACHE_RAM_ATTR',
    '#endif'
];

/**
 * Insert lines after the first block of #include lines, before any declaration or function,
 * so that every function of the program uses the pin macros.
 * @param {string} code program
 * @param {Array<string>} lines lines to insert
 * @returns {string} program
 */
const insertAfterIncludes = (code, lines) => {
    const all = code.split('\n');
    let at = all.findIndex(line => {
        const t = line.trim();
        return t !== '' && !/^#\s*include/.test(t) && !/^\/\//.test(t);
    });
    if (at < 0) at = all.length;
    // Includes inside #if ... #endif (e.g. the portable Servo include): go past the whole
    // block, so the pin macros never reach a library header.
    let depth = 0;
    let pendingInclude = false;
    for (let i = 0; i < all.length; i++) {
        const t = all[i].trim();
        if (/^#\s*if/.test(t)) depth++;
        else if (/^#\s*endif/.test(t)) depth = Math.max(0, depth - 1);
        else if (/^#\s*include/.test(t)) pendingInclude = true;
        else if (depth === 0 && t !== '' && !/^\/\//.test(t) && !/^#/.test(t)) break;
        if (depth === 0 && pendingInclude && /^#/.test(t)) {
            at = Math.max(at, i + 1);
            pendingInclude = false;
        }
    }
    all.splice(at, 0, ...lines);
    return all.join('\n');
};

/**
 * Exact sensor readings: the simulator writes the number typed in a sensor's box into
 * venagoSimAdcValue (and the LM35 temperature into venagoSimTempC), so analogRead() and the LM35
 * block give exactly that number on every board. Until a value is set, the virtual chip is read.
 * @param {object} profile board profile
 * @param {boolean} mapped pins go through venagoSimPin()
 * @returns {Array<string>} lines
 */
const exactReadingLines = (profile, mapped) => [
    'volatile uint16_t venagoSimAdcValue[8];',
    'volatile uint8_t venagoSimAdcSet[8];',
    'volatile float venagoSimTempC[8];',
    'volatile uint8_t venagoSimTempSet[8];',
    'static uint8_t venagoSimAdcChannel(int p) {',
    ...(mapped ? [
        '  uint8_t u = venagoSimPin(p);',
        '  return u >= 14 ? u - 14 : 255;'
    ] : [
        '  if (p >= 14) return p - 14;',
        '  return p < 8 ? p : 255;'
    ]),
    '}',
    'static int venagoSimAnalogRead(int p) {',
    '  uint8_t ch = venagoSimAdcChannel(p);',
    '  if (ch < 8 && venagoSimAdcSet[ch]) return venagoSimAdcValue[ch];',
    mapped ? `  return analogRead(venagoSimPin(p)) * ${profile.adcScale || 1};` : '  return analogRead(p);',
    '}',
    '#define analogRead(p) venagoSimAnalogRead(p)'
];

/**
 * The LM35 block returns the typed temperature (no rounding by the 10-bit chip).
 * @param {string} code program
 * @returns {string} program
 */
const exactLm35 = code => code.replace(/float\s+puzzleCodeLm35Celsius\s*\(\s*int\s+(\w+)\s*\)\s*\{/,
    (m, arg) => `${m}
  { uint8_t puzzleCodeCh = venagoSimAdcChannel(${arg}); ` +
        'if (puzzleCodeCh < 8 && venagoSimTempSet[puzzleCodeCh]) return venagoSimTempC[puzzleCodeCh]; }');

/**
 * @param {string} code the board's generated program
 * @param {object} profile board profile
 * @returns {{code, pinMap, overflow}} program for the virtual chip; pinMap: key -> uno pin
 */
const prepareSimCode = (code, profile) => {
    const compat = COMPAT.slice();
    ['Serial1', 'Serial2', 'Serial3'].forEach(name => {
        if (new RegExp(`\\b${name}\\b`).test(code)) compat.push(`#define ${name} Serial`);
    });
    if (/\btouchRead\s*\(/.test(code)) compat.push('#define touchRead(p) (analogRead(p) / 8)');
    if (/\bdacWrite\s*\(/.test(code)) compat.push('#define dacWrite(p, v) analogWrite(p, v)');

    if (profile.identity) {
        const pinMap = {};
        profile.pins.forEach(p => {
            const uno = unoPinOfKey(p.key);
            if (uno !== null) pinMap[p.key] = uno;
        });
        return {
            code: insertAfterIncludes(exactLm35(code), compat.concat(exactReadingLines(profile, false))),
            pinMap,
            overflow: []
        };
    }

    const uses = pinUses(code, profile);
    const {pinMap, overflow} = assignPins(uses, profile);
    const identifiers = profile.pins.map(p => p.key).filter(k => !/^\d+$/.test(k) && !/^A\d+$/.test(k));
    let out = code;
    // A0..A15 -> 100..115 (A8 and up do not exist on the virtual chip)
    out = out.replace(/\bA(\d{1,2})\b/g, (m, n) => String(100 + parseInt(n, 10)));
    identifiers.forEach(key => {
        const re = new RegExp(`(\\b(?:digitalWrite|digitalRead|pinMode|analogRead|analogWrite|tone|noTone|` +
            `pulseIn|attach|attachPin)\\s*\\(\\s*)${key}\\b`, 'g');
        out = out.replace(re, `$1${numericId(key, identifiers)}`);
    });
    // SoftwareSerial name(rx, tx): the constructor is not a pin function, map its pins here.
    out = out.replace(/\bSoftwareSerial\s+(\w+)\s*\(([^,()]+),([^,()]+)\)/g,
        'SoftwareSerial $1(venagoSimPin($2), venagoSimPin($3))');

    const cases = Object.keys(pinMap).map(key =>
        `    case ${numericId(key, identifiers)}: return ${pinMap[key]}; // ${profile.label(key)}`);
    // ESP32 boards read 0-4095 (the virtual chip 0-1023); the typed number is read exactly.
    const analogRead = (profile.adcScale > 1 ? [
        '#define PUZZLECODE_ADC_MAX 4095.0',
        '#define PUZZLECODE_ADC_VREF 3.3'
    ] : []).concat(exactReadingLines(profile, true));
    const prelude = compat.concat([
        `// ---- Puzzle Code simulator: ${profile.name} pins on the virtual board ----`,
        'static uint8_t venagoSimPin(int p) {',
        '  switch (p) {',
        ...cases,
        '    default: return 0;',
        '  }',
        '}',
        '#define pinMode(p, ...) pinMode(venagoSimPin(p), ##__VA_ARGS__)',
        '#define digitalWrite(p, ...) digitalWrite(venagoSimPin(p), ##__VA_ARGS__)',
        '#define digitalRead(p) digitalRead(venagoSimPin(p))',
        ...analogRead,
        '#define analogWrite(p, ...) analogWrite(venagoSimPin(p), ##__VA_ARGS__)',
        '#define tone(p, ...) tone(venagoSimPin(p), ##__VA_ARGS__)',
        '#define noTone(p) noTone(venagoSimPin(p))',
        '#define pulseIn(p, ...) pulseIn(venagoSimPin(p), ##__VA_ARGS__)',
        '#define pulseInLong(p, ...) pulseInLong(venagoSimPin(p), ##__VA_ARGS__)',
        '#define shiftOut(d, c, ...) shiftOut(venagoSimPin(d), venagoSimPin(c), ##__VA_ARGS__)',
        '#define attach(p, ...) attach(venagoSimPin(p), ##__VA_ARGS__)',
        '#define attachPin(p, ...) attachPin(venagoSimPin(p), ##__VA_ARGS__)',
        '#undef digitalPinToInterrupt',
        '#define digitalPinToInterrupt(p) (venagoSimPin(p) == 2 ? 0 : (venagoSimPin(p) == 3 ? 1 : NOT_AN_INTERRUPT))'
    ]);
    if (!/digitalPinToInterrupt/.test(code)) {
        prelude.push('#define attachInterrupt(p, f, m) attachInterrupt(digitalPinToInterrupt(p), f, m)');
        prelude.push('#define detachInterrupt(p) detachInterrupt(digitalPinToInterrupt(p))');
    }
    return {code: insertAfterIncludes(exactLm35(out), prelude), pinMap, overflow};
};

export default prepareSimCode;
