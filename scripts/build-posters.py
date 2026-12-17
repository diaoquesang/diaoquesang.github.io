"""Render poster PDFs to JPG images for the homepage lightbox.

Usage (from anywhere):
    python scripts/build-posters.py            # convert new/changed posters
    python scripts/build-posters.py --force    # re-render everything

Every pdfs/*_Poster.pdf (e.g. pdfs/WDT-MD_Poster.pdf) becomes
images/posters/WDT-MD_Poster.jpg, long edge 2000px, JPEG q86. Other PDFs
(e.g. BS-LDM_Graph.pdf) are ignored. Requires PyMuPDF (pip install pymupdf).

After adding a poster:
  1. drop <Name>_Poster.pdf into pdfs/
  2. run this script
  3. in _data/publications.yml set the Poster resource url to
     images/posters/<Name>_Poster.jpg
"""
import sys
from pathlib import Path

try:
    import pymupdf
except ImportError:
    sys.exit("PyMuPDF is missing. Install it with: pip install pymupdf")

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "pdfs"
DST = ROOT / "images" / "posters"
LONG_EDGE = 2000
QUALITY = 86


def main() -> int:
    force = "--force" in sys.argv
    DST.mkdir(parents=True, exist_ok=True)
    pdfs = sorted(SRC.glob("*_Poster.pdf"))
    if not pdfs:
        print(f"No *_Poster.pdf found in {SRC}")
        return 0

    for pdf in pdfs:
        out = DST / (pdf.stem + ".jpg")
        if not force and out.exists() and out.stat().st_mtime >= pdf.stat().st_mtime:
            print(f"skip   {out.relative_to(ROOT)} (up to date)")
            continue
        with pymupdf.open(pdf) as doc:
            page = doc[0]
            r = page.rect
            scale = LONG_EDGE / max(r.width, r.height)
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))
            pix.pil_save(out, format="JPEG", quality=QUALITY, optimize=True)
            print(f"render {pdf.name} -> {out.relative_to(ROOT)} "
                  f"({pix.width}x{pix.height}, {out.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
