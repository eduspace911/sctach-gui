/**
 * Puzzle Code Simulator: the circuit on the canvas.
 *
 * layout = {board: {x, y}, parts: [{id, type, x, y, color?, sig?}], wires: [{id, a, b, points, color}]}
 * a wire end = {node: 'board' | partId, pin: 'pin name'}
 *
 * Wires are joined into nets; a part terminal is connected to whatever board pin is in its net.
 */
import {COMPONENTS} from './components';
import {boardPinEndpoint, boardPinNameOfKey} from './boards';

export const HEADER_H = 24; // part title bar above each drawing

const endKey = end => `${end.node}|${end.pin}`;

/**
 * For each part terminal: what it is connected to.
 * @param {object} layout circuit
 * @param {object} profile board profile
 * @param {object} pinMap board pin key -> virtual chip pin
 * @returns {object} partId -> role -> {kind: 'io', key, uno} | {kind: 'gnd'|'vcc'} | null
 */
export const connections = (layout, profile, pinMap) => {
    const parent = {};
    const find = k => {
        while (parent[k] && parent[k] !== k) k = parent[k];
        return k;
    };
    const union = (a, b) => {
        const ra = find(a);
        const rb = find(b);
        if (!parent[ra]) parent[ra] = ra;
        if (!parent[rb]) parent[rb] = rb;
        if (ra !== rb) parent[ra] = rb;
    };
    layout.wires.forEach(w => union(endKey(w.a), endKey(w.b)));
    // Pins that are the same connection inside a part (push button sides).
    layout.parts.forEach(part => {
        const c = COMPONENTS[part.type];
        if (!c) return;
        Object.keys(c.terminals).forEach(role => {
            const pins = c.terminals[role];
            for (let i = 1; i < pins.length; i++) union(`${part.id}|${pins[0]}`, `${part.id}|${pins[i]}`);
        });
    });
    // Net -> board endpoint
    const netBoard = {};
    Object.keys(parent).forEach(k => {
        const [node, pin] = k.split('|');
        if (node !== 'board') return;
        const e = boardPinEndpoint(profile, pin);
        if (!e) return;
        const net = find(k);
        if (e.kind === 'io') {
            netBoard[net] = Object.assign({}, e, {uno: e.key in pinMap ? pinMap[e.key] : null});
        } else if (!netBoard[net] || netBoard[net].kind !== 'io') {
            netBoard[net] = e;
        }
    });
    const result = {};
    layout.parts.forEach(part => {
        const c = COMPONENTS[part.type];
        if (!c) return;
        const roles = {};
        Object.keys(c.terminals).forEach(role => {
            let found = null;
            c.terminals[role].forEach(pinName => {
                const k = `${part.id}|${pinName}`;
                if (!found && parent[k]) found = netBoard[find(k)] || null;
            });
            roles[role] = found;
        });
        result[part.id] = roles;
    });
    return result;
};

/**
 * What still needs wiring for a part to work (empty when it is ready).
 * @param {object} part part
 * @param {object} roles connections of the part
 * @param {object} profile board profile
 * @returns {Array<string>} problems
 */
export const partProblems = (part, roles, profile) => {
    const c = COMPONENTS[part.type];
    const problems = [];
    Object.keys(c.terminals).forEach(role => {
        const got = roles[role];
        const pinNames = c.terminals[role].join('/');
        if (role === 'gnd' && !(got && got.kind === 'gnd')) problems.push(`connect ${pinNames} to GND`);
        else if (role === 'vcc' && !(got && got.kind === 'vcc')) {
            problems.push(`connect ${pinNames} to ${profile.vccLabel}`);
        }
    });
    const signals = Object.keys(c.terminals).filter(r => r !== 'gnd' && r !== 'vcc');
    if (c.behavior === 'button') {
        const kinds = signals.map(r => roles[r] && roles[r].kind);
        if (!kinds.includes('io')) problems.push('connect one side to a pin');
        else if (!kinds.includes('gnd') && !kinds.includes('vcc') && !part.pulldown) {
            problems.push('connect the other side to GND or 5V');
        }
        return problems;
    }
    const optional = c.behavior === 'dual' || c.behavior === 'rgb';
    const ioRoles = signals.filter(r => roles[r] && roles[r].kind === 'io');
    if (optional ? ioRoles.length === 0 : ioRoles.length < signals.length) {
        const missing = signals.filter(r => !(roles[r] && roles[r].kind === 'io'))
            .map(r => c.terminals[r][0]);
        problems.push(`connect ${missing.join(', ')} to ${missing.length > 1 ? 'pins' : 'a pin'}`);
    }
    ioRoles.forEach(r => {
        if (roles[r].uno === null) problems.push(`pin ${profile.label(roles[r].key)} is not used by the program`);
    });
    return problems;
};

const WIRE_COLORS = ['#2e7d32', '#1565c0', '#ef6c00', '#6a1b9a', '#f9a825', '#00838f', '#ad1457', '#4e342e'];

/**
 * Place the detected parts around the board and wire them like the program expects.
 * @param {Array<object>} detected parts from detect-parts.js
 * @param {object} profile board profile
 * @param {Array<object>} boardPins pins of the board drawing ({name, x, y})
 * @param {{w, h}} boardSize size of the board drawing
 * @param {object} sizes type -> {w, h} part sizes
 * @param {object} existing layout to add the parts to (may be empty)
 * @returns {object} layout
 */
export const autoLayout = (detected, profile, boardPins, boardSize, sizes, existing) => {
    const layout = existing || {board: {x: 60, y: 160}, parts: [], wires: []};
    const board = layout.board;
    let nextId = layout.parts.reduce((n, p) => Math.max(n, parseInt(String(p.id).replace(/\D/g, ''), 10) || 0), 0) + 1;
    let wireId = layout.wires.reduce((n, w) => Math.max(n, parseInt(String(w.id).replace(/\D/g, ''), 10) || 0), 0) + 1;
    const occupied = layout.parts.map(p => ({x: p.x, y: p.y, w: (sizes[p.type] || {w: 120}).w}));
    const startX = board.x + boardSize.w + 150;
    let colX = startX;
    let rowY = board.y - 60;
    let rowH = 0;
    const place = size => {
        if (colX + size.w > startX + 820) {
            colX = startX;
            rowY += rowH + 90;
            rowH = 0;
        }
        const pos = {x: colX, y: rowY};
        colX += Math.max(size.w, 130) + 90;
        rowH = Math.max(rowH, size.h + HEADER_H + 70);
        return pos;
    };
    // Skip places already taken by earlier parts.
    occupied.forEach(o => {
        if (o.y >= rowY - 20) colX = Math.max(colX, o.x + o.w + 60);
    });
    const boardEnd = name => ({node: 'board', pin: name});
    // Parts get the board's own supply: 5V on Uno / Mega / Nano, 3.3V on ESP32 / Pico ...
    const supply = /3/.test(profile.vccLabel || '') ? /^(3V3|3\.3V)/ : /^5V/;
    const powerPin = kind => {
        const p = (kind === 'vcc' && boardPins.find(b => {
            const e = boardPinEndpoint(profile, b.name);
            return e && e.kind === 'vcc' && supply.test(b.name);
        })) || boardPins.find(b => {
            const e = boardPinEndpoint(profile, b.name);
            return e && e.kind === kind && (kind !== 'vcc' || /5V|3V3|3\.3V/.test(b.name));
        }) || boardPins.find(b => {
            const e = boardPinEndpoint(profile, b.name);
            return e && e.kind === kind;
        });
        return p ? p.name : null;
    };
    const gndName = powerPin('gnd');
    const vccName = powerPin('vcc');

    detected.forEach((d, index) => {
        if (layout.parts.some(p => p.sig && p.sig === d.sig)) return;
        const c = COMPONENTS[d.type];
        if (!c) return;
        const size = sizes[d.type] || {w: 120, h: 100};
        const pos = place(size);
        const part = {id: `p${nextId++}`, type: d.type, x: pos.x, y: pos.y, sig: d.sig};
        if (c.colors) part.color = c.colors[index % c.colors.length];
        if (d.pullup) part.pullup = true;
        layout.parts.push(part);
        const signalColor = WIRE_COLORS[(wireId - 1) % WIRE_COLORS.length];
        const addWire = (pinName, boardName, color) => {
            if (!boardName) return;
            layout.wires.push({id: `w${wireId++}`, a: boardEnd(boardName), b: {node: part.id, pin: pinName},
                points: null, color});
        };
        Object.keys(d.connect).forEach(role => {
            const name = boardPinNameOfKey(profile, d.connect[role], boardPins);
            const pinName = c.terminals[role][0];
            addWire(pinName, name, signalColor);
        });
        if (c.behavior === 'button') {
            // Other side to GND (INPUT_PULLUP) or 5V (button reads HIGH when pressed).
            addWire(c.terminals.b[0], d.pullup ? gndName : vccName, d.pullup ? '#222' : '#d32f2f');
        }
        if (c.terminals.vcc) addWire(c.terminals.vcc[0], vccName, '#d32f2f');
        if (c.terminals.gnd) addWire(c.terminals.gnd[0], gndName, '#222');
    });
    return layout;
};

const nearestEdge = (p, box) => {
    const d = {
        top: Math.abs(p.y - box.y),
        bottom: Math.abs(box.y + box.h - p.y),
        left: Math.abs(p.x - box.x),
        right: Math.abs(box.x + box.w - p.x)
    };
    return Object.keys(d).sort((a, b) => d[a] - d[b])[0];
};

const stepOut = (p, edge, distance) => {
    if (edge === 'top') return [p.x, p.y - distance];
    if (edge === 'bottom') return [p.x, p.y + distance];
    if (edge === 'left') return [p.x - distance, p.y];
    return [p.x + distance, p.y];
};

/**
 * Route of a wire that has no bend points yet (Tinkercad-like right angles): leave the board
 * straight out of its edge, run along a lane beside the part, and enter the part pin from the
 * outside of the part, so wires do not cross the drawings.
 * @param {{x, y}} start board pin position
 * @param {{x, y}} end part pin position
 * @param {{x, y, w, h}} boardBox board area
 * @param {?{x, y, w, h}} partBox part drawing area
 * @param {number} lane lane number (keeps parallel wires apart)
 * @returns {Array<Array<number>>} bend points
 */
export const autoRoute = (start, end, boardBox, partBox, lane) => {
    const l = lane % 14;
    const boardEdge = nearestEdge(start, boardBox);
    const exit = stepOut(start, boardEdge, 14 + (l * 6));
    if (!partBox) return [exit, [end.x, exit[1]]];
    const partEdge = nearestEdge(end, partBox);
    const enter = stepOut(end, partEdge, 10 + ((l % 4) * 4));
    // Gutter: a vertical lane on the side of the part facing the board.
    const leftSide = boardBox.x + (boardBox.w / 2) < partBox.x + (partBox.w / 2);
    const gutterX = leftSide ? partBox.x - 14 - ((l % 6) * 5) : partBox.x + partBox.w + 14 + ((l % 6) * 5);
    const route = [exit];
    // A pin on the far side of the board: go around the board (over or under it) first.
    if ((boardEdge === 'left' && leftSide) || (boardEdge === 'right' && !leftSide)) {
        const over = Math.abs(end.y - boardBox.y) < Math.abs(end.y - (boardBox.y + boardBox.h));
        const y = over ? boardBox.y - 12 - (l * 5) : boardBox.y + boardBox.h + 12 + (l * 5);
        route.push([exit[0], y]);
        route.push([gutterX, y]);
    } else {
        route.push([gutterX, exit[1]]);
    }
    if ((partEdge === 'left' && leftSide) || (partEdge === 'right' && !leftSide)) {
        return route.concat([[gutterX, end.y]]);
    }
    return route.concat([[gutterX, enter[1]], enter]);
};
