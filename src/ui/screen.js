const blessed = require('neo-blessed');

// Monkey patch to support double-line borders
const originalRender = blessed.element.prototype.render;
blessed.element.prototype.render = function() {
  const isDouble = this.border && this.border.type === 'double';
  if (isDouble) {
    this.border.type = 'line';
  }
  
  const result = originalRender.apply(this, arguments);
  
  if (isDouble) {
    this.border.type = 'double';
    
    const coords = this._getCoords(true);
    if (coords) {
      const lines = this.screen.lines;
      const xi = coords.xi;
      const xl = coords.xl;
      const yi = coords.yi;
      const yl = coords.yl;

      const mapping = {
        '┌': '╔',
        '┐': '╗',
        '└': '╚',
        '┘': '╝',
        '─': '═',
        '│': '║',
        '\u250c': '\u2554',
        '\u2510': '\u2557',
        '\u2514': '\u255a',
        '\u2518': '\u255d',
        '\u2500': '\u2550',
        '\u2502': '\u2551'
      };

      for (const y of [yi, yl - 1]) {
        if (lines[y]) {
          for (let x = xi; x < xl; x++) {
            const cell = lines[y][x];
            if (cell && mapping[cell[1]]) {
              cell[1] = mapping[cell[1]];
              lines[y].dirty = true;
            }
          }
        }
      }

      for (let y = yi; y < yl; y++) {
        if (lines[y]) {
          for (const x of [xi, xl - 1]) {
            const cell = lines[y][x];
            if (cell && mapping[cell[1]]) {
              cell[1] = mapping[cell[1]];
              lines[y].dirty = true;
            }
          }
        }
      }
    }
  }
  return result;
};

const screen = blessed.screen({
  smartCSR: true,
  fullUnicode: true,
  forceUnicode: true,
  title: 'PTROLLER - Prototype Roller',
  ignoreLocked: ['C-c']
});

screen.key(['C-c'], () => {
  process.exit(0);
});

// Manage hard kill on SIGINT
process.on('SIGINT', () => {
  process.exit(0);
});

module.exports = screen;
