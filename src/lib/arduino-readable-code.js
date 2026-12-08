/**
 * Puzzle Code: make the generated Arduino program look like a sketch written by hand in Arduino IDE,
 * and show its readings in the terminal (Serial Monitor).
 *
 *     float distance = 0;  // ultrasonic sensor (trig 8, echo 10), cm
 *     int led5 = LOW;      // LED on pin 5
 *
 *     void loop() {
 *       distance = puzzleCodeUltrasonicCm(8, 10);
 *       if (distance < 15) {
 *         digitalWrite(5, HIGH);
 *         led5 = HIGH;
 *       } else {
 *       ...
 *       printReadings();
 *     }
 *
 * - Every sensor reading is kept in a variable declared at the top, read on the line before it
 *   is used.
 * - Every output (LED, PWM, servo, buzzer, LED matrix, Bluetooth) remembers its state in a
 *   variable.
 * - printReadings() prints all of them with Serial.print, at most every 300 ms. It is called at
 *   the end of loop(), inside "wait until" / "repeat until" loops and before every delay().
 *
 * The program in the code panel is exactly the program that is uploaded, so it can be copied
 * into Arduino IDE and behaves the same.
 */

const BAUD = 9600;
const PRINT_EVERY_MS = 300;

const DIGITAL_SENSORS = {
    ir: ['irDetected', 'IR sensor', 'DETECTED', 'nothing'],
    pir: ['motionDetected', 'PIR motion sensor', 'MOTION', 'no motion'],
    touch: ['touched', 'Touch sensor', 'TOUCHED', 'not touched'],
    flame: ['flameDetected', 'Flame sensor', 'FLAME', 'no flame'],
    sound: ['soundDetected', 'Sound sensor', 'SOUND', 'quiet'],
    rain: ['rainDetected', 'Rain sensor', 'RAIN', 'dry'],
    tilt: ['tilted', 'Tilt sensor', 'TILTED', 'level'],
    button: ['buttonPressed', 'Push button', 'PRESSED', 'released'],
    line: ['lineDetected', 'Line sensor', 'BLACK LINE', 'no line'],
    digital: ['sensorActive', 'Digital sensor', 'ACTIVE', 'inactive']
};

const ANALOG_SENSORS = {
    ldr: ['lightLevel', 'Light sensor'],
    potentiometer: ['knobValue', 'Potentiometer'],
    soil: ['soilMoisture', 'Soil moisture'],
    gas: ['gasLevel', 'Gas sensor'],
    sound: ['soundLevel', 'Sound level'],
    rain: ['rainLevel', 'Rain sensor'],
    water: ['waterLevel', 'Water level'],
    flame: ['flameLevel', 'Flame sensor'],
    analog: ['sensorValue', 'Analog sensor']
};

const cString = text => `"${String(text).replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')}"`;

/**
 * Mark which characters are code (not inside a comment, string or character literal).
 * @param {string} text source
 * @returns {Uint8Array} 1 = code
 */
const codeMask = text => {
    const mask = new Uint8Array(text.length);
    let i = 0;
    while (i < text.length) {
        const c = text[i];
        const n = text[i + 1];
        if (c === '/' && n === '/') {
            while (i < text.length && text[i] !== '\n') i++;
        } else if (c === '/' && n === '*') {
            const end = text.indexOf('*/', i + 2);
            i = end < 0 ? text.length : end + 2;
        } else if (c === '"' || c === '\'') {
            i++;
            while (i < text.length && text[i] !== c) i += text[i] === '\\' ? 2 : 1;
            i++;
        } else {
            mask[i] = 1;
            i++;
        }
    }
    return mask;
};

/**
 * Top-level arguments of the call whose '(' is at text[open].
 * @param {string} text source
 * @param {number} open index of '('
 * @returns {?{close: number, args: Array<string>}} result
 */
const readArgs = (text, open) => {
    const mask = codeMask(text);
    let depth = 0;
    let start = open + 1;
    const args = [];
    for (let i = open; i < text.length; i++) {
        if (!mask[i]) continue;
        const c = text[i];
        if (c === '(' || c === '[' || c === '{') {
            depth++;
        } else if (c === ')' || c === ']' || c === '}') {
            depth--;
            if (depth === 0) {
                const last = text.slice(start, i).trim();
                if (last || args.length) args.push(last);
                return {close: i, args};
            }
        } else if (c === ',' && depth === 1) {
            args.push(text.slice(start, i).trim());
            start = i + 1;
        }
    }
    return null;
};

/**
 * Top-level functions: {name, open, close} (indexes of the body braces).
 * @param {string} code program
 * @returns {Array<object>} functions
 */
const topLevelFunctions = code => {
    const mask = codeMask(code);
    const found = [];
    let depth = 0;
    let headerStart = 0;
    let open = -1;
    for (let i = 0; i < code.length; i++) {
        if (!mask[i]) continue;
        const c = code[i];
        if (depth === 0 && (c === ';' || c === '}')) headerStart = i + 1;
        if (c === '{') {
            if (depth === 0) open = i;
            depth++;
        } else if (c === '}') {
            depth--;
            if (depth === 0 && open >= 0) {
                const header = code.slice(headerStart, open)
                    .replace(/\/\*[\s\S]*?\*\//g, '')
                    .replace(/\/\/.*$/gm, '')
                    .replace(/^\s*#.*$/gm, '')
                    .trim();
                const m = header.match(/([A-Za-z_]\w*)\s*\([^()]*\)\s*(?:const\s*)?$/);
                if (m && !/[=]\s*$/.test(header) && !/^(?:if|for|while|switch)$/.test(m[1])) {
                    found.push({name: m[1], open, close: i});
                }
                headerStart = i + 1;
                open = -1;
            }
        }
    }
    return found;
};

const braceDelta = line => {
    const mask = codeMask(line);
    let d = 0;
    for (let i = 0; i < line.length; i++) {
        if (!mask[i]) continue;
        if (line[i] === '{') d++;
        else if (line[i] === '}') d--;
    }
    return d;
};

const pinText = text => String(text).trim()
    .replace(/^\(+|\)+$/g, '');
const isPinLiteral = pin => /^(?:[AD]|GPIO)?\d+$/.test(pin);

/**
 * @param {string} code generated Arduino program
 * @returns {string} the Arduino IDE-style program that prints its readings
 */
const makeReadableArduinoCode = code => {
    if (!code || !/\bvoid\s+setup\s*\(/.test(code) || /\bprintReadings\s*\(/.test(code)) return code;

    // Names already in the program, so new variables never clash with them.
    const taken = new Set(code.match(/\b[A-Za-z_]\w*\b/g) || []);
    const newName = base => {
        let name = base;
        for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
        taken.add(name);
        return name;
    };

    // One variable per sensor / output, in the order they appear: {key, decl, print}
    const vars = [];
    const byKey = {};
    const variable = (key, make) => {
        if (!byKey[key]) {
            byKey[key] = make();
            vars.push(byKey[key]);
        }
        return byKey[key];
    };
    const countOf = prefix => Object.keys(byKey).filter(k => k.startsWith(prefix)).length;

    // Servo / ESP32 PWM objects: name -> pin
    const objectPins = {};
    let am;
    const attachRe = /\b(\w+)\s*\.\s*attach(?:Pin)?\s*\(\s*([^,()]+)/g;
    while ((am = attachRe.exec(code))) objectPins[am[1]] = pinText(am[2]);
    const servos = new Set();
    const servoDecl = /\b(?:Servo|PuzzleCodeServo)\s+(\w+)\s*;/g;
    while ((am = servoDecl.exec(code))) servos.add(am[1]);
    const pwms = new Set();
    const pwmDecl = /\bESP32PWM\s+(\w+)\s*;/g;
    while ((am = pwmDecl.exec(code))) pwms.add(am[1]);
    const r4Matrix = /ArduinoLEDMatrix/.test(code);

    const printValue = (label, value, unit) => [
        `  Serial.print(${cString(`${label}: `)});`,
        unit ? `  Serial.print(${value});` : `  Serial.println(${value});`,
        ...(unit ? [`  Serial.println(${cString(` ${unit}`)});`] : [])
    ];

    /**
     * Take the sensor readings out of one line.
     * @param {string} line source line
     * @returns {{line: string, reads: Array<{name, expr}>}} line using the variables, and the reads
     */
    const extractReads = line => {
        const reads = [];
        let text = line;
        const replaceAll = (re, make) => {
            const mask = codeMask(text);
            text = text.replace(re, (...m) => {
                const offset = m[m.length - 2];
                if (!mask[offset]) return m[0];
                const read = make(m);
                if (!read) return m[0];
                if (!reads.some(r => r.name === read.name)) reads.push(read);
                return read.name;
            });
        };
        replaceAll(/\(\s*digitalRead\s*\(([^()]+)\)\s*==\s*(LOW|HIGH)\s*\/\*\s*sensor:\s*(\w+)\s*\*\/\s*\)/g,
            m => {
                const pin = pinText(m[1]);
                const [base, label, yes, no] = DIGITAL_SENSORS[m[3]] || DIGITAL_SENSORS.digital;
                const v = variable(`d:${m[3]}:${pin}`, () => {
                    const name = newName(base);
                    return {
                        name,
                        decl: `bool ${name} = false;`,
                        note: `${label} on pin ${pin}`,
                        print: () => printValue(countOf(`d:${m[3]}:`) > 1 ? `${label} (pin ${pin})` : label,
                            `${name} ? ${cString(yes)} : ${cString(no)}`)
                    };
                });
                return {name: v.name, expr: `(digitalRead(${m[1].trim()}) == ${m[2]} /* sensor: ${m[3]} */)`};
            });
        replaceAll(/\(\s*analogRead\s*\(([^()]+)\)\s*\/\*\s*sensor:\s*(\w+)\s*\*\/\s*\)/g, m => {
            const pin = pinText(m[1]);
            const [base, label] = ANALOG_SENSORS[m[2]] || ANALOG_SENSORS.analog;
            const v = variable(`a:${m[2]}:${pin}`, () => {
                const name = newName(base);
                return {
                    name,
                    decl: `int ${name} = 0;`,
                    note: `${label} on pin ${pin}`,
                    print: () => printValue(countOf(`a:${m[2]}:`) > 1 ? `${label} (pin ${pin})` : label, name)
                };
            });
            return {name: v.name, expr: `analogRead(${m[1].trim()}) /* sensor: ${m[2]} */`};
        });
        replaceAll(/\bpuzzleCodeUltrasonicCm\s*\(([^,()]+),([^,()]+)\)/g, m => {
            const trig = pinText(m[1]);
            const echo = pinText(m[2]);
            const v = variable(`us:${trig}:${echo}`, () => {
                const name = newName('distance');
                return {
                    name,
                    decl: `float ${name} = 0;`,
                    note: `ultrasonic sensor (trig ${trig}, echo ${echo}), in cm`,
                    print: () => {
                        const label = countOf('us:') > 1 ? `Distance (trig ${trig}, echo ${echo})` : 'Distance';
                        return [
                            `  if (${name} >= 999) {`,
                            `    Serial.println(${cString(`${label}: out of range`)});`,
                            '  } else {',
                            ...printValue(label, name, 'cm').map(l => `  ${l}`),
                            '  }'
                        ];
                    }
                };
            });
            return {name: v.name, expr: `puzzleCodeUltrasonicCm(${m[1].trim()}, ${m[2].trim()})`};
        });
        replaceAll(/\bpuzzleCodeReadDHT\s*\(([^,()]+),([^,()]+),([^,()]+)\)/g, m => {
            const pin = pinText(m[1]);
            const humidity = m[3].trim() !== '0';
            const model = m[2].trim() === '22' ? 'DHT22' : 'DHT11';
            const v = variable(`dht:${pin}:${humidity}`, () => {
                const name = newName(humidity ? 'humidity' : 'temperature');
                const label = humidity ? 'Humidity' : 'Temperature';
                return {
                    name,
                    decl: `float ${name} = 0;`,
                    note: `${model} on pin ${pin}, ${humidity ? '%' : 'C'}`,
                    print: () => [
                        `  if (isnan(${name})) {`,
                        `    Serial.println(${cString(`${label}: no reading`)});`,
                        '  } else {',
                        ...printValue(label, name, humidity ? '%' : 'C').map(l => `  ${l}`),
                        '  }'
                    ]
                };
            });
            return {name: v.name, expr: `puzzleCodeReadDHT(${m[1].trim()}, ${m[2].trim()}, ${m[3].trim()})`};
        });
        replaceAll(/\bpuzzleCodeLm35Celsius\s*\(([^()]+)\)/g, m => {
            const pin = pinText(m[1]);
            const v = variable(`lm35:${pin}`, () => {
                const name = newName('temperature');
                return {
                    name,
                    decl: `float ${name} = 0;`,
                    note: `LM35 on pin ${pin}, C`,
                    print: () => printValue('Temperature (LM35)', name, 'C')
                };
            });
            return {name: v.name, expr: `puzzleCodeLm35Celsius(${m[1].trim()})`};
        });
        replaceAll(/\bdigitalRead\s*\(([^()]+)\)/g, m => {
            const pin = pinText(m[1]);
            if (!isPinLiteral(pin)) return null;
            const v = variable(`dr:${pin}`, () => {
                const name = newName(`pin${pin}State`);
                return {
                    name,
                    decl: `int ${name} = LOW;`,
                    note: `digital input on pin ${pin}`,
                    print: () => printValue(`Pin ${pin}`, `${name} == HIGH ? "HIGH" : "LOW"`)
                };
            });
            return {name: v.name, expr: `digitalRead(${m[1].trim()})`};
        });
        replaceAll(/\banalogRead\s*\(([^()]+)\)/g, m => {
            const pin = pinText(m[1]);
            if (!isPinLiteral(pin)) return null;
            const v = variable(`ar:${pin}`, () => {
                // A C++ name cannot start with a digit (ESP32 analog pins are plain numbers).
                const name = newName(/^\d/.test(pin) ? `analog${pin}Value` : `${pin.toLowerCase()}Value`);
                return {
                    name,
                    decl: `int ${name} = 0;`,
                    note: `analog input on pin ${pin}`,
                    print: () => printValue(`Analog pin ${pin}`, name)
                };
            });
            return {name: v.name, expr: `analogRead(${m[1].trim()})`};
        });
        replaceAll(/\bpuzzleCodeBtReceive\s*\(\s*\)/g, () => {
            const v = variable('bt:rx', () => {
                const name = newName('btMessage');
                return {
                    name,
                    decl: `String ${name} = "";`,
                    note: 'last message received over Bluetooth',
                    print: () => [
                        `  if (${name} != "") {`,
                        ...printValue('Bluetooth received', name).map(l => `  ${l}`),
                        '  }'
                    ]
                };
            });
            return {name: v.name, expr: 'puzzleCodeBtReceive()'};
        });
        return {line: text, reads};
    };

    /**
     * The line that remembers an output's new state (or null).
     * @param {string} trimmed statement without indentation
     * @returns {?string} assignment
     */
    const outputState = trimmed => {
        const call = trimmed.match(/^([A-Za-z_]\w*)\s*(?:\.\s*([A-Za-z_]\w*)\s*)?\(/);
        if (!call || !trimmed.endsWith(';')) return null;
        const parsed = readArgs(trimmed, call[0].length - 1);
        if (!parsed || trimmed.slice(parsed.close + 1).trim() !== ';') return null;
        const a = parsed.args;
        const fn = call[2] ? `${call[1]}.${call[2]}` : call[1];
        const pin = a.length ? pinText(a[0]) : '';
        if (fn === 'digitalWrite' && a.length === 2 && isPinLiteral(pin)) {
            const v = variable(`dw:${pin}`, () => {
                const name = newName(`led${pin}`);
                return {
                    name,
                    decl: `int ${name} = LOW;`,
                    note: `LED on pin ${pin}`,
                    print: () => printValue(`LED (pin ${pin})`, `${name} == LOW ? "OFF" : "ON"`)
                };
            });
            return `${v.name} = ${a[1]};`;
        }
        if (fn === 'analogWrite' && a.length === 2 && isPinLiteral(pin)) {
            const v = variable(`aw:${pin}`, () => {
                const name = newName(`pwm${pin}`);
                return {
                    name,
                    decl: `int ${name} = 0;`,
                    note: `PWM output on pin ${pin} (0-255)`,
                    print: () => printValue(`PWM (pin ${pin})`, name)
                };
            });
            return `${v.name} = ${a[1]};`;
        }
        if ((fn === 'tone' && a.length >= 2) || (fn === 'noTone' && a.length === 1)) {
            if (!isPinLiteral(pin)) return null;
            const v = variable(`tone:${pin}`, () => {
                const name = newName(`buzzer${pin}`);
                return {
                    name,
                    decl: `int ${name} = 0;`,
                    note: `buzzer on pin ${pin}, Hz (0 = off)`,
                    print: () => [
                        `  if (${name} == 0) {`,
                        `    Serial.println(${cString(`Buzzer (pin ${pin}): OFF`)});`,
                        '  } else {',
                        ...printValue(`Buzzer (pin ${pin})`, name, 'Hz').map(l => `  ${l}`),
                        '  }'
                    ]
                };
            });
            return `${v.name} = ${fn === 'tone' ? a[1] : '0'};`;
        }
        if (call[2] === 'write' && a.length === 1 && (servos.has(call[1]) || pwms.has(call[1]))) {
            const isServo = servos.has(call[1]);
            const objPin = objectPins[call[1]];
            const v = variable(`obj:${call[1]}`, () => {
                const name = newName(isServo ? `${call[1]}Angle` : `${call[1]}Duty`);
                const label = `${isServo ? 'Servo' : 'PWM'}${objPin ? ` (pin ${objPin})` : ''}`;
                return {
                    name,
                    decl: `int ${name} = 0;`,
                    note: isServo ? `servo angle, degrees` : 'PWM duty',
                    print: () => printValue(label, name, isServo ? 'degrees' : '')
                };
            });
            // A servo turns 0-180 degrees, whatever number it is given.
            return isServo ? `${v.name} = constrain(${a[0]}, 0, 180);` : `${v.name} = ${a[0]};`;
        }
        const matrix = () => variable('matrix', () => {
            const name = newName('matrixShows');
            return {
                name,
                decl: `String ${name} = "";`,
                note: 'what the LED matrix shows',
                print: () => [
                    `  if (${name} != "") {`,
                    ...printValue('LED matrix', name).map(l => `  ${l}`),
                    '  }'
                ]
            };
        });
        if (fn === 'puzzleCodeMxImage') return `${matrix().name} = "picture";`;
        if (fn === 'puzzleCodeMxScroll' && a.length === 1) return `${matrix().name} = "text " + ${a[0]};`;
        if (fn === 'puzzleCodeMxClear') return `${matrix().name} = "clear";`;
        if (r4Matrix && call[1] === 'matrix') {
            const detail = {loadFrame: 'picture', println: 'scrolling text', clear: 'clear', renderBitmap: 'drawing'};
            if (detail[call[2]]) return `${matrix().name} = ${cString(detail[call[2]])};`;
        }
        if (fn === 'puzzleCodeBtSend' && a.length === 1) {
            const v = variable('bt:tx', () => {
                const name = newName('btSent');
                return {
                    name,
                    decl: `String ${name} = "";`,
                    note: 'last message sent over Bluetooth',
                    print: () => [
                        `  if (${name} != "") {`,
                        ...printValue('Bluetooth sent', name).map(l => `  ${l}`),
                        '  }'
                    ]
                };
            });
            return `${v.name} = String(${a[0]});`;
        }
        return null;
    };

    const rewriteBody = (body, isLoop) => {
        const lines = body.split('\n');
        const before = lines.map(() => []);
        const after = lines.map(() => []);
        const text = lines.slice();
        lines.forEach((line, i) => {
            const indent = line.match(/^\s*/)[0];
            const trimmed = line.trim();
            if (/^for\s*\(/.test(trimmed) || /^(?:}\s*)?else\b/.test(trimmed)) return;
            const isWhile = /^while\s*\(/.test(trimmed);
            const {line: newLine, reads} = extractReads(line);
            let close = -1;
            if (isWhile) {
                let depth = 0;
                for (let j = i; j < lines.length; j++) {
                    depth += braceDelta(lines[j]);
                    if (depth === 0) {
                        close = j;
                        break;
                    }
                }
            }
            if (reads.length) {
                if (isWhile && close < 0) return;
                reads.forEach(r => before[i].push(`${indent}${r.name} = ${r.expr};`));
                // A "wait until" / "repeat until" loop reads the sensor again on every pass.
                if (isWhile) reads.forEach(r => before[close].push(`${indent}  ${r.name} = ${r.expr};`));
                text[i] = newLine;
            }
            if (isWhile && close >= 0) before[close].push(`${indent}  printReadings();`);
            if (/^delay\s*\(/.test(trimmed)) before[i].push(`${indent}printReadings();`);
            const state = outputState(text[i].trim());
            if (state) after[i].push(`${indent}${state}`);
        });
        // A loop with delay() blocks already prints before each delay; printing again at the end
        // would use up the 300 ms and hide the next change (an LED turning ON in a blink).
        if (isLoop && !lines.some(l => /^\s*delay\s*\(/.test(l))) before[lines.length - 1].push('  printReadings();');
        const out = [];
        text.forEach((line, i) => out.push(...before[i], line, ...after[i]));
        return out.join('\n');
    };

    let result = code;
    const functions = topLevelFunctions(code).filter(f => {
        if (/^venago/i.test(f.name) || /^ISR/.test(f.name)) return false;
        return !/\bnoInterrupts\s*\(|\bcli\s*\(/.test(code.slice(f.open, f.close + 1));
    });
    for (let i = functions.length - 1; i >= 0; i--) {
        const f = functions[i];
        result = result.slice(0, f.open) + rewriteBody(result.slice(f.open, f.close + 1), f.name === 'loop') +
            result.slice(f.close + 1);
    }

    // Tidy up the way Arduino IDE code is usually written.
    result = result.replace(/\}\n(\s*)else\s*\{/g, '} else {')
        .replace(/\b(if|while) \(\(([^()]*)\)\) \{/g, '$1 ($2) {')
        .replace(/^(\s*)(pinMode\([^\n]*\);)\n(?:\s*\n)?\s*\2$/gm, '$1$2')
        .replace(/\n{3,}/g, '\n\n');

    if (vars.length === 0) {
        // Nothing to report: printReadings() calls were not added either.
        return result.replace(/^\s*printReadings\(\);\n/gm, '');
    }

    const width = Math.max(...vars.map(v => v.decl.length));
    const top = [
        '// Readings and outputs, shown in the Serial Monitor by printReadings()',
        ...vars.map(v => `${v.decl.padEnd(width)}  // ${v.note}`),
        '',
        `// Shows the readings in the Serial Monitor (every ${PRINT_EVERY_MS} ms).`,
        'unsigned long lastPrint = 0;',
        '',
        'void printReadings() {',
        `  if (lastPrint != 0 && millis() - lastPrint < ${PRINT_EVERY_MS}) return;`,
        '  lastPrint = millis();',
        ...[].concat(...vars.map(v => v.print())),
        ...vars.filter(v => /^String (btSent|btMessage)/.test(v.decl)).map(v => `  ${v.name} = "";`),
        '}',
        '',
        ''
    ].join('\n');

    // Above the first function of the program (setup or a custom block).
    const firstUser = topLevelFunctions(result).find(f => !/^venago/i.test(f.name) && !/^ISR/.test(f.name));
    if (firstUser) {
        const lineStart = result.lastIndexOf('\n', firstUser.open) + 1;
        result = result.slice(0, lineStart) + top + result.slice(lineStart);
    }

    if (!/\bSerial\s*\.\s*begin\s*\(/.test(result)) {
        result = result.replace(/(\bvoid\s+setup\s*\(\s*\)\s*\{)/, `$1\n  Serial.begin(${BAUD});`);
    }
    return result;
};

/**
 * Baud rate the program opens the serial port with (null when it does not use Serial).
 * @param {string} code program
 * @returns {?number} baud rate
 */
export const serialBaudrate = code => {
    const m = String(code || '').match(/\bSerial\s*\.\s*begin\s*\(\s*(\d+)/);
    return m ? parseInt(m[1], 10) : null;
};

export default makeReadableArduinoCode;
