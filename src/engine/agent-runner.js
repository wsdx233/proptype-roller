const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');
const { settings, resolveDirPath } = require('../config');

let activeProcesses = [];

function killAllProcesses() {
  activeProcesses.forEach(proc => {
    try {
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

  for (let i = 1; i <= settings.batchSize; i++) {
    const targetDir = resolveDirPath(settings.outputDir, i);
    const resolvedDir = path.resolve(process.cwd(), targetDir);

    try {
      fs.mkdirSync(resolvedDir, { recursive: true });
    } catch (e) {
      onUpdateAgent(i, {
        log: `\x1b[31mLimitations: Failed to create directory: ${e.message}\x1b[0m\n`,
        status: 'failed',
        progress: 100
      });
      onFinishCheck();
      continue;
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
    activeProcesses.push(proc);

    let currentMode = 'idle';
    let localProgress = 0;
    let localLog = '';
    let localStatus = 'running';
    const activeTools = {};

    const commitLogUpdate = (textData) => {
      localLog += textData;
      onUpdateAgent(i, { log: localLog });
    };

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
          commitLogUpdate(`\x1b[31m[Error] Prompt rejected: ${event.error}\x1b[0m\n`);
          onUpdateAgent(i, { status: 'failed', progress: 100 });
          onFinishCheck();
        }
      } else if (event.type === 'agent_start') {
        localProgress = Math.max(localProgress, 5);
        commitLogUpdate(`\x1b[32m# Agent initialized and started...\x1b[0m\n`);
        onUpdateAgent(i, { progress: localProgress });
      } else if (event.type === 'turn_start') {
        localProgress = Math.min(localProgress + 6, 80);
        onUpdateAgent(i, { progress: localProgress });
      } else if (event.type === 'message_update') {
        const delta = event.assistantMessageEvent;
        if (delta) {
          if (delta.type === 'thinking_delta') {
            if (currentMode !== 'thinking') {
              commitLogUpdate(`\x1b[90m\n[Thinking...]\n\x1b[0m`);
              currentMode = 'thinking';
            }
            commitLogUpdate(`\x1b[90m${delta.delta}\x1b[0m`);
          } else if (delta.type === 'text_delta') {
            if (currentMode !== 'text') {
              commitLogUpdate(`\x1b[0m\n[Output...]\n\x1b[0m`);
              currentMode = 'text';
            }
            commitLogUpdate(delta.delta);
          }
        }
      } else if (event.type === 'tool_execution_start') {
        const toolCallId = event.toolCallId;
        activeTools[toolCallId] = {
          name: event.toolName,
          args: event.args,
          output: ''
        };
        localProgress = Math.min(localProgress + 2, 90);
        onUpdateAgent(i, { activeTools, progress: localProgress });
      } else if (event.type === 'tool_execution_update') {
        const toolCallId = event.toolCallId;
        if (activeTools[toolCallId]) {
          const content = event.partialResult.content.map(c => c.text).join('');
          activeTools[toolCallId].output = content;
          onUpdateAgent(i, { activeTools });
        }
      } else if (event.type === 'tool_execution_end') {
        const toolCallId = event.toolCallId;
        const tool = activeTools[toolCallId];
        if (tool) {
          const finalOutput = event.result.content.map(c => c.text).join('');
          commitLogUpdate(`\x1b[36m⚙ Executed tool: ${tool.name} ${JSON.stringify(tool.args || {})}\x1b[0m\n`
                      + (finalOutput ? finalOutput + '\n' : '')
                      + (event.isError ? `\x1b[31m❌ Tool execution failed.\x1b[0m\n` : `\x1b[32m✔ Tool finished.\x1b[0m\n`));
          delete activeTools[toolCallId];
          localProgress = Math.min(localProgress + 6, 95);
          onUpdateAgent(i, { activeTools, progress: localProgress });
        }
      } else if (event.type === 'agent_end') {
        localProgress = 100;
        localStatus = 'done';
        commitLogUpdate(`\x1b[32m\n# Prototype generation completed by agent!\x1b[0m\n`);
        onUpdateAgent(i, { status: 'done', progress: 100 });
        onFinishCheck();
      }
    });

    const stderrDecoder = new StringDecoder('utf8');
    proc.stderr.on('data', (chunk) => {
      commitLogUpdate(`\x1b[31m${stderrDecoder.write(chunk)}\x1b[0m`);
    });

    proc.on('close', (code) => {
      if (localStatus !== 'failed' && localStatus !== 'done') {
        if (code === 0) {
          localStatus = 'done';
          commitLogUpdate(`\x1b[32m\n# Build process finished successfully (code 0).\x1b[0m\n`);
          onUpdateAgent(i, { status: 'done', progress: 100 });
        } else {
          localStatus = 'failed';
          commitLogUpdate(`\x1b[31m\n# Build process failed (exit code: ${code}).\x1b[0m\n`);
          onUpdateAgent(i, { status: 'failed', progress: 100 });
        }
      }
      const idx = activeProcesses.indexOf(proc);
      if (idx !== -1) activeProcesses.splice(idx, 1);
      onFinishCheck();
    });

    proc.on('error', (err) => {
      localStatus = 'failed';
      commitLogUpdate(`\x1b[31m\n# Internal spawn error: ${err.message}\x1b[0m\n`);
      onUpdateAgent(i, { status: 'failed', progress: 100 });
      const idx = activeProcesses.indexOf(proc);
      if (idx !== -1) activeProcesses.splice(idx, 1);
      onFinishCheck();
    });
  }
}

module.exports = {
  startCohortProcesses,
  killAllProcesses
};
