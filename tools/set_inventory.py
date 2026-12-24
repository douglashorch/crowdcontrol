import sys, xml.etree.ElementTree as ET
# Lists every track, device, rack macro and its mapping in a saved Live set.
# Usage: gunzip -c "Set.als" > /tmp/set.xml && python3 tools/set_inventory.py /tmp/set.xml > docs/set-inventory.txt
# Read-only: it never writes to a set.
root = ET.parse(sys.argv[1]).getroot()
RACKS={'AudioEffectGroupDevice','InstrumentGroupDevice','MidiEffectGroupDevice','DrumGroupDevice'}
CHAINS={'AudioEffectBranch','InstrumentBranch','MidiEffectBranch','DrumBranch'}
def dname(d):
    un=d.find('UserName')
    n = un.get('Value') if un is not None and un.get('Value') else ''
    if d.tag=='PluginDevice':
        pn=next((x.get('Value') for x in d.iter('PlugName') if x.get('Value')), None) or next((x.get('Value') for x in d.find('PluginDesc').iter('Name') if x.get('Value')), '?')
        return (n+' ' if n else '')+f'[{pn}]'
    if d.tag.startswith('MxDevice'):
        p=next((x.get('Value') for x in d.iter('Path') if x.get('Value')), '') or next((x.get('Value') for x in d.iter('RelativePath') if x.get('Value')), '')
        return (n+' ' if n else '')+'{'+p.split('/')[-1]+'}'
    return (n+' ' if n else '')+f'<{d.tag}>'
def is_dev(e): return e.find('On') is not None and (e.find('UserName') is not None or e.tag=='PluginDevice')
def params_of(dev):
    """(param name, macro number) for every param in dev mapped to the enclosing rack's macro"""
    out=[]
    for e in dev.iter():
        km=e.find('KeyMidi')
        if km is None or km.find('Channel') is None or km.find('Channel').get('Value')!='16': continue
        n=int(km.find('NoteOrController').get('Value'))+1
        pname=e.tag
        pn=e.find('ParameterName')
        if pn is not None and pn.get('Value'): pname=pn.get('Value')
        out.append((pname,n))
    return out
def chain_devices(rack):
    br=rack.find('Branches')
    if br is None: return []
    res=[]
    for ch in br:
        if ch.tag not in CHAINS: continue
        nm=ch.find('Name')
        cname=(nm.find('EffectiveName').get('Value') if nm is not None and nm.find('EffectiveName') is not None else (nm.get('Value') if nm is not None else ''))
        devs=None
        for path in ('DeviceChain/MidiToAudioDeviceChain/Devices','DeviceChain/AudioToAudioDeviceChain/Devices','DeviceChain/MidiToMidiDeviceChain/Devices'):
            devs=ch.find(path)
            if devs is not None: break
        res.append((cname, list(devs) if devs is not None else []))
    return res
def macros(rack):
    out=[]
    for k in range(16):
        nm=rack.find(f'MacroDisplayNames.{k}')
        mc=rack.find(f'MacroControls.{k}/Manual')
        out.append((k+1, nm.get('Value') if nm is not None else f'Macro {k+1}', mc.get('Value') if mc is not None else ''))
    return out
def walk(dev, ind, lines):
    lines.append(ind+dname(dev)+('' if dev.find('On/Manual') is None or dev.find('On/Manual').get('Value')=='true' else '  (OFF)'))
    if dev.tag in RACKS:
        links={}
        for cname, devs in chain_devices(dev):
            for d in devs:
                if d.tag in RACKS:
                    for k in range(16):
                        km=d.find(f'MacroControls.{k}/KeyMidi')
                        if km is not None and km.find('Channel').get('Value')=='16':
                            links.setdefault(int(km.find('NoteOrController').get('Value'))+1,[]).append(f"{dname(d)} m{k+1} {d.find(f'MacroDisplayNames.{k}').get('Value')}")
                else:
                    for pname,n in params_of(d): links.setdefault(n,[]).append(f"{dname(d)}: {pname}")
        used=[(n,nm,v) for n,nm,v in macros(dev) if links.get(n) or not nm.startswith('Macro ')]
        for n,nm,v in used:
            tg=links.get(n,[])
            lines.append(ind+f"   M{n} '{nm}' = {v[:5]}  -> " + ('; '.join(sorted(set(tg)))[:400] if tg else '(nothing mapped)'))
        for cname, devs in chain_devices(dev):
            lines.append(ind+f"   chain '{cname}':")
            for d in devs: walk(d, ind+'      ', lines)
tracks=root.find('LiveSet/Tracks')
allt=list(tracks)+list(root.find('LiveSet').iter('MainTrack'))[:1]
for t in allt:
    nm=t.find('Name/EffectiveName').get('Value')
    lines=[]
    devs=t.find('DeviceChain/DeviceChain/Devices')
    print(f"== {t.tag[:-5] if t.tag.endswith('Track') else t.tag} '{nm}'")
    if devs is None: continue
    for d in devs: walk(d,'  ',lines)
    print('\n'.join(lines))
