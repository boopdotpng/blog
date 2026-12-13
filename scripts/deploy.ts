// Build locally and publish dist/ to the gh-pages branch (GitHub Pages serves
// that branch directly, so no Actions minutes are needed).
//
//   bun run deploy            build + deploy
//   bun run deploy --no-build deploy the existing dist/
import { $ } from 'bun';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BRANCH = 'gh-pages';
const CNAME = 'anuraagw.me';
const root = (await $`git rev-parse --show-toplevel`.text()).trim();
process.chdir(root);

const sha = (await $`git rev-parse --short HEAD`.text()).trim();
const dirty = (await $`git status --porcelain`.text()).trim() !== '';
const label = dirty ? `${sha}-dirty` : sha;
if (dirty) console.warn(`warning: uncommitted changes; deploying as ${label}`);

if (!process.argv.includes('--no-build')) await $`bun run --bun build`;
if (!existsSync('dist/index.html')) throw new Error('dist/index.html missing; build first');

await $`git fetch origin ${BRANCH}`.quiet();
const wt = mkdtempSync(path.join(tmpdir(), 'blog-deploy-'));
try {
  await $`git worktree add --detach ${wt} origin/${BRANCH}`.quiet();
  // Replace the branch contents wholesale with the fresh build.
  await $`git -C ${wt} rm -rq --ignore-unmatch .`.quiet();
  await $`cp -R dist/. ${wt}/`;
  await Bun.write(path.join(wt, 'CNAME'), `${CNAME}\n`);
  await Bun.write(path.join(wt, '.nojekyll'), '');
  await $`find ${wt} -name .DS_Store -delete`;
  await $`git -C ${wt} add -A`;

  if ((await $`git -C ${wt} diff --cached --quiet`.nothrow()).exitCode === 0) {
    console.log('nothing changed; site already up to date');
  } else {
    await $`git -C ${wt} commit -qm ${`deploy ${label} (local build)`}`;
    await $`git -C ${wt} push origin HEAD:${BRANCH}`;
    console.log(`deployed ${label} → https://${CNAME} (live in ~1 min)`);
  }
} finally {
  await $`git worktree remove --force ${wt}`.nothrow().quiet();
  rmSync(wt, { recursive: true, force: true });
}
