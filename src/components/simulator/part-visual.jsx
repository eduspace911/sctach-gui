/**
 * Puzzle Code Simulator: the drawing of one part or board on the canvas. Wokwi elements are used where
 * they exist; the others are drawn here. After rendering, the drawing reports its size and the
 * positions of its pins (onMeasure) so wires can be attached to them.
 */
import PropTypes from 'prop-types';
import React from 'react';

/**
 * A Wokwi web component whose properties are set directly (React 16 would set strings as attributes).
 */
export class Wokwi extends React.Component {
    constructor (props) {
        super(props);
        this.setRef = el => {
            if (this.el && this.listeners) {
                Object.keys(this.listeners).forEach(name => this.el.removeEventListener(name, this.listeners[name]));
            }
            this.el = el;
            this.listeners = {};
            if (el) {
                Object.keys(props.events || {}).forEach(name => {
                    this.listeners[name] = e => this.props.events[name](e);
                    el.addEventListener(name, this.listeners[name]);
                });
                this.apply();
                if (props.onElement) props.onElement(el);
            }
        };
    }
    componentDidUpdate () {
        this.apply();
    }
    apply () {
        if (!this.el) return;
        const values = this.props.values || {};
        Object.keys(values).forEach(key => {
            if (this.el[key] !== values[key]) this.el[key] = values[key];
        });
    }
    render () {
        return React.createElement(this.props.tag, {
            'ref': this.setRef,
            'class': this.props.className,
            'style': {display: 'inline-block', verticalAlign: 'top'}
        });
    }
}
Wokwi.propTypes = {
    className: PropTypes.string,
    events: PropTypes.objectOf(PropTypes.func),
    onElement: PropTypes.func,
    tag: PropTypes.string.isRequired,
    values: PropTypes.object // eslint-disable-line react/forbid-prop-types
};

const ModuleDrawing = ({draw, active}) => (
    <svg
        height={draw.height + 14}
        style={{display: 'block', overflow: 'visible'}}
        width={draw.width}
    >
        <rect
            fill={draw.color || '#1565c0'}
            height={draw.height - 6}
            rx="6"
            stroke="#0b2d5c"
            width={draw.width}
            x="0"
            y="0"
        />
        <circle
            cx={draw.width - 14}
            cy="14"
            fill={active ? '#57ff6b' : '#174a20'}
            r="5"
        />
        <text
            fill="#fff"
            fontFamily="Arial"
            fontSize="14"
            fontWeight="bold"
            x="10"
            y="30"
        >{draw.label}</text>
        {draw.pins.map(p => (
            <g key={p.name}>
                <rect
                    fill="#d4af37"
                    height="12"
                    width="4"
                    x={p.x - 2}
                    y={p.y - 12}
                />
                <text
                    fill="#fff"
                    fontFamily="Arial"
                    fontSize="8"
                    textAnchor="middle"
                    x={p.x}
                    y={p.y - 16}
                >{p.name}</text>
            </g>
        ))}
    </svg>
);
ModuleDrawing.propTypes = {
    active: PropTypes.bool,
    draw: PropTypes.object // eslint-disable-line react/forbid-prop-types
};

const Lm35Drawing = ({draw}) => (
    <svg
        height={draw.height}
        style={{display: 'block'}}
        width={draw.width}
    >
        <path
            d="M8 40 L8 12 A22 22 0 0 1 52 12 L52 40 Z"
            fill="#222"
        />
        <text
            fill="#fff"
            fontFamily="Arial"
            fontSize="10"
            x="15"
            y="30"
        >{'LM35'}</text>
        {draw.pins.map(p => (
            <g key={p.name}>
                <rect
                    fill="#bbb"
                    height="40"
                    width="3"
                    x={p.x - 1.5}
                    y="40"
                />
                <text
                    fontFamily="Arial"
                    fontSize="8"
                    textAnchor="middle"
                    transform={`rotate(-90 ${p.x + 3} 70)`}
                    x={p.x + 3}
                    y="70"
                >{p.name}</text>
            </g>
        ))}
    </svg>
);
Lm35Drawing.propTypes = {
    draw: PropTypes.object // eslint-disable-line react/forbid-prop-types
};

const MatrixDrawing = ({draw, matrix}) => {
    const rows = matrix ? matrix.rows : [new Array(8).fill(0), new Array(8).fill(0)];
    const on = matrix ? matrix.on : [true, true];
    const dots = [];
    [0, 1].forEach(module => {
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const lit = on[module] && (rows[module][r] & (0x80 >> c));
                dots.push(
                    <circle
                        cx={40 + (module * 130) + (c * 15) + 8}
                        cy={14 + (r * 15) + 8}
                        fill={lit ? '#ff3b30' : '#3a1414'}
                        key={`${module}-${r}-${c}`}
                        r="5.5"
                    />
                );
            }
        }
    });
    return (
        <svg
            height={draw.height}
            style={{display: 'block', overflow: 'visible'}}
            width={draw.width}
        >
            <rect
                fill="#1f5e2a"
                height={draw.height}
                rx="4"
                width={draw.width}
            />
            <rect
                fill="#111"
                height="128"
                width="126"
                x="36"
                y="10"
            />
            <rect
                fill="#111"
                height="128"
                width="126"
                x="166"
                y="10"
            />
            {dots}
            {draw.pins.map(p => (
                <g key={p.name}>
                    <rect
                        fill="#d4af37"
                        height="4"
                        width="12"
                        x="0"
                        y={p.y - 2}
                    />
                    <text
                        fill="#fff"
                        fontFamily="Arial"
                        fontSize="8"
                        x="13"
                        y={p.y + 3}
                    >{p.name}</text>
                </g>
            ))}
        </svg>
    );
};
MatrixDrawing.propTypes = {
    draw: PropTypes.object, // eslint-disable-line react/forbid-prop-types
    matrix: PropTypes.object // eslint-disable-line react/forbid-prop-types
};

/**
 * Board without a Wokwi drawing (ESP32-S3, NodeMCU, Raspberry Pi Pico, K210, Makey Makey).
 * @param {object} props {layout, profile, ledOn}
 * @returns {React.Element} drawing
 */
export const GenericBoard = ({layout, profile, ledOn}) => (
    <svg
        height={layout.height}
        style={{display: 'block', overflow: 'visible'}}
        width={layout.width}
    >
        <rect
            fill="#0d5c63"
            height={layout.height}
            rx="8"
            stroke="#073b40"
            strokeWidth="2"
            width={layout.width}
        />
        <text
            fill="#fff"
            fontFamily="Arial"
            fontSize="12"
            fontWeight="bold"
            textAnchor="middle"
            x={layout.width / 2}
            y="18"
        >{profile.name}</text>
        <rect
            fill="#222"
            height="34"
            width="44"
            x={(layout.width / 2) - 22}
            y={(layout.height / 2) - 17}
        />
        <circle
            cx={layout.width / 2}
            cy="30"
            fill={ledOn ? '#57ff6b' : '#1d3b20'}
            r="4"
        />
        {layout.pinInfo.map(p => (
            <g key={p.name}>
                <rect
                    fill="#d4af37"
                    height="6"
                    width="6"
                    x={p.x - 3}
                    y={p.y - 3}
                />
                <text
                    fill="#fff"
                    fontFamily="Arial"
                    fontSize="9"
                    textAnchor={p.left ? 'start' : 'end'}
                    x={p.left ? p.x + 6 : p.x - 6}
                    y={p.y + 3}
                >{/^GND|^5V|^3V3/.test(p.name) ? p.name.replace(/\.\d$/, '') : profile.label(p.name)}</text>
            </g>
        ))}
    </svg>
);
GenericBoard.propTypes = {
    layout: PropTypes.object, // eslint-disable-line react/forbid-prop-types
    ledOn: PropTypes.bool,
    profile: PropTypes.object // eslint-disable-line react/forbid-prop-types
};

export const CustomDrawing = ({draw, active, matrix}) => {
    if (draw.kind === 'module') return <ModuleDrawing active={active} draw={draw} />;
    if (draw.kind === 'lm35') return <Lm35Drawing draw={draw} />;
    if (draw.kind === 'matrix') return <MatrixDrawing draw={draw} matrix={matrix} />;
    return null;
};
CustomDrawing.propTypes = {
    active: PropTypes.bool,
    draw: PropTypes.object, // eslint-disable-line react/forbid-prop-types
    matrix: PropTypes.object // eslint-disable-line react/forbid-prop-types
};

/** R4 WiFi built-in 12x8 LED matrix, shown under the board. */
export const R4Matrix = ({frame}) => (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(12, 9px)', gap: '3px', padding: '6px',
        background: '#111', borderRadius: '4px', width: 'max-content', margin: '6px auto 0'}}
    >
        {new Array(96).fill(0).map((x, i) => (
            <span
                key={i}
                style={{width: 9, height: 9, borderRadius: 2,
                    background: frame && frame[i] ? '#ff3b30' : '#3a1414'}}
            />
        ))}
    </div>
);
R4Matrix.propTypes = {
    frame: PropTypes.arrayOf(PropTypes.number)
};
