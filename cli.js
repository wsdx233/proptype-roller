#!/usr/bin/env node

// Force Windows console to UTF-8 to support Chinese characters and unicode icons
if (process.platform === 'win32') {
  try {
    require('child_process').execSync('chcp 65001', { stdio: 'ignore' });
  } catch (e) {
    // Ignore error
  }
}

// Set terminal cursor to blinking block
process.stdout.write('\x1b[1 q');

const screen = require('./src/ui/screen');
const { settings, initSessionContext, clearSessionContext, commitSessionRun, checkDirectoryConflict } = require('./src/config');
const { showConfirmDialog } = require('./src/ui/modals');
const {
  homeView,
  promptInput,
  placeholder,
  updateStatusBar,
  setStartExecutionCallback,
  showHomeView,
  hideHomeView
} = require('./src/ui/home-view');
const {
  execView,
  initCohortView,
  updateAgentState,
  updateAgentListUI,
  updateTerminalView,
  renderGlobalProgress,
  checkCohortCompletion,
  cohortCompleted
} = require('./src/ui/exec-view');
const {
  startCohortProcesses,
  killAllProcesses
} = require('./src/engine/agent-runner');

let timerInterval = null;
let renderInterval = null;

// The main Execution start trigger
function handleStartExecution() {
  const promptVal = promptInput.getValue();
  if (!promptVal || promptVal === placeholder || promptVal.trim() === '') {
    showConfirmDialog('Input Required', 'Please enter a description for the prototype.', () => {});
    return;
  }

  // 1. Initialize context for output directories parsing
  initSessionContext(settings.outputDir, settings.batchSize);

  // 2. Check conflict
  const hasConflict = checkDirectoryConflict(settings.outputDir, settings.batchSize);

  const proceed = () => {
    // Commit the session cohort run increment
    commitSessionRun();

    // Update promptText
    settings.promptText = promptVal.trim();

    // Hide input screen
    hideHomeView();

    // Load monitor screen (passes returnToHome as return callback)
    initCohortView(settings.batchSize, handleReturnToHome);

    // Trigger background agents run
    startCohortProcesses(
      settings.promptText,
      // onUpdateAgent callback
      (agentId, patch) => {
        updateAgentState(agentId, patch);
        updateTerminalView();
      },
      // onFinishCheck callback
      () => {
        checkCohortCompletion();
      }
    );

    // Setup UI redraw intervals
    renderInterval = setInterval(() => {
      updateAgentListUI();
      updateTerminalView();
      renderGlobalProgress();
      screen.render();
      if (cohortCompleted()) {
        clearInterval(renderInterval);
        renderInterval = null;
      }
    }, 100);
  };

  if (hasConflict) {
    showConfirmDialog(
      'Overwrite Warning',
      'One or more output directories are NOT empty.\nDo you want to continue?',
      (confirmed) => {
        if (confirmed) {
          proceed();
        } else {
          // Reset session context on cancel so UI shows template variables
          clearSessionContext();
          promptInput.focus();
          screen.render();
        }
      }
    );
  } else {
    proceed();
  }
}

// Clean up execution screen and go back home
function handleReturnToHome() {
  if (timerInterval) clearInterval(timerInterval);
  if (renderInterval) clearInterval(renderInterval);
  
  // Kill background subprocesses
  killAllProcesses();

  // Reset session context so status bar shows templates again
  clearSessionContext();

  // Switch View back
  execView.hide();
  showHomeView();
}

// Attach starting triggers to home view
setStartExecutionCallback(handleStartExecution);

// Hard cleanups on exit
function exit_teardown() {
  killAllProcesses();
}
process.on('exit', exit_teardown);
process.on('SIGINT', () => {
  exit_teardown();
  process.exit(0);
});

// Setup Initial state and render home index
updateStatusBar();
showHomeView();
