#!/usr/bin/env python3
"""Write into Polymath's note grids while the set plays, through the
PolyWrite device (tools/build_polywrite.py).

    python3 tools/poly_live.py test LEAD        # add one note to LEAD seq I,
                                                # show Polymath's answer, remove it
    python3 tools/poly_live.py set LEAD I 16 1 1     # setcell column row on/off
    python3 tools/poly_live.py raw 068I_to_note_grid clear

PART = BASS / LEAD / CINE, SEQ = I..IV. Each Polymath's channel number
comes from the set (064 BASS, 068 LEAD, 075 CINE when saved as V1_7);
override with --num LEAD=071 if Live gave it a new one.
"""
import socket, struct, sys, time

NUM = {'BASS': '064', 'LEAD': '068', 'CINE': '075'}
TO, BACK = 9120, 9121


def osc(addr, *args):
    def pad(b):
        return b + b'\0' * (4 - len(b) % 4)
    tags, data = ',', b''
    for a in args:
        if isinstance(a, int):
            tags += 'i'; data += struct.pack('>i', a)
        elif isinstance(a, float):
            tags += 'f'; data += struct.pack('>f', a)
        else:
            tags += 's'; data += pad(str(a).encode())
    return pad(addr.encode()) + pad(tags.encode()) + data


def unosc(b):
    def string(o):
        e = b.index(b'\0', o)
        return b[o:e].decode(), (e // 4 + 1) * 4
    addr, o = string(0)
    tags, o = string(o)
    out = []
    for t in tags[1:]:
        if t == 'i':
            out.append(struct.unpack_from('>i', b, o)[0]); o += 4
        elif t == 'f':
            out.append(round(struct.unpack_from('>f', b, o)[0], 3)); o += 4
        else:
            s, o = string(o); out.append(s)
    return addr, out


def num_arg(v):
    return int(v) if v.lstrip('-').isdigit() else v


class Link:
    def __init__(self):
        self.out = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.inp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.inp.bind(('127.0.0.1', BACK))
        self.inp.settimeout(0.2)

    def send(self, addr, *args):
        self.out.sendto(osc(addr, *args), ('127.0.0.1', TO))

    def write(self, channel, *msg):
        self.send('/to', channel)
        self.send('/msg', *msg)

    def heard(self, wait=0.6):
        got, end = [], time.time() + wait
        while time.time() < end:
            try:
                got.append(unosc(self.inp.recv(65536)))
            except socket.timeout:
                pass
        return got


def main():
    args = sys.argv[1:]
    for a in [a for a in args if a.startswith('--num')]:
        args.remove(a)
    for i, a in enumerate(sys.argv):
        if a == '--num' and i + 1 < len(sys.argv):
            part, n = sys.argv[i + 1].split('=')
            NUM[part.upper()] = n
            args.remove(sys.argv[i + 1])
    link = Link()
    cmd = args[0] if args else 'help'
    if cmd == 'test':
        part = (args[1] if len(args) > 1 else 'LEAD').upper()
        grid = f'{NUM[part]}I_to_note_grid'
        link.send('/listen', f'{NUM[part]}I_from_note_grid')
        time.sleep(0.1)
        print('adding one note: ', grid, 'setcell 16 1 1')
        link.write(grid, 'setcell', 16, 1, 1)
        on = link.heard()
        print('  Polymath answered:' if on else '  no answer (device not loaded, or the number changed)', *on[:2])
        time.sleep(2)
        print('removing it again')
        link.write(grid, 'setcell', 16, 1, 0)
        print('  Polymath answered:', *link.heard()[:2])
    elif cmd == 'set':
        part, seq, col, row, val = args[1].upper(), args[2].upper(), *map(int, args[3:6])
        link.write(f'{NUM[part]}{seq}_to_note_grid', 'setcell', col, row, val)
    elif cmd == 'raw':
        link.write(args[1], *map(num_arg, args[2:]))
    elif cmd == 'listen':
        link.send('/listen', args[1])
        for _ in range(int(args[2]) if len(args) > 2 else 5):
            for h in link.heard(1.0):
                print(*h)
    else:
        print(__doc__)


if __name__ == '__main__':
    main()
