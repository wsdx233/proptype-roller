const blessed = require('neo-blessed');
const screen = require('./screen');
const { settings, updateSettings } = require('../config');
const { syncInputAfterChange, installStableEndCursor, isSubmitKey, installRichEditKeys } = require('./input-utils');

const HINT_STYLE = {
  fg: '#f2cc60',
  bg: '#111111',
  bold: true
};

// Simple confirmation overlay dialog
function showConfirmDialog(title, message, callback, options = {}) {
  const prevFocus = screen.focused;

  const modal = blessed.box({
    parent: screen,
    top: 'center',
    left: 'center',
    width: 50,
    height: 7,
    keys: true,
    border: { type: 'line' },
    label: ` ${title} `,
    style: {
      border: { fg: '#e74c3c' },
      bg: '#111111'
    }
  });

  blessed.box({
    parent: modal,
    top: 1,
    left: 2,
    width: 44,
    height: 2,
    content: message,
    tags: true
  });

  blessed.box({
    parent: modal,
    top: 3,
    left: 2,
    width: 44,
    height: 1,
    content: options.hint || 'Y confirm  ·  N / Esc cancel',
    tags: false,
    style: HINT_STYLE
  });

  screen.append(modal);
  screen.render();
  modal.focus();

  let handled = false;
  const handleKey = (ch, key) => {
    if (handled || !key) return;
    if (key.name === 'y') {
      handled = true;
      cleanup();
      callback(true);
    } else if (key.name === 'n') {
      handled = true;
      cleanup();
      callback(false);
    } else if (key.name === 'escape') {
      handled = true;
      cleanup();
      callback(options.escapeValue !== undefined ? options.escapeValue : false);
    }
  };

  screen.on('keypress', handleKey);
  modal.on('keypress', handleKey);

  function cleanup() {
    screen.removeListener('keypress', handleKey);
    modal.removeListener('keypress', handleKey);
    modal.destroy();
    if (prevFocus) prevFocus.focus();
    screen.render();
  }
}

// Text Input Overlay Dialog
function showTextInput(title, defaultValue, callback) {
  const prevFocus = screen.focused;

  const modal = blessed.box({
    parent: screen,
    top: 'center',
    left: 'center',
    width: 50,
    height: 7,
    border: { type: 'line' },
    label: ` ${title} `,
    style: {
      border: { fg: '#f2cc60' },
      bg: '#111111'
    }
  });

  const textbox = blessed.textbox({
    parent: modal,
    top: 1,
    left: 2,
    width: 44,
    height: 1,
    inputOnFocus: true,
    value: defaultValue,
    style: {
      bg: '#1f1f1f',
      fg: '#ffffff'
    }
  });
  installStableEndCursor(textbox);

  blessed.box({
    parent: modal,
    top: 3,
    left: 2,
    width: 44,
    height: 1,
    content: 'Enter / Ctrl+Enter save  ·  Esc cancel',
    tags: false,
    style: HINT_STYLE
  });

  screen.append(modal);
  textbox.focus();
  textbox.readInput(); // Force textbox elements to capture terminal typing
  if (textbox.__done) {
    textbox.removeListener('blur', textbox.__done);
  }
  textbox.__done = () => {}; // Prevent auto-cancellation on blur
  textbox.on('blur', textbox.__done);
  screen.render();

  installRichEditKeys(textbox, {
    multiline: false,
    onKeyPress(ch, key) {
      if (key.name === 'enter' || isSubmitKey(key)) {
        this._done(null, this.value);
        return true;
      }
      if (key.name === 'escape') {
        if (this.value !== defaultValue) {
          showConfirmDialog(
            'Unsaved Changes',
            'Save changes before closing?',
            (save) => {
              if (save === true) {
                this._done(null, this.value);
              } else if (save === false) {
                this._done(null, null);
              } else {
                textbox.focus();
                textbox.readInput();
                screen.render();
              }
            },
            {
              hint: 'Y save  ·  N discard  ·  Esc keep editing',
              escapeValue: null
            }
          );
        } else {
          this._done(null, null);
        }
        return true;
      }
      return false;
    }
  });

  textbox.on('submit', (value) => {
    cleanup();
    callback(value);
  });

  textbox.on('cancel', () => {
    cleanup();
    callback(null);
  });

  function cleanup() {
    modal.destroy();
    if (prevFocus) prevFocus.focus();
    screen.render();
  }
}

// Check/Select Option List Overlay Dialog
function showListSelector(title, options, callback) {
  const prevFocus = screen.focused;

  const modal = blessed.box({
    parent: screen,
    top: 'center',
    left: 'center',
    width: 50,
    height: Math.min(options.length + 4, 15),
    border: { type: 'line' },
    label: ` ${title} `,
    style: {
      border: { fg: '#f2cc60' },
      bg: '#111111'
    }
  });

  const list = blessed.list({
    parent: modal,
    top: 1,
    left: 2,
    width: 44,
    height: '100%-4',
    keys: true,
    mouse: true,
    items: options,
    style: {
      selected: {
        bg: '#222222',
        fg: '#f2cc60',
        bold: true
      }
    }
  });

  blessed.box({
    parent: modal,
    top: '100%-3',
    left: 2,
    width: 44,
    height: 1,
    content: 'Enter select  ·  Esc cancel',
    tags: false,
    style: HINT_STYLE
  });

  screen.append(modal);
  list.focus();
  screen.render();

  list.on('select', (item, index) => {
    cleanup();
    callback(options[index]);
  });

  list.on('cancel', () => {
    cleanup();
    callback(null);
  });

  function cleanup() {
    modal.destroy();
    if (prevFocus) prevFocus.focus();
    screen.render();
  }
}

// Command Palette Modal Dialog
function openCommandPalette(onUpdate) {
  const prevFocus = screen.focused;

  const modal = blessed.box({
    parent: screen,
    top: 'center',
    left: 'center',
    width: 60,
    height: 11,
    border: { type: 'line' },
    label: ' Commands ',
    style: {
      border: { fg: '#4a90e2' },
      bg: '#111111'
    }
  });

  const getItems = () => [
    `Set Provider...        (${settings.provider})`,
    `Set Model...           (${settings.model})`,
    `Set Thinking Level...  (${settings.thinking})`,
    `Set Batch Size (N)...  (${settings.batchSize})`,
    `Set Max Parallel (P)... (${settings.maxParallel})`,
    `Set Output Dir...      (${settings.outputDir})`,
    `Set Output Format...   (${settings.format})`
  ];

  const list = blessed.list({
    parent: modal,
    top: 1,
    left: 2,
    width: 54,
    height: 7,
    keys: true,
    mouse: true,
    items: getItems(),
    style: {
      selected: {
        bg: '#222222',
        fg: '#4a90e2',
        bold: true
      }
    }
  });

  blessed.box({
    parent: modal,
    top: 8,
    left: 2,
    width: 54,
    height: 1,
    content: 'Enter edit  ·  Esc close settings',
    tags: false,
    style: HINT_STYLE
  });

  screen.append(modal);
  list.focus();
  screen.render();

  const closePalette = () => {
    modal.destroy();
    if (prevFocus) prevFocus.focus();
    screen.render();
  };

  const returnToPalette = () => {
    list.setItems(getItems());
    modal.show();
    list.focus();
    screen.render();
  };

  list.on('cancel', () => {
    closePalette();
  });

  list.on('select', (item, index) => {
    // Hide parent modal instead of destroying to keep focus history tree clean
    modal.hide();
    screen.render();

    if (index === 0) {
      const providersList = [
        'am', 'google', 'context', 'GLM', 'ikun_cca', 'modal', 'S2A', 'WC', 'WCC', 'openai', 'anthropic', 'Enter custom provider...'
      ];
      showListSelector('Select Provider', providersList, (selected) => {
        if (selected) {
          if (selected === 'Enter custom provider...') {
            showTextInput('Custom Provider', settings.provider, (customVal) => {
              if (customVal !== null && customVal.trim() !== '') {
                updateSettings({ provider: customVal.trim() });
                onUpdate();
              }
              returnToPalette();
            });
          } else {
            updateSettings({ provider: selected });
            onUpdate();
            returnToPalette();
          }
        } else {
          returnToPalette();
        }
      });
    } else if (index === 1) {
      const modelOptions = [
        'gemini-3.5-flash-low', 'gemini-3.1-pro-preview', 'gemini-3.1-flash-lite-preview', 'gemini-2.5-pro', 'gemini-2.5-flash', 'claude-opus-4.8', 'gpt-5.5', 'glm-5.2', 'Enter custom model...'
      ];
      showListSelector('Select Model', modelOptions, (selected) => {
        if (selected) {
          if (selected === 'Enter custom model...') {
            showTextInput('Custom Model', settings.model, (customVal) => {
              if (customVal !== null && customVal.trim() !== '') {
                updateSettings({ model: customVal.trim() });
                onUpdate();
              }
              returnToPalette();
            });
          } else {
            updateSettings({ model: selected });
            onUpdate();
            returnToPalette();
          }
        } else {
          returnToPalette();
        }
      });
    } else if (index === 2) {
      const intensityList = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'];
      showListSelector('Select Thinking Level', intensityList, (selected) => {
        if (selected) {
          updateSettings({ thinking: selected });
          onUpdate();
        }
        returnToPalette();
      });
    } else if (index === 3) {
      showTextInput('Enter Batch Size (N)', String(settings.batchSize), (value) => {
        if (value !== null) {
          const num = parseInt(value, 10);
          if (!isNaN(num) && num > 0) {
            updateSettings({ batchSize: num });
            onUpdate();
          }
        }
        returnToPalette();
      });
    } else if (index === 4) {
      showTextInput('Enter Max Parallel (P)', String(settings.maxParallel), (value) => {
        if (value !== null) {
          const num = parseInt(value, 10);
          if (!isNaN(num) && num > 0) {
            updateSettings({ maxParallel: num });
            onUpdate();
          }
        }
        returnToPalette();
      });
    } else if (index === 5) {
      showTextInput('Enter Output Directory', settings.outputDir, (value) => {
        if (value !== null && value.trim() !== '') {
          updateSettings({ outputDir: value.trim() });
          onUpdate();
        }
        returnToPalette();
      });
    } else if (index === 6) {
      const formatsList = [
        'React/TSX', 'HTML/CSS/JS', 'Vue/TS', 'Python/Flask', 'Node/Express', 'Enter custom format...'
      ];
      showListSelector('Select Format', formatsList, (selected) => {
        if (selected) {
          if (selected === 'Enter custom format...') {
            showTextInput('Custom Format', settings.format, (customVal) => {
              if (customVal !== null && customVal.trim() !== '') {
                updateSettings({ format: customVal.trim() });
                onUpdate();
              }
              returnToPalette();
            });
          } else {
            updateSettings({ format: selected });
            onUpdate();
            returnToPalette();
          }
        } else {
          returnToPalette();
        }
      });
    }
  });
}

module.exports = {
  showConfirmDialog,
  showTextInput,
  showListSelector,
  openCommandPalette
};
