const blessed = require('neo-blessed');
const screen = require('./screen');
const { settings, resolveDirPath } = require('../config');
const { showConfirmDialog, showTextInput } = require('./modals');
const agentRenderer = require('./agent-renderer');
const { sendAgentMessage } = require('../engine/agent-runner');

const spinnerFrames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function getSpinnerFrame() {
  const idx = Math.floor(Date.now() / 100) % spinnerFrames.length;
  return spinnerFrames[idx];
}

function formatDuration(startTime, endTime) {
  const end = endTime || Date.now();
  const elapsedSec = Math.max(0, Math.floor((end - startTime) / 1000));
  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

// Execution dashboard container view
const execView = blessed.box({
  parent: screen,
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  bg: '#0d0d0d',
  hidden: true
});

// Left panel: Agent cohort list (20% width)
const leftPanel = blessed.box({
  parent: execView,
  top: 0,
  left: 0,
  width: '20%',
  height: '100%',
  border: { type: 'line' },
  label: ' Agents ',
  style: {
    border: { fg: '#3b78c2' },
    bg: '#0d0d0d'
  }
});

blessed.box({
  parent: leftPanel,
  top: 0,
  left: 1,
  height: 1,
  width: '100%-2',
  content: 'Cohort [↑/↓ select]',
  style: {
    fg: '#808080'
  }
});

const agentListWidget = blessed.list({
  parent: leftPanel,
  top: 1,
  left: 0,
  width: '100%-2',
  height: '100%-3',
  keys: true,
  mouse: true,
  tags: true,
  style: {
    selected: {
      bg: '#222222',
      fg: '#4a90e2',
      bold: true
    },
    item: {
      fg: '#cccccc'
    }
  }
});

// Center panel: Active agent's terminal stream (55% width, responsive)
const centerPanel = blessed.box({
  parent: execView,
  top: 0,
  left: '20%',
  width: '55%',
  height: '100%',
  border: { type: 'line' },
  label: ' Terminal Output ',
  style: {
    border: { fg: '#3b78c2' },
    bg: '#0d0d0d'
  }
});

const centerHeader = blessed.box({
  parent: centerPanel,
  top: 0,
  left: 1,
  right: 1,
  height: 2,
  tags: true,
  content: '',
  style: {
    bg: '#1a1a1a'
  }
});

const termBody = blessed.box({
  parent: centerPanel,
  top: 2,
  left: 1,
  right: 1,
  height: '100%-4',
  scrollable: true,
  alwaysScroll: true,
  parseAnsi: true,
  scrollbar: {
    ch: ' ',
    style: { bg: '#333333' }
  }
});

const centerFooter = blessed.box({
  parent: centerPanel,
  bottom: 0,
  left: 1,
  right: 1,
  height: 1,
  tags: true,
  content: ' {yellow-fg}PageUp/PageDown{/} scroll  |  {yellow-fg}Ctrl+O{/} toggle details  |  {yellow-fg}Space{/} send message  |  {yellow-fg}Esc{/} go back / abort',
  style: {
    fg: '#808080'
  }
});

// Right panel: Cohort details (25% width, responsive)
const rightPanel = blessed.box({
  parent: execView,
  top: 0,
  right: 0,
  width: '25%',
  height: '100%',
  border: { type: 'line' },
  label: ' Agent Metrics ',
  style: {
    border: { fg: '#3b78c2' },
    bg: '#1a1a1a'
  }
});

const statBox = blessed.box({
  parent: rightPanel,
  top: 1,
  left: 1,
  right: 1,
  height: 7,
  tags: true,
  content: ''
});

blessed.box({
  parent: rightPanel,
  top: 8,
  left: 1,
  right: 1,
  height: 1,
  content: 'Active Agent Details:',
  style: {
    fg: '#808080',
    bold: true
  }
});

const metricsBox = blessed.box({
  parent: rightPanel,
  top: 9,
  left: 1,
  right: 1,
  height: '100%-11',
  tags: true,
  scrollable: true,
  alwaysScroll: true,
  scrollbar: {
    ch: ' ',
    style: { bg: '#333333' }
  }
});


// State control variables
let activeAgentIndex = 0;
let agentsData = [];
let startTime = null;
let cohortCompleted = false;
let returnHomeCallback = null;
let expandTools = false;

function initCohortView(batchSize, returnCb) {
  activeAgentIndex = 0;
  agentsData = [];
  startTime = Date.now();
  cohortCompleted = false;
  returnHomeCallback = returnCb;
  expandTools = false;

  centerFooter.setContent(' {yellow-fg}PageUp/PageDown{/} scroll  |  {yellow-fg}Ctrl+O{/} toggle details  |  {yellow-fg}Space{/} send message  |  {yellow-fg}Esc{/} go back / abort');

  const listItems = [];
  for (let i = 1; i <= batchSize; i++) {
    agentsData.push({
      id: i,
      status: 'queued',
      startTime: Date.now(),
      endTime: null,
      progress: 0,
      log: `\x1b[90m# Queued...\x1b[0m\n`,
      activeTools: {},
      logBlocks: [
        { type: 'info', text: `Queued (waiting for slot)...`, status: 'info' }
      ],
      filesRead: 0,
      filesWritten: 0,
      sessionStats: null
    });
    listItems.push(` Agent ${i}  {#808080-fg}⏳ 00:00{/}`);
  }

  agentListWidget.setItems(listItems);
  agentListWidget.select(0);
  
  updateTerminalView();
  renderGlobalProgress();
  
  execView.show();
  agentListWidget.focus();
  screen.render();
}

function updateAgentState(id, patch) {
  const agent = agentsData.find(a => a.id === id);
  if (agent) {
    Object.keys(patch).forEach(key => {
      agent[key] = patch[key];
    });
    if (patch.status && patch.status !== 'running' && !agent.endTime) {
      agent.endTime = Date.now();
    }
  }
}

function updateAgentListUI() {
  const spinner = getSpinnerFrame();
  agentsData.forEach((agent, index) => {
    let icon = spinner;
    let style = '{yellow-fg}';
    if (agent.status === 'done') {
      icon = '✓';
      style = '{green-fg}';
    } else if (agent.status === 'failed') {
      icon = '✗';
      style = '{red-fg}';
    } else if (agent.status === 'queued') {
      icon = '⏳';
      style = '{#808080-fg}';
    }
    const durationStr = agent.status === 'queued' ? '00:00' : formatDuration(agent.startTime, agent.endTime);
    const label = ` Agent ${agent.id}  ${style}${icon} ${durationStr}{/}`;
    if (agentListWidget.items[index]) {
      agentListWidget.items[index].setContent(label);
    }
  });
}

function updateTerminalView() {
  if (activeAgentIndex < 0 || activeAgentIndex >= agentsData.length) return;
  const agent = agentsData[activeAgentIndex];

  let statusStr = '{yellow-fg}Generating...{/yellow-fg}';
  if (agent.status === 'done') statusStr = '{green-fg}Build Complete{/green-fg}';
  if (agent.status === 'failed') statusStr = '{red-fg}Build Failed{/red-fg}';

  const targetPath = resolveDirPath(settings.outputDir, agent.id);
  centerHeader.setContent(
    ` [Agent ${agent.id}] ${statusStr}\n` +
    ` Path: {blue-fg}${targetPath}{/blue-fg}`
  );

  const width = (typeof termBody.width === 'number') ? termBody.width : 60;
  const renderedLog = agentRenderer.renderAgentLogs(agent, width - 4, expandTools);
  termBody.setContent(renderedLog);
  termBody.scroll(100000); // auto-scroll bottom
  screen.render();
}

function formatNumber(num) {
  if (num === undefined || num === null) return '0';
  return Number(num).toLocaleString('en-US');
}

function formatCost(cost) {
  if (cost === undefined || cost === null) return '$0.0000';
  return `$${cost.toFixed(4)}`;
}

function getProgressBar(percent, length = 12) {
  const filledLength = Math.max(0, Math.min(length, Math.round((percent / 100) * length)));
  const emptyLength = Math.max(0, length - filledLength);
  return '[' + '█'.repeat(filledLength) + '░'.repeat(emptyLength) + ']';
}

function renderAgentMetrics(agent) {
  if (!agent) return '{bold}No Agent Selected{/bold}';

  const durationStr = formatDuration(agent.startTime, agent.endTime);
  let statusText = '{yellow-fg}Running{/}';
  if (agent.status === 'done') statusText = '{green-fg}Completed{/}';
  if (agent.status === 'failed') statusText = '{red-fg}Failed{/}';

  const rCount = agent.filesRead || 0;
  const wCount = agent.filesWritten || 0;

  let tokenBlock = 'Total: {yellow-fg}0{/}\n';
  let contextBlock = 'Usage: {yellow-fg}0%{/} ' + getProgressBar(0) + '\n';
  let costBlock = 'Cost: {yellow-fg}$0.0000{/}\n';

  if (agent.sessionStats) {
    const stats = agent.sessionStats;
    const tokens = stats.tokens || {};
    const context = stats.contextUsage || {};
    
    const totalTokens = tokens.total || 0;
    const inputTokens = tokens.input || 0;
    const outputTokens = tokens.output || 0;
    const cacheRead = tokens.cacheRead || 0;
    const cacheWrite = tokens.cacheWrite || 0;

    tokenBlock = 
      `Total: {bold}${formatNumber(totalTokens)}{/bold}\n` +
      `├─ Input: {#cccccc-fg}${formatNumber(inputTokens)}{/}\n` +
      `├─ Output: {#cccccc-fg}${formatNumber(outputTokens)}{/}\n` +
      `├─ Cache Read: {#808080-fg}${formatNumber(cacheRead)}{/}\n` +
      `└─ Cache Write: {#808080-fg}${formatNumber(cacheWrite)}{/}\n`;

    if (context && context.percent !== undefined && context.percent !== null) {
      const pct = context.percent || 0;
      const curTokens = context.tokens || 0;
      const maxTokens = context.contextWindow || 0;
      contextBlock = 
        `Usage: {bold}${pct}%{/bold} ${getProgressBar(pct)}\n` +
        `└─ ${formatNumber(curTokens)} / ${formatNumber(maxTokens)} tokens\n`;
    }

    if (stats.cost !== undefined) {
      costBlock = `Cost: {bold}${formatCost(stats.cost)}{/bold}\n`;
    }
  }

  return (
    `{bold}Agent #${agent.id} Metrics{/bold}\n` +
    `Status: ${statusText}\n` +
    `Duration: ${durationStr}\n\n` +
    
    `{bold}File Operations{/bold}\n` +
    `↓ Reads: {green-fg}${rCount}{/green-fg}\n` +
    `↑ Writes/Edits: {cyan-fg}${wCount}{/cyan-fg}\n\n` +
    
    `{bold}Token Statistics{/bold}\n` +
    tokenBlock + '\n' +
    costBlock + '\n' +
    
    `{bold}Context Window{/bold}\n` +
    contextBlock
  );
}

function renderGlobalProgress() {
  let completed = 0;
  agentsData.forEach((agent) => {
    if (agent.status === 'done' || agent.status === 'failed') completed++;
  });
  
  const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  let timeSuffix = '';
  if (cohortCompleted) {
    timeSuffix = ' {green-fg}(Done!){/}';
  }

  const batchStatusStr = cohortCompleted ? '{green-fg}Completed{/}' : '{yellow-fg}Running{/}';

  statBox.setContent(
    `{bold}Batch Overview{/bold}\n` +
    `Provider: {#cccccc-fg}${settings.provider}{/}\n` +
    `Model: {#cccccc-fg}${settings.model}{/}\n` +
    `Status: ${batchStatusStr}\n` +
    `Completed: ${completed}/${settings.batchSize}\n` +
    `Elapsed: ${mins}:${secs}${timeSuffix}`
  );

  const activeAgent = agentsData[activeAgentIndex];
  metricsBox.setContent(renderAgentMetrics(activeAgent));
}

function checkCohortCompletion() {
  const finished = agentsData.every(agent => agent.status === 'done' || agent.status === 'failed');
  if (finished && !cohortCompleted) {
    cohortCompleted = true;
    centerFooter.setContent(' {yellow-fg}PageUp/PageDown{/} scroll  |  {yellow-fg}Ctrl+O{/} toggle details  |  {yellow-fg}Space{/} send message  |  {green-fg}{bold}Esc{/bold} directly return home{/}');
    process.stdout.write('\x07');
    renderGlobalProgress();
  }
}

// Bind navigation keys change
agentListWidget.on('select item', (item, index) => {
  activeAgentIndex = index;
  updateTerminalView();
  renderGlobalProgress();
});

agentListWidget.on('cancel', () => {
  handleEscapeGoBack();
});

// Scroll bindings
screen.on('keypress', (ch, key) => {
  if (key && !execView.hidden) {
    if (key.name === 'escape') {
      handleEscapeGoBack();
    } else if (key.name === 'pageup') {
      termBody.scroll(-5);
      screen.render();
    } else if (key.name === 'pagedown') {
      termBody.scroll(5);
      screen.render();
    } else if (key.ctrl && key.name === 'o') {
      expandTools = !expandTools;
      updateTerminalView();
      screen.render();
    } else if (key.name === 'space') {
      handlePromptNewMessage();
    }
  }
});

function handlePromptNewMessage() {
  if (activeAgentIndex < 0 || activeAgentIndex >= agentsData.length) return;
  const agent = agentsData[activeAgentIndex];

  showTextInput(
    ` Send Message to Agent #${agent.id} `,
    '',
    (text) => {
      if (text && text.trim()) {
        const messageText = text.trim();
        const success = sendAgentMessage(agent.id, messageText);
        if (success) {
          if (!agent.logBlocks) {
            agent.logBlocks = [];
          }
          agent.logBlocks.push({
            type: 'user',
            text: messageText
          });
          updateTerminalView();
        } else {
          showConfirmDialog('Error', 'Agent process has already exited or is unavailable.', () => {});
        }
      }
    }
  );
}

function handleEscapeGoBack() {
  if (cohortCompleted) {
    returnHomeCallback();
  } else {
    showConfirmDialog('Abort Generation', 'Stop all running agents and return home?', (confirmed) => {
      if (confirmed) {
        returnHomeCallback();
      }
    });
  }
}

function getAgentsData() {
  return agentsData;
}

module.exports = {
  execView,
  initCohortView,
  updateAgentState,
  updateAgentListUI,
  updateTerminalView,
  renderGlobalProgress,
  checkCohortCompletion,
  getAgentsData,
  cohortCompleted: () => cohortCompleted
};
