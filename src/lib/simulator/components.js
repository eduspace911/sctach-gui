/**
 * Puzzle Code Simulator: every component of the editor's blocks that can be placed on the canvas.
 *
 * terminals: role -> pin names of the part drawing. A part works when its terminals are wired
 * (directly or through other wires) to the right board pins: signal roles to an I/O pin, 'vcc'
 * to 5V/3V3, 'gnd' to GND.
 * Parts with `draw` are drawn by the simulator itself (pins listed with their positions);
 * the others are Wokwi elements whose pin positions are read from the element.
 */

const MODULE_W = 112;

/**
 * A small sensor module (blue PCB) with its pins along the bottom edge.
 * @param {Array<string>} names pin names, left to right
 * @returns {{width, height, pins}} drawing
 */
const modulePins = names => {
    const height = 70;
    const step = MODULE_W / (names.length + 1);
    return {
        width: MODULE_W,
        height,
        pins: names.map((name, i) => ({name, x: Math.round(step * (i + 1)), y: height}))
    };
};

export const COMPONENTS = {
    led: {
        title: 'LED', group: 'Outputs', tag: 'wokwi-led', behavior: 'led',
        terminals: {sig: ['A'], gnd: ['C']}, colors: ['red', 'green', 'yellow', 'blue', 'orange', 'white']
    },
    rgbLed: {
        title: 'RGB LED', group: 'Outputs', tag: 'wokwi-rgb-led', behavior: 'rgb',
        terminals: {r: ['R'], g: ['G'], b: ['B'], gnd: ['COM']}
    },
    buzzer: {
        title: 'Buzzer', group: 'Outputs', tag: 'wokwi-buzzer', behavior: 'buzzer',
        terminals: {sig: ['2'], gnd: ['1']}
    },
    servo: {
        title: 'Servo motor', group: 'Outputs', tag: 'wokwi-servo', behavior: 'servo',
        terminals: {sig: ['PWM'], vcc: ['V+'], gnd: ['GND']}
    },
    matrix: {
        title: 'LED matrix (MAX7219)', group: 'Outputs', behavior: 'matrix',
        terminals: {din: ['DIN'], cs: ['CS'], clk: ['CLK'], vcc: ['VCC'], gnd: ['GND']},
        draw: {
            kind: 'matrix', width: 300, height: 150,
            pins: ['VCC', 'GND', 'DIN', 'CS', 'CLK'].map((name, i) => ({name, x: 0, y: 35 + (i * 20)}))
        }
    },
    button: {
        title: 'Push button', group: 'Inputs', tag: 'wokwi-pushbutton', behavior: 'button',
        terminals: {a: ['1.l', '1.r'], b: ['2.l', '2.r']}
    },
    potentiometer: {
        title: 'Potentiometer', group: 'Inputs', tag: 'wokwi-potentiometer', behavior: 'analog',
        terminals: {sig: ['SIG'], vcc: ['VCC'], gnd: ['GND']}, control: 'Position'
    },
    ir: {
        title: 'IR obstacle sensor', group: 'Sensors', behavior: 'digital', activeLow: true,
        terminals: {out: ['OUT'], vcc: ['VCC'], gnd: ['GND']},
        draw: Object.assign({kind: 'module', label: 'IR'}, modulePins(['VCC', 'GND', 'OUT']))
    },
    pir: {
        title: 'PIR motion sensor', group: 'Sensors', tag: 'wokwi-pir-motion-sensor', behavior: 'digital',
        terminals: {out: ['OUT'], vcc: ['VCC'], gnd: ['GND']}, control: 'Motion'
    },
    touch: {
        title: 'Touch sensor', group: 'Sensors', behavior: 'digital',
        terminals: {out: ['SIG'], vcc: ['VCC'], gnd: ['GND']},
        draw: Object.assign({kind: 'module', label: 'TOUCH'}, modulePins(['SIG', 'VCC', 'GND']))
    },
    flame: {
        title: 'Flame sensor', group: 'Sensors', tag: 'wokwi-flame-sensor', behavior: 'dual', activeLow: true,
        terminals: {out: ['DOUT'], sig: ['AOUT'], vcc: ['VCC'], gnd: ['GND']}, control: 'Flame'
    },
    sound: {
        title: 'Sound sensor', group: 'Sensors', tag: 'wokwi-small-sound-sensor', behavior: 'dual',
        terminals: {out: ['DOUT'], sig: ['AOUT'], vcc: ['VCC'], gnd: ['GND']}, control: 'Loudness'
    },
    rain: {
        title: 'Rain sensor', group: 'Sensors', behavior: 'dual', activeLow: true,
        terminals: {out: ['DO'], sig: ['AO'], vcc: ['VCC'], gnd: ['GND']}, control: 'Rain',
        invertAnalog: true,
        draw: Object.assign({kind: 'module', label: 'RAIN'}, modulePins(['VCC', 'GND', 'DO', 'AO']))
    },
    tilt: {
        title: 'Tilt sensor', group: 'Sensors', tag: 'wokwi-tilt-switch', behavior: 'digital',
        terminals: {out: ['OUT'], vcc: ['VCC'], gnd: ['GND']}, control: 'Tilted'
    },
    line: {
        title: 'IR line sensor', group: 'Sensors', behavior: 'digital',
        terminals: {out: ['OUT'], vcc: ['VCC'], gnd: ['GND']}, control: 'On black line',
        draw: Object.assign({kind: 'module', label: 'LINE'}, modulePins(['VCC', 'GND', 'OUT']))
    },
    digitalSensor: {
        title: 'Digital sensor', group: 'Sensors', behavior: 'digital',
        terminals: {out: ['OUT'], vcc: ['VCC'], gnd: ['GND']},
        draw: Object.assign({kind: 'module', label: 'D-SENS'}, modulePins(['VCC', 'GND', 'OUT']))
    },
    ldr: {
        title: 'Light sensor (LDR)', group: 'Sensors', tag: 'wokwi-photoresistor-sensor', behavior: 'dual',
        activeLow: true, terminals: {out: ['DO'], sig: ['AO'], vcc: ['VCC'], gnd: ['GND']}, control: 'Light',
        invertAnalog: true
    },
    soil: {
        title: 'Soil moisture sensor', group: 'Sensors', behavior: 'analog',
        terminals: {sig: ['AO'], vcc: ['VCC'], gnd: ['GND']}, control: 'Moisture',
        draw: Object.assign({kind: 'module', label: 'SOIL'}, modulePins(['VCC', 'GND', 'AO']))
    },
    gas: {
        title: 'Gas sensor (MQ)', group: 'Sensors', tag: 'wokwi-gas-sensor', behavior: 'dual',
        activeLow: true, terminals: {out: ['DOUT'], sig: ['AOUT'], vcc: ['VCC'], gnd: ['GND']}, control: 'Gas'
    },
    water: {
        title: 'Water level sensor', group: 'Sensors', behavior: 'analog',
        terminals: {sig: ['S'], vcc: ['+'], gnd: ['-']}, control: 'Water level',
        draw: Object.assign({kind: 'module', label: 'WATER'}, modulePins(['S', '+', '-']))
    },
    analogSensor: {
        title: 'Analog sensor', group: 'Sensors', behavior: 'analog',
        terminals: {sig: ['AO'], vcc: ['VCC'], gnd: ['GND']}, control: 'Value',
        draw: Object.assign({kind: 'module', label: 'A-SENS'}, modulePins(['VCC', 'GND', 'AO']))
    },
    lm35: {
        title: 'LM35 temperature', group: 'Sensors', behavior: 'lm35',
        terminals: {sig: ['OUT'], vcc: ['VCC'], gnd: ['GND']},
        draw: {kind: 'lm35', width: 60, height: 80, pins: [
            {name: 'VCC', x: 14, y: 80}, {name: 'OUT', x: 30, y: 80}, {name: 'GND', x: 46, y: 80}]}
    },
    ultrasonic: {
        title: 'Ultrasonic HC-SR04', group: 'Sensors', tag: 'wokwi-hc-sr04', behavior: 'ultrasonic',
        terminals: {trig: ['TRIG'], echo: ['ECHO'], vcc: ['VCC'], gnd: ['GND']}
    },
    dht22: {
        title: 'DHT22 temperature & humidity', group: 'Sensors', tag: 'wokwi-dht22', behavior: 'dht', model: 22,
        terminals: {data: ['SDA'], vcc: ['VCC'], gnd: ['GND']}
    },
    dht11: {
        title: 'DHT11 temperature & humidity', group: 'Sensors', tag: 'wokwi-dht22', behavior: 'dht', model: 11,
        terminals: {data: ['SDA'], vcc: ['VCC'], gnd: ['GND']}
    },
    hc05: {
        title: 'Bluetooth HC-05 / HC-06', group: 'Wireless', behavior: 'uart',
        terminals: {txd: ['TXD'], rxd: ['RXD'], vcc: ['VCC'], gnd: ['GND']},
        draw: Object.assign({kind: 'module', label: 'HC-05', color: '#1f2f8f'},
            modulePins(['VCC', 'GND', 'TXD', 'RXD']))
    }
};

/** Sensor named by the sensor blocks in the generated code ("sensor: ir" comment) -> component type. */
export const SENSOR_KINDS = {
    digital: {
        ir: 'ir', pir: 'pir', touch: 'touch', flame: 'flame', sound: 'sound', rain: 'rain', tilt: 'tilt',
        button: 'button', line: 'line', digital: 'digitalSensor'
    },
    analog: {
        ldr: 'ldr', potentiometer: 'potentiometer', soil: 'soil', gas: 'gas', sound: 'sound', rain: 'rain',
        water: 'water', flame: 'flame', analog: 'analogSensor'
    }
};

export const defaultValues = type => {
    const c = COMPONENTS[type];
    switch (c.behavior) {
    case 'analog':
    case 'dual':
        return {raw: 512, active: false};
    case 'lm35': return {celsius: 25};
    case 'ultrasonic': return {cm: 50};
    case 'dht': return {temp: 25, hum: 60};
    case 'button':
    case 'digital': return {active: false};
    default: return {};
    }
};
