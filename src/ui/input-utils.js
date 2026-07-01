function resetInputScroll(input) {
  if (!input) return;
  input.childBase = 0;
  input.childOffset = 0;
  if (typeof input.resetScroll === 'function') {
    input.resetScroll();
  }
}

function getVisibleTail(input) {
  const value = String(input.value || '');
  const lines = value.split('\n');
  return lines[lines.length - 1] || '';
}

function moveCursorToInputEnd(input, get) {
  if (!input || input.screen.focused !== input) return;

  const lpos = get ? input.lpos : input._getCoords();
  if (!lpos) return;

  const value = String(input.value || '');
  const lines = value.split('\n');
  const visibleHeight = Math.max(1, (lpos.yl - lpos.yi) - input.iheight);
  const lastLineIndex = lines.length - 1;
  const base = input.childBase || 0;
  const lineIndex = Math.max(0, Math.min(lastLineIndex - base, visibleHeight - 1));
  const tail = getVisibleTail(input);
  const width = typeof input.strWidth === 'function' ? input.strWidth(tail) : tail.length;
  const cx = lpos.xi + input.ileft + width;
  const cy = lpos.yi + input.itop + lineIndex;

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
  const value = String(input.value || '');
  if (!value) return 1;
  const lines = value.split('\n');
  let totalLines = 0;
  // blessed textarea standard string width behavior
  const strWidth = typeof input.strWidth === 'function' ? input.strWidth.bind(input) : (s) => s.length;
  
  for (const line of lines) {
    const lineWidth = strWidth(line);
    totalLines += Math.max(1, Math.ceil(lineWidth / width));
  }
  return Math.max(1, totalLines);
}

module.exports = {
  resetInputScroll,
  syncInputAfterChange,
  installStableEndCursor,
  moveCursorToInputEnd,
  isSubmitKey,
  getWrappedLineCount
};
