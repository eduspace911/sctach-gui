/**
 * Puzzle Code Simulator: a virtual Arduino Uno (ATmega328P at 16 MHz) running the compiled program
 * with avr8js, plus emulated parts connected to its pins:
 *   LED (brightness from PWM), push button / switch, potentiometer (analog input),
 *   servo (pulse width), buzzer (tone frequency), HC-SR04 ultrasonic, DHT11/DHT22,
 *   MAX7219 8x8 LED matrix (1 or 2 modules) and the Serial monitor.
 */
import {
    CPU, avrInstruction, AVRTimer, timer0Config, timer1Config, timer2Config,
    AVRIOPort, portBConfig, portCConfig, portDConfig, AVRUSART, usart0Config,
    AVRADC, adcConfig, PinState
} from 'avr8js';

const FREQ = 16000000;
const US = FREQ / 1000000; // cycles per microsecond
const MAX_FRAME_MS = 50;

/**
 * Parse Intel HEX into the program memory.
 * @param {string} hex Intel HEX text
 * @param {Uint8Array} target flash bytes
 */
const loadHex = (hex, target) => {
    for (const line of hex.split('\n')) {
        if (line[0] !== ':' || line.substr(7, 2) !== '00') continue;
        const count = parseInt(line.substr(1, 2), 16);
        const addr = parseInt(line.substr(3, 4), 16);
        for (let i = 0; i < count; i++) {
            target[addr + i] = parseInt(line.substr(9 + (i * 2), 2), 16);
        }
    }
};

/**
 * Arduino Uno pin number -> port and bit.
 * @param {number} pin 0-19 (14-19 = A0-A5)
 * @returns {{port: string, bit: number}} location
 */
export const pinLocation = pin => {
    if (pin < 8) return {port: 'D', bit: pin};
    if (pin < 14) return {port: 'B', bit: pin - 8};
    return {port: 'C', bit: pin - 14};
};

class AvrBoard {
    constructor (hex) {
        this.flash = new Uint8Array(0x8000);
        loadHex(hex, this.flash);
        this.cpu = new CPU(new Uint16Array(this.flash.buffer));
        this.timers = [timer0Config, timer1Config, timer2Config].map(c => new AVRTimer(this.cpu, c));
        this.ports = {
            B: new AVRIOPort(this.cpu, portBConfig),
            C: new AVRIOPort(this.cpu, portCConfig),
            D: new AVRIOPort(this.cpu, portDConfig)
        };
        this.usart = new AVRUSART(this.cpu, usart0Config, FREQ);
        this.adc = new AVRADC(this.cpu, adcConfig);
        this.serialQueue = [];
        this.onSerial = null;

        // Per pin: output level and timing, used by LEDs, servo, buzzer, matrix ...
        this.pins = [];
        for (let pin = 0; pin < 20; pin++) {
            this.pins.push({level: false, state: PinState.Input, changed: 0, highCycles: 0,
                frameStart: 0, rise: 0, width: 0, period: 0, lastEdge: 0});
        }
        this.inputs = {}; // pin -> function returning the external level
        this.edgeHandlers = {}; // pin -> [fn(level, cycles)]
        this.stateHandlers = {}; // pin -> [fn(state, oldState, cycles)]
        for (const name of ['B', 'C', 'D']) {
            this.ports[name].addListener(() => this.scanPort(name));
        }
        this.usart.onByteTransmit = byte => {
            if (this.onSerial) this.onSerial(String.fromCharCode(byte));
        };
        this.running = false;
        this.simulatedMs = 0;
        this.duty = new Array(20).fill(0);
        this.frame = this.frame.bind(this);
    }

    port (pin) {
        const loc = pinLocation(pin);
        return {port: this.ports[loc.port], bit: loc.bit};
    }

    scanPort (name) {
        const now = this.cpu.cycles;
        const base = name === 'D' ? 0 : (name === 'B' ? 8 : 14);
        const count = name === 'B' ? 6 : (name === 'C' ? 6 : 8);
        for (let bit = 0; bit < count; bit++) {
            const pin = base + bit;
            const info = this.pins[pin];
            const state = this.ports[name].pinState(bit);
            if (state !== info.state) {
                const old = info.state;
                info.state = state;
                (this.stateHandlers[pin] || []).forEach(fn => fn(state, old, now));
                this.refreshInput(pin);
            }
            const level = state === PinState.High;
            if (level !== info.level) {
                if (info.level) info.highCycles += now - Math.max(info.changed, info.frameStart);
                info.level = level;
                info.changed = now;
                if (level) {
                    if (info.rise) info.period = now - info.rise;
                    info.rise = now;
                } else if (info.rise) {
                    info.width = now - info.rise;
                }
                info.lastEdge = now;
                (this.edgeHandlers[pin] || []).forEach(fn => fn(level, now));
            }
        }
    }

    onEdge (pin, fn) {
        (this.edgeHandlers[pin] = this.edgeHandlers[pin] || []).push(fn);
    }

    onState (pin, fn) {
        (this.stateHandlers[pin] = this.stateHandlers[pin] || []).push(fn);
    }

    /**
     * Drive a pin from outside (a button, a sensor ...).
     * @param {number} pin pin
     * @param {function} getLevel returns true for HIGH; receives the pin's current PinState
     */
    setInput (pin, getLevel) {
        if (!(pin >= 0 && pin < 20)) return;
        this.inputs[pin] = getLevel;
        this.refreshInput(pin);
    }

    refreshInput (pin) {
        const fn = this.inputs[pin];
        if (!fn) return;
        const {port, bit} = this.port(pin);
        port.setPin(bit, !!fn(this.pins[pin].state));
    }

    /**
     * Forget every connected part (used when the wiring changes; the program keeps running).
     */
    clearBindings () {
        Object.keys(this.inputs).forEach(pin => this.writePin(parseInt(pin, 10), false));
        this.inputs = {};
        this.edgeHandlers = {};
        this.stateHandlers = {};
        this.bindingGeneration = (this.bindingGeneration || 0) + 1;
        for (let ch = 0; ch < 8; ch++) this.adc.channelValues[ch] = 0;
    }

    /**
     * Byte of the virtual RAM (e.g. the R4 LED matrix frame kept by the simulator shim).
     * @param {number} address data address
     * @returns {number} value
     */
    readRam (address) {
        return this.cpu.data[address];
    }

    /**
     * Write a byte of the virtual RAM (e.g. the exact ESP32 analog reading typed in a sensor box).
     * @param {number} address data address
     * @param {number} value byte
     */
    writeRam (address, value) {
        this.cpu.data[address] = value & 0xFF;
    }

    /**
     * Serial device on two pins (HC-05 Bluetooth module): reads what the board sends on `boardTx`
     * and sends bytes to the board on `boardRx`, 8N1 at `baud`.
     * @param {?number} boardRx board pin that receives (module TXD)
     * @param {?number} boardTx board pin that transmits (module RXD)
     * @param {number} baud baud rate
     * @param {function} onByte byte received from the board
     * @returns {{send: function}} send(text) to the board
     */
    attachUart (boardRx, boardTx, baud, onByte) {
        const bit = FREQ / baud;
        const generation = this.bindingGeneration;
        if (typeof boardTx === 'number') {
            let busy = false;
            this.onEdge(boardTx, level => {
                if (level || busy) return;
                busy = true;
                let value = 0;
                for (let i = 0; i < 8; i++) {
                    this.cpu.addClockEvent(() => {
                        if (this.pins[boardTx].level) value |= (1 << i);
                    }, Math.round(bit * (1.5 + i)));
                }
                this.cpu.addClockEvent(() => {
                    busy = false;
                    if (generation === this.bindingGeneration) onByte(value);
                }, Math.round(bit * 9.5));
            });
        }
        let line = true;
        let queueEnd = 0;
        if (typeof boardRx === 'number') this.setInput(boardRx, () => line);
        return {
            send: text => {
                if (typeof boardRx !== 'number') return;
                let at = Math.max(queueEnd, this.cpu.cycles) - this.cpu.cycles + (bit * 2);
                const drive = level => () => {
                    if (generation !== this.bindingGeneration) return;
                    line = level;
                    this.writePin(boardRx, level);
                };
                for (const ch of text) {
                    const byte = ch.charCodeAt(0) & 0xFF;
                    const frame = [false];
                    for (let i = 0; i < 8; i++) frame.push(((byte >> i) & 1) === 1);
                    frame.push(true);
                    frame.forEach(level => {
                        this.cpu.addClockEvent(drive(level), Math.round(at));
                        at += bit;
                    });
                    at += bit;
                }
                queueEnd = this.cpu.cycles + at;
            }
        };
    }

    writePin (pin, level) {
        if (!(pin >= 0 && pin < 20)) return;
        const {port, bit} = this.port(pin);
        port.setPin(bit, level);
    }

    /**
     * Analog input voltage (0-5 V) on A0-A5.
     * @param {number} channel 0-5
     * @param {number} volts voltage
     */
    setAnalog (channel, volts) {
        this.adc.channelValues[channel] = volts;
    }

    serialWrite (text) {
        for (const ch of text) this.serialQueue.push(ch.charCodeAt(0) & 0xFF);
    }

    /**
     * Share of time a pin was HIGH since the last call (0..1): LED brightness / PWM duty.
     * @param {number} pin pin
     * @returns {number} duty
     */
    takeDuty (pin) {
        const info = this.pins[pin];
        if (!info) return 0;
        const now = this.cpu.cycles;
        const span = now - info.frameStart;
        let high = info.highCycles;
        if (info.level) high += now - Math.max(info.changed, info.frameStart);
        info.highCycles = 0;
        info.frameStart = now;
        return span > 0 ? Math.min(1, high / span) : (info.level ? 1 : 0);
    }

    /**
     * Signal on a pin: last pulse width (µs), frequency (Hz) and whether it is still toggling.
     * @param {number} pin pin
     * @returns {{widthUs, freq, active}} signal
     */
    signal (pin) {
        const info = this.pins[pin];
        if (!info) return {widthUs: 0, freq: 0, active: false};
        const since = this.cpu.cycles - info.lastEdge;
        return {
            widthUs: info.width / US,
            freq: info.period ? FREQ / info.period : 0,
            active: info.lastEdge > 0 && since < FREQ * 0.06
        };
    }

    start () {
        if (this.running) return;
        this.running = true;
        this.lastTime = performance.now();
        this.timer = requestAnimationFrame(this.frame);
    }

    stop () {
        this.running = false;
        cancelAnimationFrame(this.timer);
    }

    frame (time) {
        if (!this.running) return;
        const ms = Math.min(MAX_FRAME_MS, time - this.lastTime);
        this.lastTime = time;
        if (this.serialQueue.length) {
            if (this.usart.writeByte(this.serialQueue[0])) this.serialQueue.shift();
        }
        const target = this.cpu.cycles + Math.floor(ms * FREQ / 1000);
        const cpu = this.cpu;
        try {
            while (cpu.cycles < target) {
                avrInstruction(cpu);
                cpu.tick();
            }
        } catch (e) {
            this.running = false;
            if (this.onError) this.onError(e);
            return;
        }
        this.simulatedMs = cpu.cycles / (FREQ / 1000);
        // Share of the frame each pin was HIGH (LED brightness), read by the parts.
        for (let pin = 0; pin < 20; pin++) this.duty[pin] = this.takeDuty(pin);
        if (this.onFrame) this.onFrame();
        this.timer = requestAnimationFrame(this.frame);
    }

    /* ---------------------------------------------------------------- emulated parts */

    /**
     * HC-SR04: after a trigger pulse, answer with an echo pulse of 58 µs per cm.
     * @param {number} trig trigger pin
     * @param {number} echo echo pin
     * @param {function} getCm distance in cm
     */
    attachUltrasonic (trig, echo, getCm) {
        let echoLevel = false;
        this.setInput(echo, () => echoLevel);
        this.onEdge(trig, level => {
            if (level) return;
            const cm = Math.max(2, Math.min(400, getCm()));
            this.cpu.addClockEvent(() => {
                echoLevel = true;
                this.writePin(echo, true);
                this.cpu.addClockEvent(() => {
                    echoLevel = false;
                    this.writePin(echo, false);
                }, Math.round(cm * 58.6 * US));
            }, 450 * US);
        });
    }

    /**
     * DHT11 / DHT22: answer the start signal (pin held LOW, then released) with 40 data bits.
     * @param {number} pin data pin
     * @param {number} model 11 or 22
     * @param {function} getReading () => {temp, hum}
     */
    attachDht (pin, model, getReading) {
        let level = true;
        let lowSince = 0;
        this.setInput(pin, () => level);
        this.onState(pin, (state, old, now) => {
            if (state === PinState.Low) {
                lowSince = now;
                return;
            }
            const released = state === PinState.Input || state === PinState.InputPullUp;
            if (!released || old !== PinState.Low || now - lowSince < 500 * US) return;
            const {temp, hum} = getReading();
            const bytes = [];
            if (model === 11) {
                const t = Math.max(0, Math.min(50, temp));
                const h = Math.max(20, Math.min(90, hum));
                bytes.push(Math.floor(h), Math.round((h % 1) * 10), Math.floor(t), Math.round((t % 1) * 10));
            } else {
                const h = Math.round(Math.max(0, Math.min(100, hum)) * 10);
                const t = Math.round(Math.abs(Math.max(-40, Math.min(80, temp))) * 10);
                bytes.push(h >> 8, h & 0xFF, ((t >> 8) & 0x7F) | (temp < 0 ? 0x80 : 0), t & 0xFF);
            }
            bytes.push((bytes[0] + bytes[1] + bytes[2] + bytes[3]) & 0xFF);
            // Timeline of [level, duration µs]
            const steps = [[false, 80], [true, 80]];
            for (const byte of bytes) {
                for (let b = 7; b >= 0; b--) {
                    steps.push([false, 50], [true, (byte >> b) & 1 ? 70 : 26]);
                }
            }
            steps.push([false, 50]);
            let at = 20;
            const drive = value => () => {
                level = value;
                this.writePin(pin, value);
            };
            for (const [value, us] of steps) {
                this.cpu.addClockEvent(drive(value), Math.round(at * US));
                at += us;
            }
            this.cpu.addClockEvent(drive(true), Math.round(at * US));
        });
    }

    /**
     * MAX7219 LED matrix: decode the serial data (DIN sampled on CLK rising edge, latched when
     * CS goes HIGH). Module 0 is wired to the board, module 1 is chained after it.
     * @param {number} din data pin
     * @param {number} cs chip-select pin
     * @param {number} clk clock pin
     * @param {function} onUpdate (rows: [module][row] byte, on: bool[]) => void
     */
    attachMatrix (din, cs, clk, onUpdate) {
        const rows = [new Array(8).fill(0), new Array(8).fill(0)];
        const enabled = [false, false];
        let bits = [];
        this.onEdge(clk, level => {
            if (level) bits.push(this.pins[din].level ? 1 : 0);
        });
        this.onEdge(cs, level => {
            if (!level) {
                bits = [];
                return;
            }
            for (let module = 0; module < 2; module++) {
                const end = bits.length - (module * 16);
                if (end < 16) break;
                let word = 0;
                for (let i = end - 16; i < end; i++) word = (word << 1) | bits[i];
                const reg = (word >> 8) & 0x0F;
                const data = word & 0xFF;
                if (reg >= 1 && reg <= 8) rows[module][reg - 1] = data;
                if (reg === 0x0C) enabled[module] = !!(data & 1);
            }
            bits = [];
            onUpdate(rows, enabled);
        });
    }
}

export default AvrBoard;
