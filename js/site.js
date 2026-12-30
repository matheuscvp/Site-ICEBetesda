// Comportamento do site: menu, PGs, vídeos, Pix.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  // Os dados podem vir de uma API no futuro: nunca inserir como HTML cru.
  const esc = t => String(t ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const carregar = async url => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
  };

  // Menu do celular
  const topo = $(".topo"), menu = $(".menu");
  const abrirMenu = aberto => {
    topo.classList.toggle("aberto", aberto);
    menu.setAttribute("aria-expanded", aberto);
    menu.setAttribute("aria-label", aberto ? "Fechar menu" : "Abrir menu");
  };
  menu.addEventListener("click", () => abrirMenu(!topo.classList.contains("aberto")));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && topo.classList.contains("aberto")) { abrirMenu(false); menu.focus(); }
  });

  // Copiar chave Pix
  let timer;
  const avisar = texto => {
    const aviso = $(".aviso");
    aviso.textContent = texto;
    aviso.classList.add("ver");
    clearTimeout(timer);
    timer = setTimeout(() => aviso.classList.remove("ver"), 2500);
  };
  $$("[data-pix]").forEach(b => b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.pix);
      avisar("Chave Pix copiada");
    } catch {
      avisar(`Copie a chave: ${b.dataset.pix}`);
    }
  }));

  const marcar = (botoes, ativo) => botoes.forEach(b => b.setAttribute("aria-pressed", b === ativo));

  // PGs (json/pgs.json)
  const dias = $("#pg-dias"), lista = $("#pg-lista"), semana = $$("[data-grupos]");
  if (dias || lista || semana.length) carregar("json/pgs.json").then(({ pgs }) => {
    semana.forEach(el => {
      const n = pgs.filter(p => p.dia === el.dataset.grupos).length;
      el.textContent = `${n} ${n === 1 ? "grupo" : "grupos"}`;
    });

    if (dias) {
      $$(".pg-dia", dias).forEach(col => {
        // Grupos ainda sem dia aparecem junto com os de quarta, como no layout.
        const html = pgs.filter(p => (p.dia || "Quarta") === col.dataset.dia).map(p => {
          const local = p.dia ? p.local + (p.quinzenal ? ", a cada 15 dias" : "") : "Em breve";
          return `<div class="sub"><h4 class="t4">${esc(p.publico)}</h4><p>${esc(local)}</p><p>${esc(p.lideres)}</p></div>`;
        }).join("");
        $("h3", col).insertAdjacentHTML("afterend", html);
      });
      const botoes = $$(".pg-tabs button");
      botoes.forEach(b => b.addEventListener("click", () => {
        marcar(botoes, b);
        $$(".pg-dia", dias).forEach(c => c.classList.toggle("ativo", c.dataset.dia === b.dataset.dia));
      }));
    }

    if (lista) {
      const ordem = ["Famílias", "Jovens", "Adolescentes", "Homens"];
      const pos = c => (ordem.indexOf(c) + 1) || 99;
      const itens = [...pgs].sort((a, b) => pos(a.categoria) - pos(b.categoria));
      const mostrar = cat => {
        lista.innerHTML = itens.filter(p => !cat || p.categoria === cat).map(p => {
          const dia = p.dia ? `${p.dia}, ${p.hora}${p.quinzenal ? ", quinzenal" : ""}` : "Em breve";
          return `<div class="sub"><h3 class="t4">${esc(p.publico)}</h3><p class="dia">${esc(dia)}</p><p>${esc(p.local)}</p><p>${esc(p.lideres)}</p></div>`;
        }).join("");
      };
      const botoes = $$(".filtros button");
      botoes.forEach(b => b.addEventListener("click", () => { marcar(botoes, b); mostrar(b.dataset.cat); }));
      mostrar("");
    }
  }).catch(erro => {
    console.error(erro);
    const alvo = dias || lista;
    if (alvo) alvo.innerHTML = "<p>Não foi possível carregar os PGs agora. Fale com a gente pelo (61) 3357-2973.</p>";
  });

  // Últimos vídeos: capas leves; o player do YouTube só carrega no clique.
  const videos = $("#videos");
  if (videos) {
    const cards = $$(".video", videos);
    const capa = (id, nome) => `https://i.ytimg.com/vi_webp/${encodeURIComponent(id)}/${nome}.webp`;

    // "Título | Pr.Fulano | Cl 2:16 | ICE Betesda | data" -> título e "Pr. Fulano, Cl 2:16"
    const lerTitulo = texto => {
      const [titulo, ...resto] = texto.split("|").map(t => t.trim().replace(/^Pr\.(?=\S)/, "Pr. "));
      const extra = resto.filter(t => t && !/ICE Betesda|\d\/\d+\/\d/i.test(t)).slice(0, 2).join(", ");
      return { titulo, extra };
    };
    const mostrar = lista => {
      if ($("iframe", videos)) return; // alguém já está assistindo
      lista.forEach((v, i) => {
        const card = cards[i];
        if (!card || card.dataset.id === v.id) return;
        card.dataset.id = v.id;
        card.href = `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`;
        $("img", card).src = capa(v.id, i ? "hqdefault" : "maxresdefault");
        $("strong", card).textContent = v.titulo;
        $(".info span", card).textContent = v.extra;
      });
    };
    // Nem todo vídeo tem capa grande.
    $$("img", videos).forEach(img => img.addEventListener("error", () => {
      const reserva = capa(img.closest(".video").dataset.id, "hqdefault");
      if (img.src !== reserva) img.src = reserva;
    }));

    videos.addEventListener("click", e => {
      const card = e.target.closest(".video");
      // Aberto direto do arquivo, o player dá erro 153: segue o link para o YouTube.
      if (!card || e.ctrlKey || e.metaKey || e.shiftKey || location.protocol === "file:") return;
      e.preventDefault();
      const f = document.createElement("iframe");
      f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(card.dataset.id)}?autoplay=1&rel=0`;
      f.title = $("strong", card).textContent;
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.allowFullscreen = true;
      f.referrerPolicy = "strict-origin-when-cross-origin";
      card.replaceWith(f);
      f.focus();
    });

    // Procura vídeos novos no máximo uma vez por hora, com um player invisível.
    const procurar = () => {
      const caixa = document.createElement("div");
      caixa.className = "video-busca";
      caixa.inert = true;
      caixa.innerHTML = "<div></div>";
      document.body.append(caixa);
      const fim = setTimeout(() => caixa.remove(), 20000);
      window.onYouTubeIframeAPIReady = () => new YT.Player(caixa.firstChild, {
        host: "https://www.youtube-nocookie.com",
        playerVars: { listType: "playlist", list: videos.dataset.lista },
        events: {
          onReady: async ({ target }) => {
            const ids = (target.getPlaylist?.() || []).slice(0, cards.length);
            clearTimeout(fim);
            caixa.remove();
            if (!ids.length) return;
            try {
              const lista = await Promise.all(ids.map(async id => {
                const { title } = await carregar(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${encodeURIComponent(id)}`);
                return { id, ...lerTitulo(title) };
              }));
              mostrar(lista);
              localStorage.setItem("videos", JSON.stringify({ origem: videos.dataset.lista, quando: Date.now(), lista }));
            } catch (erro) { console.error(erro); }
          }
        }
      });
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.append(s);
    };

    let salvo = null;
    try { salvo = JSON.parse(localStorage.getItem("videos")); } catch { /* sem armazenamento */ }
    if (salvo?.origem !== videos.dataset.lista) salvo = null;
    if (salvo) mostrar(salvo.lista);
    if (location.protocol !== "file:" && !(salvo && Date.now() - salvo.quando < 3600000)) {
      new IntersectionObserver((entradas, obs) => {
        if (!entradas[0].isIntersecting) return;
        obs.disconnect();
        setTimeout(procurar, 2000); // depois das capas
      }).observe(videos);
    }
  }
})();
