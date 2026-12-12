# Splits tools/voice/lines.json into recording scripts, one voice at a time, ~1400 characters each.
# Each line gets a delivery tag (a tag holds until the next one) and a long pause between lines so the take can be cut apart.
import json, re, sys, os
L = json.load(open('tools/voice/lines.json'))
VOICE = {'mira': 'xJRXl2nYduTd7GdX8s7Q', 'okafor': 'YRJMFMoNhLEYl3Nae0G6', 'dex': 'nylWpjFYhUvfMc8YQinc', 'sq_lead': 'qQ6yw8h6WDUGtFoZPHRq', 'sq_m': 'bkWmSiLbVbuhntmf2Kw7', 'sq_f': 'W3C2vBPukr5b5jvoXhPK',
         'sable_a': 'TxWZERZ5Hc6h9dGxVmXa', 'sable_b': 'GLSWsaquVBsIPLPPRi2s', 'kroll': 'Qbw4VpyUrHEG7NigKzty', 'osk': '5AYcH1Cr8nW0XgDTtRI4', 'telle': 'Zcmn5ok6KSaf2Tikziif', 'dray': 'QUOYMor9zfZEmffKPlfx', 'vance': 'bwCXcoVxWNYMlC6Esa8u'}
CALM = {'mira': '[focused]', 'dex': '[cheerful]', 'okafor': '[serious]', 'sq_lead': '[tired]', 'sq_m': '[tired]', 'sq_f': '[tired]', 'sable_a': '[flatly]', 'sable_b': '[flatly]'}
def tag(v, t):
    if v in ('kroll', 'osk', 'telle', 'dray', 'vance'): return '[menacing]'
    if t.endswith('!') or '!' in t[:-1] and v in ('mira', 'dex', 'okafor'): return '[shouting]' if v != 'okafor' else '[urgent]'
    if v.startswith('sq') and ('...' in t or '…' in t): return '[strained]'
    return CALM.get(v, '[calmly]')
os.makedirs('tools/voice/chunks', exist_ok=True)
out = []
for v in VOICE:
    ls = [l for l in L if l['voice'] == v]
    cur, n, size = [], 0, 0
    def flush():
        global n
        if not cur: return
        txt = '\n[long pause]\n'.join(f"{tag(v, l['text'])} {l['text']}" for l in cur)
        name = f'{v}_{n}'; open(f'tools/voice/chunks/{name}.txt', 'w').write(txt)
        out.append({'name': name, 'voice': v, 'voice_id': VOICE[v], 'keys': [l['key'] for l in cur], 'chars': len(txt)}); n += 1
    for l in ls:
        if size + len(l['text']) > 1400: flush(); cur, size = [], 0
        cur.append(l); size += len(l['text']) + 24
    flush()
json.dump(out, open('tools/voice/chunks.json', 'w'), indent=1)
print(len(out), 'chunks', sum(c['chars'] for c in out), 'chars')
for c in out: print(c['name'], len(c['keys']), c['chars'])
