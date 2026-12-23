#!/usr/bin/env python3
"""Run every check locally, the same ones as ``.github/workflows/ci.yml``.

GitHub does not run them on push or on pull requests, so run this before
merging. The checks run at the same time; a failed one prints its output.

Usage::

    python3 tools/run_checks.py            # everything except the bundle
    python3 tools/run_checks.py --bundle   # also build the backend bundle (does not start it)

Needs the backend requirements plus ``pytest pytest-asyncio`` in the current
Python, and ``npm install`` done in ``frontend/``. ``--bundle`` also needs
``pyinstaller``.
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
FRONTEND = REPO_ROOT / "frontend"
BACKEND = REPO_ROOT / "backend"
WS_TYPES = FRONTEND / "src" / "generated" / "api-contract.ts"

sys.path.insert(0, str(REPO_ROOT))
from tools.terminal_ui import bold, dim, green  # noqa: E402

Result = tuple[bool, str]


def _run(*cmd: str, cwd: Path = REPO_ROOT) -> Result:
    try:
        p = subprocess.run(
            cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace",
        )
    except FileNotFoundError as e:
        return False, f"找不到指令：{e.filename}（前端套件要先在 frontend/ 執行 npm install）"
    return p.returncode == 0, p.stdout


def _node_bin(name: str) -> str:
    return str(FRONTEND / "node_modules" / ".bin" / name)


def _ws_types() -> Result:
    before = WS_TYPES.read_bytes()
    ok, out = _run(sys.executable, "tools/gen_ws_types.py")
    if ok and WS_TYPES.read_bytes() != before:
        return False, f"{WS_TYPES.relative_to(REPO_ROOT)} 不是最新，已重新產生，請一起 commit。"
    return ok, out


def _electron_syntax() -> Result:
    for f in sorted((FRONTEND / "electron").glob("*.js")):
        ok, out = _run("node", "--check", str(f))
        if not ok:
            return ok, out
    return True, ""


def _vite_build() -> Result:
    # A throwaway folder, so frontend/dist is left alone.
    with tempfile.TemporaryDirectory() as out_dir:
        return _run(_node_bin("vite"), "build", "--outDir", out_dir, "--emptyOutDir", cwd=FRONTEND)


CHECKS: dict[str, Callable[[], Result]] = {
    "後端分層規則": lambda: _run(sys.executable, "tools/check_layers.py"),
    "WS 型別是否最新": _ws_types,
    "後端測試 (pytest)": lambda: _run(sys.executable, "-m", "pytest", "tests", "-q", cwd=BACKEND),
    "前端型別 (tsc)": lambda: _run(_node_bin("tsc"), "--noEmit", "-p", "tsconfig.json", cwd=FRONTEND),
    "前端測試的型別 (tsc)": lambda: _run(_node_bin("tsc"), "--noEmit", "-p", "tsconfig.test.json", cwd=FRONTEND),
    "前端測試 (vitest)": lambda: _run(_node_bin("vitest"), "run", cwd=FRONTEND),
    "Electron 語法": _electron_syntax,
    "前端打包 (vite build)": _vite_build,
}


def _bundle() -> Result:
    return _run(sys.executable, "build.py", "--skip-frontend", "--skip-installer")


def _timed(check: Callable[[], Result]) -> tuple[bool, str, float]:
    start = time.monotonic()
    ok, out = check()
    return ok, out, time.monotonic() - start


def main() -> int:
    parser = argparse.ArgumentParser(description="在本機執行所有檢查")
    parser.add_argument("--bundle", action="store_true", help="另外打包後端 (PyInstaller)，需要幾分鐘")
    args = parser.parse_args()

    checks = dict(CHECKS)
    if args.bundle:
        checks["後端打包 (PyInstaller)"] = _bundle

    failed: list[tuple[str, str]] = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = {pool.submit(_timed, check): name for name, check in checks.items()}
        for job in as_completed(jobs):
            ok, out, secs = job.result()
            name = jobs[job]
            print(f"{green('通過') if ok else bold('失敗')}  {name} {dim(f'{secs:.0f}s')}", flush=True)
            if not ok:
                failed.append((name, out))

    for name, out in failed:
        print(f"\n{bold('── ' + name)}\n{out.rstrip()}")
    print(f"\n{len(checks) - len(failed)}/{len(checks)} 項通過")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
