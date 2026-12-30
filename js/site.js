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

  // Últimos vídeos: o player do YouTube informa a lista do canal, e os dois
  // vídeos anteriores entram ao lado. Se falhar, fica só o mais recente.
  const recente = $("#video-recente");
  if (recente) new IntersectionObserver((entradas, obs) => {
    if (!entradas[0].isIntersecting) return;
    obs.disconnect();
    window.onYouTubeIframeAPIReady = () => {
      let pronto = false;
      const completar = ({ target }) => {
        const ids = target.getPlaylist?.();
        if (pronto || !ids?.length) return;
        pronto = true;
        ids.slice(1, 3).forEach((id, i) => {
          const f = recente.cloneNode();
          f.removeAttribute("id");
          f.title = `Vídeo anterior ${i + 1}`;
          f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0`;
          recente.parentNode.append(f);
        });
      };
      new YT.Player(recente, { events: { onReady: completar, onStateChange: completar } });
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.append(s);
  }, { rootMargin: "600px" }).observe(recente);
})();
