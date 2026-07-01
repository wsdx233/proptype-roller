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

module.exports = {
  resetInputScroll,
  syncInputAfterChange,
  installStableEndCursor,
  moveCursorToInputEnd,
  isSubmitKey,
  getWrappedLineCount,
  getPhysicalLines,
  sanitizeCursorIndex
};
