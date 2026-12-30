// Guarda no site uma cópia leve da lista de álbuns e das capas, para a galeria
// abrir na hora já na primeira visita. Rodar é opcional: sem isso, os álbuns
// novos aparecem do mesmo jeito, só demoram alguns segundos a mais.
//
// Uso, na pasta do site:  node ferramentas/atualizar-capas.mjs
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';

const raiz = new URL('../', import.meta.url);
const API = 'https://my.microsoftpersonalcontent.com/_api/v2.0/';
const pasta = (await readFile(new URL('galeria.html', raiz), 'utf8')).match(/data-pasta="([^"]+)"/)?.[1];
if (!pasta) throw new Error('data-pasta está vazio em galeria.html');

const { token } = await (await fetch('https://api-badgerp.svc.ms/v1.0/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appId: '5cbed6ac-a083-4e14-b191-b4ba07653de2' })
})).json();

async function consultar(url) {
    const r = await fetch(url, { headers: { Authorization: 'Badger ' + token, Prefer: 'autoredeem' } });
    if (!r.ok) throw new Error('OneDrive ' + r.status);
    return r.json();
}
const filhos = (i) => `${API}drives/${i.parentReference.driveId}/items/${i.id}/children?`;

// Mesma regra de js/galeria.js: capa.* ou a primeira foto.
async function buscarCapa(endereco, fundo = 2) {
    const campos = '&$select=id,name,file,folder,parentReference,eTag&$expand=thumbnails($select=c640x640)';
    const serve = (i) => /^(image|video)\//.test(i.file?.mimeType || '') && i.thumbnails?.[0]?.c640x640;
    const [capas, inicio] = await Promise.all([
        consultar(endereco + "$filter=startswith(name,'capa')" + campos),
        consultar(endereco + '$top=5' + campos)
    ]);
    const foto = capas.value.find((i) => /^capa\s*\.\w+$/i.test(i.name) && serve(i)) || inicio.value.find(serve);
    if (foto) return { versao: foto.id + foto.eTag, url: foto.thumbnails[0].c640x640.url };
    const sub = inicio.value.find((i) => i.folder?.childCount);
    return sub && fundo ? buscarCapa(filhos(sub), fundo - 1) : null;
}

const codigo = Buffer.from(pasta).toString('base64url');
const pastas = [];
let url = `${API}shares/u!${codigo}/driveItem/children?$top=200&$select=id,name,folder,createdDateTime,parentReference`;
while (url) {
    const dados = await consultar(url);
    pastas.push(...dados.value.filter((i) => i.folder?.childCount));
    url = dados['@odata.nextLink'];
}

const destino = new URL('imagens/galeria/', raiz);
await mkdir(destino, { recursive: true });
const lista = [];
for (const p of pastas) {
    const capa = await buscarCapa(filhos(p));
    if (!capa) continue;
    const r = await fetch(capa.url);
    if (!r.ok) throw new Error(`capa de ${p.name}: ${r.status}`);
    const arquivo = 'capa-' + p.id.replace(/\W+/g, '-') + '.jpg';
    await writeFile(new URL(arquivo, destino), Buffer.from(await r.arrayBuffer()));
    lista.push({
        id: p.id, nome: p.name, criada: p.createdDateTime, parentReference: { driveId: p.parentReference.driveId },
        capa: 'imagens/galeria/' + arquivo, versao: capa.versao
    });
}
await writeFile(new URL('json/galeria.json', raiz), JSON.stringify({ pasta, lista }, null, 2) + '\n');

// Remove só as capas geradas aqui cujos álbuns não existem mais.
const usados = new Set(lista.map((a) => a.capa.split('/').pop()));
for (const f of await readdir(destino)) if (/^capa-.*\.jpg$/.test(f) && !usados.has(f)) await unlink(new URL(f, destino));
console.log(`${lista.length} álbuns atualizados.`);
