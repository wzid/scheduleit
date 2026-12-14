// Turns "name=<commit, directory or floor>" into a production build in a temporary directory.
// Commits are exported with `git archive`, so no checkout or worktree of the user is touched.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 1 << 28 });

function build(dir) {
  const run = (command, args) =>
    execFileSync(command, args, {
      cwd: dir,
      stdio: ['ignore', 'pipe', 'inherit'],
      maxBuffer: 1 << 28,
      env: {
        PATH: process.env.PATH,
        HOME: homedir(),
        TMPDIR: process.env.TMPDIR ?? tmpdir(),
        // the build imports the server code, which wants these to exist; nothing is contacted
        TURSO_DB_URL: 'http://127.0.0.1:9',
        TURSO_DB_AUTH_TOKEN: 'bench',
        UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:9',
        UPSTASH_REDIS_REST_TOKEN: 'bench'
      }
    });
  run('bun', ['install', '--frozen-lockfile']);
  run('npx', ['vite', 'build']);
  writeFileSync(join(dir, '.bench-built'), '');
}

export function prepare(argument, work) {
  const [name, source = name] = argument.split('=');
  if (source === 'floor') return { name, floor: 'network', source };
  if (source === 'floor-cached') return { name, floor: 'cached', source };

  if (existsSync(source) && statSync(source).isDirectory()) {
    // a working directory: copy what git would see, always rebuild
    const from = resolve(source);
    const dir = join(work, `dir-${name}`);
    rmSync(dir, { recursive: true, force: true });
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
      cwd: from
    });
    for (const file of String(files).split('\0').filter(Boolean)) {
      if (!existsSync(join(from, file))) continue; // deleted but not committed
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(join(from, file), join(dir, file));
    }
    console.log(`building ${name} from ${from}`);
    build(dir);
    return { name, dir, source: from };
  }

  const commit = String(git('rev-parse', `${source}^{commit}`)).trim();
  const dir = join(work, `commit-${commit}`);
  if (!existsSync(join(dir, '.bench-built'))) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    execFileSync('tar', ['-x', '-C', dir], { input: git('archive', commit) });
    console.log(`building ${name} at ${commit.slice(0, 7)}`);
    build(dir);
  }
  return { name, dir, source: commit };
}
