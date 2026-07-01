function resetInputScroll(input) {
  if (!input) return;
  input.childBase = 0;
  input.childOffset = 0;
  if (typeof input.resetScroll === 'function') {
    input.resetScroll();
  }
}

function getPhysicalLines(input, width) {
  const value = String(input.value || '');
  const paragraphs = value.split('\n');
  const lines = [];
  let charOffset = 0;
  const strWidth = typeof input.strWidth === 'function' ? input.strWidth.bind(input) : (s) => s.length;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const p = paragraphs[pIdx];
    if (p === '') {
      lines.push({ text: '', pIndex: pIdx, charStart: charOffset });
      charOffset += 1;
      continue;
    }

    let currentLine = '';
    let currentWidth = 0;
    let lineStartIndex = charOffset;

    for (let charIdx = 0; charIdx < p.length; charIdx++) {
      const char = p[charIdx];
      const charW = strWidth(char);
      if (currentWidth + charW > width && currentLine !== '') {
        lines.push({ text: currentLine, pIndex: pIdx, charStart: lineStartIndex });
        lineStartIndex += currentLine.length;
        currentLine = char;
        currentWidth = charW;
      } else {
        currentLine += char;
        currentWidth += charW;
      }
    }
    if (currentLine !== '') {
      lines.push({ text: currentLine, pIndex: pIdx, charStart: lineStartIndex });
    }
    charOffset += p.length + 1;
  }
  return lines;
}

function sanitizeCursorIndex(input) {
  if (!input) return;
  const val = String(input.value || '');
  if (input._cursorIndex === undefined || input._cursorIndex === null) {
    input._cursorIndex = val.length;
  }
  input._cursorIndex = Math.max(0, Math.min(val.length, input._cursorIndex));
}

function moveCursorToInputEnd(input, get) {
  if (!input || input.screen.focused !== input) return;

  const lpos = get ? input.lpos : input._getCoords();
  if (!lpos) return;

  sanitizeCursorIndex(input);
  const width = input._areaWidth || Math.max(10, (lpos.xl - lpos.xi) - input.iheight);
  const lines = getPhysicalLines(input, width);
  const cursorIndex = input._cursorIndex;

  let cursorRow = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].charStart <= cursorIndex) {
      cursorRow = i;
    }
  }

  const currentLineInfo = lines[cursorRow] || { text: '', charStart: 0 };
  const colCharOffset = Math.max(0, cursorIndex - currentLineInfo.charStart);
  const strWidth = typeof input.strWidth === 'function' ? input.strWidth.bind(input) : (s) => s.length;
  const cursorCol = strWidth(currentLineInfo.text.slice(0, colCharOffset));

  const visibleHeight = Math.max(1, (lpos.yl - lpos.yi) - input.iheight);

  if (cursorRow < (input.childBase || 0)) {
    input.childBase = cursorRow;
  } else if (cursorRow >= (input.childBase || 0) + visibleHeight) {
    input.childBase = cursorRow - visibleHeight + 1;
  }
  const base = input.childBase || 0;
  const relativeRow = cursorRow - base;

  const cx = lpos.xi + input.ileft + cursorCol;
  const cy = lpos.yi + input.itop + relativeRow;

  input.screen.program.cup(cy, cx);
}

function installStableEndCursor(input) {
  if (!input || input.__stableEndCursorInstalled) return;
  input.__stableEndCursorInstalled = true;
  input.__nativeUpdateCursor = input._updateCursor;
  if (input.__updateCursor) {
    input.removeListener('resize', input.__updateCursor);
    input.removeListener('move', input.__updateCursor);
  }
  input._updateCursor = function stableEndCursor(get) {
    moveCursorToInputEnd(this, get);
  };
  input.__updateCursor = input._updateCursor.bind(input);
  input.on('resize', input.__updateCursor);
  input.on('move', input.__updateCursor);
}

function syncInputAfterChange(input) {
  if (!input) return;
  if (!input.value) {
    resetInputScroll(input);
    if (typeof input.setValue === 'function') {
      input.setValue('');
    } else if (typeof input.setContent === 'function') {
      input.setContent('');
    }
  }
  moveCursorToInputEnd(input);
}

function isSubmitKey(key) {
  if (!key) return false;
  return Boolean(
    (key.ctrl && key.name === 'enter') ||
    (key.name === 'linefeed') ||
    (key.ctrl && key.name === 's')
  );
}

function getWrappedLineCount(input, width) {
  if (!input) return 1;
  if (Array.isArray(input._clines) && input._clines.length > 0) {
    return input._clines.length;
  }
  return Math.max(1, getPhysicalLines(input, width).length);
}

function installRichEditKeys(input, options = {}) {
  const {
    multiline = false,
    onKeyPress,
    onChange
  } = options;

  // Initialize value safety
  if (input.value === undefined || input.value === null) {
    input.value = '';
  }
  if (input._cursorIndex === undefined || input._cursorIndex === null) {
    input._cursorIndex = input.value.length;
  }
  input._cursorIndex = Math.max(0, Math.min(input.value.length, input._cursorIndex));

  const baseListener = input._listener;

  const updateVal = (newVal, newCursor) => {
    delete input._clines;
    input.value = newVal;
    input._cursorIndex = newCursor;
    if (onChange) {
      onChange(newVal, newCursor);
    }
    input.setValue(newVal);
    syncInputAfterChange(input);
    input.screen.render();
  };

  input._listener = function(ch, key) {
    if (!key) key = {};

    // 1. Custom key handler hook (e.g. submit, escape or custom shortcuts)
    if (onKeyPress) {
      const handled = onKeyPress.call(this, ch, key);
      if (handled) return;
    }

    if (key.name === 'return') {
      return;
    }

    const val = this.value || '';
    let cursor = this._cursorIndex !== undefined ? this._cursorIndex : val.length;
    cursor = Math.max(0, Math.min(val.length, cursor));
    this._cursorIndex = cursor;

    const strWidth = typeof this.strWidth === 'function' ? this.strWidth.bind(this) : (s) => s.length;
    
    // Compute areaWidth
    const lpos = this._getCoords();
    const areaWidth = this._areaWidth || (lpos ? Math.max(10, (lpos.xl - lpos.xi) - this.iheight) : 60);

    // 2. Arrows (Left, Right, Up, Down)
    if (key.name === 'left') {
      if (key.ctrl) {
        // Ctrl+Left: Word jump left
        let i = this._cursorIndex - 1;
        while (i >= 0 && /\s/.test(val[i])) i--;
        while (i >= 0 && !/\s/.test(val[i])) {
          if (i > 0 && /\s/.test(val[i - 1])) break;
          i--;
        }
        this._cursorIndex = Math.max(0, i);
      } else {
        // Left: 1 Char left
        this._cursorIndex = Math.max(0, this._cursorIndex - 1);
      }
      syncInputAfterChange(this);
      this.screen.render();
      return;
    }

    if (key.name === 'right') {
      if (key.ctrl) {
        // Ctrl+Right: Word jump right
        let i = this._cursorIndex;
        while (i < val.length && !/\s/.test(val[i])) i++;
        while (i < val.length && /\s/.test(val[i])) i++;
        this._cursorIndex = Math.min(val.length, i);
      } else {
        // Right: 1 Char right
        this._cursorIndex = Math.min(val.length, this._cursorIndex + 1);
      }
      syncInputAfterChange(this);
      this.screen.render();
      return;
    }

    if (multiline && (key.name === 'up' || key.name === 'down')) {
      const lines = getPhysicalLines(this, areaWidth);
      let curRow = 0;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].charStart <= this._cursorIndex) {
          curRow = i;
        }
      }
      const curLineInfo = lines[curRow] || { text: '', charStart: 0 };
      const colCharOffset = Math.max(0, this._cursorIndex - curLineInfo.charStart);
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
        this.screen.render();
      }
      return;
    }

    // 3. Home / End
    if (key.name === 'home') {
      this._cursorIndex = 0;
      syncInputAfterChange(this);
      this.screen.render();
      return;
    }

    if (key.name === 'end') {
      this._cursorIndex = val.length;
      syncInputAfterChange(this);
      this.screen.render();
      return;
    }

    // 4. Backspace
    if (key.name === 'backspace') {
      if (this._cursorIndex > 0) {
        updateVal(val.slice(0, this._cursorIndex - 1) + val.slice(this._cursorIndex), this._cursorIndex - 1);
      }
      return;
    }

    // 5. Delete
    if (key.name === 'delete') {
      if (this._cursorIndex < val.length) {
        updateVal(val.slice(0, this._cursorIndex) + val.slice(this._cursorIndex + 1), this._cursorIndex);
      }
      return;
    }

    // 6. Ctrl+W (Delete word back)
    if (key.ctrl && key.name === 'w') {
      if (this._cursorIndex > 0) {
        let i = this._cursorIndex - 1;
        while (i >= 0 && /\s/.test(val[i])) i--;
        while (i >= 0 && !/\s/.test(val[i])) i--;
        const deleteStart = i + 1;
        updateVal(val.slice(0, deleteStart) + val.slice(this._cursorIndex), deleteStart);
      }
      return;
    }

    // 7. Enter (Insert newline in multiline mode)
    if (multiline && (key.name === 'enter' || ch === '\n')) {
      updateVal(val.slice(0, this._cursorIndex) + '\n' + val.slice(this._cursorIndex), this._cursorIndex + 1);
      return;
    }

    // 8. Printable normal characters (exclude control/meta keys and escapes)
    const isPrintable = ch && !key.ctrl && !key.meta && key.name !== 'escape';
    if (isPrintable) {
      updateVal(val.slice(0, this._cursorIndex) + ch + val.slice(this._cursorIndex), this._cursorIndex + ch.length);
      return;
    }

    // 9. Fallback to base listener (if we didn't handle it)
    const oldValue = this.value;
    const result = baseListener.call(this, ch, key);
    if (oldValue !== this.value) {
      if (onChange) {
        onChange(this.value, this._cursorIndex);
      }
      syncInputAfterChange(this);
    }
    return result;
  };
}

module.exports = {
  resetInputScroll,
  syncInputAfterChange,
  installStableEndCursor,
  moveCursorToInputEnd,
  isSubmitKey,
  getWrappedLineCount,
  getPhysicalLines,
  sanitizeCursorIndex,
  installRichEditKeys
};
