const blessed = require('neo-blessed');
const screen = require('./screen');
const { settings } = require('../config');
const { openCommandPalette } = require('./modals');
const { syncInputAfterChange, installStableEndCursor, isSubmitKey, getWrappedLineCount } = require('./input-utils');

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
  const detailSummary = `{#d84315-fg}${settings.thinking}{/} {#777777-fg}·{/} {yellow-fg}${settings.batchSize} agents{/} {#777777-fg}·{/} {#00838f-fg}${truncateText(settings.format, formatLimit)}{/}`;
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

function updateInputValueAndLayout(input, newVal, newCursorIndex) {
  delete input._clines;
  input.value = newVal;
  input._cursorIndex = newCursorIndex;
  layoutHomeView();
  input.setValue(newVal);
  syncInputAfterChange(input);
  screen.render();
}

// Bind key events on textbox
let startExecutionCallback = null;
const basePromptListener = promptInput._listener;
promptInput._listener = function handlePromptInput(ch, key) {
  if (!key) key = {};

  // 1. Submit checks
  if (isSubmitKey(key)) {
    if (startExecutionCallback) {
      startExecutionCallback();
    }
    return;
  }

  // 2. Settings dialog shortcut
  if (key.ctrl && key.name === 'p') {
    openCommandPalette(updateStatusBar);
    return;
  }

  // Initialize value safety
  if (this.value === undefined || this.value === null) {
    this.value = '';
  }
  if (this._cursorIndex === undefined || this._cursorIndex === null) {
    this._cursorIndex = this.value.length;
  }
  this._cursorIndex = Math.max(0, Math.min(this.value.length, this._cursorIndex));

  const val = this.value;
  const cursor = this._cursorIndex;
  const strWidth = typeof this.strWidth === 'function' ? this.strWidth.bind(this) : (s) => s.length;
  const areaWidth = this._areaWidth || 60;

  // 3. Command routes
  if (key.name === 'left') {
    if (key.ctrl) {
      // Ctrl+Left: Word jump left
      let i = cursor - 1;
      while (i >= 0 && /\s/.test(val[i])) i--;
      while (i >= 0 && !/\s/.test(val[i])) {
        if (i > 0 && /\s/.test(val[i - 1])) break;
        i--;
      }
      this._cursorIndex = Math.max(0, i);
    } else {
      // Left: 1 Char left
      this._cursorIndex = Math.max(0, cursor - 1);
    }
    syncInputAfterChange(this);
    screen.render();
    return;
  }

  if (key.name === 'right') {
    if (key.ctrl) {
      // Ctrl+Right: Word jump right
      let i = cursor;
      while (i < val.length && !/\s/.test(val[i])) i++;
      while (i < val.length && /\s/.test(val[i])) i++;
      this._cursorIndex = Math.min(val.length, i);
    } else {
      // Right: 1 Char right
      this._cursorIndex = Math.min(val.length, cursor + 1);
    }
    syncInputAfterChange(this);
    screen.render();
    return;
  }

  if (key.name === 'up' || key.name === 'down') {
    const { getPhysicalLines } = require('./input-utils');
    const lines = getPhysicalLines(this, areaWidth);
    let curRow = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].charStart <= cursor) {
        curRow = i;
      }
    }
    const curLineInfo = lines[curRow] || { text: '', charStart: 0 };
    const colCharOffset = Math.max(0, cursor - curLineInfo.charStart);
    const colOffset = strWidth(curLineInfo.text.slice(0, colCharOffset));

    let targetRow = key.name === 'up' ? curRow - 1 : curRow + 1;
    if (targetRow >= 0 && targetRow < lines.length) {
      const targetLine = lines[targetRow];
      let targetColCharOffset = 0;
      let accWidth = 0;
      while (targetColCharOffset < targetLine.text.length) {
        const charW = strWidth(targetLine.text[targetColCharOffset]);
        if (accWidth + charW > colOffset) break;
        accWidth += charW;
        targetColCharOffset++;
      }
      this._cursorIndex = targetLine.charStart + targetColCharOffset;
      syncInputAfterChange(this);
      screen.render();
    }
    return;
  }

  if (key.name === 'home') {
    this._cursorIndex = 0;
    syncInputAfterChange(this);
    screen.render();
    return;
  }

  if (key.name === 'end') {
    this._cursorIndex = val.length;
    syncInputAfterChange(this);
    screen.render();
    return;
  }

  if (key.name === 'backspace') {
    if (cursor > 0) {
      updateInputValueAndLayout(this, val.slice(0, cursor - 1) + val.slice(cursor), cursor - 1);
    }
    return;
  }

  if (key.name === 'delete') {
    if (cursor < val.length) {
      updateInputValueAndLayout(this, val.slice(0, cursor) + val.slice(cursor + 1), cursor);
    }
    return;
  }

  if (key.ctrl && key.name === 'w') {
    // Ctrl+W: Delete word back
    if (cursor > 0) {
      let i = cursor - 1;
      while (i >= 0 && /\s/.test(val[i])) i--;
      while (i >= 0 && !/\s/.test(val[i])) i--;
      const deleteStart = i + 1;
      updateInputValueAndLayout(this, val.slice(0, deleteStart) + val.slice(cursor), deleteStart);
    }
    return;
  }

  // 4. Enter to insert newline
  if (key.name === 'enter' || ch === '\n' || ch === '\r') {
    updateInputValueAndLayout(this, val.slice(0, cursor) + '\n' + val.slice(cursor), cursor + 1);
    return;
  }

  // 5. Printable characters
  const isPrintable = ch && !key.ctrl && !key.meta && key.name !== 'escape';
  if (isPrintable) {
    updateInputValueAndLayout(this, val.slice(0, cursor) + ch + val.slice(cursor), cursor + ch.length);
    return;
  }

  // Fallback for everything else
  const oldValue = this.value;
  const result = basePromptListener.call(this, ch, key);
  if (oldValue !== this.value) {
    layoutHomeView();
    syncInputAfterChange(this);
  }
  updatePlaceholder();
  screen.render();
  return result;
};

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
