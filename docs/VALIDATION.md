# Validation status

Source review and automated checks completed on 27 December 2026. Colour-matching, parser and Illustrator-operation logic preserved; the release changes branding, CEP identifiers, installer destinations and an empty-state label.

| Check | Result |
| --- | --- |
| JavaScript and JSX syntax | Pass (Node syntax check; not ExtendScript execution) |
| Manifest XML well-formed | Pass |
| macOS script syntax | Pass (bash -n; installer not executed) |
| CIEDE2000 reference pairs, symmetry and identity | Pass (six pairs) |
| RGB > Lab > RGB round trips | Pass (four samples) |
| Synthetic ACB (Lab), ASE (Lab/CMYK), invalid signatures | Pass |
| Mac/Windows installation; Illustrator integration | Not tested in this environment |
| Robustness against malformed binary inputs | Not established; known validation gaps |

## Manual release checklist

- Install on actual macOS and Windows systems; record Illustrator and CEP versions.
- Open a new RGB and CMYK document; compare reference Lab conversions against an independently verified managed workflow.
- Test local discovery, custom ACB/ASE/AI import, library cache refresh, and document swatches using authorised data.
- Verify fills, strokes, grouped paths, text ranges, spot tints, no selection and same-name swatches.
- Test undo, unsupported artwork, document switching, no document, large libraries and missing files.
- Check spot colour type and alternate colour space in Illustrator and a separations preview/exported PDF.
- Review installer warnings and restore prior CEP debug preferences after testing.
- Harden file parsers and validate finite numeric ranges, handle stale cache and async library switches, and sign the extension before broader production deployment.

Do not upload customer materials, diagnostic dumps, or third-party colour books with bug reports.
