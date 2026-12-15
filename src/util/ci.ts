/**
 * GitHub Actions workflow-command helpers.
 *
 * These emit annotation lines that the Actions UI surfaces on a run's summary
 * (and inline), but are INERT anywhere else — gated on `GITHUB_ACTIONS==='true'`
 * so local runs and tests stay silent (no stray `::warning::` output).
 *
 * The message and any property values are escaped per the workflow-command spec
 * so a payload can't break out of the command line, and so a stray `%`, newline,
 * or `:` renders faithfully instead of corrupting the annotation.
 * Ref: https://docs.github.com/actions/reference/workflow-commands-for-github-actions
 */

/** Escape a workflow-command *data* segment (the message after `::`). */
function escapeData(value: string): string {
  // `%` MUST be escaped first, else the `%`s we introduce get double-escaped.
  return value.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

/** Escape a workflow-command *property* value (e.g. `title`) — stricter than data. */
function escapeProperty(value: string): string {
  return escapeData(value).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

/**
 * Write a GitHub Actions `::warning::` annotation to stdout.
 *
 * NO-OP unless running under GitHub Actions, so callers can invoke it
 * unconditionally without leaking `::warning::` lines into local/test output.
 */
export function ghWarning(message: string, opts: { title?: string } = {}): void {
  if (process.env.GITHUB_ACTIONS !== 'true') return;
  const props = opts.title ? ` title=${escapeProperty(opts.title)}` : '';
  console.log(`::warning${props}::${escapeData(message)}`);
}
