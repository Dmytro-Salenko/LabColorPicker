#!/bin/bash
# Installs the LabColorPicker panel for Adobe Illustrator (macOS)
cd "$(dirname "$0")"
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/com.dmytrosalenko.labcolorpicker"

echo "Enabling unsigned extensions (PlayerDebugMode)..."
for v in 9 10 11 12 13 14; do
  defaults write com.adobe.CSXS.$v PlayerDebugMode 1
done

echo "Copying panel to: $DEST"
mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST"
cp -R "./com.dmytrosalenko.labcolorpicker" "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null

echo ""
echo "Done. Restart Illustrator and open Window > Extensions > LabColorPicker"
read -n 1 -s -r -p "Press any key to close..."
