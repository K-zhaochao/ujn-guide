// npm run verify 在 Windows 和 macOS/Linux 上共用参数，直接复用 CI 的原生脚本。
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const windows = process.platform === 'win32';
const aliases = { '-skipinstall': '--skip-install', '-skipaudit': '--skip-audit', '-target': '--target' };
const { values } = parseArgs({
  args: process.argv.slice(2).map(arg => aliases[arg.toLowerCase()] ?? arg),
  options: {
    target: { type: 'string', default: 'site' },
    'skip-install': { type: 'boolean' },
    'skip-audit': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help || values.target !== 'site') {
  console.log('npm run verify -- [--target site] [--skip-install] [--skip-audit]');
  process.exitCode = values.help ? 0 : 2;
} else {
  const args = windows
    ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', './verify.ps1', '-Target', 'site']
    : ['./verify.sh', '--target', 'site'];
  if (values['skip-install']) args.push(windows ? '-SkipInstall' : '--skip-install');
  if (values['skip-audit']) args.push(windows ? '-SkipAudit' : '--skip-audit');
  const result = spawnSync(windows ? 'powershell.exe' : 'bash', args, {
    cwd: new URL('../../', import.meta.url), stdio: 'inherit',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
