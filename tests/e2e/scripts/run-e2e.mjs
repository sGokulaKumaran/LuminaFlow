import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const e2eRoot = path.resolve(__dirname, '..');

const VALID_TIERS = new Set(['1', '2', '3', '4', 'all']);

export function parseCliArgs(argv) {
  const opts = {
    tier: null,
    list: false,
    selfTest: false,
    mock: false,
    grep: null,
    help: false,
    passthrough: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--list') {
      opts.list = true;
    } else if (arg === '--self-test') {
      opts.selfTest = true;
    } else if (arg === '--mock') {
      opts.mock = true;
    } else if (arg.startsWith('--tier=')) {
      opts.tier = arg.slice('--tier='.length);
    } else if (arg === '--tier') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --tier');
      }
      opts.tier = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--grep=')) {
      opts.grep = arg.slice('--grep='.length);
    } else if (arg === '--grep') {
      if (i + 1 >= argv.length) {
        throw new Error('Missing value for --grep');
      }
      opts.grep = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      opts.passthrough.push(arg);
    }
  }

  if (opts.tier !== null && !VALID_TIERS.has(opts.tier)) {
    throw new Error(
      `Invalid --tier="${opts.tier}". Expected one of: 1, 2, 3, 4, all.`,
    );
  }

  return opts;
}

export function buildTierGrep(tier) {
  if (!tier) return null;
  if (tier === 'all') return '\\[T[1-4]-';
  return `\\[T${tier}-`;
}

function collectSpecFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSpecFiles(full));
    } else if (entry.isFile() && /\.(spec|test)\.(ts|js|mjs)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function collectSelfTestFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.test\.(mjs|js|ts)$/.test(e.name))
    .map((e) => path.join(dir, e.name));
}

function runSubprocess(command, args, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: e2eRoot,
      env,
      stdio: 'inherit',
    });
    child.on('exit', (code, signal) => {
      if (typeof code === 'number') {
        resolve(code);
      } else {
        process.stderr.write(`Process terminated by signal ${String(signal)}\n`);
        resolve(1);
      }
    });
    child.on('error', (err) => {
      process.stderr.write(`Failed to start subprocess: ${err.message}\n`);
      resolve(1);
    });
  });
}

function printHelp() {
  process.stdout.write(
    [
      'LuminaFlow E2E Test Runner',
      '',
      'Usage: node scripts/run-e2e.mjs [options]',
      '',
      'Options:',
      '  --tier=<1|2|3|4|all>   Filter specs by tier tag ([T1-..], [T2-..], etc.)',
      '  --list                 List discovered Playwright tests without executing',
      '  --self-test            Run offline harness self-tests (node --import tsx --test)',
      '  --mock                 Opt into MockAppServer (sets LUMINAFLOW_MOCK=1)',
      '  --grep=<pattern>       Pass custom Playwright --grep filter',
      '  --help, -h             Show this help message',
      '',
    ].join('\n'),
  );
}

async function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.selfTest) {
    const selfTestFiles = collectSelfTestFiles(path.join(e2eRoot, 'self-tests'));
    if (selfTestFiles.length === 0) {
      process.stderr.write('No self-test files found under self-tests/\n');
      process.exitCode = 1;
      return;
    }
    const code = await runSubprocess(
      process.execPath,
      ['--import', 'tsx', '--test', ...selfTestFiles],
      { ...process.env },
    );
    process.exitCode = code;
    return;
  }

  const playwrightCli = path.join(
    e2eRoot,
    'node_modules',
    '@playwright',
    'test',
    'cli.js',
  );
  if (!fs.existsSync(playwrightCli)) {
    process.stderr.write(
      `Playwright CLI not found at "${playwrightCli}". Run "npm install" in "${e2eRoot}".\n`,
    );
    process.exitCode = 1;
    return;
  }

  const pwArgs = [playwrightCli, 'test'];
  if (opts.list) {
    pwArgs.push('--list');
  }

  const effectiveGrep = opts.grep ?? buildTierGrep(opts.tier);
  if (effectiveGrep) {
    pwArgs.push(`--grep=${effectiveGrep}`);
  }

  const specFiles = collectSpecFiles(path.join(e2eRoot, 'specs'));
  if ((opts.list || opts.mock) && !effectiveGrep && specFiles.length === 0) {
    pwArgs.push('--pass-with-no-tests');
  }

  if (opts.passthrough.length > 0) {
    pwArgs.push(...opts.passthrough);
  }

  const childEnv = { ...process.env };
  if (opts.mock) {
    childEnv.LUMINAFLOW_MOCK = '1';
  }

  const exitCode = await runSubprocess(process.execPath, pwArgs, childEnv);
  process.exitCode = exitCode;
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isEntrypoint) {
  void main();
}
