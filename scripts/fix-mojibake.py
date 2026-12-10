#!/usr/bin/env python3
"""Repair double-encoded Arabic text (UTF-8 read as cp1252) in Hospital_ERP.

What went wrong
---------------
Some files were opened as Windows-1252, so every byte of their UTF-8 Arabic was
turned into a Latin-1/cp1252 character (D8 -> "Ø", D9 -> "Ù", A7 -> "§",
84 -> "„", 85 -> "…", 8A -> "Š"), and then saved back as UTF-8. The files are
valid UTF-8 today; they just spell Arabic with Latin letters.

The five bytes cp1252 does not define (0x81 0x8D 0x8F 0x90 0x9D) were passed
through unchanged as C1 control characters, so `iconv -f windows-1252` and a
plain `encode('cp1252')` both fail on this data. This script passes them back
as raw bytes.

How the repair works
--------------------
Whole-file round-tripping is not safe: files also contain correct Arabic and
ASCII. Instead the script walks the runs of cp1252-representable characters,
turns each run back into bytes, decodes it as UTF-8, and accepts the result only
if it looks like real text (Arabic, punctuation, symbols, Latin-1; no C1
controls). Anything that does not pass is left exactly as it was.

Usage
-----
    python3 fix-mojibake.py --repo .            # dry run, reports what would change
    python3 fix-mojibake.py --repo . --apply    # write the repaired files
    python3 fix-mojibake.py --repo . --check    # CI gate: exit 1 if mojibake exists

Exit codes: 0 ok / nothing to fix, 1 mojibake found (--check) or a file failed
its safety check, 2 usage or repo problem.

Safe by construction
--------------------
* Dry run unless --apply is passed.
* Refuses to run on a dirty working tree unless --allow-dirty.
* Refuses to write a file if the ASCII characters on any changed line moved.
* Preserves the UTF-8 BOM where the file has one (3 files do).
* Writes LF endings, matching every file already in the repo.
* Skips the one doc that quotes a mojibake sample on purpose.
"""

import argparse
import os
import re
import subprocess
import sys

TEXT_EXT = ('.ts', '.tsx', '.js', '.jsx', '.mjs', '.md', '.json', '.css', '.html', '.yml', '.yaml')

# docs/UAT-TESTING-GUIDE-AR.md:124 quotes a mojibake string on purpose, as
# evidence in a bug note. Repairing it would destroy the point of the note.
DEFAULT_EXCLUDE = ('docs/UAT-TESTING-GUIDE-AR.md',)

SKIP_DIRS = ('node_modules', '.next', '.git', 'dist', 'build', 'coverage')

# A cheap detector for "this line still contains double-encoded text".
SIGNATURE = re.compile(
    'â€'                      # UTF-8 punctuation read as cp1252
    '|Ã[\u0080-\u00bf]'      # lead byte C3
    '|Â[\u0080-\u00bf]'      # lead byte C2
    '|Ø[\u0080-\u00ff]'      # lead byte D8
    '|Ù[\u0080-\u00bf]'      # lead byte D9
)


def is_moji_char(ch):
    """True if this character could be one byte of mangled UTF-8."""
    o = ord(ch)
    if o < 128:
        return False
    if 0x80 <= o <= 0x9F:      # C1 controls: the bytes cp1252 leaves undefined
        return True
    try:
        ch.encode('cp1252')
        return True
    except UnicodeEncodeError:
        return False


def run_to_bytes(run):
    out = bytearray()
    for ch in run:
        o = ord(ch)
        if o < 128 or 0x80 <= o <= 0x9F:
            out.append(o)
        else:
            out += ch.encode('cp1252')
    return bytes(out)


def plausible(text):
    """Reject decodes that are not real text (e.g. stray Latin-1 noise)."""
    if not text or all(ord(c) < 128 for c in text):
        return False
    for c in text:
        o = ord(c)
        if 0x80 <= o <= 0x9F:
            return False
        if (0x0600 <= o <= 0x06FF) or (0x2000 <= o <= 0x206F) \
                or (0x00A0 <= o <= 0x00FF) or o >= 0x2600:
            return True
    return False


def repair_line(line):
    """Return (repaired_line, runs_fixed)."""
    out = []
    i = 0
    n = len(line)
    fixed = 0
    while i < n:
        if not is_moji_char(line[i]):
            out.append(line[i])
            i += 1
            continue
        j = i
        while j < n and is_moji_char(line[j]):
            j += 1
        run = line[i:j]
        cand = None
        if len(run) >= 2:
            try:
                cand = run_to_bytes(run).decode('utf-8')
            except (UnicodeEncodeError, UnicodeDecodeError):
                cand = None
        if cand is not None and cand != run and plausible(cand):
            out.append(cand)
            fixed += 1
        else:
            out.append(run)
        i = j
    return ''.join(out), fixed


def repair_text(text):
    lines = text.split('\n')
    new_lines = []
    runs = 0
    changed = 0
    for ln in lines:
        new, f = repair_line(ln)
        if f:
            runs += f
            changed += 1
        new_lines.append(new)
    return '\n'.join(new_lines), runs, changed


def ascii_skeleton(s):
    return ''.join(c for c in s if ord(c) < 128)


def safe_rewrite(old_text, new_text):
    """Every changed line must keep the exact same ASCII characters."""
    a = old_text.split('\n')
    b = new_text.split('\n')
    if len(a) != len(b):
        return False, 'line count changed'
    for i, (x, y) in enumerate(zip(a, b), 1):
        if x == y:
            continue
        if ascii_skeleton(x) != ascii_skeleton(y):
            return False, f'ASCII changed on line {i}'
    return True, ''


def git(repo, *args):
    return subprocess.run(['git', '-C', repo] + list(args),
                          capture_output=True, text=True)


def collect(repo, excludes):
    r = git(repo, 'ls-files', '-z')
    if r.returncode != 0:
        print(f'error: {repo} is not a git working tree', file=sys.stderr)
        sys.exit(2)
    paths = [p for p in r.stdout.split('\0') if p]
    out = []
    for p in paths:
        if not p.endswith(TEXT_EXT):
            continue
        if any(part in SKIP_DIRS for part in p.split('/')):
            continue
        if p in excludes:
            continue
        out.append(p)
    return sorted(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--repo', default='.', help='repository root (default: .)')
    ap.add_argument('--apply', action='store_true', help='write the repairs')
    ap.add_argument('--check', action='store_true',
                    help='exit 1 if any mojibake is found; writes nothing')
    ap.add_argument('--allow-dirty', action='store_true',
                    help='run even if the working tree has changes')
    ap.add_argument('--exclude', action='append', default=[],
                    help='extra repo-relative path to leave alone (repeatable)')
    ap.add_argument('--verbose', action='store_true', help='list every file')
    args = ap.parse_args()

    repo = os.path.abspath(args.repo)
    excludes = set(DEFAULT_EXCLUDE) | set(args.exclude)

    # Only writing needs a clean tree; --check writes nothing.
    if args.apply and not args.check and not args.allow_dirty:
        st = git(repo, 'status', '--porcelain')
        if st.stdout.strip():
            print('error: working tree is not clean; commit or stash first '
                  '(or pass --allow-dirty)', file=sys.stderr)
            sys.exit(2)

    files = collect(repo, excludes)
    touched = []
    failures = []
    total_runs = 0
    total_lines = 0

    for rel in files:
        path = os.path.join(repo, rel)
        try:
            raw = open(path, 'rb').read()
        except OSError as e:
            failures.append((rel, f'unreadable: {e}'))
            continue
        try:
            text = raw.decode('utf-8')
        except UnicodeDecodeError:
            failures.append((rel, 'not valid UTF-8; left alone'))
            continue
        if not SIGNATURE.search(text):
            continue
        new_text, runs, lines = repair_text(text)
        if not runs:
            continue
        ok, why = safe_rewrite(text, new_text)
        if not ok:
            failures.append((rel, f'safety check failed: {why}'))
            continue
        leftover = len(SIGNATURE.findall(new_text))
        touched.append((rel, runs, lines, leftover))
        total_runs += runs
        total_lines += lines
        if args.apply and not args.check:
            with open(path, 'w', encoding='utf-8', newline='\n') as fh:
                fh.write(new_text)

    for rel, runs, lines, leftover in touched:
        if args.verbose or leftover:
            print(f'  {rel}: {runs} runs on {lines} lines, leftover={leftover}')

    print()
    print(f'files needing repair : {len(touched)}')
    print(f'runs repaired        : {total_runs}')
    print(f'lines changed        : {total_lines}')
    print(f'excluded on purpose  : {", ".join(sorted(excludes)) or "-"}')
    if failures:
        print()
        print('NOT TOUCHED:')
        for rel, why in failures:
            print(f'  {rel}: {why}')
    if args.check:
        print()
        print('check mode: nothing written')
        sys.exit(1 if touched else 0)
    if not args.apply:
        print()
        print('dry run: nothing written. Re-run with --apply to write the files.')
        sys.exit(1 if touched else 0)
    print()
    print('written. Next:')
    print('  git diff --stat          # expect the files listed above')
    print('  git diff -w              # expect only lines that carried Arabic')
    print('  (cd frontend && npx tsc --noEmit)')
    sys.exit(0 if not failures else 1)


if __name__ == '__main__':
    main()
