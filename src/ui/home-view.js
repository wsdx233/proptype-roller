const blessed = require('neo-blessed');
const screen = require('./screen');
const { settings } = require('../config');
const { openCommandPalette } = require('./modals');
const { syncInputAfterChange, installStableEndCursor, isSubmitKey, getWrappedLineCount, installRichEditKeys } = require('./input-utils');

const COLORS = {
  bg: '#0d0d0d',
  panel: '#0d0d0d',
  inputBg: '#0d0d0d',
  border: '#555555',
  text: '#cccccc',
  muted: '#b0b0b0',
  accentBlue: '#3b78c2'
};

const LOGO = `██████╗ ██████╗  ██████╗ ████████╗██╗   ██╗██████╗ ███████╗
██╔══██╗██╔══██╗██╔═══██╗╚══██╔══╝╚██╗ ██╔╝██╔══██╗██╔════╝
██████╔╝██████╔╝██║   ██║   ██║    ╚████╔╝ ██████╔╝█████╗  
██╔═══╝ ██╔══██╗██║   ██║   ██║     ╚██╔╝  ██╔═══╝ ██╔══╝  
██║     ██║  ██║╚██████╔╝   ██║      ██║   ██║     ███████╗
╚═╝     ╚═╝  ╚═╝ ╚═════╝    ╚═╝      ╚═╝   ╚═╝     ╚══════╝
{#b0b0b0-fg}                    R  O  L  L  E  R   v1.0.0{/}`;

const COMPACT_LOGO = `{bold}PTROLLER{/bold}  {#b0b0b0-fg}v1.0.0{/}`;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Home View Container Box
const homeView = blessed.box({
  parent: screen,
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  style: {
    bg: COLORS.bg
  }
});

// Centered ASCII Art Title
const logoBox = blessed.box({
  parent: homeView,
  top: 2,
  left: 'center',
  width: 70,
  height: 7,
  content: LOGO,
  tags: true,
  align: 'center',
  style: {
    fg: COLORS.text,
    bg: COLORS.bg,
    bold: true
  }
});

// Prompt Box Wrapper
const inputWrapper = blessed.box({
  parent: homeView,
  top: 11,
  left: 'center',
  width: '70%',
  height: 5,
  border: {
    type: 'double'
  },
  style: {
    bg: COLORS.panel,
    border: {
      fg: COLORS.border
    }
  }
});

// Input area inside the box border.
const inputArea = blessed.box({
  parent: inputWrapper,
  top: 0,
  left: 1,
  right: 1,
  height: 2,
  style: {
    bg: COLORS.inputBg
  }
});

// Multiline input textbox
const promptInput = blessed.textarea({
  parent: inputArea,
  top: 0,
  left: 0,
  right: 0,
  height: '100%',
  inputOnFocus: false,
  mouse: true,
  keys: true,
  scrollable: true,
  style: {
    bg: COLORS.inputBg,
    fg: '#ffffff'
  }
});

const placeholderText = blessed.box({
  parent: inputArea,
  top: 0,
  left: 0,
  right: 0,
  height: 1,
  content: '',
  tags: true,
  style: {
    bg: COLORS.inputBg,
    fg: '#aaaaaa'
  }
});

// Separator between prompt and configuration status.
const inputSeparator = blessed.box({
  parent: inputWrapper,
  top: 0,
  left: 1,
  right: 1,
  height: 1,
  style: {
    fg: COLORS.accentBlue,
    bg: COLORS.panel
  }
});

// Status configuration bar inside promptBox
const statusBar = blessed.box({
  parent: inputWrapper,
  bottom: 0,
  left: 1,
  right: 1,
  height: 1,
  tags: true,
  content: '',
  wrap: false,
  style: {
    bg: COLORS.panel,
    fg: '#b0b0b0'
  }
});

// Bottom Keyboard cues
const shortcutsBar = blessed.box({
  parent: homeView,
  bottom: 3,
  left: 'center',
  width: '70%',
  height: 1,
  tags: true,
  align: 'right',
  content: '{bold}{#3b78c2-fg}Enter{/} newline   {bold}{#3b78c2-fg}ctrl+p{/} settings   {bold}{#3b78c2-fg}ctrl+enter / ctrl+s{/} execute',
  style: {
    fg: COLORS.muted,
    bg: COLORS.bg
  }
});

// Placeholder prompt text management
const placeholder = "Describe the prototype you want to generate... (e.g. 'Build a Kanban board with drag and drop')";
installStableEndCursor(promptInput);
promptInput.setValue('');

function updatePlaceholder() {
  if (promptInput.getValue().length === 0) {
    syncInputAfterChange(promptInput);
    placeholderText.setContent(placeholder);
    placeholderText.show();
  } else {
    placeholderText.hide();
  }
}

function truncateText(value, maxLength) {
  const text = String(value || '');
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1))}…`;
}

function layoutHomeView() {
  const screenWidth = Number(screen.width) || 80;
  const screenHeight = Number(screen.height) || 24;
  const compact = screenWidth < 86 || screenHeight < 22;
  const veryNarrow = screenWidth < 58;
  const inputWidth = clamp(screenWidth - 8, veryNarrow ? 36 : 64, 90);

  const inputAreaWidth = Math.max(10, inputWidth - 5);
  promptInput._areaWidth = inputAreaWidth;
  const inputLines = getWrappedLineCount(promptInput, inputAreaWidth);
  const displayLines = Math.max(2, Math.min(8, inputLines));
  const inputHeight = displayLines + 5;

  const inputTop = compact
    ? clamp(Math.floor(screenHeight / 2) - 3, 3, Math.max(3, screenHeight - inputHeight - 5))
    : clamp(Math.floor(screenHeight / 2) - 1, 10, Math.max(10, screenHeight - inputHeight - 5));

  logoBox.position.top = compact ? 1 : Math.max(2, inputTop - 9);
  logoBox.position.width = compact ? inputWidth : 70;
  logoBox.position.height = compact ? 1 : 7;
  logoBox.setContent(compact ? COMPACT_LOGO : LOGO);

  inputWrapper.position.top = inputTop;
  inputWrapper.position.width = inputWidth;
  inputWrapper.position.height = inputHeight;

  inputArea.position.height = Math.max(1, inputHeight - 5);
  inputSeparator.position.top = displayLines + 1;
  const sepWidth = inputWidth - 2;
  inputSeparator.setContent('-'.repeat(sepWidth));
  statusBar.position.bottom = 0;
  placeholderText.position.height = 1;

  shortcutsBar.position.width = inputWidth;
  shortcutsBar.position.bottom = screenHeight < 16 ? 1 : Math.max(1, screenHeight - inputTop - inputHeight - 2);
  shortcutsBar.setContent(
    veryNarrow
      ? '{bold}{#3b78c2-fg}ctrl+p{/} settings   {bold}{#3b78c2-fg}ctrl+s{/} execute'
      : '{bold}{#3b78c2-fg}Enter{/} newline   {bold}{#3b78c2-fg}ctrl+p{/} settings   {bold}{#3b78c2-fg}ctrl+enter / ctrl+s{/} execute'
  );

  updatePlaceholder();
  updateStatusBar(false);
}

promptInput.on('focus', () => {
  promptInput.style.fg = '#ffffff';
  inputWrapper.style.border.fg = COLORS.accentBlue;
  promptInput.readInput();
  if (promptInput.__done) {
    promptInput.removeListener('blur', promptInput.__done);
  }
  promptInput.__done = () => {}; // Prevent auto-cancellation on blur
  promptInput.on('blur', promptInput.__done);
  updatePlaceholder();
  screen.render();
});

promptInput.on('blur', () => {
  inputWrapper.style.border.fg = COLORS.border;
  updatePlaceholder();
  screen.render();
});

function stripTags(str) {
  return str.replace(/\{[^}]+\}/g, '');
}

// Update Status indicators line
function updateStatusBar(render = true) {
  const width = Math.max(30, Number(inputWrapper.width) || Number(inputWrapper.position.width) || screen.width || 80);
  const modelLimit = width < 72 ? 22 : 32;
  const formatLimit = width < 72 ? 12 : 18;
  const buildSummary = `{#1565c0-fg}{bold}Build{/bold}{/} {#777777-fg}·{/} {#2e7d32-fg}${truncateText(settings.model, modelLimit)}{/} {#6a1b9a-fg}${settings.provider}{/}`;
  const detailSummary = `{#d84315-fg}${settings.thinking}{/} {#777777-fg}·{/} {yellow-fg}${settings.batchSize} agents (${settings.maxParallel} parallel){/} {#777777-fg}·{/} {#00838f-fg}${truncateText(settings.format, formatLimit)}{/}`;
  const items = width < 58 ? [buildSummary] : [buildSummary, detailSummary];

  const leftText = items.join('   ');
  const rightText = `{green-fg}${settings.outputDir}{/}`;
  const leftLen = stripTags(leftText).length;
  const rightLen = stripTags(rightText).length;
  const innerWidth = width - 3; // Keep a 1-char buffer from the right border
  const spacesLimit = innerWidth - leftLen - rightLen;

  let content = leftText;
  if (spacesLimit > 0) {
    content += ' '.repeat(spacesLimit) + rightText;
  } else {
    content += '   ' + rightText;
  }

  statusBar.setContent(content);
  if (render) screen.render();
}

let startExecutionCallback = null;

// Bind key events on textbox via shared utility
installRichEditKeys(promptInput, {
  multiline: true,
  onKeyPress(ch, key) {
    // 1. Submit checks
    if (isSubmitKey(key)) {
      if (startExecutionCallback) {
        startExecutionCallback();
      }
      return true;
    }

    // 2. Settings dialog shortcut
    if (key.ctrl && key.name === 'p') {
      openCommandPalette(updateStatusBar);
      return true;
    }

    // 3. Prevent escape from calling Textarea's default _done(null, null)
    if (key.name === 'escape') {
      return true;
    }
    return false;
  },
  onChange(newVal, newCursor) {
    layoutHomeView();
  }
});

screen.on('resize', () => {
  if (!homeView.hidden) {
    layoutHomeView();
    screen.render();
  }
});

// Set callbacks
function setStartExecutionCallback(cb) {
  startExecutionCallback = cb;
}

function showHomeView() {
  homeView.show();
  layoutHomeView();
  screen.render();
  promptInput.focus();
  promptInput._cursorIndex = (promptInput.value || '').length;
  syncInputAfterChange(promptInput);
}

function hideHomeView() {
  homeView.hide();
  screen.render();
}

module.exports = {
  homeView,
  promptInput,
  placeholder,
  updateStatusBar,
  setStartExecutionCallback,
  showHomeView,
  hideHomeView
};
