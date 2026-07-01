const blessed = require('neo-blessed');
const screen = require('./screen');
const { settings } = require('../config');
const { openCommandPalette } = require('./modals');
const { syncInputAfterChange, installStableEndCursor, isSubmitKey, getWrappedLineCount } = require('./input-utils');

const COLORS = {
  bg: '#0d0d0d',
  panel: '#e0e0e0',
  inputBg: '#eaeaea',
  border: '#333333',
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
  style: {
    bg: COLORS.panel
  }
});

// Input area keeps the textarea and blue focus indicator together.
const inputArea = blessed.box({
  parent: inputWrapper,
  top: 1,
  left: 3,
  right: 2,
  height: 2,
  style: {
    bg: COLORS.inputBg
  }
});

// Blue focus indicator
const focusIndicator = blessed.box({
  parent: inputWrapper,
  top: 0,
  left: 0,
  width: 1,
  height: '100%',
  style: {
    bg: COLORS.accentBlue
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
    fg: '#111111'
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
    fg: '#666666'
  }
});

// Separator between prompt and configuration status.
const inputSeparator = blessed.line({
  parent: inputWrapper,
  top: 0,
  left: 0,
  right: 0,
  orientation: 'horizontal',
  hidden: true,
  style: {
    fg: COLORS.panel,
    bg: COLORS.panel
  }
});

// Status configuration bar inside promptBox
const statusBar = blessed.box({
  parent: inputWrapper,
  bottom: 1,
  left: 3,
  right: 2,
  height: 1,
  tags: true,
  content: '',
  wrap: false,
  style: {
    bg: COLORS.panel,
    fg: '#444444'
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
  content: '{white-fg}{bold}Enter{/bold} newline{/}   {white-fg}{bold}ctrl+p{/bold} settings{/}   {white-fg}{bold}ctrl+enter / ctrl+s{/bold} execute{/}',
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
  const inputLines = getWrappedLineCount(promptInput, inputAreaWidth);
  const displayLines = Math.max(2, Math.min(8, inputLines));
  const inputHeight = displayLines + 3;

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

  inputArea.position.height = Math.max(1, inputHeight - 3);
  focusIndicator.position.height = '100%';
  inputSeparator.position.top = 0;
  statusBar.position.bottom = 1;
  placeholderText.position.height = 1;

  shortcutsBar.position.width = inputWidth;
  shortcutsBar.position.bottom = screenHeight < 16 ? 1 : Math.max(1, screenHeight - inputTop - inputHeight - 2);
  shortcutsBar.setContent(
    veryNarrow
      ? '{white-fg}{bold}ctrl+p{/bold} settings{/}   {white-fg}{bold}ctrl+s{/bold} execute{/}'
      : '{white-fg}{bold}Enter{/bold} newline{/}   {white-fg}{bold}ctrl+p{/bold} settings{/}   {white-fg}{bold}ctrl+enter / ctrl+s{/bold} execute{/}'
  );

  updatePlaceholder();
  updateStatusBar(false);
}

promptInput.on('focus', () => {
  promptInput.style.fg = '#111111';
  promptInput.readInput();
  updatePlaceholder();
  screen.render();
});

promptInput.on('blur', () => {
  updatePlaceholder();
  screen.render();
});

// Update Status indicators line
function updateStatusBar(render = true) {
  const width = Math.max(30, Number(inputWrapper.width) || Number(inputWrapper.position.width) || screen.width || 80);
  const modelLimit = width < 72 ? 22 : 32;
  const formatLimit = width < 72 ? 12 : 18;
  const buildSummary = `{#1565c0-fg}{bold}Build{/bold}{/} {#777777-fg}·{/} {#2e7d32-fg}${truncateText(settings.model, modelLimit)}{/} {#6a1b9a-fg}${settings.provider}{/}`;
  const detailSummary = `{#d84315-fg}${settings.thinking}{/} {#777777-fg}·{/} {#5d4037-fg}${settings.batchSize} agents{/} {#777777-fg}·{/} {#00838f-fg}${truncateText(settings.format, formatLimit)}{/}`;
  const items = width < 58 ? [buildSummary] : [buildSummary, detailSummary];

  statusBar.setContent(items.join('   '));
  if (render) screen.render();
}

// Bind key events on textbox
let startExecutionCallback = null;
const basePromptListener = promptInput._listener;
promptInput._listener = function handlePromptInput(ch, key) {
  if (isSubmitKey(key)) {
    if (startExecutionCallback) {
      startExecutionCallback();
    }
    return;
  }
  if (key && key.ctrl && key.name === 'p') {
    openCommandPalette(updateStatusBar);
    return;
  }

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
