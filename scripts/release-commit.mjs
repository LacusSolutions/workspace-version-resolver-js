import { execFileSync } from 'node:child_process';

const RELEASE_FILE = 'package.json';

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
 * Commits and pushes the version bumped into `package.json` only after every
 * publish plugin succeeded, so a failed npm publish leaves no release commit.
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

  const message = `chore: deploy ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}`;

  runGit(['add', '--', RELEASE_FILE], { cwd, env, stdio: 'inherit' });
  runGit(['commit', '-m', message], { cwd, env, stdio: 'inherit' });
  runGit(['push', options.repositoryUrl, `HEAD:${branch.name}`], { cwd, env, stdio: 'inherit' });

  logger.log('Committed and pushed release version %s', nextRelease.version);
}
