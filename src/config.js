// Configuration and global settings state
const path = require('path');
const fs = require('fs');
const os = require('os');

const DEFAULT_SETTINGS = {
  provider: 'am',
  model: 'gemini-3.5-flash-low',
  thinking: 'off',
  batchSize: 10,
  maxParallel: 5,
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

// Session cohort run counter starts at 1 and represents {S} variable
let sessionCohortRunCounter = 1;

// Session context holds resolved variables for the active cohort run
let currentSessionContext = null;

function clearSessionContext() {
  currentSessionContext = null;
}

function commitSessionRun() {
  sessionCohortRunCounter++;
}

// Helper to scan directory structures for dynamic numeric placeholders {s} or {n}
function scanPlaceholder(template, placeholderName) {
  const normalized = path.normalize(template).replace(/\\/g, '/');
  const segments = normalized.split('/');
  let targetIdx = -1;
  for (let i = 0; i < segments.length; i++) {
    if (segments[i].includes(placeholderName)) {
      targetIdx = i;
      break;
    }
  }

  if (targetIdx === -1) {
    return 1;
  }

  const parentDir = targetIdx === 0 ? '.' : segments.slice(0, targetIdx).join('/');
  const patternSegment = segments[targetIdx];

  const regexEscaped = patternSegment.replace(/[-\/\\^$*+?.()|[\]{}]/g, (ch) => {
    if (ch === '{' || ch === '}') return ch;
    return '\\' + ch;
  });

  const regexStr = '^' + regexEscaped
    .replace(new RegExp(placeholderName, 'g'), '(\\d+)')
    .replace(/{n}/g, '\\d+')
    .replace(/{s}/g, '\\d+')
    .replace(/{i}/g, '\\d+')
    .replace(/{N}/g, '\\d+')
    .replace(/{S}/g, '\\d+') + '$';

  const regex = new RegExp(regexStr);

  try {
    const resolvedParent = path.resolve(process.cwd(), parentDir);
    if (fs.existsSync(resolvedParent)) {
      const entries = fs.readdirSync(resolvedParent);
      let maxVal = 0;
      for (const entry of entries) {
        const m = entry.match(regex);
        if (m) {
          const val = parseInt(m[1], 10);
          if (!isNaN(val) && val > maxVal) {
            maxVal = val;
          }
        }
      }
      return maxVal + 1;
    }
  } catch (err) {
    // Fallback silently if IO exceptions occur
  }

  return 1;
}

function initSessionContext(template, batchSize) {
  const now = new Date();
  
  const y = String(now.getFullYear());
  const M = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const sec = String(now.getSeconds()).padStart(2, '0');
  
  // Generate random string (A-Z, a-z, 0-9)
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let randomStr = '';
  for (let i = 0; i < 6; i++) {
    randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  // 1. Semi-resolve time and random variables (and standard batch index {S})
  let semiResolved = template
    .replace(/{y}/g, y)
    .replace(/{M}/g, M)
    .replace(/{d}/g, d)
    .replace(/{h}/g, h)
    .replace(/{m}/g, m)
    .replace(/{sec}/g, sec)
    .replace(/{second}/g, sec)
    .replace(/{random}/g, randomStr)
    .replace(/{S}/g, String(sessionCohortRunCounter));

  // 2. Scan and resolve dynamic batch index {s} from the semi-resolved template
  const startS = scanPlaceholder(semiResolved, '{s}');

  // 3. Fully replace {s} in semiResolved context to prepare for agent index {n} scanning
  let semiResolvedWithS = semiResolved.replace(/{s}/g, String(startS));

  // 4. Scan and resolve dynamic agent index {n}
  const startN = scanPlaceholder(semiResolvedWithS, '{n}');

  currentSessionContext = {
    y, M, d, h, m, sec,
    random: randomStr,
    startS,
    startN
  };
}

function resolveDirPath(template, index) {
  if (!currentSessionContext) {
    // Prior to execution start, show the templates on the UI
    let resolved = template;
    if (!template.includes('{N}') && !template.includes('{i}') && !template.includes('{n}')) {
      resolved = path.join(template, `result_{N}`);
    }
    return resolved;
  }

  const ctx = currentSessionContext;
  let resolved = template;
  if (!template.includes('{N}') && !template.includes('{i}') && !template.includes('{n}')) {
    resolved = path.join(template, `result_{N}`);
  }

  // Replace time & random variables (and static batch index {S})
  resolved = resolved
    .replace(/{y}/g, ctx.y)
    .replace(/{M}/g, ctx.M)
    .replace(/{d}/g, ctx.d)
    .replace(/{h}/g, ctx.h)
    .replace(/{m}/g, ctx.m)
    .replace(/{sec}/g, ctx.sec)
    .replace(/{second}/g, ctx.sec)
    .replace(/{random}/g, ctx.random)
    .replace(/{S}/g, String(sessionCohortRunCounter));

  // Replace sequence numbers
  resolved = resolved
    .replace(/{N}/g, String(index))
    .replace(/{i}/g, String(index))
    .replace(/{s}/g, String(ctx.startS))
    .replace(/{n}/g, String(ctx.startN + index - 1));

  return resolved;
}

function checkDirectoryConflict(template, batchSize) {
  for (let i = 1; i <= batchSize; i++) {
    const dir = resolveDirPath(template, i);
    const resolvedDir = path.resolve(process.cwd(), dir);
    try {
      if (fs.existsSync(resolvedDir)) {
        const stat = fs.statSync(resolvedDir);
        if (!stat.isDirectory()) {
          return true; // Conflict: path is a file
        }
        const files = fs.readdirSync(resolvedDir);
        if (files.length > 0) {
          return true; // Conflict: directory is not empty
        }
      }
    } catch (e) {
      // Ignore reading issues
    }
  }
  return false;
}

module.exports = {
  settings,
  updateSettings,
  resolveDirPath,
  initSessionContext,
  clearSessionContext,
  commitSessionRun,
  checkDirectoryConflict
};