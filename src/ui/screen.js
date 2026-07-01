const blessed = require('neo-blessed');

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
