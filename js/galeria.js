// Galeria: cada pasta dentro da pasta SITE do OneDrive (link em data-pasta, em
// galeria.html) vira um álbum sozinha. Nome da pasta: "27-12-2026 Culto de Natal".
// Sem data no nome, vale a data das fotos ou, na falta dela, a de criação da pasta.
// A capa é o arquivo capa.jpg (ou .png, .webp...); sem ele, a primeira foto.
// Os cartões .album escritos no HTML continuam valendo, depois dos automáticos.
// Mostra prévias leves e baixa o arquivo original direto do OneDrive.
// Usa o mesmo acesso anônimo da página pública do OneDrive, que a Microsoft não
// documenta oficialmente. Se ele falhar, o visitante recebe o link da pasta.
(function () {
    const URL_TOKEN = 'https://api-badgerp.svc.ms/v1.0/token';
    const APP_ID = '5cbed6ac-a083-4e14-b191-b4ba07653de2'; // id público do OneDrive web
    const API = 'https://my.microsoftpersonalcontent.com/_api/v2.0/shares/';
    const CAMPOS = '$select=id,name,size,file,folder,parentReference,@content.downloadUrl&$expand=thumbnails($select=c800x800,c1600x1600)';
    const POR_PAGINA = 24;
    const consulta = '$top=' + POR_PAGINA + '&' + CAMPOS;
    const VALIDADE = 30 * 60 * 1000; // os links do OneDrive expiram; renova após 30 min

    const ICONE_BAIXAR = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v11M5 8.5l5 5 5-5M3 17.5h14" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
    const ICONE_PLAY = '<svg viewBox="0 0 20 24" aria-hidden="true"><path d="M0 0l20 12L0 24z" fill="currentColor"/></svg>';
    const ICONE_ABRIR = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 10.5l9-9M3 1.5h7.5V9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';

    const $ = (id) => document.getElementById(id);
    const cartoes = document.querySelector('.albuns'), secao = $('fotos'), grade = $('fotos-grade');
    const status = $('fotos-status'), botaoMais = $('fotos-mais'), visor = $('visor');
    const apresentacao = document.querySelector('.hero');

    const PASTA = cartoes.dataset.pasta;
    const slug = (t) => '#' + t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const albuns = [...cartoes.querySelectorAll('.album')].map((cartao) => {
        const titulo = [...cartao.querySelectorAll('h2, p')].map((e) => e.textContent.trim()).join(' de ');
        return { cartao, titulo, link: cartao.href, ancora: slug(titulo), fotos: enderecoPasta(cartao.href) };
    });
    let atual = null; // { album, itens, proxima, carregando }
    let posicao = 0;

    /* ---------- OneDrive ---------- */

    let acesso = null; // { token, expira, aberta }
    let pedidoToken = null, pedidoAbertura = null;

    function guardarAcesso() {
        try {
            if (acesso) localStorage.setItem('galeria-token', JSON.stringify(acesso));
            else localStorage.removeItem('galeria-token');
        } catch (e) { /* segue sem guardar */ }
    }

    function obterToken() {
        if (!acesso) {
            try { acesso = JSON.parse(localStorage.getItem('galeria-token')); } catch (e) { /* pede outro */ }
        }
        if (acesso && new Date(acesso.expira) - Date.now() > 3600000) return Promise.resolve(acesso.token);
        if (!pedidoToken) {
            pedidoToken = fetch(URL_TOKEN, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ appId: APP_ID })
            }).then((r) => {
                if (!r.ok) throw new Error('token ' + r.status);
                return r.json();
            }).then((d) => {
                acesso = { token: d.token, expira: d.expiryTimeUtc };
                guardarAcesso();
                return d.token;
            }).finally(() => { pedidoToken = null; });
        }
        return pedidoToken;
    }

    // Um token só enxerga os álbuns depois de abrir o link da pasta SITE.
    async function obterTokenLiberado() {
        await obterToken();
        if (acesso.aberta !== PASTA) {
            if (!pedidoAbertura) {
                pedidoAbertura = consultar(enderecoPasta(PASTA) + '$top=1&$select=id').finally(() => { pedidoAbertura = null; });
            }
            await pedidoAbertura;
        }
        return obterToken();
    }

    async function consultar(url, repetindo) {
        const token = await (PASTA && url.includes('/drives/') ? obterTokenLiberado() : obterToken());
        const r = await fetch(url, { headers: { Authorization: 'Badger ' + token, Prefer: 'autoredeem' } });
        if ((r.status === 401 || r.status === 403) && !repetindo) {
            if (acesso && acesso.token === token) { // ninguém renovou ainda
                acesso = null;
                guardarAcesso();
            }
            return consultar(url, true);
        }
        if (!r.ok) throw new Error('OneDrive ' + r.status);
        if (PASTA && acesso && acesso.token === token && acesso.aberta !== PASTA && url.startsWith(enderecoPasta(PASTA))) {
            acesso.aberta = PASTA;
            guardarAcesso();
        }
        return r.json();
    }

    function enderecoPasta(link) {
        const codigo = btoa(link).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
        return API + 'u!' + codigo + '/driveItem/children?';
    }

    // Pasta dentro da pasta SITE: acessada pelo próprio item.
    function enderecoItem(item) {
        return API.replace('shares/', 'drives/') + item.parentReference.driveId + '/items/' + item.id + '/children?';
    }

    function converter(item) {
        const t = (item.thumbnails && item.thumbnails[0]) || {};
        return {
            id: item.id,
            nome: item.name,
            tamanho: item.size,
            video: item.file.mimeType.startsWith('video/'),
            mini: t.c800x800 && t.c800x800.url,
            forma: t.c800x800 && t.c800x800.height ? t.c800x800.width / t.c800x800.height : 1.5,
            grande: t.c1600x1600 && t.c1600x1600.url,
            original: item['@content.downloadUrl'],
            obtido: Date.now()
        };
    }

    const ehMidia = (i) => i.file && /^(image|video)\//.test(i.file.mimeType || '');

    // Busca links novos da página em que o item estava.
    async function renovar(item) {
        const dados = await consultar(item.pagina);
        const novos = new Map(dados.value.filter(ehMidia).map((i) => [i.id, converter(i)]));
        atual.itens.forEach((i) => { if (novos.has(i.id)) Object.assign(i, novos.get(i.id)); });
    }

    function criar(tag, classe, texto) {
        const el = document.createElement(tag);
        if (classe) el.className = classe;
        if (texto) el.textContent = texto;
        return el;
    }

    /* ---------- Álbuns automáticos ---------- */

    // Aceita 27-12-2026, 27.12.26, 2026-12-27, 27122026, 271226 e 27-12 (ano da criação).
    function lerNome(nome, criada) {
        const formatos = [
            [/(?<!\d)(20\d\d)[-._ ](\d{1,2})[-._ ](\d{1,2})(?!\d)/, 3, 2, 1],
            [/(?<!\d)(\d{1,2})[-._ ](\d{1,2})[-._ ](20\d\d|\d\d)(?!\d)/, 1, 2, 3],
            [/(?<!\d)(\d\d)(\d\d)(20\d\d|\d\d)(?!\d)/, 1, 2, 3],
            [/(?<!\d)(\d{1,2})[-._](\d{1,2})(?!\d)/, 1, 2, 0]
        ];
        for (const [regra, d, m, a] of formatos) {
            const r = nome.match(regra);
            if (!r) continue;
            const ano = a ? (+r[a] < 100 ? 2000 + +r[a] : +r[a]) : criada.getFullYear();
            const data = new Date(ano, r[m] - 1, +r[d], 12);
            if (data.getMonth() !== r[m] - 1 || data.getDate() !== +r[d]) continue;
            const titulo = nome.replace(r[0], ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—_.,]+|[\s\-–—_.,]+$/g, '');
            return { data, titulo };
        }
        return { data: null, titulo: nome.trim() };
    }

    // Capas e lista de álbuns ficam guardadas no navegador: na visita seguinte
    // aparecem na hora, e o OneDrive é consultado em segundo plano.
    const abrirCofre = () => (window.caches ? caches.open('galeria-capas').catch(() => null) : Promise.resolve(null));
    const chaveCapa = (id) => location.origin + '/galeria-capa/' + encodeURIComponent(id);

    const verCapa = new IntersectionObserver((entradas) => entradas.forEach((e) => {
        if (!e.isIntersecting) return;
        verCapa.unobserve(e.target);
        carregarCapa(albuns.find((a) => a.cartao === e.target));
    }), { rootMargin: '300px' });

    // Procura capa.* e a primeira foto ao mesmo tempo, já com a miniatura.
    async function buscarCapa(endereco, fundo) {
        const campos = '&$select=id,name,file,folder,parentReference,eTag&$expand=thumbnails($select=c640x640)';
        const comMini = (i) => ehMidia(i) && i.thumbnails && i.thumbnails[0] && i.thumbnails[0].c640x640;
        const [capas, inicio] = await Promise.all([
            consultar(endereco + "$filter=startswith(name,'capa')" + campos).catch(() => ({ value: [] })),
            consultar(endereco + '$top=5' + campos)
        ]);
        const foto = capas.value.find((i) => /^capa\s*\.\w+$/i.test(i.name) && comMini(i)) || inicio.value.find(comMini);
        if (foto) return { versao: foto.id + foto.eTag, url: foto.thumbnails[0].c640x640.url };
        const sub = inicio.value.find((i) => i.folder && i.folder.childCount);
        return sub && fundo ? buscarCapa(enderecoItem(sub), fundo - 1) : null;
    }

    async function carregarCapa(album) {
        const img = album.cartao.querySelector('img');
        const mostrar = async (resposta) => { img.src = URL.createObjectURL(await resposta.blob()); };
        try {
            const cofre = await abrirCofre();
            const guardada = cofre && await cofre.match(chaveCapa(album.id));
            const copia = copias.get(album.id);
            if (guardada) await mostrar(guardada.clone());
            else if (copia) img.src = copia.capa;
            const versao = guardada ? guardada.headers.get('x-versao') : copia && copia.versao;
            const capa = await buscarCapa(album.fotos, 2);
            if (!capa || versao === capa.versao) return;
            const r = await fetch(capa.url);
            if (!r.ok) throw new Error('capa ' + r.status);
            const dados = await r.blob();
            await mostrar(new Response(dados));
            if (cofre) await cofre.put(chaveCapa(album.id), new Response(dados, { headers: { 'x-versao': capa.versao, 'content-type': dados.type } }));
        } catch (e) { console.error(e); }
    }

    // Data mais comum entre as fotos da pasta (gravada pela câmera).
    async function dataDasFotos(pasta) {
        try {
            const dados = await consultar(enderecoItem(pasta) + '$top=200&$select=id,photo');
            const dias = {};
            dados.value.forEach((i) => {
                const dia = i.photo && i.photo.takenDateTime && i.photo.takenDateTime.slice(0, 10);
                if (dia) dias[dia] = (dias[dia] || 0) + 1;
            });
            const dia = Object.keys(dias).sort((a, b) => dias[b] - dias[a])[0];
            return dia ? new Date(dia + 'T12:00') : null;
        } catch (e) {
            console.error(e);
            return null;
        }
    }

    // Cópia que vem com o site (gerada por ferramentas/atualizar-capas.mjs).
    const copias = new Map();
    async function lerCopia() {
        try {
            const r = await fetch('json/galeria.json');
            const g = r.ok ? await r.json() : {};
            if (g.pasta !== PASTA) return [];
            g.lista.forEach((a) => copias.set(a.id, a));
            return g.lista.map((a) => {
                const { data } = lerNome(a.nome, new Date(a.criada));
                return data && { ...a, data: data.toISOString() };
            }).filter(Boolean).sort((a, b) => b.data.localeCompare(a.data));
        } catch (e) { return []; }
    }

    function lerGuardados() {
        try {
            const g = JSON.parse(localStorage.getItem('galeria-albuns'));
            return g && g.pasta === PASTA ? g.lista : [];
        } catch (e) { return []; }
    }

    async function listarPasta() {
        let url = enderecoPasta(PASTA) + '$top=200&$select=id,name,folder,createdDateTime,parentReference';
        const pastas = [];
        while (url) {
            const dados = await consultar(url);
            pastas.push(...dados.value.filter((i) => i.folder && i.folder.childCount));
            url = dados['@odata.nextLink'];
        }
        const antes = new Map(lerGuardados().map((a) => [a.id, a]));
        const lista = await Promise.all(pastas.map(async (pasta) => {
            const criada = new Date(pasta.createdDateTime);
            const velho = antes.get(pasta.id);
            let data = lerNome(pasta.name, criada).data;
            if (!data && velho && velho.nome === pasta.name) data = new Date(velho.data);
            if (!data) data = await dataDasFotos(pasta) || criada;
            return {
                id: pasta.id, nome: pasta.name, data: data.toISOString(), criada: pasta.createdDateTime,
                parentReference: { driveId: pasta.parentReference.driveId }
            };
        }));
        lista.sort((a, b) => b.data.localeCompare(a.data));
        try {
            localStorage.setItem('galeria-albuns', JSON.stringify({ pasta: PASTA, lista }));
        } catch (e) { /* segue sem guardar */ }
        abrirCofre().then(async (cofre) => {
            if (!cofre) return;
            const usadas = new Set(lista.map((a) => chaveCapa(a.id)));
            (await cofre.keys()).forEach((k) => { if (!usadas.has(k.url)) cofre.delete(k); });
        }).catch(() => { });
        return lista;
    }

    function criarAlbum(dados) {
        const data = new Date(dados.data);
        const { titulo } = lerNome(dados.nome, new Date(dados.criada));
        const completa = data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
        const ancora = slug(dados.nome);
        const cartao = criar('a', 'foto album album-auto');
        cartao.href = ancora;
        const img = criar('img');
        img.alt = '';
        const texto = criar('div');
        texto.append(criar('h2', 't3', titulo || data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })));
        texto.append(criar('p', '', titulo ? completa : String(data.getFullYear())));
        const base = criar('div');
        base.append(texto);
        const seta = criar('span', 'seta');
        seta.innerHTML = ICONE_ABRIR;
        base.append(seta);
        cartao.append(img, base);
        return {
            id: dados.id, assinatura: dados.nome + dados.data, cartao, ancora, link: PASTA,
            fotos: enderecoItem(dados), titulo: titulo ? titulo + ', ' + completa : completa
        };
    }

    // Reaproveita os cartões que não mudaram, para a página não piscar.
    function mostrarAlbuns(lista) {
        const antigos = albuns.filter((a) => a.id);
        const fixos = albuns.filter((a) => !a.id);
        const novos = lista.map((d) => antigos.find((a) => a.id === d.id && a.assinatura === d.nome + d.data) || criarAlbum(d));
        antigos.filter((a) => !novos.includes(a)).forEach((a) => a.cartao.remove());
        albuns.splice(0, albuns.length, ...novos, ...fixos);
        novos.forEach((a, i) => {
            if (cartoes.children[i] !== a.cartao) cartoes.insertBefore(a.cartao, cartoes.children[i] || null);
            if (!antigos.includes(a)) verCapa.observe(a.cartao);
        });
    }

    async function iniciar() {
        if (PASTA) {
            const copia = await lerCopia();
            const doNavegador = lerGuardados();
            const guardados = doNavegador.length ? doNavegador : copia;
            mostrarAlbuns(guardados);
            if (guardados.length) rotear();
            try {
                mostrarAlbuns(await listarPasta());
            } catch (e) {
                console.error(e);
                if (!albuns.length) {
                    const aviso = criar('a', 'fotos-link', 'Não foi possível carregar os álbuns. Abrir no OneDrive');
                    aviso.href = PASTA;
                    cartoes.replaceChildren(aviso);
                }
            }
        }
        const album = albuns.find((a) => a.ancora === decodeURIComponent(location.hash));
        if (!atual || !album || atual.album.id !== album.id) rotear();
    }

    /* ---------- Álbum aberto ---------- */

    function mostrarErro(album) {
        status.textContent = 'Não foi possível carregar as fotos aqui. ';
        const link = criar('a', 'fotos-link', 'Abrir a pasta no OneDrive');
        link.href = album.link;
        link.target = '_blank';
        link.rel = 'noopener';
        status.append(link);
    }

    async function carregarMais() {
        const sessao = atual;
        if (!sessao || !sessao.proxima || sessao.carregando) return;
        sessao.carregando = true;
        sessao.falhou = false;
        botaoMais.hidden = true;
        status.textContent = 'Carregando fotos…';
        try {
            const pagina = sessao.proxima;
            const dados = await consultar(pagina);
            if (atual !== sessao) return; // o visitante já trocou de álbum
            // Subpastas do álbum (exportação do Lightroom, por exemplo) entram na sequência.
            dados.value.filter((i) => i.folder && i.folder.childCount).forEach((i) => sessao.fila.push(enderecoItem(i) + consulta));
            sessao.proxima = dados['@odata.nextLink'] || sessao.fila.shift() || null;
            dados.value.filter(ehMidia).forEach((bruto) => {
                const item = converter(bruto);
                item.pagina = pagina;
                sessao.itens.push(item);
                grade.append(desenharFoto(item, sessao.itens.length - 1));
            });
            arrumarMural();
            status.textContent = sessao.itens.length || sessao.proxima ? '' : 'Este álbum ainda não tem fotos.';
        } catch (e) {
            console.error(e);
            sessao.falhou = true; // só tenta de novo quando o visitante clicar
            if (atual === sessao) mostrarErro(sessao.album);
        } finally {
            sessao.carregando = false;
            if (atual === sessao) botaoMais.hidden = !sessao.proxima;
        }
    }

    // Mural: cada foto entra na coluna mais curta. As colunas começam desencontradas
    // e algumas fotos em pé são encurtadas, para álbuns de um formato só não virarem grade.
    const DEGRAUS = [0, 72, 28, 96];
    const RITMO = [0, 1.22, 0, 0, 1.1, 0, 1.32];

    function arrumarMural() {
        const largura = grade.clientWidth;
        if (!largura || !atual) return;
        const vao = parseFloat(getComputedStyle(grade).columnGap) || 0;
        const n = largura >= 1000 ? 4 : largura >= 620 ? 3 : 2;
        const coluna = (largura - vao * (n - 1)) / n;
        const alturas = DEGRAUS.slice(0, n).map((d) => (n === 2 ? d / 2 : d));
        [...grade.children].forEach((quadro, i) => {
            const natural = 1 / atual.itens[i].forma;
            const proporcao = natural > 1.35 ? RITMO[i % RITMO.length] || Math.min(natural, 1.8) : natural;
            const c = alturas.indexOf(Math.min(...alturas));
            quadro.style.cssText = 'left:' + c * (coluna + vao) + 'px;top:' + alturas[c] + 'px;width:' + coluna + 'px;height:' + coluna * proporcao + 'px';
            alturas[c] += coluna * proporcao + vao;
        });
        grade.style.height = (grade.children.length ? Math.max(...alturas) - vao : 0) + 'px';
    }

    let larguraMural = 0;
    new ResizeObserver(() => {
        if (grade.clientWidth === larguraMural) return;
        larguraMural = grade.clientWidth;
        arrumarMural();
    }).observe(grade);

    function desenharFoto(item, indice) {
        const quadro = criar('div', 'fotos-item');
        const abrir = criar('button', 'fotos-abrir');
        abrir.type = 'button';
        abrir.setAttribute('aria-label', 'Ampliar ' + item.nome);
        const img = criar('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.addEventListener('load', () => img.classList.add('pronta'));
        img.addEventListener('error', () => {
            if (item.tentou) return;
            item.tentou = true;
            renovar(item).then(() => { if (item.mini) img.src = item.mini; }).catch(() => { });
        });
        if (item.mini) img.src = item.mini;
        abrir.append(img);
        abrir.addEventListener('click', () => abrirVisor(indice));

        const baixar = criar('button', 'redondo');
        baixar.type = 'button';
        baixar.innerHTML = ICONE_BAIXAR;
        baixar.title = 'Baixar em alta';
        baixar.setAttribute('aria-label', 'Baixar ' + item.nome + ' em alta resolução');
        baixar.addEventListener('click', () => baixarOriginal(item));
        quadro.append(abrir, baixar);
        if (item.video) {
            const play = criar('span', 'play');
            play.innerHTML = ICONE_PLAY;
            quadro.append(play);
        }
        return quadro;
    }

    async function baixarOriginal(item) {
        try {
            if (Date.now() - item.obtido > VALIDADE) await renovar(item);
        } catch (e) {
            console.error(e); // tenta com o link que já temos
        }
        const a = criar('a');
        a.href = item.original;
        a.download = item.nome;
        document.body.append(a);
        a.click();
        a.remove();
    }

    /* ---------- Foto ampliada ---------- */

    function abrirVisor(indice) {
        posicao = indice;
        desenharVisor();
        if (!visor.open) visor.showModal();
    }

    function desenharVisor() {
        const item = atual.itens[posicao];
        const palco = $('visor-palco');
        const midia = criar(item.video ? 'video' : 'img');
        midia.style.setProperty('--forma', item.forma);
        if (item.video) {
            midia.controls = true;
            midia.playsInline = true;
            if (item.grande) midia.poster = item.grande;
            midia.src = item.original;
        } else {
            midia.alt = item.nome;
            midia.src = item.grande || item.mini || item.original;
            // A miniatura já carregada aparece enquanto a versão maior chega.
            if (item.mini) {
                midia.style.backgroundImage = 'url("' + item.mini + '")';
                midia.addEventListener('load', () => { midia.style.backgroundImage = ''; });
            }
        }
        palco.replaceChildren(midia);
        const mb = (item.tamanho / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
        $('visor-peso').textContent = 'Baixar em alta (' + mb + ' MB)';
        $('visor-titulo').textContent = atual.album.titulo;
        $('visor-anterior').disabled = posicao === 0;
        $('visor-proxima').disabled = posicao === atual.itens.length - 1 && !atual.proxima;
    }

    async function mover(passo) {
        if (!atual) return;
        if (posicao + passo >= atual.itens.length) await carregarMais();
        if (!atual || !visor.open || !atual.itens[posicao + passo]) return;
        posicao += passo;
        desenharVisor();
    }

    $('visor-anterior').addEventListener('click', () => mover(-1));
    $('visor-proxima').addEventListener('click', () => mover(1));
    $('visor-fechar').addEventListener('click', () => visor.close());
    $('visor-baixar').addEventListener('click', () => baixarOriginal(atual.itens[posicao]));
    visor.addEventListener('close', () => $('visor-palco').replaceChildren());
    visor.addEventListener('click', (e) => { if (e.target.id === 'visor-palco') visor.close(); });
    visor.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'VIDEO') return;
        if (e.key === 'ArrowLeft') mover(-1);
        if (e.key === 'ArrowRight') mover(1);
    });
    let toqueX = null;
    visor.addEventListener('touchstart', (e) => {
        toqueX = e.touches.length === 1 && e.target.tagName !== 'VIDEO' ? e.touches[0].clientX : null;
    }, { passive: true });
    visor.addEventListener('touchend', (e) => {
        if (toqueX === null) return;
        const d = e.changedTouches[0].clientX - toqueX;
        toqueX = null;
        if (Math.abs(d) > 50) mover(d > 0 ? -1 : 1);
    });

    /* ---------- Navegação ---------- */

    function rotear() {
        const album = albuns.find((a) => a.ancora === decodeURIComponent(location.hash));
        if (visor.open) visor.close();
        if (!album && !atual) return;
        grade.replaceChildren();
        grade.style.height = '';
        botaoMais.hidden = true;
        status.textContent = '';
        apresentacao.hidden = !!album;
        cartoes.hidden = !!album;
        secao.hidden = !album;
        atual = null;
        if (!album) return;
        $('fotos-titulo').textContent = album.titulo;
        $('fotos-onedrive').href = album.link;
        atual = { album, itens: [], fila: [], proxima: album.fotos + consulta, carregando: false };
        carregarMais();
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    cartoes.addEventListener('click', (e) => {
        const album = albuns.find((a) => a.cartao === e.target.closest('.album'));
        if (!album || e.ctrlKey || e.metaKey || e.shiftKey) return; // nova aba: segue o link
        e.preventDefault();
        location.hash = album.ancora;
    });
    botaoMais.addEventListener('click', carregarMais);
    new IntersectionObserver((e) => { if (e[0].isIntersecting && atual && !atual.falhou) carregarMais(); }, { rootMargin: '400px' }).observe(botaoMais);
    window.addEventListener('hashchange', rotear);

    iniciar();
})();
