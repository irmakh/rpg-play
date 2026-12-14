#!/usr/bin/env python3
# Written by Irmak Hakman — 2026-12-14 11:10
# Copyright (c) 2026 Irmak Hakman
# SPDX-License-Identifier: BUSL-1.1  (see LICENSE)
"""
Give prepared maps their picture back when the file is still on disk.

A prepared map's picture is a row 'prep-map-<map id>' in the campaign's
media.db that names a file under public/uploads/. The chat media cap used to
delete those rows (fixed in db/mediadb.js) but never the files, so the link can
be put back.

    python3 tools/maps/relink_map_pictures.py                     dry run, every campaign
    python3 tools/maps/relink_map_pictures.py --campaign my-game  one campaign (id, slug or name)
    python3 tools/maps/relink_map_pictures.py --apply             write the links

A map is relinked when its row is missing, or when its row names a file that is
not there, and a picture named after the map exists in the campaign's own
folder or in the old shared folder (uploads/maps/). The picture must have the
size the map was drawn on (mapWidth x mapHeight); one that does not is listed
as CHECK and never linked, because it can be another map's. Nothing is ever deleted,
and a map whose picture works is left alone. Without --apply the databases are
opened read-only.
"""
import argparse
import sqlite3
import struct
import sys
import time
from pathlib import Path

MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
        '.webp': 'image/webp', '.gif': 'image/gif'}


def connect(path, write=False):
    mode = 'rw' if write else 'ro'
    con = sqlite3.connect(f'{Path(path).resolve().as_uri()}?mode={mode}', uri=True, timeout=10)
    con.row_factory = sqlite3.Row
    return con


def picture_size(path):
    """(width, height) read from a PNG, JPEG, GIF or WebP header, or None."""
    b = path.read_bytes()
    try:
        if b[:8] == b'\x89PNG\r\n\x1a\n':
            return struct.unpack('>II', b[16:24])
        if b[:4] == b'GIF8':
            return struct.unpack('<HH', b[6:10])
        if b[:4] == b'RIFF' and b[8:12] == b'WEBP':
            if b[12:16] == b'VP8X':
                return (int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1)
            if b[12:16] == b'VP8L':
                n = int.from_bytes(b[21:25], 'little')
                return ((n & 0x3FFF) + 1, ((n >> 14) & 0x3FFF) + 1)
            return tuple(v & 0x3FFF for v in struct.unpack('<HH', b[26:30]))
        if b[:2] == b'\xff\xd8':
            i = 2
            while i + 9 < len(b):
                if b[i] != 0xFF:
                    return None
                kind = b[i + 1]
                if kind == 0xFF:          # padding
                    i += 1
                    continue
                if 0xC0 <= kind <= 0xCF and kind not in (0xC4, 0xC8, 0xCC):
                    h, w = struct.unpack('>HH', b[i + 5:i + 9])
                    return (w, h)
                i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    except (struct.error, IndexError):
        pass
    return None


def find_picture(uploads, campaign_id, map_id, size):
    """
    (file, None) for the picture named after the map that has the map's size,
    the campaign's own folder before the shared one and the newest first; or
    (None, files) with the ones found that do not fit.
    """
    wrong = []
    for folder in (uploads / campaign_id / 'maps', uploads / 'maps'):
        found = [f for f in (folder / f'prep-map-{map_id}{ext}' for ext in MIME) if f.is_file()]
        for f in sorted(found, key=lambda f: -f.stat().st_mtime):
            if picture_size(f) == size:
                return f, None
            wrong.append(f)
    return None, wrong


def check_campaign(public, campaign_id, folder, apply):
    """[(action, map name, map id, detail)] for the maps that need attention, and how many are fine."""
    local = connect(folder / 'localdb.db')
    media = connect(folder / 'media.db', write=apply)
    out, fine = [], 0
    try:
        for m in local.execute('SELECT id, name, mapWidth, mapHeight FROM prepared_maps ORDER BY name'):
            key = f"prep-map-{m['id']}"
            row = media.execute('SELECT data FROM shared_media WHERE id = ?', (key,)).fetchone()
            broken = False
            if row:
                data = bytes(row['data']) if not isinstance(row['data'], str) else row['data'].encode()
                if not data.startswith(b'FILE:') or (public / data[5:].decode().split('?')[0].lstrip('/')).is_file():
                    fine += 1
                    continue
                broken = True
            size = (m['mapWidth'] or 0, m['mapHeight'] or 0)
            pic, wrong = find_picture(public / 'uploads', campaign_id, m['id'], size)
            if not pic:
                if wrong:
                    sizes = ', '.join('/{} is {}'.format(f.relative_to(public).as_posix(),
                                                         '{}x{}'.format(*(picture_size(f) or ('?', '?')))) for f in wrong)
                    out.append(('CHECK', m['name'], m['id'], f'not linked: the map is {size[0]}x{size[1]}, but {sizes}'))
                elif broken:
                    out.append(('LOST', m['name'], m['id'], 'its link names a missing file, and no other picture is on disk'))
                elif m['mapWidth']:
                    out.append(('LOST', m['name'], m['id'], 'no link, and no picture on disk'))
                else:
                    out.append(('EMPTY', m['name'], m['id'], 'never had a picture'))
                continue
            url = '/' + pic.relative_to(public).as_posix()
            if apply:
                media.execute('INSERT OR REPLACE INTO shared_media (id, mime_type, data, created_at) VALUES (?, ?, ?, ?)',
                              (key, MIME[pic.suffix.lower()], ('FILE:' + url).encode(), int(time.time() * 1000)))
            out.append(('RELINK', m['name'], m['id'], url + (' (its link named a missing file)' if broken else '')))
        if apply:
            media.commit()
    finally:
        local.close()
        media.close()
    return out, fine


def main():
    p = argparse.ArgumentParser(description='Relink prepared maps to picture files that are still on disk.')
    p.add_argument('--app-dir', default=str(Path(__file__).resolve().parents[2] / 'Application'),
                   help='the folder with campaigns.db, data/ and public/ (default: Application/)')
    p.add_argument('--campaign', default='', help='only this campaign: id, slug or name')
    p.add_argument('--apply', action='store_true', help='write the links (default: only report)')
    a = p.parse_args()

    app = Path(a.app_dir).resolve()
    if not (app / 'campaigns.db').is_file():
        sys.exit(f'No campaigns.db in {app}')
    reg = connect(app / 'campaigns.db')
    campaigns = reg.execute('SELECT id, name, slug FROM campaigns ORDER BY name').fetchall()
    reg.close()
    if a.campaign:
        campaigns = [c for c in campaigns if a.campaign.lower() in (c['id'].lower(), (c['slug'] or '').lower(), c['name'].lower())]
        if not campaigns:
            sys.exit(f'No campaign "{a.campaign}"')

    print('Writing links.' if a.apply else 'Dry run: nothing is written.')
    total = 0
    for c in campaigns:
        folder = app / 'data' / 'campaigns' / c['id']
        if not (folder / 'localdb.db').is_file() or not (folder / 'media.db').is_file():
            continue
        rows, fine = check_campaign(app / 'public', c['id'], folder, a.apply)
        n = sum(r[0] == 'RELINK' for r in rows)
        total += n
        print(f"\n{c['name']} ({c['id']}): {fine} fine, {n} {'relinked' if a.apply else 'to relink'}, "
              f"{sum(r[0] == 'LOST' for r in rows)} with no picture on disk, {sum(r[0] == 'CHECK' for r in rows)} to check by hand")
        for action, name, map_id, detail in rows:
            print(f'  {action:<6}  {name}  [{map_id[:8]}]  {detail}')
    print(f"\n{total} map(s) {'relinked' if a.apply else 'would be relinked. Run again with --apply to do it.' if total else 'to relink.'}")


if __name__ == '__main__':
    main()
