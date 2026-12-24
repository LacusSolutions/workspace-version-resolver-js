import { execFileSync } from 'node:child_process';

const RELEASE_FILE = 'package.json';
const MAX_PUSH_ATTEMPTS = 3;

/**
 * Runs a Git command with the semantic-release context.
 *
 * @param {string[]} args Git arguments.
 * @param {{
 *   cwd: string;
 *   env: Record<string, string | undefined>;
 *   stdio?: 'pipe' | 'inherit';
 * }} options
 *   Command options.
 * @returns {string} The command output when captured.
 */
function runGit(args, { cwd, env, stdio = 'pipe' }) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio });
}

/**
 * Pushes the release commit, rebasing it whenever the branch has advanced since
 * the release started. A conflicting change to the version aborts the rebase,
 * so it is never overwritten.
 *
 * @param {string} repositoryUrl Authenticated repository URL.
 * @param {string} branchName Release branch name.
 * @param {{ cwd: string; env: Record<string, string | undefined> }} options
 *   Command options.
 * @returns {void}
 */
function pushReleaseCommit(repositoryUrl, branchName, { cwd, env }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      runGit(['push', repositoryUrl, `HEAD:${branchName}`], { cwd, env, stdio: 'inherit' });

      return;
    } catch (error) {
      if (attempt === MAX_PUSH_ATTEMPTS) {
        throw error;
      }
    }

    runGit(['fetch', repositoryUrl, branchName], { cwd, env, stdio: 'inherit' });

    try {
      runGit(['rebase', 'FETCH_HEAD'], { cwd, env, stdio: 'inherit' });
    } catch (error) {
      runGit(['rebase', '--abort'], { cwd, env, stdio: 'inherit' });

      throw error;
    }
  }
}

/**
 * Commits and pushes the version bumped into `package.json` only after every
 * publish plugin succeeded, so a failed npm publish leaves no release commit.
 *
 * The commit is marked with `[skip release]` so it never counts as a change to
 * be released by itself.
 *
 * @param {object} _pluginConfig Unused plugin configuration.
 * @param {object} context Semantic-release plugin context.
 * @returns {void}
 */
export async function success(_pluginConfig, context) {
  const { branch, cwd, env, logger, nextRelease, options } = context;
  const status = runGit(['status', '--porcelain', '--', RELEASE_FILE], { cwd, env });

  if (status.trim() === '') {
    logger.log('No version change to commit for %s', nextRelease.version);

    return;
  }

  const message = `chore: deploy ${nextRelease.version} [skip ci] [skip release]\n\n${nextRelease.notes}`;

  runGit(['add', '--', RELEASE_FILE], { cwd, env, stdio: 'inherit' });
  runGit(['commit', '-m', message], { cwd, env, stdio: 'inherit' });
  pushReleaseCommit(options.repositoryUrl, branch.name, { cwd, env });

  logger.log('Committed and pushed release version %s', nextRelease.version);
}
