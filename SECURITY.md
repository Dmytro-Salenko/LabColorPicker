# Security notes

Version 1.1.0 is a source preview, not a signed production distribution.

- No network calls, telemetry, secrets or embedded colour databases were identified during static review of the supplied sources. This is not a security certification.
- The CEP bridge executes ExtendScript in Illustrator. Install only reviewed code and import only trusted local files.
- The installers enable unsigned extensions for several CEP runtimes and replace the existing panel directory; the macOS script removes quarantine metadata from the installed directory. Read the README before installation.
- ACB and ASE readers do not adequately check bounds, declared string lengths or numeric input. Invalid or hostile books may freeze the panel or yield incorrect readings. Harden parsers before distributing a signed production build.
- AI libraries are opened by Illustrator with alerts suppressed. Use only trusted files, ideally with no existing document of the same path open.
- Local storage contains imported paths and cached AI swatches; display diagnostics are stored on disk. Avoid sharing these files or customer artwork in issue reports.

If you discover a security problem, use GitHub's private vulnerability reporting if enabled or contact the maintainer privately. Include versions and a minimal synthetic example; do not attach proprietary colour libraries or customer material.
