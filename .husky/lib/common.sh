# Shared helpers for the git hooks in .husky/ (sourced by each hook, never run as a hook itself).
# Husky runs every hook with `sh -e` from the repo root, after sourcing ~/.config/husky/init.sh if it exists.

fail() {
    printf '\n\033[31m✖ %s\033[0m\n' "$1" >&2
    shift
    for line in "$@"; do printf '%s\n' "$line" | sed 's/^/  /' >&2; done
    printf '\n' >&2
    exit 1
}

note() {
    printf '\033[33m! %s\033[0m\n' "$1" >&2
    shift
    for line in "$@"; do printf '%s\n' "$line" | sed 's/^/  /' >&2; done
}

# GUI git clients (VS Code, Fork, GitHub Desktop, …) often start hooks without your shell profile, so nvm's node and a
# global pnpm are missing. The fix lives in ~/.config/husky/init.sh, which husky sources before every hook.
need_pnpm() {
    command -v pnpm > /dev/null 2>&1 && return 0
    fail 'pnpm is not on PATH inside git hooks.' \
        'Install it once: npm install --global pnpm@<version in package.json "packageManager">' \
        'Committing from a GUI client? Put your PATH setup in ~/.config/husky/init.sh, e.g.:' \
        '  export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"'
}

# Files in the commit being made (added, copied, modified, renamed), one per line.
staged_files() {
    git diff --cached --name-only --diff-filter=ACMR
}
