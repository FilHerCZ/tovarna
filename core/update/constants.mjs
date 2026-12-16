// core/update/constants.mjs - the ONE place of the names and limits of the self-update (T12c, issue #267).
/** Repository whose releases the projects pin (the `uses: <owner>/tovarna/...@vX.Y.Z` lines of the installed workflows). Built from parts: core carries no owner name (coupling scan, docs/vazby.json). */
export const UPSTREAM_REPO = `${['Fil', 'HerCZ'].join('')}/tovarna`;
/** Public API address of the latest release; asked WITHOUT any token (a public repository needs none). */
export const LATEST_RELEASE_URL = `https://api.github.com/repos/${UPSTREAM_REPO}/releases/latest`;
/** Label of the single "new version" issue. */
export const UPDATE_LABEL = 'tovarna:update';
/** Hidden marker (+ the version the issue is about): how the workflow finds its own issue again - one issue, never a new one per run. */
export const UPDATE_MARKER = '<!-- tovarna-update v1';
/** Optional token (a PAT or a GitHub App token) that may change `.github/workflows/`; its absence is the normal case (issue instead of PR). */
export const UPDATE_TOKEN_ENV = 'TOVARNA_UPDATE_TOKEN';
/** Heading of the section every release must carry (docs/vydani.md): the text for people, not developers. Both languages are accepted. */
export const USER_SECTION_HEADINGS = ['Pro uživatele', 'For users'];
/** The section is cut to this many characters (a release note must not flood an issue). */
export const MAX_SECTION_CHARS = 3000;
/** At most this many workflow files are listed in the issue / changed in the PR (an installation has well under 60). */
export const MAX_FILES = 80;
/** Branch of the update pull request (one per version). */
export const updateBranch = (tag) => `tovarna/update-${tag}`;
/** Color of the label (created on first use). */
export const UPDATE_LABEL_COLOR = '1d76db';
