// Commit messages follow Conventional Commits (README "Git workflow and hooks"); checked by .husky/commit-msg.
// Merge, revert, fixup! and squash! commits are ignored by commitlint's defaults.
export default {
    extends: ['@commitlint/config-conventional'],
    rules: {
        // matches the repo's Prettier printWidth
        'header-max-length': [2, 'always', 100],
    },
};
