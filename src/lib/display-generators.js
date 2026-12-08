/**
 * Arduino C++ generators for the PictoBlox-style display categories
 * (venago-vm/src/devices/common/board-extra-blocks.js):
 *
 *  Display Modules            arduino_display_lcd* (arduino_lcd_lcd* on boards with their own Display)
 *                             16x2 LCD, HD44780, 4-bit parallel pins or an I2C backpack (PCF8574)
 *  4x7 Segment Display (U)    arduino_segment_*     TM1637 module
 *  8x8 Dot Matrix Display (U) arduino_dotMatrix_*   MAX7219 module (same code as the first Display blocks)
 *
 * Everything is self-contained (only Wire, which every Arduino core has), so no extra
 * libraries need to be installed.
 */
import {useMatrixPins} from './board-extra-generators';

const LCD_FUNCTIONS = [
    '// 16x2 LCD (HD44780): 4-bit parallel pins, or an I2C backpack (PCF8574).',
    'uint8_t puzzleCodeLcdPins[6] = {3, 5, 6, 9, 10, 11}; // RS, EN, D4, D5, D6, D7',
    'uint8_t puzzleCodeLcdAddress = 0; // I2C address, 0 = parallel pins',
    'uint8_t puzzleCodeLcdBacklight = 0x08;',
    'uint8_t puzzleCodeLcdControl = 0x04; // display on, cursor off, blink off',
    'bool puzzleCodeLcdReady = false;',
    '',
    'void puzzleCodeLcdI2cWrite(uint8_t data) {',
    '  Wire.beginTransmission(puzzleCodeLcdAddress);',
    '  Wire.write(data | puzzleCodeLcdBacklight);',
    '  Wire.endTransmission();',
    '}',
    '',
    'void puzzleCodeLcdNibble(uint8_t nibble, bool rs) {',
    '  if (puzzleCodeLcdAddress) {',
    '    // backpack: P0 RS, P1 RW, P2 EN, P3 backlight, P4-P7 D4-D7',
    '    uint8_t data = (nibble << 4) | (rs ? 0x01 : 0x00);',
    '    puzzleCodeLcdI2cWrite(data | 0x04);',
    '    delayMicroseconds(1);',
    '    puzzleCodeLcdI2cWrite(data);',
    '    delayMicroseconds(50);',
    '  } else {',
    '    digitalWrite(puzzleCodeLcdPins[0], rs ? HIGH : LOW);',
    '    for (uint8_t i = 0; i < 4; i++) digitalWrite(puzzleCodeLcdPins[2 + i], (nibble >> i) & 1);',
    '    digitalWrite(puzzleCodeLcdPins[1], HIGH);',
    '    delayMicroseconds(1);',
    '    digitalWrite(puzzleCodeLcdPins[1], LOW);',
    '    delayMicroseconds(100);',
    '  }',
    '}',
    '',
    'void puzzleCodeLcdSend(uint8_t value, bool rs) {',
    '  puzzleCodeLcdNibble(value >> 4, rs);',
    '  puzzleCodeLcdNibble(value & 0x0F, rs);',
    '  if (!rs && value <= 0x03) delay(2); // clear / home are slow',
    '}',
    '',
    'void puzzleCodeLcdInit() {',
    '  delay(50);',
    '  if (puzzleCodeLcdAddress) {',
    '    Wire.begin();',
    '    puzzleCodeLcdI2cWrite(0);',
    '  } else {',
    '    for (uint8_t i = 0; i < 6; i++) pinMode(puzzleCodeLcdPins[i], OUTPUT);',
    '    digitalWrite(puzzleCodeLcdPins[0], LOW);',
    '    digitalWrite(puzzleCodeLcdPins[1], LOW);',
    '  }',
    '  puzzleCodeLcdNibble(0x03, false);',
    '  delay(5);',
    '  puzzleCodeLcdNibble(0x03, false);',
    '  delayMicroseconds(150);',
    '  puzzleCodeLcdNibble(0x03, false);',
    '  puzzleCodeLcdNibble(0x02, false); // 4-bit mode',
    '  puzzleCodeLcdSend(0x28, false);   // 2 lines, 5x8 dots',
    '  puzzleCodeLcdSend(0x08 | puzzleCodeLcdControl, false);',
    '  puzzleCodeLcdSend(0x01, false);   // clear',
    '  puzzleCodeLcdSend(0x06, false);   // write left to right',
    '  puzzleCodeLcdReady = true;',
    '}',
    '',
    'void puzzleCodeLcdBegin(int rs, int en, int d4, int d5, int d6, int d7) {',
    '  puzzleCodeLcdPins[0] = rs;',
    '  puzzleCodeLcdPins[1] = en;',
    '  puzzleCodeLcdPins[2] = d4;',
    '  puzzleCodeLcdPins[3] = d5;',
    '  puzzleCodeLcdPins[4] = d6;',
    '  puzzleCodeLcdPins[5] = d7;',
    '  puzzleCodeLcdAddress = 0;',
    '  puzzleCodeLcdInit();',
    '}',
    '',
    'void puzzleCodeLcdBeginI2C(uint8_t address) {',
    '  puzzleCodeLcdAddress = address;',
    '  puzzleCodeLcdInit();',
    '}',
    '',
    'void puzzleCodeLcdSetCursor(int column, int row) {',
    '  if (!puzzleCodeLcdReady) return;',
    '  column = constrain(column, 1, 16) - 1;',
    '  row = constrain(row, 1, 2) - 1;',
    '  puzzleCodeLcdSend(0x80 | (column + row * 0x40), false);',
    '}',
    '',
    'void puzzleCodeLcdWrite(String text) {',
    '  if (!puzzleCodeLcdReady) return;',
    '  for (unsigned int i = 0; i < text.length(); i++) puzzleCodeLcdSend(text[i], true);',
    '}',
    '',
    'void puzzleCodeLcdClear() {',
    '  if (puzzleCodeLcdReady) puzzleCodeLcdSend(0x01, false);',
    '}',
    '',
    '// 0 blink, 1 no blink, 2 cursor, 3 no cursor, 4 display on, 5 display off,',
    '// 6 scroll left, 7 scroll right, 8 backlight on, 9 backlight off',
    'void puzzleCodeLcdMode(int mode) {',
    '  if (!puzzleCodeLcdReady) return;',
    '  switch (mode) {',
    '    case 0: puzzleCodeLcdControl |= 0x01; break;',
    '    case 1: puzzleCodeLcdControl &= ~0x01; break;',
    '    case 2: puzzleCodeLcdControl |= 0x02; break;',
    '    case 3: puzzleCodeLcdControl &= ~0x02; break;',
    '    case 4: puzzleCodeLcdControl |= 0x04; break;',
    '    case 5: puzzleCodeLcdControl &= ~0x04; break;',
    '    case 6: puzzleCodeLcdSend(0x18, false); return;',
    '    case 7: puzzleCodeLcdSend(0x1C, false); return;',
    '    case 8: puzzleCodeLcdBacklight = 0x08; if (puzzleCodeLcdAddress) puzzleCodeLcdI2cWrite(0); return;',
    '    case 9: puzzleCodeLcdBacklight = 0x00; if (puzzleCodeLcdAddress) puzzleCodeLcdI2cWrite(0); return;',
    '  }',
    '  puzzleCodeLcdSend(0x08 | puzzleCodeLcdControl, false);',
    '}'
].join('\n');

const LCD_MODES = ['blink', 'noBlink', 'cursor', 'noCursor', 'display', 'noDisplay', 'scrollLeft', 'scrollRight',
    'backlight', 'noBacklight'];

const SEGMENT_FUNCTIONS = [
    '// TM1637 4-digit 7-segment display (2-wire: CLK and DIO, open drain).',
    'uint8_t puzzleCodeTmClk = 3;',
    'uint8_t puzzleCodeTmDio = 5;',
    'uint8_t puzzleCodeTmDigits[4] = {0, 0, 0, 0};',
    'const uint8_t puzzleCodeTmFont[10] = {0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F};',
    '',
    'void puzzleCodeTmLine(uint8_t pin, bool high) {',
    '  if (high) {',
    '    pinMode(pin, INPUT_PULLUP);',
    '  } else {',
    '    pinMode(pin, OUTPUT);',
    '    digitalWrite(pin, LOW);',
    '  }',
    '  delayMicroseconds(50);',
    '}',
    '',
    'void puzzleCodeTmStart() {',
    '  puzzleCodeTmLine(puzzleCodeTmClk, true);',
    '  puzzleCodeTmLine(puzzleCodeTmDio, true);',
    '  puzzleCodeTmLine(puzzleCodeTmDio, false);',
    '}',
    '',
    'void puzzleCodeTmStop() {',
    '  puzzleCodeTmLine(puzzleCodeTmClk, false);',
    '  puzzleCodeTmLine(puzzleCodeTmDio, false);',
    '  puzzleCodeTmLine(puzzleCodeTmClk, true);',
    '  puzzleCodeTmLine(puzzleCodeTmDio, true);',
    '}',
    '',
    'void puzzleCodeTmByte(uint8_t value) {',
    '  for (uint8_t i = 0; i < 8; i++) {',
    '    puzzleCodeTmLine(puzzleCodeTmClk, false);',
    '    puzzleCodeTmLine(puzzleCodeTmDio, value & 0x01);',
    '    puzzleCodeTmLine(puzzleCodeTmClk, true);',
    '    value >>= 1;',
    '  }',
    '  puzzleCodeTmLine(puzzleCodeTmClk, false); // acknowledge bit',
    '  puzzleCodeTmLine(puzzleCodeTmDio, true);',
    '  puzzleCodeTmLine(puzzleCodeTmClk, true);',
    '  puzzleCodeTmLine(puzzleCodeTmClk, false);',
    '}',
    '',
    'void puzzleCodeTmRefresh() {',
    '  puzzleCodeTmStart();',
    '  puzzleCodeTmByte(0x40); // write, auto address',
    '  puzzleCodeTmStop();',
    '  puzzleCodeTmStart();',
    '  puzzleCodeTmByte(0xC0); // first digit',
    '  for (uint8_t i = 0; i < 4; i++) puzzleCodeTmByte(puzzleCodeTmDigits[i]);',
    '  puzzleCodeTmStop();',
    '  puzzleCodeTmStart();',
    '  puzzleCodeTmByte(0x8F); // display on, full brightness',
    '  puzzleCodeTmStop();',
    '}',
    '',
    'void puzzleCodeTmBegin(int clk, int dio) {',
    '  puzzleCodeTmClk = clk;',
    '  puzzleCodeTmDio = dio;',
    '  for (uint8_t i = 0; i < 4; i++) puzzleCodeTmDigits[i] = 0;',
    '  puzzleCodeTmRefresh();',
    '}',
    '',
    '// Show a number in `length` digits starting at digit `position` (1 = left).',
    'void puzzleCodeTmShow(long number, int length, int position, bool colon, bool leadingZeros) {',
    '  length = constrain(length, 1, 4);',
    '  position = constrain(position, 1, 4);',
    '  bool negative = number < 0;',
    '  unsigned long n = negative ? -number : number;',
    '  int first = position - 1;',
    '  int last = min(first + length - 1, 3);',
    '  bool minusDone = !negative;',
    '  for (int i = last; i >= first; i--) {',
    '    if (n > 0 || i == last || leadingZeros) {',
    '      puzzleCodeTmDigits[i] = puzzleCodeTmFont[n % 10];',
    '      n /= 10;',
    '    } else if (!minusDone) {',
    "      puzzleCodeTmDigits[i] = 0x40; // '-'",
    '      minusDone = true;',
    '    } else {',
    '      puzzleCodeTmDigits[i] = 0;',
    '    }',
    '  }',
    '  if (colon) puzzleCodeTmDigits[1] |= 0x80;',
    '  else puzzleCodeTmDigits[1] &= ~0x80;',
    '  puzzleCodeTmRefresh();',
    '}',
    '',
    'void puzzleCodeTmClear() {',
    '  for (uint8_t i = 0; i < 4; i++) puzzleCodeTmDigits[i] = 0;',
    '  puzzleCodeTmRefresh();',
    '}'
].join('\n');

const registerArduino = Arduino => {
    const field = (block, name, fallback) => block.getFieldValue(name) || fallback;
    const value = (block, name, fallback) =>
        Arduino.valueToCode(block, name, Arduino.ORDER_NONE) || fallback;
    const useLcd = () => {
        Arduino.includes_.include_wire = '#include <Wire.h>';
        Arduino.definitions_.puzzlecode_lcd = LCD_FUNCTIONS;
    };

    const lcd = {
        lcdBegin: block => {
            useLcd();
            const pins = ['RS', 'EN', 'D4', 'D5', 'D6', 'D7'].map((name, i) =>
                field(block, name, ['3', '5', '6', '9', '10', '11'][i]));
            return `puzzleCodeLcdBegin(${pins.join(', ')});\n`;
        },
        lcdBeginI2C: block => {
            useLcd();
            const raw = String(value(block, 'ADDRESS', '"0x27"')).replace(/^"|"$/g, '')
                .trim();
            // "0x27" / "39" typed in the box, or any number expression.
            const address = /^(0x[0-9a-f]+|\d+)$/i.test(raw) ? raw : `(${value(block, 'ADDRESS', '0x27')})`;
            return `puzzleCodeLcdBeginI2C(${address});\n`;
        },
        lcdSetCursor: block => {
            useLcd();
            return `puzzleCodeLcdSetCursor(${field(block, 'COLUMN', '1')}, ${field(block, 'ROW', '1')});\n`;
        },
        lcdWrite: block => {
            useLcd();
            return `puzzleCodeLcdWrite(String(${value(block, 'TEXT', '""')}));\n`;
        },
        lcdClear: () => {
            useLcd();
            return 'puzzleCodeLcdClear();\n';
        },
        lcdMode: block => {
            useLcd();
            const mode = Math.max(0, LCD_MODES.indexOf(field(block, 'MODE', 'blink')));
            return `puzzleCodeLcdMode(${mode}); // ${LCD_MODES[mode]}\n`;
        }
    };
    Object.keys(lcd).forEach(name => {
        Arduino[`arduino_display_${name}`] = lcd[name];
        Arduino[`arduino_lcd_${name}`] = lcd[name];
    });

    Arduino.arduino_segment_segmentBegin = block => {
        Arduino.definitions_.puzzlecode_tm1637 = SEGMENT_FUNCTIONS;
        return `puzzleCodeTmBegin(${field(block, 'CLK', '3')}, ${field(block, 'DIO', '5')});\n`;
    };
    Arduino.arduino_segment_segmentShow = block => {
        Arduino.definitions_.puzzlecode_tm1637 = SEGMENT_FUNCTIONS;
        const colon = field(block, 'COLON', 'without') === 'with' ? 'true' : 'false';
        const zeros = field(block, 'ZEROS', 'without') === 'with' ? 'true' : 'false';
        return `puzzleCodeTmShow((long)(${value(block, 'NUMBER', '0')}), ${field(block, 'LENGTH', '4')}, ` +
            `${field(block, 'POSITION', '1')}, ${colon}, ${zeros});\n`;
    };
    Arduino.arduino_segment_segmentClear = () => {
        Arduino.definitions_.puzzlecode_tm1637 = SEGMENT_FUNCTIONS;
        return 'puzzleCodeTmClear();\n';
    };

    // Same MAX7219 code as the first Display blocks (fields DIN / CS / CLK and VALUE).
    Arduino.arduino_dotMatrix_matrixBegin = block => Arduino.arduino_display_ledMatrixSetup(block);
    Arduino.arduino_dotMatrix_matrixShow = block => Arduino.arduino_display_ledMatrixShowImage(block);
    Arduino.arduino_dotMatrix_matrixLed = block => {
        useMatrixPins(Arduino, '3', '5', '6', false);
        const on = field(block, 'STATE', 'on') === 'off' ? 'false' : 'true';
        return `puzzleCodeMxPixel(${field(block, 'COLUMN', '1')} - 1, ${field(block, 'ROW', '1')} - 1, ${on});\n`;
    };

    // The segment and dot matrix blocks live in the Display Modules category
    // (arduino_display_*, or arduino_lcd_* on boards with their own Display).
    ['segmentBegin', 'segmentShow', 'segmentClear'].forEach(name => {
        Arduino[`arduino_display_${name}`] = Arduino[`arduino_segment_${name}`];
        Arduino[`arduino_lcd_${name}`] = Arduino[`arduino_segment_${name}`];
    });
    ['matrixBegin', 'matrixShow', 'matrixLed'].forEach(name => {
        Arduino[`arduino_display_${name}`] = Arduino[`arduino_dotMatrix_${name}`];
        Arduino[`arduino_lcd_${name}`] = Arduino[`arduino_dotMatrix_${name}`];
    });
};

/**
 * Register the display generators on a ScratchBlocks instance. Safe to call repeatedly.
 * Needs registerBoardExtraGenerators first (the dot matrix blocks reuse its MAX7219 code).
 * @param {object} ScratchBlocks - the openblock-blocks instance used by the workspace.
 * @return {object} the same ScratchBlocks instance.
 */
const registerDisplayGenerators = ScratchBlocks => {
    if (ScratchBlocks && ScratchBlocks.Arduino && !ScratchBlocks.Arduino.arduino_segment_segmentBegin) {
        registerArduino(ScratchBlocks.Arduino);
    }
    return ScratchBlocks;
};

export default registerDisplayGenerators;
