# LabColorPicker

A lightweight, independent colour-matching panel for Adobe Illustrator, built for everyday prepress work.

Following the changes to [Pantone integration in Adobe Creative Cloud](https://www.pantone.com/articles/faq/pantone-connect-adobe-faq), I wanted to make better use of the colour libraries already available in my workflow. LabColorPicker separates colour matching from the library itself: it works with existing local colour books, including compatible legacy libraries, as well as custom swatches.

**Version 1.1.0 · Source preview · macOS / Windows · Adobe CEP**

## Features

- Detects compatible local ACB colour books in standard Adobe application and Illustrator user preset locations.
- Imports Adobe Color Book (.acb), Adobe Swatch Exchange (.ase) and Illustrator swatch library (.ai) files.
- Compares against the active document's swatches without needing external colour books.
- Matches a selected object's colour, a typed HEX colour or a CIELAB value against the selected library using CIEDE2000 (ΔE00).
- Shows the closest match and up to five alternatives, with visual comparison and numerical colour difference.
- Applies a selected spot colour to fills or strokes, or adds it to the document's Swatches panel.
- Works locally without a service account, external API or package installation.

No proprietary colour books are included. Users must supply libraries they are authorised to use. This is not a replacement for the official current Pantone colour database.

## Installation

The manifest targets Illustrator 2019 (23.0) and later with CEP 9 or newer. Actual compatibility depends on the Illustrator/CEP version, OS, and local security settings; cross-platform runtime testing is still pending.

**Important:** this is an unsigned development extension. The included installers enable CEP's PlayerDebugMode for versions 9–14, affecting the current user's ability to load unsigned extensions in Adobe hosts. They replace the existing extension folder if present. The macOS installer also removes quarantine metadata from the installed panel. Review the scripts before running them, back up an existing installation, and use only trusted source files. Do not run these installers on a managed workstation without approval. Prefer a signed package for wider production deployment.

1. Download the source ZIP from GitHub (Code > Download ZIP) and extract it.
2. Close Illustrator.
3. On macOS, run `Install_Mac.command` (or use `bash Install_Mac.command` from the extracted directory). On Windows, run `Install_Windows.bat`.
4. Restart Illustrator and open **Window > Extensions > LabColorPicker**.

### Upgrading from a development build

The renamed extension has a new CEP identifier and installation folder. If an earlier development build is installed, close Illustrator and remove that older panel folder manually before installing this version. Previous panel preferences and imported-library references may need to be set again. The installer does not delete the old panel or its data.

### Manual installation

Copy the entire `com.dmytrosalenko.labcolorpicker` folder into your user CEP extensions directory:

| OS | Path |
| --- | --- |
| macOS | `~/Library/Application Support/Adobe/CEP/extensions/` |
| Windows | `%APPDATA%\Adobe\CEP\extensions\` |

If the host requires it, enable unsigned development extensions for the corresponding CEP runtime only; see [Adobe's CEP debugging guide](https://github.com/Adobe-CEP/Getting-Started-guides/blob/master/Client-side%20Debugging/readme.md).

To uninstall, close Illustrator and remove only the installed `com.dmytrosalenko.labcolorpicker` folder. Restore the PlayerDebugMode preferences to their previous values (or remove the values if originally absent); do not change unrelated extensions' settings. The panel may retain imported-file paths, AI library cache and UI preferences in CEP local storage. A local `LabColorPicker/diag.json` in the CEP user-data location records display-scale diagnostics.

## Workflow

1. Select the colour book in the library dropdown. Use the folder icon to import an additional library, or choose **Document Swatches**.
2. Enable the eyedropper and select an object. Alternatively, disable tracking and enter a HEX value (e.g. `#4878A8`) or Lab value (e.g. `lab 55 -12 -30`). A search by swatch name or number filters the library.
3. Inspect the nearest matches and ΔE00. Select a preferred swatch.
4. Choose **Apply** for fill, Shift + Apply for stroke, or **Add to Swatches**. Double-clicking a swatch applies it. When nothing supported is selected, Apply sets the document's default fill or stroke.

The panel menu supports refreshing library discovery, removing imported references, clearing cached library data and adjusting panel size.

## Supported sources

| Source | Notes |
| --- | --- |
| ACB | Lab, RGB and CMYK books; compatible legacy Pantone and other colour books, when available locally |
| ASE | Lab, RGB, CMYK, grayscale; user-supplied exports |
| AI | Reads swatches by opening and closing an Illustrator file without saving |
| Document Swatches | Current document; refresh/reselect after changes |

Import references the original file rather than copying it. Keep the file accessible. The scanner uses standard preset paths and limited recursion; not all installed books or custom install locations will be discovered. Import manually if necessary.

## Colour science and production limitations

- Selected RGB/CMYK colours are converted using Illustrator's colour conversion API. Exact behaviour depends on host colour settings; the panel does not explicitly select an ICC profile.
- Lab libraries retain their stored Lab definitions (subject to file precision). RGB library values are interpreted as sRGB. CMYK library values are converted through Illustrator when possible; a simple approximation is used if unavailable. HEX inputs are interpreted as sRGB. Spot tints are estimated, not measured.
- CIEDE2000 compares colour coordinates, not ink formulations. On-screen swatches are approximate sRGB previews, clipped to display gamut. ΔE indicators are advisory, not production acceptance criteria.
- Existing same-name spot swatches are reused, even if their definitions differ. New spot swatches attempt a Lab definition and can fall back to RGB/CMYK. Verify spot name, definition and separations before output.
- Matching samples the first selected item/child or gradient stop, not every colour in the artwork. Applying a colour to a group can recolour multiple children, add fills/strokes or replace gradients. Use a copy of the artwork and review the result.
- Imported AI swatch data and library results can become stale; clear the cache and reload after updates. Use trusted, well-formed library files only. Malformed files are not robustly validated in this version.

A numerical match is not a physical colour proof. Confirm final ink selection against the customer's approved colour reference, relevant substrate/ink system and production tolerances.

## Development

The panel uses HTML, CSS and JavaScript for CEP, and ExtendScript to communicate with Illustrator. No build step is required.

```text
com.dmytrosalenko.labcolorpicker/
  CSXS/manifest.xml      CEP configuration
  index.html             Panel markup
  css/style.css          Panel styling
  js/colormath.js        Lab/sRGB conversions and CIEDE2000
  js/parsers.js          ACB and ASE readers
  js/main.js             Panel and CEP bridge
  jsx/host.jsx           Illustrator operations
tests/smoke.js           Synthetic, dependency-free tests
```

With Node.js installed, run `node tests/smoke.js`. This checks selected published CIEDE2000 reference pairs, RGB conversions and synthetic file parsing. It does not test Illustrator integration. See [validation checklist](docs/VALIDATION.md) and [security notes](SECURITY.md).

## Credits and licence

Created by Dmytro Salenko, a prepress engineer, with assistance from Claude Code.

Colour difference method: G. Sharma, W. Wu, E. N. Dalal (2005), *The CIEDE2000 Color-Difference Formula: Implementation Notes, Supplementary Test Data, and Mathematical Observations*.

Code is offered under the [MIT License](LICENSE). Third-party colour books, trademarks and Adobe software are not covered by this licence. Adobe, Illustrator, Pantone and other colour-system names are used solely to describe compatibility. This independent project is not affiliated with or endorsed by Adobe or Pantone.
