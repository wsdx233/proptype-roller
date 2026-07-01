# PTRoller (ProtypeRoller)

PTRoller (Prototype Roller) is a Node.js-based Terminal User Interface (TUI) tool designed to batch-generate codebase prototypes in parallel, using multiple **Pi** AI coding agents in headless JSON-RPC mode.

## Features

- **TUI interface**: Main screen mimics OpenCode style styling and UI alignment, but features a custom **PTROLLER** ASCII art title logo.
- **Interactive Configuration**: Real-time status indicators for settings with warnings highlights. Press `ctrl+p` to trigger the **Command Palette modal**, where you can select and edit:
  - **Provider** (pick from `am`, `google`, `openai`, `anthropic`, `context`, etc., or enter a custom name)
  - **Model** (pick from `gemini-3.5-flash-low`, `gemini-3.1-pro-preview`, `gemini-2.5-pro`, `claude-opus-4.8`, etc., or enter a custom model ID)
  - **Thinking Intensity** (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`)
  - **Batch Size (N)** (number of agents to run in parallel, default 10)
  - **Output Directory** (default `./results/result_{N}`, resolving `{N}` dynamically per agent)
  - **Output Format** (React/TSX, HTML/CSS/JS, Python/Flask, Vue/TS, etc.)
- **Interactive Input Editor**: Focusable prompt editor. Supports multi-line inputs (`Enter` adds newline).
- **Execution Screen (Split Layout)**:
  - **Left side**: Select and swap between active agents using `↑/↓` Arrow Keys. Displays progress percent and status icons (⟳/✓/✗) for each agent.
  - **Center window**: Live scrollable terminal log of the currently selected agent's reasoning, tool executions (e.g. `write`, `bash`), and generated code outputs. Use `PageUp` / `PageDown` to manually scroll long console streams.
  - **Right side**: Global stats (average cohort progress, completed agents count, elapsed timer) alongside beautiful text progress bars showing live agent generation updates.
- **Process Management**: Graceful teardown. Pressing `Esc` asks for conformation before terminating all active workers, and the app safely cleans up all spawned `pi` subprocesses upon exit.

## Setup & Running

Ensure you have Node.js installed, and install the local package dependencies:

```bash
# Install dependencies
npm install

# Link globally (optional, allows running 'ptroller' from anywhere)
npm link
```

Launch the tool inside your project directory:

```bash
# Run the local script
node cli.js

# Or if linked globally
ptroller
```

> Make sure your LLM API keys (e.g., `GEMINI_API_KEY`, etc.) are set in your environment variables prior to running.

## Keyboard Interaction Guide

- **Home Screen**:
  - `ctrl+p`: Open Command Palette to adjust settings.
  - `Enter`: Add a new line in the prompt editor.
  - `ctrl+enter` or `ctrl+s`: Start processing and run parallel agents.
- **Settings Moods**:
  - `Arrow keys Up/Down`: Navigate options/lists.
  - `Enter`: Select an option or confirm a text field.
  - `Esc`: Close option, cancel editing, or return to home.
- **Execution View**:
  - `Arrow keys Up/Down`: Highlight another agent to view their output.
  - `PageUp` / `PageDown`: Scroll through the currently selected agent's log.
  - `Esc`: If cohort completed, press to return directly to the main input screen. If processes are still running, prompts to safely abort and return home.
  - `ctrl+c`: Exits the application and kills all active background worker processes.
