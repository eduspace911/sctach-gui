/**
 * Puzzle Code Simulator: a Tinkercad-style circuit canvas.
 *
 * The program runs on a virtual board (avr8js). The board and every part can be dragged, wires
 * are drawn from pin to pin (click a pin, click empty space to bend, click another pin to finish),
 * and the simulation follows the wiring: a part only works when it is wired correctly.
 * Works for every Arduino-framework board of the editor (see lib/simulator/boards.js).
 */
import PropTypes from 'prop-types';
import React from 'react';
import ReactDOM from 'react-dom';
import bindAll from 'lodash.bindall';
import classNames from 'classnames';
import {PinState} from 'avr8js';
import ScratchBlocks from 'openblock-blocks';

import log from '../../lib/log.js';

import AvrBoard from '../../lib/simulator/avr-board';
import detectParts, {usesSerial} from '../../lib/simulator/detect-parts';
import prepareSimCode from '../../lib/simulator/sim-code';
import {getBoardProfile, genericBoardLayout, VISUAL_SIZES} from '../../lib/simulator/boards';
import {COMPONENTS, defaultValues} from '../../lib/simulator/components';
import {connections, partProblems, autoLayout, autoRoute, HEADER_H} from '../../lib/simulator/circuit';
import {Wokwi, CustomDrawing, GenericBoard, R4Matrix} from './part-visual.jsx';
import styles from './simulator.css';

const LINK_COMPILE_URL = 'http://127.0.0.1:20111/venago/simulate/compile';
const ELEMENTS_URL = 'static/simulator/wokwi-elements.bundle.min.js';
const MAX_SERIAL = 20000;
const STORE_PREFIX = 'venago.simulator.layout.';
const WIRE_PALETTE = ['#222222', '#d32f2f', '#2e7d32', '#1565c0', '#ef6c00', '#f9a825', '#6a1b9a', '#00838f'];
const INTERACTIVE = ['button', 'potentiometer'];
const GROUPS = ['Outputs', 'Inputs', 'Sensors', 'Wireless'];

// Approximate drawing sizes, used to place parts before they are measured.
const PART_SIZES = {
    led: {w: 40, h: 50}, rgbLed: {w: 42, h: 50}, buzzer: {w: 64, h: 75}, servo: {w: 170, h: 70},
    button: {w: 68, h: 46}, potentiometer: {w: 76, h: 76}, pir: {w: 91, h: 90}, flame: {w: 200, h: 70},
    sound: {w: 133, h: 50}, tilt: {w: 88, h: 50}, ldr: {w: 174, h: 72}, gas: {w: 137, h: 100},
    ultrasonic: {w: 170, h: 95}, dht22: {w: 57, h: 115}, dht11: {w: 57, h: 115}
};
Object.keys(COMPONENTS).forEach(type => {
    const d = COMPONENTS[type].draw;
    if (d) PART_SIZES[type] = {w: d.width, h: d.height + 14};
});

// The circuit is kept only while the editor is open (part positions, moved wires). When the
// project is closed it is gone, so the next time the simulator starts from the blocks again.
const LAYOUT_CACHE = {};

// Circuits saved by older versions (kept after closing the project): remove them, every board.
try {
    Object.keys(window.localStorage)
        .filter(key => key.startsWith(STORE_PREFIX))
        .forEach(key => window.localStorage.removeItem(key));
} catch (e) { /* storage not available */ }

const loadLayout = deviceId => (LAYOUT_CACHE[deviceId] ?
    JSON.parse(JSON.stringify(LAYOUT_CACHE[deviceId])) : null);

const saveLayout = (deviceId, layout) => {
    LAYOUT_CACHE[deviceId] = JSON.parse(JSON.stringify(layout));
};

let elementsPromise = null;
const loadElements = () => {
    if (window.customElements && window.customElements.get('wokwi-arduino-uno')) return Promise.resolve();
    if (!elementsPromise) {
        elementsPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = ELEMENTS_URL;
            script.onload = () => resolve();
            script.onerror = () => {
                elementsPromise = null;
                reject(new Error('Could not load the virtual parts.'));
            };
            document.head.appendChild(script);
        });
    }
    return elementsPromise;
};

const BOARD_LEDS = {
    'wokwi-arduino-uno': 'led13',
    'wokwi-arduino-nano': 'led13',
    'wokwi-arduino-mega': 'led13',
    'wokwi-esp32-devkit-v1': 'led1'
};

class Simulator extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleFrame', 'handleRestart', 'handlePause', 'handleSerialSend', 'handleSerialKey',
            'handleSerialInput', 'handleClearSerial', 'handleToggleSound', 'handleKeyDown', 'setSerialRef',
            'setCanvasRef', 'handleCanvasMouseDown', 'handleMouseMove', 'handleMouseUp', 'handleCanvasClick',
            'handleWheel', 'handleZoomIn', 'handleZoomOut', 'handleFit', 'handleAutoWire', 'handleDeleteSelection',
            'handleDrop', 'handleDragOver', 'handleToggleSerial', 'handleDownload', 'setWiresRef',
            'handleToggleCodeFull', 'handleCanvasContextMenu', 'setBlocksRef'
        ]);
        this.profile = getBoardProfile(props.deviceId, props.deviceName, props.deviceType);
        // The biggest analog reading of this board: 4095 on ESP32 boards, 1023 on Arduino boards.
        // Sensor boxes show exactly the number the program reads.
        this.adcMax = this.profile.adcScale > 1 ? 4095 : 1023;
        this.adcExact = {};
        this.tempExact = {};
        this.prepared = prepareSimCode(props.code, this.profile);
        // The blocks arranged in the editor right now, shown in the panel on the right.
        try {
            this.editorWorkspace = ScratchBlocks.getMainWorkspace();
            this.blocksXml = this.editorWorkspace ? ScratchBlocks.Xml.workspaceToDom(this.editorWorkspace) : null;
        } catch (e) {
            this.blocksXml = null;
        }
        this.detected = detectParts(props.code, this.profile);
        this.generic = this.profile.visual === 'generic' ? genericBoardLayout(this.profile) : null;
        this.values = {};
        this.matrixState = {};
        this.uarts = {};
        this.uartBuffers = {};
        this.serialBuffer = '';
        this.state = {
            status: 'idle', // idle | compiling | uploading | running | paused | error
            error: '',
            info: null,
            layout: null,
            geometry: this.generic ?
                {board: {w: this.generic.width, h: this.generic.height, pins: this.generic.pinInfo}} : {},
            view: {x: 20, y: 10, zoom: 0.85},
            values: {},
            out: {},
            serial: '',
            serialInput: '',
            serialOpen: usesSerial(props.code),
            simMs: 0,
            sound: true,
            selection: null,
            drawing: null,
            hoverPin: null,
            problems: {},
            uartLogs: {},
            uartInputs: {},
            drafts: {},
            codeFull: false,
            elementsReady: false
        };
    }

    componentDidMount () {
        document.addEventListener('keydown', this.handleKeyDown);
        // Right-click anywhere in the simulator lets go of a wire being drawn.
        document.addEventListener('contextmenu', this.handleCanvasContextMenu, true);
        window.addEventListener('mousemove', this.handleMouseMove);
        window.addEventListener('mouseup', this.handleMouseUp);
        loadElements()
            .then(() => this.setState({elementsReady: true}))
            .catch(() => this.setState({elementsReady: false}));
        if (this.generic) this.initLayout();
        // Nothing runs until the Upload button is clicked (like a real board).
    }

    componentDidUpdate (prevProps, prevState) {
        if (this.serialEl && prevState.serial !== this.state.serial) {
            this.serialEl.scrollTop = this.serialEl.scrollHeight;
        }
    }

    componentWillUnmount () {
        document.removeEventListener('keydown', this.handleKeyDown);
        document.removeEventListener('contextmenu', this.handleCanvasContextMenu, true);
        window.removeEventListener('mousemove', this.handleMouseMove);
        window.removeEventListener('mouseup', this.handleMouseUp);
        if (this.canvasEl) this.canvasEl.removeEventListener('wheel', this.handleWheel);
        this.unmounted = true;
        if (this.blocksWorkspace) {
            this.blocksWorkspace.dispose();
            this.blocksWorkspace = null;
        }
        // Clicking the blocks panel made it Blockly's main workspace: give the editor its own back.
        if (this.editorWorkspace) ScratchBlocks.mainWorkspace = this.editorWorkspace;
        this.stopBoard();
        if (this.audio) this.audio.close();
    }

    /* ------------------------------------------------------------------ layout */

    initLayout () {
        if (this.state.layout) return;
        const board = this.state.geometry.board;
        if (!board || !board.pins || !board.pins.length) return;
        const existing = this.syncWithProgram(loadLayout(this.profile.id));
        const layout = autoLayout(this.detected, this.profile, board.pins, {w: board.w, h: board.h},
            PART_SIZES, existing);
        layout.parts.forEach(p => this.ensureValues(p));
        this.setLayout(layout);
        setTimeout(() => {
            if (!this.unmounted) this.handleFit();
        }, 900);
    }

    /**
     * Keep a saved circuit only where it still matches the program, so the wiring is always right:
     * parts placed for an older program (other pins, removed blocks) are taken away, and parts whose
     * wiring is no longer complete are wired again. Only the parts the blocks use are shown: a part
     * whose block was removed, or one added from the palette, is taken away when the simulator opens.
     * @param {?object} saved saved layout
     * @returns {?object} layout to add the program's parts to
     */
    syncWithProgram (saved) {
        if (!saved) return null;
        const wanted = new Set(this.detected.map(d => d.sig));
        const conn = connections(saved, this.profile, this.prepared.pinMap);
        // Power must come from the board's own supply pin (5V on Uno / Mega / Nano, 3.3V on ESP32 ...).
        const supply = /3/.test(this.profile.vccLabel) ? /^(3V3|3\.3V)/ : /^5V/;
        const wrongSupply = p => {
            const vcc = (COMPONENTS[p.type].terminals.vcc || []);
            return saved.wires.some(w => [[w.a, w.b], [w.b, w.a]].some(([board, end]) =>
                board.node === 'board' && end.node === p.id && vcc.includes(end.pin) &&
                /^(5V|3V3|3\.3V)/.test(board.pin) && !supply.test(board.pin)));
        };
        const keep = saved.parts.filter(p => {
            if (!p.sig || !wanted.has(p.sig) || wrongSupply(p)) return false;
            return partProblems(p, conn[p.id] || {}, this.profile).length === 0;
        });
        const ids = new Set(keep.map(p => p.id));
        return Object.assign({}, saved, {
            parts: keep,
            wires: saved.wires.filter(w => (w.a.node === 'board' || ids.has(w.a.node)) &&
                (w.b.node === 'board' || ids.has(w.b.node)))
        });
    }

    ensureValues (part) {
        if (!this.values[part.id]) {
            const start = defaultValues(part.type);
            if (typeof start.raw === 'number') start.raw = Math.round(start.raw * this.adcMax / 1023);
            this.values = Object.assign({}, this.values, {[part.id]: start});
            this.setState({values: this.values});
        }
    }

    setLayout (layout, rebind = true) {
        saveLayout(this.profile.id, layout);
        this.setState({layout}, () => {
            if (rebind) this.bind();
        });
    }

    handleAutoWire () {
        const board = this.state.geometry.board;
        if (!board) return;
        const layout = autoLayout(this.detected, this.profile, board.pins, {w: board.w, h: board.h}, PART_SIZES, null);
        layout.parts.forEach(p => this.ensureValues(p));
        this.setState({selection: null, drawing: null});
        this.setLayout(layout);
    }

    measure (nodeId, el, draw) {
        if (draw) {
            this.setGeometry(nodeId, {w: draw.width, h: draw.height, pins: draw.pins});
            return;
        }
        if (!el) return;
        const read = tries => {
            if (this.unmounted) return;
            const pins = el.pinInfo;
            const w = el.offsetWidth;
            const h = el.offsetHeight;
            if (pins && pins.length && w > 0) {
                this.setGeometry(nodeId, {w, h, pins: pins.map(p => ({name: p.name, x: p.x, y: p.y}))});
            } else if (tries > 0) {
                setTimeout(() => read(tries - 1), 60);
            }
        };
        setTimeout(() => read(30), 30);
    }

    setGeometry (nodeId, g) {
        const old = this.state.geometry[nodeId];
        if (old && old.w === g.w && old.h === g.h && old.pins.length === g.pins.length) return;
        this.setState({geometry: Object.assign({}, this.state.geometry, {[nodeId]: g})}, () => {
            if (nodeId === 'board') this.initLayout();
        });
    }

    nodePos (nodeId) {
        const layout = this.state.layout;
        if (nodeId === 'board') return layout.board;
        return layout.parts.find(p => p.id === nodeId);
    }

    pinPos (end) {
        const g = this.state.geometry[end.node];
        const pos = this.nodePos(end.node);
        if (!g || !pos) return null;
        const pin = g.pins.find(p => p.name === end.pin);
        if (!pin) return null;
        return {x: pos.x + pin.x, y: pos.y + HEADER_H + pin.y};
    }

    /* ------------------------------------------------------------------ simulation */

    compile () {
        // A new upload replaces the running program; the board starts from scratch.
        this.stopBoard();
        this.setState({status: 'compiling', error: '', out: {}, serial: '', uartLogs: {}});
        fetch(LINK_COMPILE_URL, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({code: this.prepared.code})
        })
            .then(res => res.json())
            .catch(() => ({linkMissing: true}))
            .then(result => {
                if (this.unmounted) return;
                if (result.linkMissing) {
                    this.setState({status: 'error', error: 'Puzzle Code Link is not running.\n\n' +
                        'The simulator uses Puzzle Code Link to compile the program (no board is needed).\n' +
                        'Start Puzzle Code Link, then click Upload again.'});
                } else if (result.error) {
                    this.setState({status: 'error', error: result.error});
                } else {
                    // Like a real board: a short "uploading" step, then the program starts.
                    this.hex = result.hex;
                    this.setState({info: result, status: 'uploading'});
                    setTimeout(() => {
                        if (!this.unmounted) this.startBoard();
                    }, 700);
                }
            });
    }

    stopBoard () {
        if (this.board) this.board.stop();
        this.board = null;
        this.stopTone();
    }

    startBoard () {
        this.stopBoard();
        const board = new AvrBoard(this.hex);
        this.board = board;
        this.serialBuffer = '';
        board.onSerial = ch => {
            this.serialBuffer += ch;
            this.txTime = performance.now();
        };
        board.onFrame = this.handleFrame;
        board.onError = e => this.setState({status: 'error', error: `The simulation stopped: ${e.message}`});
        this.bind();
        board.start();
        this.setState({status: 'running', serial: '', out: {}, uartLogs: {}});
    }

    /**
     * Connect the parts to the running program, following the wires.
     */
    bind () {
        const layout = this.state.layout;
        if (!layout) return;
        const conn = connections(layout, this.profile, this.prepared.pinMap);
        const problems = {};
        layout.parts.forEach(part => {
            problems[part.id] = partProblems(part, conn[part.id] || {}, this.profile);
        });
        this.conn = conn;
        this.problems = problems;
        this.setState({problems});
        const board = this.board;
        if (!board) return;
        board.clearBindings();
        this.adcExact = {};
        this.tempExact = {};
        this.matrixState = {};
        this.uarts = {};
        layout.parts.forEach(part => {
            if (problems[part.id].length === 0) this.attachPart(board, part, conn[part.id]);
        });
    }

    attachPart (board, part, roles) {
        const c = COMPONENTS[part.type];
        const v = () => this.values[part.id] || {};
        const uno = role => (roles[role] && roles[role].kind === 'io' ? roles[role].uno : null);
        switch (c.behavior) {
        case 'button': {
            const ioRole = ['a', 'b'].find(r => roles[r] && roles[r].kind === 'io');
            const other = roles[ioRole === 'a' ? 'b' : 'a'];
            const pin = uno(ioRole);
            if (pin === null) break;
            board.setInput(pin, state => {
                if (v().active && other && other.kind !== 'io') return other.kind === 'vcc';
                return state === PinState.InputPullUp;
            });
            break;
        }
        case 'digital': {
            const pin = uno('out');
            if (pin !== null) board.setInput(pin, () => (v().active ? !c.activeLow : !!c.activeLow));
            break;
        }
        case 'analog':
        case 'dual':
        case 'lm35':
            this.applyAnalog(part);
            if (c.behavior === 'dual' && uno('out') !== null) {
                board.setInput(uno('out'), () => (v().active ? !c.activeLow : !!c.activeLow));
            }
            break;
        case 'ultrasonic':
            board.attachUltrasonic(uno('trig'), uno('echo'), () => v().cm);
            break;
        case 'dht':
            board.attachDht(uno('data'), c.model, () => ({temp: v().temp, hum: v().hum}));
            break;
        case 'matrix':
            board.attachMatrix(uno('din'), uno('cs'), uno('clk'), (rows, on) => {
                this.matrixState[part.id] = {rows: rows.map(r => r.slice()), on: on.slice()};
            });
            break;
        case 'uart': {
            const m = this.props.code.match(/puzzleCodeBtOpen\s*\(\s*(\d+)/);
            const baud = m ? parseInt(m[1], 10) : 9600;
            this.uartBuffers[part.id] = this.uartBuffers[part.id] || '';
            this.uarts[part.id] = board.attachUart(uno('txd'), uno('rxd'), baud, byte => {
                this.uartBuffers[part.id] += String.fromCharCode(byte);
            });
            break;
        }
        default:
        }
    }

    applyAnalog (part) {
        const board = this.board;
        const roles = this.conn && this.conn[part.id];
        if (!board || !roles || (this.problems[part.id] || []).length) return;
        const c = COMPONENTS[part.type];
        const v = this.values[part.id] || {};
        const sig = roles.sig;
        if (!sig || sig.kind !== 'io' || sig.uno === null) return;
        let volts;
        if (c.behavior === 'lm35') volts = Math.max(0, v.celsius) * 0.01;
        else volts = (v.raw / this.adcMax) * 5;
        // Every board: the program reads exactly the typed number (written into the chip each frame).
        if (sig.uno >= 14) {
            const ch = sig.uno - 14;
            if (c.behavior === 'lm35') {
                this.tempExact[ch] = Math.max(0, v.celsius);
                this.adcExact[ch] = Math.round((Math.max(0, v.celsius) / 100) *
                    (this.adcMax / (this.adcMax > 1023 ? 3.3 : 5)));
            } else {
                this.adcExact[ch] = v.raw;
            }
        }
        if (sig.uno >= 14) board.setAnalog(sig.uno - 14, volts);
        if (sig.uno < 20) board.setInput(sig.uno, () => volts > 2.5);
    }

    /**
     * Put the typed sensor numbers into the program's venagoSimAdcValue (and the LM35
     * temperature into venagoSimTempC), so the program reads exactly those numbers.
     * @param {AvrBoard} board running board
     */
    writeExactReadings (board) {
        const symbols = this.state.info && this.state.info.symbols;
        if (!symbols || typeof symbols.venagoSimAdcValue !== 'number' ||
            typeof symbols.venagoSimAdcSet !== 'number') return;
        Object.keys(this.adcExact).forEach(ch => {
            const value = Math.max(0, Math.min(this.adcMax, Math.round(this.adcExact[ch])));
            const at = symbols.venagoSimAdcValue + (ch * 2);
            board.writeRam(at, value & 0xFF);
            board.writeRam(at + 1, value >> 8);
            board.writeRam(symbols.venagoSimAdcSet + Number(ch), 1);
        });
        if (typeof symbols.venagoSimTempC !== 'number' || typeof symbols.venagoSimTempSet !== 'number') return;
        const bytes = new DataView(new ArrayBuffer(4));
        Object.keys(this.tempExact).forEach(ch => {
            bytes.setFloat32(0, this.tempExact[ch], true);
            for (let i = 0; i < 4; i++) {
                board.writeRam(symbols.venagoSimTempC + (ch * 4) + i, bytes.getUint8(i));
            }
            board.writeRam(symbols.venagoSimTempSet + Number(ch), 1);
        });
    }

    setValue (part, patch) {
        const next = Object.assign({}, this.values[part.id], patch);
        this.values = Object.assign({}, this.values, {[part.id]: next});
        this.setState({values: this.values});
        if (!this.board || !this.conn) return;
        const c = COMPONENTS[part.type];
        if (['analog', 'dual', 'lm35'].includes(c.behavior)) this.applyAnalog(part);
        const roles = this.conn[part.id] || {};
        Object.keys(roles).forEach(role => {
            if (roles[role] && roles[role].kind === 'io' && roles[role].uno !== null && roles[role].uno < 20) {
                this.board.refreshInput(roles[role].uno);
            }
        });
    }

    handleFrame () {
        const board = this.board;
        if (!board || !this.state.layout) return;
        this.writeExactReadings(board);
        const out = {};
        let tone = 0;
        const conn = this.conn || {};
        this.state.layout.parts.forEach(part => {
            const c = COMPONENTS[part.type];
            const roles = conn[part.id] || {};
            const ok = (this.problems[part.id] || []).length === 0;
            const pin = role => (ok && roles[role] && roles[role].kind === 'io' ? roles[role].uno : null);
            if (c.behavior === 'led') {
                out[part.id] = pin('sig') === null ? 0 : board.duty[pin('sig')] || 0;
            } else if (c.behavior === 'rgb') {
                out[part.id] = ['r', 'g', 'b'].map(r => (pin(r) === null ? 0 : board.duty[pin(r)] || 0));
            } else if (c.behavior === 'servo') {
                const s = pin('sig') === null ? null : board.signal(pin('sig'));
                const prev = this.state.out[part.id];
                out[part.id] = s && s.active && s.widthUs > 400 && s.widthUs < 2700 ?
                    Math.max(0, Math.min(180, ((s.widthUs - 544) / (2400 - 544)) * 180)) :
                    (typeof prev === 'number' ? prev : 90);
            } else if (c.behavior === 'buzzer') {
                const s = pin('sig') === null ? null : board.signal(pin('sig'));
                const freq = s && s.active && s.freq > 20 && s.freq < 20000 ? s.freq : 0;
                out[part.id] = freq;
                if (freq) tone = freq;
            } else if (c.behavior === 'matrix') {
                out[part.id] = this.matrixState[part.id] || null;
            }
        });
        const ledPin = this.prepared.pinMap[this.profile.builtinLed];
        const ledDuty = typeof ledPin === 'number' ? board.duty[ledPin] || 0 : 0;
        out.boardLed = this.profile.builtinLedActiveLow ? ledDuty < 0.8 : ledDuty > 0.2;
        out.tx = performance.now() - (this.txTime || 0) < 80;
        const symbols = this.state.info && this.state.info.symbols;
        if (this.profile.ledMatrix && symbols && typeof symbols.venagoSimLedMatrix === 'number') {
            const frame = [];
            for (let i = 0; i < 96; i++) frame.push(board.readRam(symbols.venagoSimLedMatrix + i));
            out.r4Matrix = frame;
        }
        this.playTone(tone);
        const update = {out, simMs: board.simulatedMs};
        if (this.serialBuffer) {
            let serial = this.state.serial + this.serialBuffer;
            if (serial.length > MAX_SERIAL) serial = serial.slice(serial.length - MAX_SERIAL);
            this.serialBuffer = '';
            update.serial = serial;
        }
        const uartIds = Object.keys(this.uartBuffers).filter(id => this.uartBuffers[id]);
        if (uartIds.length) {
            const logs = Object.assign({}, this.state.uartLogs);
            uartIds.forEach(id => {
                logs[id] = ((logs[id] || '') + this.uartBuffers[id]).slice(-2000);
                this.uartBuffers[id] = '';
            });
            update.uartLogs = logs;
        }
        this.setState(update);
    }

    playTone (freq) {
        if (!this.state.sound || !freq) {
            this.stopTone();
            return;
        }
        try {
            if (!this.audio) this.audio = new (window.AudioContext || window.webkitAudioContext)();
            if (this.audio.state === 'suspended') this.audio.resume();
            if (!this.osc) {
                this.gain = this.audio.createGain();
                this.gain.gain.value = 0.05;
                this.gain.connect(this.audio.destination);
                this.osc = this.audio.createOscillator();
                this.osc.type = 'square';
                this.osc.connect(this.gain);
                this.osc.start();
            }
            this.osc.frequency.setValueAtTime(freq, this.audio.currentTime);
        } catch (e) {
            // No audio available: the buzzer is still shown as on.
        }
    }

    stopTone () {
        if (this.osc) {
            try {
                this.osc.stop();
            } catch (e) { /* already stopped */ }
            this.osc.disconnect();
            this.osc = null;
        }
    }

    // The Upload button: compile, upload to the virtual board and run (again from the start).
    handleRestart () {
        if (this.state.status === 'compiling' || this.state.status === 'uploading') return;
        this.compile();
    }

    handlePause () {
        if (!this.board) return;
        if (this.state.status === 'running') {
            this.board.stop();
            this.stopTone();
            this.setState({status: 'paused'});
        } else if (this.state.status === 'paused') {
            this.board.start();
            this.setState({status: 'running'});
        }
    }

    handleToggleSound () {
        if (this.state.sound) this.stopTone();
        this.setState({sound: !this.state.sound});
    }

    /* ------------------------------------------------------------------ serial monitor */

    handleSerialInput (e) {
        this.setState({serialInput: e.target.value});
    }

    handleSerialSend () {
        if (!this.board) return;
        this.board.serialWrite(`${this.state.serialInput}\n`);
        this.setState({serialInput: ''});
    }

    handleSerialKey (e) {
        if (e.key === 'Enter') this.handleSerialSend();
    }

    handleClearSerial () {
        this.setState({serial: ''});
    }

    handleToggleSerial () {
        this.setState({serialOpen: !this.state.serialOpen});
    }

    setSerialRef (el) {
        this.serialEl = el;
    }

    sendUart (part) {
        const text = this.state.uartInputs[part.id] || '';
        if (this.uarts[part.id]) this.uarts[part.id].send(`${text}\n`);
        this.setState({uartInputs: Object.assign({}, this.state.uartInputs, {[part.id]: ''})});
    }

    /* ------------------------------------------------------------------ canvas editing */

    setCanvasRef (el) {
        if (this.canvasEl) this.canvasEl.removeEventListener('wheel', this.handleWheel);
        this.canvasEl = el;
        if (el) el.addEventListener('wheel', this.handleWheel, {passive: false});
    }

    toWorld (clientX, clientY) {
        const rect = this.canvasEl.getBoundingClientRect();
        const {x, y, zoom} = this.state.view;
        return {x: (clientX - rect.left - x) / zoom, y: (clientY - rect.top - y) / zoom};
    }

    handleWheel (e) {
        e.preventDefault();
        const rect = this.canvasEl.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        this.zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, mx, my);
    }

    zoomAt (factor, mx, my) {
        const {x, y, zoom} = this.state.view;
        const next = Math.max(0.3, Math.min(2.5, zoom * factor));
        this.setState({view: {zoom: next, x: mx - ((mx - x) * (next / zoom)), y: my - ((my - y) * (next / zoom))}});
    }

    handleZoomIn () {
        const rect = this.canvasEl.getBoundingClientRect();
        this.zoomAt(1.2, rect.width / 2, rect.height / 2);
    }

    handleZoomOut () {
        const rect = this.canvasEl.getBoundingClientRect();
        this.zoomAt(1 / 1.2, rect.width / 2, rect.height / 2);
    }

    handleFit () {
        const layout = this.state.layout;
        if (!layout || !this.canvasEl) return;
        const boxes = [{x: layout.board.x, y: layout.board.y, w: (this.state.geometry.board || {w: 300}).w,
            h: (this.state.geometry.board || {h: 200}).h + HEADER_H}];
        layout.parts.forEach(p => {
            const g = this.state.geometry[p.id] || {w: 120, h: 100};
            boxes.push({x: p.x, y: p.y, w: Math.max(g.w, 130), h: g.h + HEADER_H + 70});
        });
        const minX = Math.min(...boxes.map(b => b.x)) - 90;
        const minY = Math.min(...boxes.map(b => b.y)) - 90;
        const maxX = Math.max(...boxes.map(b => b.x + b.w)) + 40;
        const maxY = Math.max(...boxes.map(b => b.y + b.h)) + 40;
        const rect = this.canvasEl.getBoundingClientRect();
        const zoom = Math.max(0.3, Math.min(1.4, Math.min(rect.width / (maxX - minX), rect.height / (maxY - minY))));
        this.setState({view: {zoom, x: -minX * zoom, y: -minY * zoom}});
    }

    handleCanvasMouseDown (e) {
        if (e.button !== 0) return;
        this.drag = {kind: 'pan', startX: e.clientX, startY: e.clientY,
            origX: this.state.view.x, origY: this.state.view.y, moved: false};
    }

    startNodeDrag (e, nodeId) {
        if (e.button !== 0) return;
        e.stopPropagation();
        const pos = this.nodePos(nodeId);
        this.drag = {kind: 'node', id: nodeId, startX: e.clientX, startY: e.clientY,
            origX: pos.x, origY: pos.y, moved: false};
        if (nodeId !== 'board') this.setState({selection: {kind: 'part', id: nodeId}});
    }

    handleMouseMove (e) {
        if (this.state.drawing && this.canvasEl) {
            this.setState({drawing: Object.assign({}, this.state.drawing, {mouse: this.toWorld(e.clientX, e.clientY)})});
        }
        const d = this.drag;
        if (!d) return;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        if (!d.moved) return;
        if (d.kind === 'pan') {
            this.setState({view: Object.assign({}, this.state.view, {x: d.origX + dx, y: d.origY + dy})});
        } else {
            const zoom = this.state.view.zoom;
            const x = Math.round(d.origX + (dx / zoom));
            const y = Math.round(d.origY + (dy / zoom));
            const layout = Object.assign({}, this.state.layout);
            if (d.id === 'board') {
                layout.board = {x, y};
            } else {
                layout.parts = layout.parts.map(p => (p.id === d.id ? Object.assign({}, p, {x, y}) : p));
            }
            this.setState({layout});
        }
    }

    handleMouseUp () {
        const d = this.drag;
        this.drag = null;
        if (d && d.moved) {
            this.justDragged = true;
            setTimeout(() => {
                this.justDragged = false;
            }, 0);
            if (d.kind === 'node') saveLayout(this.profile.id, this.state.layout);
        }
    }

    handleCanvasClick (e) {
        if (this.justDragged) return;
        if (this.state.drawing) {
            const p = this.toWorld(e.clientX, e.clientY);
            this.setState({drawing: Object.assign({}, this.state.drawing,
                {points: this.state.drawing.points.concat([[Math.round(p.x), Math.round(p.y)]])})});
            return;
        }
        this.setState({selection: null});
    }

    // Right-click (anywhere) while drawing a wire lets go of it: nothing is connected (like Tinkercad).
    handleCanvasContextMenu (e) {
        if (!this.state.drawing) return;
        e.preventDefault();
        e.stopPropagation();
        this.setState({drawing: null, hoverPin: null});
    }

    handlePinClick (e, end) {
        e.stopPropagation();
        const drawing = this.state.drawing;
        if (!drawing) {
            this.setState({drawing: {from: end, points: [], mouse: this.pinPos(end)}, selection: null});
            return;
        }
        if (drawing.from.node === end.node && drawing.from.pin === end.pin) {
            this.setState({drawing: null});
            return;
        }
        const layout = this.state.layout;
        const id = `w${layout.wires.reduce((n, w) => Math.max(n, parseInt(String(w.id).replace(/\D/g, ''), 10) || 0), 0) + 1}`;
        const kindOf = x => (x.node === 'board' ? (/^GND/i.test(x.pin) ? 'gnd' :
            (/^(5V|3\.3V|3V3|VIN)/i.test(x.pin) ? 'vcc' : 'io')) : 'io');
        const kinds = [kindOf(drawing.from), kindOf(end)];
        let color = WIRE_PALETTE[2 + (layout.wires.length % (WIRE_PALETTE.length - 2))];
        if (kinds.includes('gnd')) color = WIRE_PALETTE[0];
        else if (kinds.includes('vcc')) color = WIRE_PALETTE[1];
        const wire = {id, a: drawing.from, b: end, points: drawing.points.length ? drawing.points : null, color};
        this.setState({drawing: null, selection: {kind: 'wire', id}});
        this.setLayout(Object.assign({}, layout, {wires: layout.wires.concat(wire)}));
    }

    handleDeleteSelection () {
        const sel = this.state.selection;
        const layout = this.state.layout;
        if (!sel || !layout) return;
        if (sel.kind === 'wire') {
            this.setLayout(Object.assign({}, layout, {wires: layout.wires.filter(w => w.id !== sel.id)}));
        } else {
            this.setLayout(Object.assign({}, layout, {
                parts: layout.parts.filter(p => p.id !== sel.id),
                wires: layout.wires.filter(w => w.a.node !== sel.id && w.b.node !== sel.id)
            }));
        }
        this.setState({selection: null});
    }

    setWireColor (color) {
        const sel = this.state.selection;
        if (!sel || sel.kind !== 'wire') return;
        const layout = this.state.layout;
        this.setLayout(Object.assign({}, layout, {
            wires: layout.wires.map(w => (w.id === sel.id ? Object.assign({}, w, {color}) : w))
        }), false);
    }

    handleKeyDown (e) {
        const typing = e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
        if (e.key === 'Escape') {
            if (this.state.codeFull) this.setState({codeFull: false});
            else if (this.state.drawing) this.setState({drawing: null});
            else if (this.state.selection) this.setState({selection: null});
            else this.props.onClose();
            return;
        }
        if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && this.state.selection) {
            e.preventDefault();
            this.handleDeleteSelection();
        }
    }

    /**
     * The blocks arranged in the editor, shown on the right (read only: they can be looked at,
     * scrolled and zoomed, not changed). "Full screen" shows only the blocks.
     * @returns {ReactElement} blocks panel
     */
    renderCode () {
        const full = !!this.state.codeFull;
        return (
            <div className={classNames(styles.codePanel, styles.blocksPanel, full ? styles.codePanelFull : null)}>
                <div className={styles.codeHeader}>
                    <span className={styles.codeTitle}>{'Blocks'}</span>
                    <button
                        className={styles.codeButton}
                        title={full ? 'Back to the simulator (Esc)' : 'Show only the blocks'}
                        type="button"
                        onClick={this.handleToggleCodeFull}
                    >{full ? '✕ Exit full screen' : '⛶ Full screen'}</button>
                </div>
                <div
                    className={styles.blocksArea}
                    ref={this.setBlocksRef}
                />
            </div>
        );
    }

    /**
     * Show a read-only copy of the editor's blocks in the panel.
     * @param {HTMLElement} el panel element
     */
    setBlocksRef (el) {
        if (!el || this.blocksWorkspace || !this.blocksXml) return;
        // inject() makes the new workspace Blockly's "main" one: give the editor its own back.
        const editorWorkspace = this.editorWorkspace || ScratchBlocks.mainWorkspace;
        const defaultToolbox = ScratchBlocks.Blocks.defaultToolbox;
        ScratchBlocks.Blocks.defaultToolbox = null;
        try {
            this.blocksWorkspace = ScratchBlocks.inject(el, {
                readOnly: true,
                media: 'static/blocks-media/',
                scrollbars: true,
                comments: true,
                zoom: {controls: true, wheel: true, startScale: 0.6},
                grid: {spacing: 36, length: 3.5, colour: '#E3EEF0'},
                colours: {workspace: '#FFFFFF'}
            });
            ScratchBlocks.Events.disable();
            try {
                ScratchBlocks.Xml.domToWorkspace(this.blocksXml.cloneNode(true), this.blocksWorkspace);
            } finally {
                ScratchBlocks.Events.enable();
            }
            setTimeout(() => this.fitBlocks(), 60);
        } catch (e) {
            log.warn(`Simulator: could not show the blocks: ${e.message}`);
        } finally {
            ScratchBlocks.Blocks.defaultToolbox = defaultToolbox;
            ScratchBlocks.mainWorkspace = editorWorkspace;
        }
    }

    /**
     * Show the whole program from its top-left corner: zoom so it fits the panel (not smaller than
     * 35 %, so the blocks stay readable, and not bigger than 80 %).
     */
    fitBlocks () {
        const ws = this.blocksWorkspace;
        if (!ws || this.unmounted) return;
        ScratchBlocks.svgResize(ws);
        const box = ws.getBlocksBoundingBox();
        if (!box || !box.width) return;
        const view = ws.getMetrics();
        const scale = Math.max(0.35, Math.min(0.8,
            (view.viewWidth - 40) / box.width, (view.viewHeight - 40) / box.height));
        ws.setScale(scale);
        const metrics = ws.getMetrics();
        if (ws.scrollbar) {
            ws.scrollbar.set(Math.max(0, (box.x * scale) - metrics.contentLeft - 16),
                Math.max(0, (box.y * scale) - metrics.contentTop - 16));
        }
    }

    handleToggleCodeFull () {
        this.setState({codeFull: !this.state.codeFull}, () => this.fitBlocks());
    }

    addPart (type, at) {
        const layout = this.state.layout;
        if (!layout) return;
        let pos = at;
        if (!pos) {
            const rect = this.canvasEl.getBoundingClientRect();
            const center = this.toWorld(rect.left + (rect.width / 2), rect.top + (rect.height / 2));
            const n = layout.parts.length % 5;
            pos = {x: center.x - 40 + (n * 18), y: center.y - 60 + (n * 18)};
        }
        const id = `p${layout.parts.reduce((n, p) => Math.max(n, parseInt(String(p.id).replace(/\D/g, ''), 10) || 0), 0) + 1}`;
        const c = COMPONENTS[type];
        const part = {id, type, x: Math.round(pos.x), y: Math.round(pos.y)};
        if (c.colors) part.color = c.colors[layout.parts.filter(p => p.type === type).length % c.colors.length];
        this.ensureValues(part);
        this.setState({selection: {kind: 'part', id}});
        this.setLayout(Object.assign({}, layout, {parts: layout.parts.concat(part)}));
    }

    handleDragOver (e) {
        if (e.dataTransfer.types.includes('application/x-venago-part')) e.preventDefault();
    }

    handleDrop (e) {
        const type = e.dataTransfer.getData('application/x-venago-part');
        if (!type || !COMPONENTS[type]) return;
        e.preventDefault();
        const p = this.toWorld(e.clientX, e.clientY);
        this.addPart(type, {x: p.x - 30, y: p.y - 20});
    }

    /* ------------------------------------------------------------------ download */

    setWiresRef (el) {
        this.wiresEl = el;
    }

    /**
     * Build one SVG picture of the circuit: every drawing (Wokwi parts are copied out of their
     * shadow DOM with their styles), the titles, the readings and the wires.
     * @returns {?{svg: string, width: number, height: number}} picture
     */
    circuitSvg () {
        const layout = this.state.layout;
        if (!layout || !this.canvasEl) return null;
        const serializer = new XMLSerializer();
        const esc = t => String(t).replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        const styles = {};
        const items = [];
        const nodes = [{id: 'board', x: layout.board.x, y: layout.board.y, title: this.profile.name, board: true}]
            .concat(layout.parts.map(p => ({id: p.id, x: p.x, y: p.y, title: COMPONENTS[p.type].title})));
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        const grow = (x, y, w, h) => {
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x + w);
            maxY = Math.max(maxY, y + h);
        };
        nodes.forEach(node => {
            const el = this.canvasEl.querySelector(`[data-node="${node.id}"]`);
            if (!el) return;
            const zoom = this.state.view.zoom;
            const nodeW = el.getBoundingClientRect().width / zoom;
            const drawingEl = el.querySelector('[data-role="drawing"]');
            const g = this.state.geometry[node.id] || {w: nodeW, h: 80};
            let inner = '';
            const custom = drawingEl && drawingEl.firstElementChild;
            if (custom && custom.shadowRoot) {
                const svg = custom.shadowRoot.querySelector('svg');
                if (svg) inner = serializer.serializeToString(svg);
                const tag = custom.tagName.toLowerCase();
                // The part's own styles, limited to its drawing (e.g. the Uno sets `text {font-size: 2px}`).
                if (!(tag in styles)) {
                    const scope = `.vz-${tag}`;
                    try {
                        styles[tag] = (custom.shadowRoot.adoptedStyleSheets || [])
                            .map(sheet => [...sheet.cssRules].map(r => {
                                if (!r.selectorText) return '';
                                if (/:host/.test(r.selectorText)) return '';
                                const sel = r.selectorText.split(',').map(x => `${scope} ${x.trim()}`)
                                    .join(', ');
                                return `${sel} {${r.style.cssText}}`;
                            })
                                .join('\n'))
                            .join('\n');
                    } catch (e) {
                        styles[tag] = '';
                    }
                }
                inner = `<g class="vz-${tag}">${inner}</g>`;
            } else if (custom && custom.tagName.toLowerCase() === 'svg') {
                inner = serializer.serializeToString(custom);
            }
            const controls = el.querySelector('[data-role="controls"]');
            const lines = controls ? controls.innerText.split('\n').map(t => t.trim())
                .filter(Boolean)
                .slice(0, 3) : [];
            const headerFill = node.board ? '#4cbfb4' : '#e8edf5';
            const textFill = node.board ? '#ffffff' : '#333333';
            const problems = node.board ? [] : (this.state.problems[node.id] || []);
            const mark = node.board ? '' : (problems.length ? '! ' : '✓ ');
            let extra = '';
            if (node.board && this.profile.ledMatrix) {
                const frame = this.state.out.r4Matrix || [];
                for (let i = 0; i < 96; i++) {
                    extra += `<rect x="${(g.w / 2) - 72 + ((i % 12) * 12)}" y="${g.h + 8 + (Math.floor(i / 12) * 12)}" ` +
                        `width="9" height="9" rx="2" fill="${frame[i] ? '#ff3b30' : '#3a1414'}"/>`;
                }
            }
            const textY = g.h + (extra ? 110 : 14);
            const readings = lines.map((t, i) =>
                `<text x="4" y="${textY + (i * 14)}" font-family="Arial" font-size="11" fill="#333">${esc(t)}</text>`)
                .join('');
            const h = HEADER_H + textY + (lines.length * 14);
            items.push(
                `<g transform="translate(${node.x} ${node.y})">` +
                `<rect width="${nodeW}" height="${h}" rx="6" fill="#ffffff" fill-opacity="0.85" stroke="#d0d7e2"/>` +
                `<rect width="${nodeW}" height="${HEADER_H}" rx="6" fill="${headerFill}"/>` +
                `<text x="${node.board ? nodeW / 2 : 6}" y="16" font-family="Arial" font-size="11" font-weight="bold" ` +
                `fill="${textFill}"${node.board ? ' text-anchor="middle"' : ''}>${esc(mark + node.title)}</text>` +
                `<g transform="translate(0 ${HEADER_H})">${inner}${extra}${readings}</g></g>`
            );
            grow(node.x, node.y, nodeW, h);
        });
        let wires = '';
        if (this.wiresEl) {
            [...this.wiresEl.querySelectorAll('path')].forEach(p => {
                const stroke = p.getAttribute('stroke');
                if (!stroke) return;
                wires += `<path d="${p.getAttribute('d')}" fill="none" stroke="${stroke}" stroke-width="3" ` +
                    'stroke-linejoin="round" stroke-linecap="round"/>';
                (p.getAttribute('d').match(/-?\d+(\.\d+)?/g) || []).map(Number)
                    .forEach((v, i, arr) => {
                        if (i % 2 === 0) grow(v, arr[i + 1], 0, 0);
                    });
            });
            // Pin dots where wires end
            layout.wires.forEach(w => [w.a, w.b].forEach(end => {
                const pos = this.pinPos(end);
                if (pos) wires += `<circle cx="${pos.x}" cy="${pos.y}" r="3.5" fill="#fff" stroke="#1e88e5"/>`;
            }));
        }
        if (!isFinite(minX)) return null;
        const pad = 40;
        const titleH = 40;
        const x0 = minX - pad;
        const y0 = minY - pad - titleH;
        const width = Math.ceil(maxX - minX + (pad * 2));
        const height = Math.ceil(maxY - minY + (pad * 2) + titleH);
        const date = new Date().toLocaleString();
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ` +
            `width="${width}" height="${height}" viewBox="${x0} ${y0} ${width} ${height}">` +
            `<style>${Object.values(styles).join('\n')}</style>` +
            `<rect x="${x0}" y="${y0}" width="${width}" height="${height}" fill="#ffffff"/>` +
            `<text x="${x0 + pad}" y="${y0 + 28}" font-family="Arial" font-size="18" font-weight="bold" fill="#2a7f78">` +
            `${esc(`Puzzle Code circuit · ${this.profile.name}`)}</text>` +
            `<text x="${x0 + width - pad}" y="${y0 + 28}" font-family="Arial" font-size="11" fill="#777" ` +
            `text-anchor="end">${esc(date)}</text>${items.join('')}${wires}</svg>`;
        return {svg, width, height};
    }

    saveBlob (blob, name, type) {
        if (window.showSaveFilePicker) {
            const ext = name.split('.').pop();
            return window.showSaveFilePicker({
                suggestedName: name,
                types: [{description: ext === 'png' ? 'PNG picture' : 'SVG picture', accept: {[type]: [`.${ext}`]}}]
            })
                .then(handle => handle.createWritable())
                .then(writable => writable.write(blob).then(() => writable.close()))
                .catch(err => {
                    if (err && err.name === 'AbortError') return;
                    this.downloadLink(blob, name);
                });
        }
        this.downloadLink(blob, name);
        return Promise.resolve();
    }

    downloadLink (blob, name) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }

    handleDownload () {
        const picture = this.circuitSvg();
        if (!picture) return;
        const stamp = new Date().toISOString()
            .slice(0, 16)
            .replace('T', '_')
            .replace(':', '-');
        const base = `${this.profile.name.replace(/[^\w-]+/g, '_')}_circuit_${stamp}`;
        this.setState({downloading: true});
        const done = () => this.setState({downloading: false});
        const svgBlob = new Blob([picture.svg], {type: 'image/svg+xml'});
        const img = new Image();
        img.onload = () => {
            try {
                const scale = 2;
                const canvas = document.createElement('canvas');
                canvas.width = picture.width * scale;
                canvas.height = picture.height * scale;
                const ctx = canvas.getContext('2d');
                ctx.scale(scale, scale);
                ctx.drawImage(img, 0, 0, picture.width, picture.height);
                canvas.toBlob(png => {
                    if (png) {
                        this.saveBlob(png, `${base}.png`, 'image/png').then(done, done);
                    } else {
                        this.saveBlob(svgBlob, `${base}.svg`, 'image/svg+xml').then(done, done);
                    }
                }, 'image/png');
            } catch (e) {
                this.saveBlob(svgBlob, `${base}.svg`, 'image/svg+xml').then(done, done);
            }
        };
        img.onerror = () => this.saveBlob(svgBlob, `${base}.svg`, 'image/svg+xml').then(done, done);
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(picture.svg)}`;
    }

    /* ------------------------------------------------------------------ rendering */

    renderPalette () {
        return (
            <div className={styles.palette}>
                <div className={styles.paletteTitle}>{'Components'}</div>
                <div className={styles.paletteHint}>{'Click or drag onto the canvas'}</div>
                {GROUPS.map(group => (
                    <div key={group}>
                        <div className={styles.paletteGroup}>{group}</div>
                        {Object.keys(COMPONENTS).filter(t => COMPONENTS[t].group === group)
                            .map(type => (
                                <button
                                    className={styles.paletteItem}
                                    draggable
                                    key={type}
                                    type="button"
                                    onClick={() => this.addPart(type)} // eslint-disable-line react/jsx-no-bind
                                    onDragStart={e => e.dataTransfer.setData('application/x-venago-part', type)} // eslint-disable-line react/jsx-no-bind, max-len
                                >{COMPONENTS[type].title}</button>
                            ))}
                    </div>
                ))}
            </div>
        );
    }

    renderBoard () {
        const layout = this.state.layout;
        const pos = layout ? layout.board : {x: 60, y: 80};
        const out = this.state.out;
        const running = this.state.status === 'running';
        let drawing = null;
        if (this.generic) {
            drawing = <GenericBoard layout={this.generic} ledOn={!!out.boardLed} profile={this.profile} />;
        } else if (this.state.elementsReady) {
            const values = {ledPower: running};
            values[BOARD_LEDS[this.profile.visual]] = !!out.boardLed;
            if (this.profile.visual !== 'wokwi-esp32-devkit-v1') values.ledTX = !!out.tx;
            drawing = (
                <Wokwi
                    tag={this.profile.visual}
                    values={values}
                    onElement={el => this.measure('board', el)} // eslint-disable-line react/jsx-no-bind
                />
            );
        } else {
            drawing = <div className={styles.loading}>{'Loading the virtual board…'}</div>;
        }
        return (
            <div
                className={styles.node}
                data-node="board"
                style={{left: pos.x, top: pos.y}}
                onClick={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
            >
                <div
                    className={`${styles.nodeHeader} ${styles.boardHeader}`}
                    onMouseDown={e => this.startNodeDrag(e, 'board')} // eslint-disable-line react/jsx-no-bind
                >{this.profile.name}</div>
                <div
                    className={styles.drawing}
                    data-role="drawing"
                >{drawing}</div>
                {this.profile.ledMatrix ? <R4Matrix frame={out.r4Matrix} /> : null}
            </div>
        );
    }

    renderControls (part) {
        const c = COMPONENTS[part.type];
        const value = this.state.values[part.id] || {};
        const out = this.state.out[part.id];
        // A sensor value: type the number in the box (or drag the slider).
        const slider = (key, min, max, step, title, unit) => {
            const draftKey = `${part.id}.${key}`;
            const draft = this.state.drafts[draftKey];
            const setDraft = text => this.setState({drafts: Object.assign({}, this.state.drafts, {[draftKey]: text})});
            return (
                <div className={styles.inputBox}>
                    <div className={styles.inputTitle}>{title}</div>
                    <div className={styles.inputRow}>
                        <input
                            className={styles.number}
                            max={max}
                            min={min}
                            step={step}
                            title={`Type a number from ${min} to ${max}`}
                            type="number"
                            value={typeof draft === 'string' ? draft : value[key]}
                            onBlur={() => setDraft(null)} // eslint-disable-line react/jsx-no-bind
                            onChange={e => { // eslint-disable-line react/jsx-no-bind
                                setDraft(e.target.value);
                                const n = parseFloat(e.target.value);
                                if (!isNaN(n)) this.setValue(part, {[key]: Math.min(max, Math.max(min, n))});
                            }}
                            onKeyDown={e => { // eslint-disable-line react/jsx-no-bind
                                if (e.key === 'Enter') e.target.blur();
                            }}
                        />
                        <span className={styles.unit}>{unit}</span>
                    </div>
                    <input
                        className={styles.range}
                        max={max}
                        min={min}
                        step={step}
                        type="range"
                        value={value[key]}
                        onChange={e => this.setValue(part, {[key]: parseFloat(e.target.value)})} // eslint-disable-line react/jsx-no-bind, max-len
                    />
                    <div className={styles.inputHint}>{`${min} – ${max} ${unit}`}</div>
                    <div className={styles.inputHint}>{'The program reads this same number'}</div>
                </div>
            );
        };
        // A sensor that is either on or off: one big button.
        const toggle = (title, yes, no) => (
            <div className={styles.inputBox}>
                <div className={styles.inputTitle}>{title}</div>
                <button
                    className={classNames(styles.toggleButton, value.active ? styles.toggleOn : null)}
                    type="button"
                    // eslint-disable-next-line react/jsx-no-bind
                    onClick={() => this.setValue(part, {active: !value.active})}
                >{value.active ? yes : no}</button>
                <div className={styles.inputHint}>{'Click to change'}</div>
            </div>
        );
        const result = (text, on) => (
            <div className={classNames(styles.result, on ? styles.resultOn : null)}>{text}</div>
        );
        const percent = v => Math.round((v || 0) * 100);
        switch (c.behavior) {
        case 'led': {
            const duty = out || 0;
            if (duty < 0.05) return result('OFF', false);
            if (duty > 0.95) return result('💡 ON', true);
            return result(`💡 ON ${percent(duty)}% bright`, true);
        }
        case 'rgb': return result(`R ${percent((out || [])[0])}%  G ${percent((out || [])[1])}%  ` +
            `B ${percent((out || [])[2])}%`, (out || []).some(v => v > 0.05));
        case 'servo': return result(`Angle: ${Math.round(typeof out === 'number' ? out : 90)}°`, true);
        case 'buzzer': return result(out ? `🔊 Sound ${Math.round(out)} Hz` : 'Silent', !!out);
        case 'button': return toggle('Push button', '✋ PRESSED', 'Not pressed');
        case 'digital': return toggle(c.control || 'Object in front', '✓ YES', 'NO');
        case 'analog': return slider('raw', 0, this.adcMax, 1, c.control || 'Value', '');
        case 'dual': {
            // Read with the "digital" block -> YES/NO button; with the "analog" block -> number box.
            const roles = (this.conn && this.conn[part.id]) || {};
            const usesOut = !!(roles.out && roles.out.kind === 'io');
            const usesSig = !!(roles.sig && roles.sig.kind === 'io');
            const button = toggle(`${c.control || 'Sensor'} detected?`, '✓ YES', 'NO');
            const number = slider('raw', 0, this.adcMax, 1, c.control || 'Level', '');
            if (usesOut && !usesSig) return button;
            if (usesSig && !usesOut) return number;
            return <div>{button}{number}</div>;
        }
        case 'lm35': return slider('celsius', 0, 100, 1, 'Temperature', '°C');
        case 'ultrasonic': return slider('cm', 2, 400, 1, 'Object distance', 'cm');
        case 'dht': return (
            <div>
                {slider('temp', c.model === 11 ? 0 : -40, c.model === 11 ? 50 : 80, 0.5, 'Temperature', '°C')}
                {slider('hum', c.model === 11 ? 20 : 0, c.model === 11 ? 90 : 100, 1, 'Humidity', '%')}
            </div>
        );
        case 'uart': return (
            <div className={styles.uart}>
                <pre className={styles.uartLog}>{(this.state.uartLogs[part.id] || '').split('\n')
                    .slice(-6)
                    .join('\n') || 'Phone app: messages from the board appear here'}</pre>
                <div className={styles.uartSend}>
                    <input
                        placeholder="Message to the board"
                        type="text"
                        value={this.state.uartInputs[part.id] || ''}
                        onChange={e => this.setState({uartInputs: Object.assign({}, this.state.uartInputs, // eslint-disable-line react/jsx-no-bind, max-len
                            {[part.id]: e.target.value})})}
                        onKeyDown={e => { // eslint-disable-line react/jsx-no-bind
                            if (e.key === 'Enter') this.sendUart(part);
                        }}
                    />
                    <button
                        type="button"
                        onClick={() => this.sendUart(part)} // eslint-disable-line react/jsx-no-bind
                    >{'Send'}</button>
                </div>
            </div>
        );
        default: return null;
        }
    }

    renderPart (part) {
        const c = COMPONENTS[part.type];
        const ready = this.state.elementsReady;
        const value = this.state.values[part.id] || {};
        const out = this.state.out[part.id];
        const problems = this.state.problems[part.id] || [];
        const selected = this.state.selection && this.state.selection.kind === 'part' &&
            this.state.selection.id === part.id;
        let drawing = null;
        if (c.draw) {
            drawing = (
                <CustomDrawing
                    active={c.behavior === 'digital' ? !!value.active : (c.behavior === 'uart' &&
                        this.state.status === 'running' && problems.length === 0)}
                    draw={c.draw}
                    matrix={out}
                />
            );
        } else if (ready) {
            const values = {};
            const events = {};
            if (c.behavior === 'led') {
                Object.assign(values, {color: part.color || 'red', value: (out || 0) > 0.02,
                    brightness: Math.max(0.15, out || 0)});
            } else if (c.behavior === 'rgb') {
                Object.assign(values, {ledRed: (out || [])[0] || 0, ledGreen: (out || [])[1] || 0,
                    ledBlue: (out || [])[2] || 0});
            } else if (c.behavior === 'button') {
                Object.assign(values, {color: 'red', pressed: !!value.active});
                events['button-press'] = () => this.setValue(part, {active: true});
                events['button-release'] = () => this.setValue(part, {active: false});
            } else if (part.type === 'potentiometer') {
                Object.assign(values, {min: 0, max: this.adcMax, value: value.raw});
                events.input = e => this.setValue(part, {raw: Math.round(e.detail)});
            } else if (c.behavior === 'servo') {
                values.angle = typeof out === 'number' ? out : 90;
            } else if (c.behavior === 'buzzer') {
                values.hasSignal = !!out;
            } else if (c.behavior === 'dual') {
                values.ledPower = true;
                const on = value.raw >= this.adcMax / 2;
                if (part.type === 'gas') values.ledD0 = on;
                else if (part.type === 'ldr') values.ledDO = on;
                else values.ledSignal = on;
            }
            drawing = (
                <Wokwi
                    events={events}
                    tag={c.tag}
                    values={values}
                    onElement={el => this.measure(part.id, el)} // eslint-disable-line react/jsx-no-bind
                />
            );
        }
        if (c.draw && !this.state.geometry[part.id]) {
            setTimeout(() => this.measure(part.id, null, c.draw), 0);
        }
        const interactive = INTERACTIVE.includes(part.type);
        return (
            <div
                className={`${styles.node} ${selected ? styles.nodeSelected : ''}`}
                key={part.id}
                data-node={part.id}
                style={{left: part.x, top: part.y}}
                onClick={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
            >
                <div
                    className={styles.nodeHeader}
                    title={problems.length ? `Not working yet: ${problems.join('; ')}` : 'Wired correctly'}
                    onMouseDown={e => this.startNodeDrag(e, part.id)} // eslint-disable-line react/jsx-no-bind
                >
                    <span className={problems.length ? styles.badgeWarn : styles.badgeOk}>
                        {problems.length ? '!' : '✓'}
                    </span>
                    <span className={styles.nodeTitle}>{c.title}</span>
                    <button
                        className={styles.remove}
                        title="Remove (Delete key)"
                        type="button"
                        onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                        onClick={() => { // eslint-disable-line react/jsx-no-bind
                            this.setState({selection: {kind: 'part', id: part.id}}, this.handleDeleteSelection);
                        }}
                    >{'×'}</button>
                </div>
                <div
                    className={styles.drawing}
                    data-role="drawing"
                    onMouseDown={interactive ? null : e => this.startNodeDrag(e, part.id)} // eslint-disable-line react/jsx-no-bind, max-len
                >{drawing}</div>
                <div
                    className={styles.controls}
                    data-role="controls"
                    onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                >
                    {this.renderControls(part)}
                    {problems.length ? <div className={styles.problem}>{problems[0]}</div> : null}
                </div>
            </div>
        );
    }

    renderWires () {
        const layout = this.state.layout;
        if (!layout) return null;
        const bg = this.state.geometry.board;
        const boardBox = bg ? {x: layout.board.x, y: layout.board.y + HEADER_H, w: bg.w, h: bg.h} : null;
        const sel = this.state.selection;
        const wires = [];
        let lane = 0;
        layout.wires.forEach(w => {
            const a = this.pinPos(w.a);
            const b = this.pinPos(w.b);
            if (!a || !b) return;
            let points = w.points;
            if (!points) {
                const partBox = node => {
                    const g = this.state.geometry[node];
                    const pos = this.nodePos(node);
                    return g && pos ? {x: pos.x, y: pos.y + HEADER_H, w: g.w, h: g.h} : null;
                };
                if (w.a.node === 'board' && boardBox) points = autoRoute(a, b, boardBox, partBox(w.b.node), lane++);
                else if (w.b.node === 'board' && boardBox) {
                    points = autoRoute(b, a, boardBox, partBox(w.a.node), lane++).reverse();
                } else points = [];
            }
            const d = [[a.x, a.y]].concat(points, [[b.x, b.y]]).map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`)
                .join(' ');
            const selected = sel && sel.kind === 'wire' && sel.id === w.id;
            const select = e => {
                e.stopPropagation();
                if (!this.state.drawing) this.setState({selection: {kind: 'wire', id: w.id}});
            };
            wires.push(
                <g key={w.id}>
                    <path
                        className={styles.wireHit}
                        d={d}
                        onClick={select}
                        onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                    />
                    {selected ? (
                        <path
                            className={styles.wireSelected}
                            d={d}
                        />
                    ) : null}
                    <path
                        className={styles.wire}
                        d={d}
                        stroke={w.color}
                    />
                </g>
            );
        });
        const drawing = this.state.drawing;
        if (drawing) {
            const a = this.pinPos(drawing.from);
            if (a) {
                const m = drawing.mouse || a;
                const d = [[a.x, a.y]].concat(drawing.points, [[m.x, m.y]])
                    .map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`)
                    .join(' ');
                wires.push(
                    <path
                        className={styles.wireDrawing}
                        d={d}
                        key="drawing"
                    />
                );
            }
        }
        return wires;
    }

    renderPins () {
        const layout = this.state.layout;
        if (!layout) return null;
        const nodes = ['board'].concat(layout.parts.map(p => p.id));
        const hover = this.state.hoverPin;
        const pins = [];
        nodes.forEach(nodeId => {
            const g = this.state.geometry[nodeId];
            const pos = this.nodePos(nodeId);
            if (!g || !pos) return;
            g.pins.forEach(pin => {
                if (nodeId === 'board' && /^(RESET|AREF|EN|NC)/.test(pin.name)) return;
                const x = pos.x + pin.x;
                const y = pos.y + HEADER_H + pin.y;
                const end = {node: nodeId, pin: pin.name};
                const isHover = hover && hover.node === nodeId && hover.pin === pin.name;
                const from = this.state.drawing && this.state.drawing.from;
                const isFrom = from && from.node === nodeId && from.pin === pin.name;
                pins.push(
                    <circle
                        className={isHover || isFrom ? styles.pinHover : styles.pin}
                        cx={x}
                        cy={y}
                        key={`${nodeId}|${pin.name}`}
                        r={isHover || isFrom ? 5 : 3.5}
                        onClick={e => this.handlePinClick(e, end)} // eslint-disable-line react/jsx-no-bind
                        onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                        onMouseEnter={() => this.setState({hoverPin: end})} // eslint-disable-line react/jsx-no-bind
                        onMouseLeave={() => this.setState({hoverPin: null})} // eslint-disable-line react/jsx-no-bind
                    />
                );
            });
        });
        if (hover) {
            const p = this.pinPos(hover);
            if (p) {
                const label = hover.node === 'board' && this.generic ? this.profile.label(hover.pin) : hover.pin;
                pins.push(
                    <g
                        key="label"
                        pointerEvents="none"
                    >
                        <rect
                            fill="#333"
                            height="18"
                            rx="3"
                            width={(String(label).length * 7) + 10}
                            x={p.x + 8}
                            y={p.y - 24}
                        />
                        <text
                            fill="#fff"
                            fontFamily="Arial"
                            fontSize="11"
                            x={p.x + 13}
                            y={p.y - 11}
                        >{label}</text>
                    </g>
                );
            }
        }
        return pins;
    }

    render () {
        const {status, error, info, simMs, view, layout, selection, drawing} = this.state;
        const statusText = {
            idle: 'Not uploaded · wire the circuit, then click Upload',
            compiling: 'Compiling…',
            uploading: 'Uploading…',
            running: `Running · ${(simMs / 1000).toFixed(1)} s`,
            paused: `Paused · ${(simMs / 1000).toFixed(1)} s`,
            error: 'Upload failed'
        }[status];
        const overflow = this.prepared.overflow;
        return ReactDOM.createPortal(
            <div className={styles.overlay}>
                <div className={styles.window}>
                    <div className={styles.header}>
                        <div className={styles.title}>
                            {'Puzzle Code Simulator'}
                            <span className={styles.subtitle}>
                                {this.profile.identity ? `${this.profile.name} · virtual board` :
                                    `${this.profile.name} · pins translated to the virtual board`}
                            </span>
                        </div>
                        <span className={`${styles.status} ${styles[status]}`}>{statusText}</span>
                        <div className={styles.headerButtons}>
                            <button
                                className={`${styles.button} ${styles.uploadButton}`}
                                disabled={status === 'compiling' || status === 'uploading'}
                                title="Upload the program to the virtual board and run it"
                                type="button"
                                onClick={this.handleRestart}
                            >{status === 'compiling' || status === 'uploading' ? '⏳ Uploading…' : '⬆ Upload'}</button>
                            <button
                                className={`${styles.button} ${status === 'running' ? styles.pauseButton : styles.runButton}`}
                                disabled={status !== 'running' && status !== 'paused'}
                                title={status === 'running' ? 'Pause the program (everything stops where it is)' :
                                    (status === 'paused' ? 'Continue running the program' : 'Click Upload first')}
                                type="button"
                                onClick={this.handlePause}
                            >{status === 'running' ? '⏸ Pause' : '▶ Run'}</button>
                            <button
                                className={`${styles.button} ${styles.downloadButton}`}
                                disabled={!layout || this.state.downloading}
                                title="Download the circuit (board, parts and wires) as a picture"
                                type="button"
                                onClick={this.handleDownload}
                            >{this.state.downloading ? '⏳ Saving…' : '⬇ Download'}</button>
                            <button
                                className={styles.button}
                                title="Place and wire the parts used by the program again"
                                type="button"
                                onClick={this.handleAutoWire}
                            >{'⚡ Auto-wire'}</button>
                            <button
                                className={styles.button}
                                title={this.state.sound ? 'Mute the buzzer' : 'Unmute the buzzer'}
                                type="button"
                                onClick={this.handleToggleSound}
                            >{this.state.sound ? '🔊' : '🔇'}</button>
                            <button
                                className={`${styles.button} ${styles.close}`}
                                type="button"
                                onClick={this.props.onClose}
                            >{'✕ Close'}</button>
                        </div>
                    </div>
                    <div className={styles.main}>
                        {this.renderPalette()}
                        <div
                            className={`${styles.canvas} ${drawing ? styles.canvasDrawing : ''}`}
                            ref={this.setCanvasRef}
                            onClick={this.handleCanvasClick}
                            onDragOver={this.handleDragOver}
                            onDrop={this.handleDrop}
                            onMouseDown={this.handleCanvasMouseDown}
                        >
                            <div
                                className={styles.world}
                                style={{transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`}}
                            >
                                {this.renderBoard()}
                                {layout ? layout.parts.map(part => this.renderPart(part)) : null}
                                <svg
                                    className={styles.wires}
                                    ref={this.setWiresRef}
                                >
                                    {this.renderWires()}
                                    {this.renderPins()}
                                </svg>
                            </div>
                            <div className={styles.zoomBar}>
                                <button
                                    type="button"
                                    onClick={this.handleZoomIn}
                                    onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                                >{'+'}</button>
                                <button
                                    type="button"
                                    onClick={this.handleZoomOut}
                                    onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                                >{'−'}</button>
                                <button
                                    title="Fit everything"
                                    type="button"
                                    onClick={this.handleFit}
                                    onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                                >{'⤢'}</button>
                            </div>
                            {selection && selection.kind === 'wire' ? (
                                <div
                                    className={styles.wireBar}
                                    onClick={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                                    onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                                >
                                    <span>{'Wire colour:'}</span>
                                    {WIRE_PALETTE.map(color => (
                                        <button
                                            className={styles.swatch}
                                            key={color}
                                            style={{background: color}}
                                            type="button"
                                            onClick={() => this.setWireColor(color)} // eslint-disable-line react/jsx-no-bind
                                        />
                                    ))}
                                    <button
                                        className={styles.button}
                                        type="button"
                                        onClick={this.handleDeleteSelection}
                                    >{'🗑 Delete wire'}</button>
                                </div>
                            ) : null}
                            <div className={styles.hint}>
                                {drawing ? 'Click another pin to finish the wire · click empty space to bend it · ' +
                                    'right-click or Esc to cancel' : 'Drag parts to move them · click a pin to start a wire · ' +
                                    'click a wire or part and press Delete to remove it · scroll to zoom'}
                            </div>
                            {info ? (
                                <div className={styles.info}>
                                    {`Program ${info.flash} bytes · RAM ${info.ram} bytes`}
                                    {overflow.length ? ` · too many pins: ${overflow.map(k => this.profile.label(k)).join(', ')}` : ''}
                                </div>
                            ) : null}
                            {status === 'error' ? (
                                <div
                                    className={styles.error}
                                    onMouseDown={e => e.stopPropagation()} // eslint-disable-line react/jsx-no-bind
                                >
                                    <div className={styles.errorTitle}>{'The program could not run in the simulator'}</div>
                                    <pre>{error}</pre>
                                    <div className={styles.hint2}>
                                        {'Wi-Fi, Bluetooth of the ESP32 and other features of the real chip cannot be ' +
                                            'simulated. You can still build and wire the circuit.'}
                                    </div>
                                </div>
                            ) : null}
                        </div>
                        {this.renderCode()}
                    </div>
                    <div className={styles.serial}>
                        <div
                            className={styles.serialHeader}
                            onClick={this.handleToggleSerial}
                        >
                            <span>{`${this.state.serialOpen ? '▾' : '▸'} Serial monitor`}</span>
                            {this.state.serialOpen ? (
                                <button
                                    className={styles.linkButton}
                                    type="button"
                                    onClick={e => { // eslint-disable-line react/jsx-no-bind
                                        e.stopPropagation();
                                        this.handleClearSerial();
                                    }}
                                >{'Clear'}</button>
                            ) : null}
                        </div>
                        {this.state.serialOpen ? (
                            <React.Fragment>
                                <pre
                                    className={styles.serialOutput}
                                    ref={this.setSerialRef}
                                >{this.state.serial}</pre>
                                <div className={styles.serialSend}>
                                    <input
                                        placeholder="Type a message for the board and press Enter"
                                        type="text"
                                        value={this.state.serialInput}
                                        onChange={this.handleSerialInput}
                                        onKeyDown={this.handleSerialKey}
                                    />
                                    <button
                                        className={styles.button}
                                        type="button"
                                        onClick={this.handleSerialSend}
                                    >{'Send'}</button>
                                </div>
                            </React.Fragment>
                        ) : null}
                    </div>
                </div>
            </div>,
            document.body
        );
    }
}

Simulator.propTypes = {
    code: PropTypes.string.isRequired,
    deviceId: PropTypes.string,
    deviceName: PropTypes.string,
    deviceType: PropTypes.string,
    onClose: PropTypes.func.isRequired
};

export default Simulator;
