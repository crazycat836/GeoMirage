"""The phone page, read once from ``page.html`` next to this module.

The PyInstaller spec ships the HTML as a data file at the same relative
path (see geomirage-backend.spec), so the lookup works frozen too.
"""

from pathlib import Path

PAGE_HTML = (Path(__file__).resolve().parent / "page.html").read_text(encoding="utf-8")
