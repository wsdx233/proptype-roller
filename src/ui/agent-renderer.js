const spinnerFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function getSpinnerFrame() {
  const idx = Math.floor(Date.now() / 100) % spinnerFrames.length;
  return spinnerFrames[idx];
}

function formatToolOverview(block) {
  const toolName = block.toolName || '';
  const args = block.args || {};
  let actionStr = toolName;
  
  let cleanToolName = toolName;
  if (toolName.includes(':')) {
    cleanToolName = toolName.split(':').slice(-1)[0];
  }

  if (cleanToolName === 'read') {
    const pathStr = args.path || '';
    let lineStr = '';
    if (args.offset !== undefined && args.offset !== null) {
      const start = args.offset;
      if (args.limit !== undefined && args.limit !== null) {
        lineStr = `:${start}-${start + args.limit - 1}`;
      } else {
        lineStr = `:${start}-`;
      }
    }
    actionStr = `read \x1b[34m${pathStr}\x1b[0m\x1b[33m${lineStr}\x1b[0m`;
  } else if (cleanToolName === 'write' || cleanToolName === 'edit') {
    const pathStr = args.path || '';
    actionStr = `${cleanToolName} \x1b[34m${pathStr}\x1b[0m`;
  } else if (cleanToolName === 'bash') {
    const cmdStr = args.command || '';
    actionStr = `bash \x1b[33m"${cmdStr}"\x1b[0m`;
  } else {
    actionStr = `${cleanToolName} \x1b[34m${JSON.stringify(args)}\x1b[0m`;
  }

  return actionStr;
}

function renderAgentLogs(agent, width = 60, expand = false) {
  if (!agent || !agent.logBlocks) return '';
  
  const lines = [];
  const blocks = agent.logBlocks;

  blocks.forEach(block => {
    switch (block.type) {
      case 'info': {
        let prefix = 'ℹ';
        let style = '\x1b[36m'; // Cyan
        if (block.status === 'success') {
          prefix = '✔';
          style = '\x1b[32m'; // Green
        } else if (block.status === 'error') {
          prefix = '❌';
          style = '\x1b[31m'; // Red
        }
        lines.push(`${style}${prefix} ${block.text}\x1b[0m`);
        break;
      }
      case 'stderr': {
        lines.push(`\x1b[31m${block.text}\x1b[0m`);
        break;
      }
      case 'thinking': {
        const text = block.text || '';
        if (text.trim()) {
          lines.push(`\x1b[37m💭 Thinking...\x1b[0m`);
          const thinkingLines = text.split('\n');
          thinkingLines.forEach(line => {
            lines.push(`\x1b[3m\x1b[37m  ${line}\x1b[0m`);
          });
        }
        break;
      }
      case 'text': {
        const text = block.text || '';
        if (text.trim()) {
          lines.push(text);
        }
        break;
      }
      case 'user': {
        const text = block.text || '';
        if (text.trim()) {
          lines.push(`\n\x1b[32m💬 User:\x1b[0m ${text}\n`);
        }
        break;
      }
      case 'tool': {
        let borderStyle = '\x1b[33m'; // Yellow for pending
        let icon = getSpinnerFrame();
        let statusText = 'Running';
        
        if (block.status === 'success') {
          borderStyle = '\x1b[32m'; // Green
          icon = '✔';
          statusText = 'Finished';
        } else if (block.status === 'error') {
          borderStyle = '\x1b[31m'; // Red
          icon = '❌';
          statusText = 'Failed';
        }

        if (!expand) {
          if (block.status === 'pending') {
            lines.push(`\x1b[33m⚙ [${icon}] \x1b[0m${formatToolOverview(block)}`);
          } else if (block.status === 'success') {
            lines.push(`\x1b[32m✔ \x1b[0m${formatToolOverview(block)}`);
          } else {
            lines.push(`\x1b[31m❌ \x1b[0m${formatToolOverview(block)}`);
          }
          break;
        }

        const visibleHeader = `┌── ${icon} Tool: ${block.toolName} (${statusText}) ──`;
        const borderLength = Math.max(0, width - visibleHeader.length - 2);
        const topBorder = `${borderStyle}${visibleHeader}${'─'.repeat(borderLength)}┐\x1b[0m`;
        lines.push(topBorder);

        // Arguments line
        const argsJson = JSON.stringify(block.args || {}, null, 2);
        const argsLines = argsJson.split('\n');
        lines.push(`${borderStyle}│\x1b[0m \x1b[36mArguments:\x1b[0m`);
        argsLines.forEach(argLine => {
          lines.push(`${borderStyle}│\x1b[0m   ${argLine}`);
        });

        // Output line
        if (block.output && block.output.trim()) {
          lines.push(`${borderStyle}│\x1b[0m \x1b[35mOutput:\x1b[0m`);
          const outputRawLines = block.output.trim().split('\n');
          const maxTruncateLines = 15;
          const displayLines = outputRawLines.slice(0, maxTruncateLines);
          displayLines.forEach(outLine => {
            lines.push(`${borderStyle}│\x1b[0m   ${outLine}`);
          });
          if (outputRawLines.length > maxTruncateLines) {
            lines.push(`${borderStyle}│\x1b[0m   \x1b[90m... (${outputRawLines.length - maxTruncateLines} more lines truncated)\x1b[0m`);
          }
        }

        // Bottom border line
        const bottomBorder = borderStyle + '└' + '─'.repeat(Math.max(0, width - 2)) + '┘\x1b[0m';
        lines.push(bottomBorder);
        break;
      }
    }
  });

  return lines.join('\n');
}

module.exports = {
  renderAgentLogs
};
