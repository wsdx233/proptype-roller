// Configuration and global settings state
const path = require('path');
const fs = require('fs');
const os = require('os');

const DEFAULT_SETTINGS = {
  provider: 'am',
  model: 'gemini-3.5-flash-low',
  thinking: 'off',
  batchSize: 10,
  outputDir: './results/result_{N}',
  format: 'React/TSX',
  promptText: ''
};

const configDir = path.join(os.homedir(), '.ptroller');
const configFile = path.join(configDir, 'config.json');

// Initialize settings starting with defaults
let settings = Object.assign({}, DEFAULT_SETTINGS);

// Load user-defined configurations if they exist
try {
  if (fs.existsSync(configFile)) {
    const rawData = fs.readFileSync(configFile, 'utf8');
    const userSettings = JSON.parse(rawData);
    
    // We only load key fields that have changed, promptText is session-only
    Object.assign(settings, userSettings);
  }
} catch (e) {
  // Fall back to default settings silently
}

function updateSettings(newSettings) {
  Object.assign(settings, newSettings);
  
  // Persistently save settings (excluding the transient promptText)
  try {
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    const saveSettings = Object.assign({}, settings);
    delete saveSettings.promptText;
    fs.writeFileSync(configFile, JSON.stringify(saveSettings, null, 2), 'utf8');
  } catch (e) {
    // Fail silently if directory or file write error occurs
  }
}

function resolveDirPath(template, index) {
  let resolved = template;
  if (!template.includes('{N}') && !template.includes('{i}')) {
    resolved = path.join(template, `result_{N}`);
  }
  resolved = resolved.replace(/{N}/g, String(index)).replace(/{i}/g, String(index));
  return resolved;
}

module.exports = {
  settings,
  updateSettings,
  resolveDirPath
};
