"""Junta Overture Maps (lugares.jsonl) e IBGE/CNEFE (cnefe/*.csv) em lugares.json e ruas.json."""
import collections, csv, glob, hashlib, json, math, os, re, statistics as st, unicodedata

MIUDAS = {'de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'no', 'na', 'ao'}
ACENTO = dict(sao='São', joao='João', jose='José', conceicao='Conceição', maranhao='Maranhão', paraiba='Paraíba', goias='Goiás', 
              ceara='Ceará', amapa='Amapá', parana='Paraná', piaui='Piauí', rondonia='Rondônia', getulio='Getúlio', brasilia='Brasília', antonio='Antônio',
              farmacia='Farmácia', salao='Salão', acougue='Açougue', camara='Câmara', praca='Praça', assembleia='Assembleia', setimo='Sétimo', catolica='Católica',
              celio='Célio', otica='Ótica', clinica='Clínica', saude='Saúde', educacao='Educação', construcao='Construção', promissao='Promissão', atlantico='Atlântico',
              acaizal='Açaizal', aragao='Aragão', nagibao='Nagibão', irma='Irmã', escritorio='Escritório', comercio='Comércio', deposito='Depósito')
ROMANO = re.compile(r'^(?=[ivx])(x{0,3})(ix|iv|v?i{0,3})$')
SEM_NOME = re.compile(r'\b(VAG[OA]|SEM|FECHAD[OA]|DESATIVAD[OA]|ALUGA|ALUGUEL|ABANDONAD[OA])\b|^(CASA|PONTO|PONTO COMERCIAL|COMERCIO|DEPOSITO|GALPAO|GARAGEM|SALA|SALA COMERCIAL|LOJA|PREDIO|TERRENO|ESCRITORIO|IMOVEL|APOIO|EMPRESA|ESTABELECIMENTO|COMERCIAL)S?\b[ 0-9]*$')

def bonito(t):
    out = []
    for i, w in enumerate(re.sub(r'\s+', ' ', t).strip().lower().split(' ')):
        out.append(w.upper() if ROMANO.match(w) and w else w if i and w in MIUDAS else ACENTO.get(w, w[:1].upper() + w[1:]))
    return ' '.join(out)
CERTO = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'correcoes.json'), encoding='utf-8'))
FRASES = {'Casemiro de Abreu': 'Casimiro de Abreu', 'Casemiro De ABREU': 'Casimiro de Abreu', 'Cassimiro de Abreu': 'Casimiro de Abreu', 'Alan Kardec': 'Allan Kardec', 'Bernardo Saião': 'Bernardo Sayão',
    'Vinicius de Morais': 'Vinícius de Moraes', 'Vinícius De Morais': 'Vinícius de Moraes', 'Emppório': 'Empório', 'Vinte Um de Abril': 'Vinte e Um de Abril', "Consulto'rio": 'Consultório', 'Anto nio': 'Antônio', "Ele'trica": 'Elétrica'}
# grafias que só são erro em Paragominas; em outra cidade podem ser o nome certo
SO_PARAGOMINAS = ('ibixuna', 'camboatan', 'camboatã', 'cambaota', 'cambaotã', 'sidlandia', 'sidilandia', 'jardelandia', 'laecio', 'cloromiro', 'glauberto', 'putirita', 'putiritá', 'poririta', 'perache', 'marcedonia', 'marcedônia', 'toantin', 'scaramuss', 'bernades', 'almeda', 'almilcar', 'amilca')
if os.environ.get('IBGE', '1505502') == '1505502': FRASES['Rua Natal Pereira'] = 'Rua Natan Pereira'
else: CERTO = {k: v for k, v in CERTO.items() if k not in SO_PARAGOMINAS}
def corrige(t):
    """Põe os acentos e conserta letras trocadas que vêm assim das bases, sem mexer no resto."""
    for a, b in FRASES.items(): t = t.replace(a, b)
    t = re.sub(r'\bPa[ -]+(\d{3})\b', r'PA-\1', t)
    ps = re.split(r'([^\W_]+)', t)
    for i in range(1, len(ps), 2):
        w, l = ps[i], ps[i].lower(); antes = [x.lower() for x in ps[1:i:2]]
        if l == 'pará' or l == 'para' and (w[:1].isupper() or antes[-1:] == ['do']):
            # "Loja de Materiais Pará Construção" é "para"; "Sabor do Pará" e "Óticas Pará" são o estado
            estado = not antes or i >= len(ps) - 2 or antes[-1] in ('do', 'no', 'sul', 'estado', 'óticas', 'sorria', 'paragominas')
            ps[i] = 'Pará' if estado else 'para'; continue
        if w == 'Fe': ps[i] = 'Fé'; continue
        n = 'março' if l == 'marco' and len(antes) > 1 and antes[-1] == 'de' else CERTO.get(l)
        if n: ps[i] = n.upper() if len(w) > 1 and w.isupper() else n[:1].upper() + n[1:] if w[:1].isupper() or w[:1].isdigit() else n
    return ''.join(ps)
def som(t):
    return re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFD', t.lower()).encode('ascii', 'ignore').decode()).strip()
def km(a, b, c, d):
    r = math.pi / 180; h = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))
idd = lambda *x: 'ibge-' + hashlib.sha1('|'.join(map(str, x)).encode()).hexdigest()[:16]

arq = glob.glob('cnefe/*.csv')[0]
try: open(arq, encoding='utf-8').read(); enc = 'utf-8'
except UnicodeDecodeError: enc = 'latin-1'
cidade = json.load(open('municipio.json'))['nome']
ruas = collections.defaultdict(lambda: collections.defaultdict(list)); bairros = collections.defaultdict(list); est = {}
for r in csv.DictReader(open(arq, encoding=enc, newline=''), delimiter=';'):
    try: la, lo = float(r['LATITUDE'].replace(',', '.')), float(r['LONGITUDE'].replace(',', '.'))
    except ValueError: continue
    rua = ' '.join(x.strip() for x in (r['NOM_TIPO_SEGLOGR'], r['NOM_TITULO_SEGLOGR'], r['NOM_SEGLOGR']) if x and x.strip())
    num = int(re.sub(r'\D', '', r['NUM_ENDERECO'] or '') or 0); b = (r['DSC_LOCALIDADE'] or '').strip()
    if b: bairros[b].append((la, lo))
    if rua and 'SEM DENOMINACAO' not in rua: ruas[rua][(num if num < 100000 else 0, b)].append((la, lo))
    nome = (r.get('DSC_ESTABELECIMENTO') or '').strip()
    if nome and r['COD_ESPECIE'] in ('2', '4', '5', '6', '8') and not SEM_NOME.search(re.sub(r'(?<=[A-Z])0|0(?=[A-Z]{2})', 'O', nome)) and len(nome) > 2:
        est.setdefault((nome, rua, num), (la, lo, b))
meio = lambda v: (round(st.median(p[0] for p in v), 6), round(st.median(p[1] for p in v), 6))

lugares = []; perto = collections.defaultdict(list)
def guarda(i, n, a, m, la, lo, q):
    n, a = corrige(n), corrige(a or '')
    k = som(n)
    if any(km(la, lo, x, y) < 0.2 for x, y in perto[k]): return   # o mesmo lugar nas duas bases
    perto[k].append((la, lo)); lugares.append(dict(i=i, n=n[:80], a=(a or '')[:200], m=m, lat=la, lng=lo, q=q))
for l in open('lugares.jsonl'):
    l = l.strip('\x1e\n ')
    if not l: continue
    f = json.loads(l); p = f['properties']; n = ((p.get('names') or {}).get('primary') or '').strip()
    e = (p.get('addresses') or [{}])[0] or {}; q = round(p.get('confidence') or 0, 2)
    if len(n) < 2 or q < 0.2: continue
    if n == n.upper() or re.search('[a-zà-ú][ÁÀÂÃÉÊÍÓÔÕÚÇ]', n): n = bonito(n)
    lo, la = f['geometry']['coordinates']
    m = e.get('locality'); guarda(p.get('id') or f.get('id'), re.sub(r'[,\s]+', ' ', n), (e.get('freeform') or '').strip(' ,.'), bonito(m) if m else None, round(la, 6), round(lo, 6), q)
for (n, rua, num), (la, lo, b) in est.items():
    a = ', '.join(x for x in (bonito(rua) if rua and 'SEM DENOM' not in rua else '', str(num) if num else '', bonito(b)) if x)
    guarda(idd(n, rua, num), re.sub(r'[,\s]+', ' ', bonito(n)), a, cidade, round(la, 6), round(lo, 6), 0.6)
for b, v in bairros.items():
    if len(v) >= 15:
        la, lo = meio(v); n = bonito(b); n = n if re.match(r'(Bairro|Vila|Jardim|Aldeia|Residencial|Conjunto|Assentamento|Colônia|Colonia|Comunidade|Loteamento)\b', n) else 'Bairro ' + n
        guarda(idd('bairro', b), n, 'Bairro', cidade, la, lo, 0.95)

# nomes iguais em bairros diferentes costumam ser ruas diferentes: cada bairro vira uma entrada
saida = []
for rua, casas in ruas.items():
    cont = collections.Counter(b for (_, b), v in casas.items() for _ in v); maior = cont.most_common(1)[0][0]
    grupos = collections.defaultdict(list)
    for (n, b), v in casas.items(): grupos[b if cont[b] >= 4 else maior].append((n, v))
    for b, g in grupos.items():
        todos = [p for _, v in g for p in v]; c = meio(todos)
        la, lo = min(todos, key=lambda p: (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2)   # um ponto que existe na rua
        saida.append(dict(i=idd('rua', cidade, rua, b), n=corrige(bonito(rua)), b=corrige(bonito(b)), m=cidade, lat=round(la, 6), lng=round(lo, 6),
                          c=[[n, *meio(v)] for n, v in sorted(g) if n]))
json.dump(lugares, open('lugares.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(saida, open('ruas.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(cidade, len(lugares), 'lugares', len(saida), 'ruas', sum(len(x['c']) for x in saida), 'números')
