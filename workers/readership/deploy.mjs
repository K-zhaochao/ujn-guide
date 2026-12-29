// 在站长本机运行。Wrangler 管理登录凭据，仓库只记录经过验证的 HTTPS 入口。
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const publicPath = 'workers/readership/config.json';
const load = name => JSON.parse(readFileSync(join(here, name), 'utf8'));
const settings = load('config.json');
const config = load('wrangler.json');
const db = config.d1_databases[0];
const { values } = parseArgs({ options: { check: { type: 'boolean' }, endpoint: { type: 'string' },
  'no-push': { type: 'boolean' } } });
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };

function run(cmd, args, capture = false, allowFailure = false) {
  const result = spawnSync(cmd, args, { cwd: root, env, encoding: 'utf8',
    stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) throw new Error(cmd === 'git'
    ? 'Git 操作未完成。请核对分支、远端和写入权限。' : 'Cloudflare 操作未完成，请查看上方提示。');
  return result.stdout?.trim();
}
const git = (...args) => run('git', args, true);
const wrangler = (args, capture, allowFailure) => run(process.execPath,
  [process.env.npm_execpath, 'exec', '--yes', '--package=wrangler@4.172.0', '--', 'wrangler', ...args],
  capture, allowFailure);

function publicationRemote() {
  if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain', '--', 'workers/readership')) {
    throw new Error('请在 main 分支执行，并先处理 workers/readership 下的本地改动。');
  }
  const remote = git('remote').split(/\s+/).find(name =>
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)K-zhaochao\/ujn-guide(?:\.git)?$/i
      .test(git('remote', 'get-url', '--push', name)));
  if (!remote) throw new Error('未找到 K-zhaochao/ujn-guide 的 GitHub 远端。仅部署服务可加 -- --no-push。');
  git('fetch', '--no-tags', remote, 'refs/heads/main');
  if (git('rev-parse', 'FETCH_HEAD') !== git('rev-parse', 'HEAD')) {
    throw new Error('请先同步 GitHub main，避免连带发布本地提交。');
  }
  return remote;
}

async function login() {
  const user = () => JSON.parse(wrangler(['whoami', '--json'], true, true) || '{}');
  let profile = user();
  if (profile.loggedIn === false) {
    console.log('请在浏览器中登录 Cloudflare 并授权管理 Worker 和 D1。');
    wrangler(['login', '--scopes', 'account:read', 'user:read', 'workers_scripts:write', 'd1:write']);
    profile = user();
  }
  if (!profile.loggedIn) throw new Error('未登录 Cloudflare。');
  if (env.CLOUDFLARE_ACCOUNT_ID) return;
  const accounts = profile.accounts || [];
  if (accounts.length <= 1) return;
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    accounts.forEach(({ name }, i) => console.log(i + 1, name));
    const number = Number(await input.question('请选择用于校园通的 Cloudflare 账户编号：'));
    if (!accounts[number - 1]) throw new Error('没有选中账户。');
    env.CLOUDFLARE_ACCOUNT_ID = accounts[number - 1].id;
  } finally { input.close(); }
}

function databaseId() {
  const lookup = () => JSON.parse(wrangler(['d1', 'list', '--json'], true))
    .find(database => database.name === db.database_name)?.uuid;
  let id = lookup();
  if (!id) {
    wrangler(['d1', 'create', db.database_name, '--location', 'apac', '--no-update-config']);
    id = lookup();
  }
  if (!id) throw new Error('未找到新建的 D1，请稍后重试。');
  return id;
}

function publishedURL(output) {
  const deployments = readFileSync(output, 'utf8').trim().split('\n').map(row => JSON.parse(row));
  const result = deployments.findLast(row => row.type === 'deploy' && row.worker_name === config.name);
  for (const target of result?.targets || []) {
    const host = target.replace(/^https:\/\//, '').replace(/\/$/, '');
    if (host.startsWith(config.name + '.') && /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(host)) {
      return 'https://' + host;
    }
  }
  throw new Error('未获取到 workers.dev 地址，请检查是否已启用 workers.dev 子域。');
}

async function verify(endpoint) {
  if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(endpoint)) throw new Error('统计地址须为 HTTPS 域名。');
  const origin = new URL(settings.site).origin;
  for (let i = 0; i < 5; i++) {
    if (i) await wait(1500 * i);
    try {
      const response = await fetch(endpoint + '/v1/summary', {
        headers: { Origin: origin }, redirect: 'error', signal: AbortSignal.timeout(8500),
      });
      if (response.status !== 200 || response.headers.get('access-control-allow-origin') !== origin) continue;
      const json = await response.json();
      if (json.version === 1 && json.articles && Array.isArray(json.home) && Array.isArray(json.places)) return;
    } catch { /* 新域名的证书和路由可能还未生效。 */ }
  }
  throw new Error('未能验证 ' + endpoint + '。请检查域名及正式站 readership.json，可稍后重跑。未改动站点配置。');
}

async function deploy(dir) {
  const remote = values.check || values['no-push'] ? null : publicationRemote();
  if (!values.check) {
    await login();
    db.database_id = databaseId();
  }
  const temporary = join(dir, 'wrangler.json');
  config.main = relative(dir, join(here, config.main)).replaceAll('\\', '/');
  config.vars = { SITE_URL: settings.site };
  writeFileSync(temporary, JSON.stringify(config));
  const using = ['--config', temporary];
  wrangler(['d1', 'execute', db.binding, ...using, '--file', join(here, 'schema.sql'), '--yes',
    ...(values.check ? ['--local', '--persist-to', join(dir, 'local')] : ['--remote'])]);
  if (values.check) {
    wrangler(['deploy', ...using, '--dry-run', '--outdir', join(dir, 'bundle')]);
    console.log('本地建表及打包通过，未连接正式数据库。');
    return;
  }
  env.WRANGLER_OUTPUT_FILE_PATH = join(dir, 'deployment.jsonl');
  wrangler(['deploy', ...using]);
  const endpoint = values.endpoint?.replace(/\/$/, '') || publishedURL(env.WRANGLER_OUTPUT_FILE_PATH);
  await verify(endpoint);
  console.log('统计服务验证通过：', endpoint);
  if (settings.endpoint === endpoint) return;
  if (settings.endpoint && !values.endpoint) throw new Error('原地址与本次部署不同。请核对账户，切换地址可指定 --endpoint。');
  writeFileSync(join(root, publicPath), JSON.stringify({ ...settings, endpoint }, null, 2) + '\n');
  if (remote) {
    git('commit', '--only', '-m', '启用校园通公开阅读统计服务', '--', publicPath);
    git('push', remote, 'HEAD:refs/heads/main');
    console.log('已推送公开服务地址到 GitHub main。Pages 发布后开始统计。');
  } else console.log('已更新 ' + publicPath + '，请随站点一起发布。');
}

const cache = join(here, '.wrangler');
mkdirSync(cache, { recursive: true });
const dir = mkdtempSync(join(cache, 'deploy-'));
try {
  await deploy(dir);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
