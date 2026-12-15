#!/usr/bin/env bash
set -euo pipefail

GPT="/home/farzad/Software/apps/SNAP/bin/gpt"
PRODUCT="${1:?Usage: bash c2rcc_msi_gpt.sh /path/to/product.SAFE}"

if [[ ! -d "$PRODUCT" ]]; then
    echo "ERROR: SAFE product directory not found: $PRODUCT"
    exit 1
fi

echo "Step 1/3: Resampling to 20 m..."
"$GPT" Resample \
    -SsourceProduct="$PRODUCT" \
    -PtargetResolution=20 \
    -t s2_20m.dim

echo "Step 2/3: Running C2RCC-MSI..."
"$GPT" c2rcc.msi \
    -SsourceProduct=s2_20m.dim \
    -PnetSet=C2X-COMPLEX-Nets \
    -t s2_c2rcc.dim

echo "Step 3/3: Selecting bands and exporting GeoTIFF..."
"$GPT" BandSelect \
    -SsourceProduct=s2_c2rcc.dim \
    -PsourceBands=conc_chl,conc_tsm,iop_adg,c2rcc_flags \
    -f GeoTIFF-BigTIFF \
    -t s2_c2rcc_subset.tif

echo "Processing completed."
