// Reserved check placeholder {TOVARNA} (T12a2, issue #300): the root of the tovarna code of the RUNNING process.
// In `check:full --gate` that process is the trusted copy (actions/gate-run), so a PR cannot swap the tool a check points at.
// On a developer machine it is the installed tovarna directory. It is never a sibling and never comes from the project's data.
import { fileURLToPath } from 'node:url';

export const TOVARNA_PLACEHOLDER = 'TOVARNA';
/** Root of the tovarna code (core/checks/lib -> three levels up). */
export const tovarnaRoot = () => fileURLToPath(new URL('../../../', import.meta.url)).replace(/[\\/]$/, '');
/** Placeholder map for `substitute`: project siblings plus the reserved entry (the reserved one always wins). */
export const withTovarna = (siblings = {}) => ({ ...siblings, [TOVARNA_PLACEHOLDER]: tovarnaRoot() });
