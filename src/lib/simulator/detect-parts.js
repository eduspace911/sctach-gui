/**
 * Puzzle Code Simulator: work out which parts the program uses and on which board pins, so the
 * simulator can place and wire them automatically. The user can then move, rewire, add or
 * remove anything on the canvas.
 *
 * Each detected part: {type, sig: 'signature', connect: {role: pinKey}, model?}
 */
import {constantNames} from './sim-code';
import {SENSOR_KINDS} from './components';

const all = (code, re) => {
    const out = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(code))) out.push(m);
    return out;
};

/**
 * @param {string} rawCode generated program
 * @param {object} profile board profile
 * @returns {Array<object>} detected parts
 */
const detectParts = (rawCode, profile) => {
    const keys = new Set(profile.pins.map(p => p.key));
    const names = constantNames(rawCode);
    const pin = text => {
        let t = String(text).trim()
            .replace(/^\(+|\)+$/g, '');
        if (names[t]) t = names[t];
        return keys.has(t) ? t : null;
    };
    // Sensor names left by the sensor blocks, before comments are removed.
    const sensorAt = {};
    all(rawCode, /digitalRead\s*\(([^()]+)\)\s*==\s*(?:LOW|HIGH)\s*\/\*\s*sensor:\s*(\w+)\s*\*\//g).forEach(m => {
        const p = pin(m[1]);
        if (p !== null && SENSOR_KINDS.digital[m[2]]) sensorAt[`d${p}`] = SENSOR_KINDS.digital[m[2]];
    });
    all(rawCode, /analogRead\s*\(([^()]+)\)\s*\/\*\s*sensor:\s*(\w+)\s*\*\//g).forEach(m => {
        const p = pin(m[1]);
        if (p !== null && SENSOR_KINDS.analog[m[2]]) sensorAt[`a${p}`] = SENSOR_KINDS.analog[m[2]];
    });
    const code = rawCode.replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/"(?:\\.|[^"\\])*"/g, '""');

    const parts = [];
    const used = new Set();
    const add = (type, connect, extra) => {
        const values = Object.values(connect);
        if (values.some(v => v === null)) return;
        const sig = `${type}:${Object.keys(connect).map(k => `${k}=${connect[k]}`)
            .join(',')}`;
        if (parts.some(p => p.sig === sig)) return;
        values.forEach(v => used.add(v));
        parts.push(Object.assign({type, sig, connect}, extra));
    };

    all(code, /puzzleCodeUltrasonicCm\s*\(([^,()]+),([^,()]+)\)/g)
        .forEach(m => add('ultrasonic', {trig: pin(m[1]), echo: pin(m[2])}));
    all(code, /puzzleCodeReadDHT\s*\(([^,()]+),\s*(\d+)/g)
        .forEach(m => add(m[2] === '11' ? 'dht11' : 'dht22', {data: pin(m[1])}));
    if (names.PUZZLECODE_MX_DIN && /puzzleCodeMx\w+\s*\(/.test(code)) {
        add('matrix', {din: pin('PUZZLECODE_MX_DIN'), cs: pin('PUZZLECODE_MX_CS'), clk: pin('PUZZLECODE_MX_CLK')});
    }
    // HC-05 / HC-06: SoftwareSerial puzzleCodeBt(rx, tx) -> module TXD to board RX, RXD to board TX.
    all(code, /SoftwareSerial\s+puzzleCodeBt\s*\(([^,()]+),([^,()]+)\)/g)
        .forEach(m => add('hc05', {txd: pin(m[1]), rxd: pin(m[2])}));
    all(code, /\.attach\s*\(([^,()]+)/g).forEach(m => add('servo', {sig: pin(m[1])}));
    all(code, /\.attachPin\s*\(([^,()]+)/g).forEach(m => {
        const p = pin(m[1]);
        if (p !== null && !used.has(p)) add('led', {sig: p}, {pwm: true});
    });
    all(code, /\btone\s*\(([^,()]+)/g).forEach(m => {
        const p = pin(m[1]);
        if (p !== null && !used.has(p)) add('buzzer', {sig: p});
    });
    all(code, /puzzleCodeLm35Celsius\s*\(([^,()]+)\)/g).forEach(m => add('lm35', {sig: pin(m[1])}));
    all(code, /\banalogRead\s*\(([^()]+)\)/g).forEach(m => {
        const p = pin(m[1]);
        if (p === null || used.has(p)) return;
        const type = sensorAt[`a${p}`] || 'potentiometer';
        const dual = ['ldr', 'gas', 'sound', 'rain', 'flame'].includes(type);
        add(type, dual ? {sig: p} : {sig: p});
    });
    all(code, /\bdigitalRead\s*\(([^()]+)\)/g).forEach(m => {
        const p = pin(m[1]);
        if (p === null || used.has(p)) return;
        const type = sensorAt[`d${p}`] || 'button';
        if (type === 'button') {
            const pullup = new RegExp(`pinMode\\s*\\(\\s*${p}\\s*,\\s*INPUT_PULLUP`).test(code);
            add('button', {a: p}, {pullup});
        } else {
            add(type, {out: p});
        }
    });
    all(code, /\b(?:analogWrite|dacWrite)\s*\(([^,()]+)/g).forEach(m => {
        const p = pin(m[1]);
        if (p !== null && !used.has(p)) add('led', {sig: p}, {pwm: true});
    });
    all(code, /\bdigitalWrite\s*\(([^,()]+)/g).forEach(m => {
        const p = pin(m[1]);
        if (p !== null && !used.has(p)) add('led', {sig: p});
    });
    return parts;
};

export const usesSerial = code => /\bSerial\s*\.\s*(begin|print|println|write)\s*\(/.test(code);

export default detectParts;
