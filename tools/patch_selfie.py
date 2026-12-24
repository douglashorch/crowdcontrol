#!/usr/bin/env python3
"""Add a "Crowd Melody" filter to Seeds' Selfie (Seeds 1.9), so Selfie saves
and recalls the Crowd Melody devices (devices/Crowd Melody.amxd) with the
Seeds devices.

    python3 tools/patch_selfie.py

How Selfie talks to the devices (read from Selfie.amxd and Polymath.amxd):
  selected_preset N     the slot he picked
  <device>_save         a bang per device type whose filter is on, when he saves
  preset N              recall slot N (every device that has it)
  copy 0/1, delete 0/1  Selfie's copy and delete modes
This adds an eighth filter button, "Crowd Melody", that sends
crowd_melody_save, and stores it with the other seven in each preset.

What it changes in Selfie: the filter column (8 buttons instead of 7), the
pak/unpack of the filter list (8 values), and one more save line. Nothing
else. The first run copies the untouched Selfie to
~/Music/Ableton/Seeds Originals/ (outside the User Library, so Live does not
list it twice); every run patches from that copy, so it can run again after a
Seeds update replaces Selfie (delete the copy first in that case).

Selfie is Ian Dicke's (Novel Music, Seeds 1.9): this script and not the
device goes in the repo.
"""
import copy, json, os, shutil, struct, sys

SELFIE = os.path.expanduser('~/Music/Ableton/User Library/MAX/Seeds 1.9/Utilities/Selfie.amxd')
ORIGINAL = os.path.expanduser('~/Music/Ableton/Seeds Originals/Selfie 1.9.amxd')
MARK = 'filter_crowd_melody'


# --- the .amxd container: 'ampf' header chunks, then 'ptch' holding an 'mx@c'
# archive: a 16-byte header (size, 0, offset of the directory), the files one
# after another, and a 'dlst' directory of 'dire' entries (type, fnam, sz32,
# of32, vers, flag, mdat), all big-endian, offsets from the 'mx@c' start.
def read_amxd(raw):
    assert raw[:4] == b'ampf'
    p = raw.find(b'ptch')
    head = raw[:p]
    mx = p + 8
    assert raw[mx:mx + 4] == b'mx@c'
    dl = struct.unpack('>I', raw[mx + 12:mx + 16])[0]
    d = mx + dl
    assert raw[d:d + 4] == b'dlst'
    size = struct.unpack('>I', raw[d + 4:d + 8])[0]
    entries, i = [], d + 8
    while i < d + size:
        assert raw[i:i + 4] == b'dire'
        esize = struct.unpack('>I', raw[i + 4:i + 8])[0]
        fields, j = [], i + 8
        while j < i + esize:
            tag, fsize = raw[j:j + 4], struct.unpack('>I', raw[j + 4:j + 8])[0]
            fields.append([tag, raw[j + 8:j + fsize]])
            j += fsize
        f = dict((t, v) for t, v in fields)
        off, sz = struct.unpack('>I', f[b'of32'])[0], struct.unpack('>I', f[b'sz32'])[0]
        entries.append({'fields': fields, 'data': raw[mx + off:mx + off + sz]})
        i += esize
    return head, entries


def write_amxd(head, entries):
    body, off = b'', 16
    for e in entries:
        for fl in e['fields']:
            if fl[0] == b'sz32':
                fl[1] = struct.pack('>I', len(e['data']))
            if fl[0] == b'of32':
                fl[1] = struct.pack('>I', off)
        body += e['data']
        off += len(e['data'])
    dirs = b''
    for e in entries:
        f = b''.join(t + struct.pack('>I', 8 + len(v)) + v for t, v in e['fields'])
        dirs += b'dire' + struct.pack('>I', 8 + len(f)) + f
    dlst = b'dlst' + struct.pack('>I', 8 + len(dirs)) + dirs
    mx = b'mx@c' + struct.pack('>III', 16, 0, 16 + len(body)) + body + dlst
    return head + b'ptch' + struct.pack('<I', len(mx)) + mx


def patch(doc):
    p = doc['patcher']
    bx = {b['box']['id']: b['box'] for b in p['boxes']}
    order = ['obj-29', 'obj-30', 'obj-37', 'obj-39', 'obj-40', 'obj-47', 'obj-41']  # Chronology ... Sweet 16
    assert [bx[i].get('text') for i in order] == ['Chronology', 'Deviate', 'Hub', 'Model', 'Polymath', 'Relay', 'Sweet 16'], 'not the Selfie this was written for'
    # the new button: a copy of Sweet 16's
    new = copy.deepcopy(bx['obj-41'])
    new.update(id='obj-cm1', text='Crowd Melody', texton='Crowd Melody', varname=MARK)
    new['patching_rect'] = [new['patching_rect'][0] + 23.5, new['patching_rect'][1] + 30, *new['patching_rect'][2:]]
    v = new['saved_attribute_attributes']['valueof']
    v.update(parameter_longname='Filter Crowd Melody', parameter_shortname='Crowd Melody')
    p['boxes'].append({'box': new})
    # 8 buttons in the filter column (the 7 used to reach y 162; the last ~20 px do not show)
    for k, i in enumerate(order + ['obj-cm1']):
        b = new if i == 'obj-cm1' else bx[i]
        b['presentation_rect'] = [341.0, 19.0 + 16.0 * k, 78.0, 15.0]
    # the filter list: 8 values
    bx['obj-49'].update(text='pak 1 1 1 1 1 1 1 1', numinlets=8)
    bx['obj-73'].update(text='unpack i i i i i i i i', numoutlets=8, outlettype=['int'] * 8)
    p['lines'] += [{'patchline': {'source': ['obj-cm1', 0], 'destination': ['obj-49', 7]}},
                   {'patchline': {'source': ['obj-73', 7], 'destination': ['obj-cm1', 0]}}]
    # saving: one more line, crowd_melody_save
    sc = next(b['box']['patcher'] for b in p['boxes'] if b['box'].get('text') == 'p save_config')
    sbx = {b['box']['id']: b['box'] for b in sc['boxes']}
    sbx['obj-85'].update(text='unpack i i i i i i i i', numoutlets=8, outlettype=['int'] * 8)
    x, y = sbx['obj-69']['patching_rect'][:2]
    sc['boxes'] += [
        {'box': {'id': 'obj-cm2', 'maxclass': 'newobj', 'text': 'route 1', 'numinlets': 2, 'numoutlets': 2, 'outlettype': ['', ''], 'patching_rect': [x + 130, y - 30, 50, 22]}},
        {'box': {'id': 'obj-cm3', 'maxclass': 'newobj', 'text': 's crowd_melody_save', 'numinlets': 1, 'numoutlets': 0, 'patching_rect': [x + 130, y, 120, 22]}},
    ]
    sc['lines'] += [{'patchline': {'source': ['obj-85', 7], 'destination': ['obj-cm2', 0]}},
                    {'patchline': {'source': ['obj-cm2', 0], 'destination': ['obj-cm3', 0]}}]
    # Live's view of the parameters: the new one, in the Filter bank's empty 8th slot
    p['parameters']['obj-cm1'] = ['Filter Crowd Melody', 'Crowd Melody', 0]
    bank = p['parameters']['parameterbanks']['1']['parameters']
    bank[bank.index('-')] = 'Filter Crowd Melody'
    return doc


def main():
    if not os.path.exists(ORIGINAL):
        raw = open(SELFIE, 'rb').read()
        if MARK.encode() in raw:
            sys.exit(f'{SELFIE} is already patched and there is no original copy at {ORIGINAL}')
        os.makedirs(os.path.dirname(ORIGINAL), exist_ok=True)
        shutil.copy(SELFIE, ORIGINAL)
        print('kept the original:', ORIGINAL)
    head, entries = read_amxd(open(ORIGINAL, 'rb').read())
    assert write_amxd(head, entries) == open(ORIGINAL, 'rb').read(), 'the container did not round-trip'
    js = next(e for e in entries if dict(e['fields'])[b'type'] == b'JSON')
    text = js['data'].rstrip(b'\0').decode('utf-8')
    doc = patch(json.loads(text))
    js['data'] = json.dumps(doc, indent='\t', ensure_ascii=False).encode('utf-8') + b'\n\0'
    open(SELFIE, 'wb').write(write_amxd(head, entries))
    print('patched:', SELFIE)


if __name__ == '__main__':
    main()
