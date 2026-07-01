const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');
const { settings, resolveDirPath } = require('../config');

let activeProcesses = [];

function killAllProcesses() {
  activeProcesses.forEach(proc => {
    try {
      if (proc.statsInterval) {
        clearInterval(proc.statsInterval);
      }
      proc.kill('SIGINT');
    } catch (e) {}
  });
  activeProcesses = [];
}

// Strict protocol JSON line parsing
function attachJsonlReader(stream, onLine) {
  const decoder = new StringDecoder('utf8');
  let buffer = '';

  stream.on('data', (chunk) => {
    buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk);

    while (true) {
      const newlineIndex = buffer.indexOf('\n');
      if (newlineIndex === -1) break;

      let line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      
      if (line.trim()) {
        onLine(line);
      }
    }
  });

  stream.on('end', () => {
    buffer += decoder.end();
    if (buffer.length > 0) {
      let line = buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer;
      if (line.trim()) {
        onLine(line);
      }
    }
  });
}

function startCohortProcesses(promptText, onUpdateAgent, onFinishCheck) {
  killAllProcesses(); // security reset

  let activeCount = 0;
  let nextAgentId = 1;
  const maxParallel = settings.maxParallel || 5;

  const runNext = () => {
    if (nextAgentId > settings.batchSize && activeCount === 0) {
      onFinishCheck();
      return;
    }

    while (activeCount < maxParallel && nextAgentId <= settings.batchSize) {
      const currentId = nextAgentId++;
      spawnAgentProcess(currentId);
    }
  };

  const spawnAgentProcess = (i) => {
    activeCount++;

    const targetDir = resolveDirPath(settings.outputDir, i);
    const resolvedDir = path.resolve(process.cwd(), targetDir);

    try {
      fs.mkdirSync(resolvedDir, { recursive: true });
    } catch (e) {
      onUpdateAgent(i, {
        logBlocks: [{ type: 'info', text: `Failed to create directory: ${e.message}`, status: 'error' }],
        status: 'failed',
        progress: 100
      });
      activeCount--;
      runNext();
      return;
    }

    const cmdName = 'pi';
    const spawnArgs = [
      '--mode', 'rpc',
      '--no-session',
      '--provider', settings.provider,
      '--model', settings.model,
      '--thinking', settings.thinking,
      '--approve'
    ];

    const spawnOpts = {
      cwd: resolvedDir,
      env: process.env
    };
    if (process.platform === 'win32') {
      spawnOpts.shell = true;
    }

    const proc = spawn(cmdName, spawnArgs, spawnOpts);
    proc.agentId = i;
    proc.occupiesSlot = true;
    activeProcesses.push(proc);

    let localProgress = 0;
    let localStatus = 'running';
    const logBlocks = [
      { type: 'info', text: 'Agent started...', status: 'info' }
    ];
    let filesRead = 0;
    let filesWritten = 0;

    // Immediately update agent state to running when spawned
    onUpdateAgent(i, { status: 'running', startTime: Date.now(), logBlocks });

    const releaseSlot = () => {
      if (proc.occupiesSlot) {
        proc.occupiesSlot = false;
        activeCount--;
        runNext();
      }
    };

    const addInfoBlock = (text, status = 'info') => {
      logBlocks.push({ type: 'info', text, status });
      onUpdateAgent(i, { logBlocks });
    };

    const addStderrBlock = (text) => {
      const last = logBlocks[logBlocks.length - 1];
      if (last && last.type === 'stderr') {
        last.text += text;
      } else {
        logBlocks.push({ type: 'stderr', text });
      }
      onUpdateAgent(i, { logBlocks });
    };

    const appendDeltaBlock = (type, delta) => {
      const last = logBlocks[logBlocks.length - 1];
      if (last && last.type === type) {
        last.text += delta;
      } else {
        logBlocks.push({ type, text: delta });
      }
      onUpdateAgent(i, { logBlocks });
    };

    const statsInterval = setInterval(() => {
      if (proc.killed || proc.exitCode !== null) {
        clearInterval(statsInterval);
        return;
      }
      try {
        proc.stdin.write(JSON.stringify({ type: 'get_session_stats' }) + '\n');
      } catch (e) {
        clearInterval(statsInterval);
      }
    }, 2000);
    proc.statsInterval = statsInterval;

    const fullMsg = `Create a prototype project based on prompt: "${promptText}" in the output format "${settings.format}". Generate all necessary files directly in the current workspace directory. Make sure it is fully functional and ready to run.`;

    // Immediately trigger RPC prompt command
    proc.stdin.write(JSON.stringify({
      id: `req-${Date.now()}-${i}`,
      type: 'prompt',
      message: fullMsg
    }) + '\n');

    attachJsonlReader(proc.stdout, (line) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch (err) {
        return;
      }

      if (event.type === 'response') {
        if (event.command === 'prompt' && !event.success) {
          localStatus = 'failed';
          addInfoBlock(`Prompt rejected: ${event.error}`, 'error');
          onUpdateAgent(i, { status: 'failed', progress: 100 });
        } else if (event.command === 'get_session_stats' && event.success) {
          onUpdateAgent(i, { sessionStats: event.data });
        }
      } else if (event.type === 'agent_start') {
        localProgress = Math.max(localProgress, 5);
        addInfoBlock('Agent initialized and started...', 'info');
        onUpdateAgent(i, { progress: localProgress });
      } else if (event.type === 'turn_start') {
        localProgress = Math.min(localProgress + 6, 80);
        onUpdateAgent(i, { progress: localProgress });
      } else if (event.type === 'message_update') {
        const delta = event.assistantMessageEvent;
        if (delta) {
          if (delta.type === 'thinking_delta') {
            appendDeltaBlock('thinking', delta.delta);
          } else if (delta.type === 'text_delta') {
            appendDeltaBlock('text', delta.delta);
          }
        }
      } else if (event.type === 'message_end') {
        const msg = event.message;
        if (msg && msg.role === 'assistant' && msg.stopReason === 'length') {
          addInfoBlock('Warning: Max output token limit reached. Output may be incomplete.', 'error');
        }
      } else if (event.type === 'tool_execution_start') {
        const toolCallId = event.toolCallId;
        const newToolBlock = {
          type: 'tool',
          toolCallId,
          toolName: event.toolName,
          args: event.args,
          status: 'pending',
          output: ''
        };
        logBlocks.push(newToolBlock);
        localProgress = Math.min(localProgress + 2, 90);
        onUpdateAgent(i, { logBlocks, progress: localProgress });
      } else if (event.type === 'tool_execution_update') {
        const toolCallId = event.toolCallId;
        const block = logBlocks.find(b => b.type === 'tool' && b.toolCallId === toolCallId);
        if (block) {
          block.output = event.partialResult.content.map(c => c.text).join('');
          onUpdateAgent(i, { logBlocks });
        }
      } else if (event.type === 'tool_execution_end') {
        const toolCallId = event.toolCallId;
        const block = logBlocks.find(b => b.type === 'tool' && b.toolCallId === toolCallId);
        if (block) {
          block.status = event.isError ? 'error' : 'success';
          block.output = event.result.content.map(c => c.text).join('');
          
          const toolName = block.toolName || '';
          if (toolName.includes('read')) {
            filesRead++;
          } else if (toolName.includes('write') || toolName.includes('edit')) {
            filesWritten++;
          }
        }
        localProgress = Math.min(localProgress + 6, 95);
        onUpdateAgent(i, { logBlocks, progress: localProgress, filesRead, filesWritten });
      } else if (event.type === 'agent_end') {
        localProgress = 100;
        localStatus = 'done';
        try {
          proc.stdin.write(JSON.stringify({ type: 'get_session_stats' }) + '\n');
        } catch (e) {}
        addInfoBlock('Prototype generation completed by agent!', 'success');
        onUpdateAgent(i, { status: 'done', progress: 100 });
        releaseSlot();
      }
    });

    const stderrDecoder = new StringDecoder('utf8');
    proc.stderr.on('data', (chunk) => {
      addStderrBlock(stderrDecoder.write(chunk));
    });

    proc.on('close', (code) => {
      if (proc.statsInterval) {
        clearInterval(proc.statsInterval);
        delete proc.statsInterval;
      }
      try {
        proc.stdin.write(JSON.stringify({ type: 'get_session_stats' }) + '\n');
      } catch (e) {}
      if (localStatus !== 'failed' && localStatus !== 'done') {
        if (code === 0) {
          localStatus = 'done';
          addInfoBlock('Build process finished successfully (code 0).', 'success');
          onUpdateAgent(i, { status: 'done', progress: 100 });
        } else {
          localStatus = 'failed';
          addInfoBlock(`Build process failed (exit code: ${code}).`, 'error');
          onUpdateAgent(i, { status: 'failed', progress: 100 });
        }
      }
      const idx = activeProcesses.indexOf(proc);
      if (idx !== -1) activeProcesses.splice(idx, 1);
      releaseSlot();
    });

    proc.on('error', (err) => {
      if (proc.statsInterval) {
        clearInterval(proc.statsInterval);
        delete proc.statsInterval;
      }
      localStatus = 'failed';
      addInfoBlock(`Internal spawn error: ${err.message}`, 'error');
      onUpdateAgent(i, { status: 'failed', progress: 100 });
      const idx = activeProcesses.indexOf(proc);
      if (idx !== -1) activeProcesses.splice(idx, 1);
      releaseSlot();
    });
  };

  runNext();
}

function sendAgentMessage(agentId, message) {
  const proc = activeProcesses.find(p => p.agentId === agentId);
  if (!proc) return false;

  const isRunning = (proc.exitCode === null && !proc.killed);
  const cmd = {
    type: 'prompt',
    message: message
  };
  if (isRunning) {
    cmd.streamingBehavior = 'steer';
  }

  try {
    proc.stdin.write(JSON.stringify(cmd) + '\n');
    return true;
  } catch (e) {
    return false;
  }
}

module.exports = {
  startCohortProcesses,
  killAllProcesses,
  sendAgentMessage
};
