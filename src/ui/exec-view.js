const blessed = require('neo-blessed');
const screen = require('./screen');
const { settings, resolveDirPath } = require('../config');
const { showConfirmDialog } = require('./modals');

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
  content: ' {yellow-fg}PageUp/PageDown{/} scroll logs  |  {yellow-fg}Esc{/} go back / abort',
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
  label: ' Cohort Status ',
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
  content: 'Cohort Status Detail:',
  style: {
    fg: '#808080',
    bold: true
  }
});

const progressBarsBox = blessed.box({
  parent: rightPanel,
  top: 9,
  left: 1,
  right: 1,
  height: '100%-11',
  tags: true,
  scrollable: true,
  alwaysScroll: true,
  scrollbar: {
    ch: ' '
  }
});


// State control variables
let activeAgentIndex = 0;
let agentsData = [];
let startTime = null;
let cohortCompleted = false;
let returnHomeCallback = null;

function initCohortView(batchSize, returnCb) {
  activeAgentIndex = 0;
  agentsData = [];
  startTime = Date.now();
  cohortCompleted = false;
  returnHomeCallback = returnCb;

  centerFooter.setContent(' {yellow-fg}PageUp/PageDown{/} scroll logs  |  {yellow-fg}Esc{/} go back / abort');

  const listItems = [];
  for (let i = 1; i <= batchSize; i++) {
    agentsData.push({
      id: i,
      status: 'running',
      startTime: Date.now(),
      endTime: null,
      progress: 0,
      log: `\x1b[90m# Initializing Agent ${i}...\x1b[0m\n`,
      activeTools: {}
    });
    listItems.push(` Agent ${i}  {yellow-fg}⠋ 00:00{/}`);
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
    }
    const durationStr = formatDuration(agent.startTime, agent.endTime);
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

  let fullLog = agent.log;
  const activeToolsArr = Object.values(agent.activeTools);
  if (activeToolsArr.length > 0) {
    fullLog += '\n';
    activeToolsArr.forEach(tool => {
      fullLog += `\x1b[36m⚙ Running tool: ${tool.name} ${JSON.stringify(tool.args || {})}\x1b[0m\n`
              + (tool.output ? tool.output + '\n' : '');
    });
  }

  termBody.setContent(fullLog);
  termBody.scroll(100000); // auto-scroll bottom
  screen.render();
}

function renderGlobalProgress() {
  let completed = 0;
  let lines = [];
  const spinner = getSpinnerFrame();

  agentsData.forEach((agent) => {
    if (agent.status !== 'running') completed++;

    let statusIcon = `{#f2cc60-fg}${spinner}{/}`;
    let statusText = '{yellow-fg}Running{/}';
    if (agent.status === 'done') {
      statusIcon = '{#50c878-fg}✓{/}';
      statusText = '{green-fg}Completed{/}';
    } else if (agent.status === 'failed') {
      statusIcon = '{#e74c3c-fg}✗{/}';
      statusText = '{red-fg}Failed{/}';
    }

    const durationStr = formatDuration(agent.startTime, agent.endTime);
    lines.push(`${statusIcon} result_${agent.id}: ${statusText} (${durationStr})`);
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

  progressBarsBox.setContent(lines.join('\n'));
}

function checkCohortCompletion() {
  const finished = agentsData.every(agent => agent.status !== 'running');
  if (finished && !cohortCompleted) {
    cohortCompleted = true;
    centerFooter.setContent(' {yellow-fg}PageUp/PageDown{/} scroll logs  |  {green-fg}{bold}Esc{/bold} directly return home{/}');
    process.stdout.write('\x07');
    renderGlobalProgress();
  }
}

// Bind navigation keys change
agentListWidget.on('select item', (item, index) => {
  activeAgentIndex = index;
  updateTerminalView();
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
    }
  }
});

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
