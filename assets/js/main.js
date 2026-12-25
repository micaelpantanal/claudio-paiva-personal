/* Claudio Paiva · Personal Trainer — interações do site */
(() => {
  // Número do WhatsApp: 55 (Brasil) + 21 (DDD) + número. Troque só aqui.
  const WHATSAPP = "5521970319256";
  const waUrl = (msg) => `https://wa.me/${WHATSAPP}${msg ? `?text=${encodeURIComponent(msg)}` : ""}`;

  // Todo link com data-wa="mensagem" abre o WhatsApp com a mensagem já escrita.
  document.querySelectorAll("[data-wa]").forEach((link) => {
    const msg = link.dataset.wa.trim();
    link.href = waUrl(msg);
    link.target = "_blank";
    link.rel = "noopener";
  });

  // Qualificador rápido de WhatsApp (seção Planos).
  // Se mudar os preços dos planos no index.html, atualize também os valores abaixo.
  const quiz = document.querySelector("[data-quiz]");
  if (quiz) {
    const grupoDieta = quiz.querySelector("[data-quiz-dieta]");
    const elResult = quiz.querySelector(".quiz-result");
    const elPlan = quiz.querySelector("[data-quiz-plan]");
    const elPrice = quiz.querySelector("[data-quiz-price]");
    const elReason = quiz.querySelector("[data-quiz-reason]");
    const elPreview = quiz.querySelector("[data-quiz-preview]");
    const elCta = quiz.querySelector("[data-quiz-cta]");

    const atualizarQuiz = () => {
      const objetivo = quiz.querySelector('input[name="q-objetivo"]:checked')?.value || "Hipertrofia";
      const modalidade = quiz.querySelector('input[name="q-modalidade"]:checked')?.value || "online";
      const dieta = quiz.querySelector('input[name="q-dieta"]:checked')?.value || "nao";
      const ehPresencial = modalidade === "presencial";

      if (grupoDieta) grupoDieta.hidden = ehPresencial;

      let plano;
      let preco;
      let motivo;
      let tom;
      let mensagem;

      if (ehPresencial) {
        plano = "Acompanhamento Presencial";
        preco = "Valores e horários sob consulta";
        motivo = "Supervisão direta do Claudio em cada exercício, com técnica segura e ajustes em tempo real.";
        tom = "blue";
        mensagem = `Olá, Claudio! Vim pelo site. Meu objetivo é ${objetivo} e tenho interesse no Acompanhamento Presencial. Pode me passar valores e horários disponíveis?`;
      } else if (modalidade === "online" && dieta === "sim") {
        plano = "Gold Premium";
        preco = "R$ 300,00/mês";
        motivo = "Tudo do Silver Starter mais dieta personalizada elaborada pelo nutricionista parceiro.";
        tom = "gold";
        mensagem = `Olá, Claudio! Vim pelo site. Meu objetivo é ${objetivo} e quero contratar a consultoria online Gold Premium (treino + dieta · R$ 300,00/mês). Como faço para começar?`;
      } else if (modalidade === "online" && dieta === "nao") {
        plano = "Silver Starter";
        preco = "R$ 140,00/mês";
        motivo = "Treino 100% personalizado no app com vídeos, feedbacks mensais e suporte no WhatsApp.";
        tom = "silver";
        mensagem = `Olá, Claudio! Vim pelo site. Meu objetivo é ${objetivo} e quero contratar a consultoria online Silver Starter (R$ 140,00/mês). Como faço para começar?`;
      } else if (modalidade === "online") {
        plano = "Consultoria Online (Silver ou Gold)";
        preco = "A partir de R$ 140,00/mês";
        motivo = "Silver (só treino) ou Gold (treino + dieta). Fale com o Claudio para escolher o ideal para a sua rotina.";
        tom = "silver";
        mensagem = `Olá, Claudio! Vim pelo site. Meu objetivo é ${objetivo} e tenho interesse na consultoria online, mas ainda estou em dúvida entre o Silver Starter e o Gold Premium. Pode me orientar?`;
      } else {
        plano = "Conversa inicial com o Claudio";
        preco = "Presencial ou Online";
        motivo = "Conte sua rotina no WhatsApp e o Claudio te indica o formato que traz mais resultado para você.";
        tom = "blue";
        const extraDieta = dieta === "sim" ? " e tenho interesse em dieta personalizada junto" : "";
        mensagem = `Olá, Claudio! Vim pelo site. Meu objetivo é ${objetivo}${extraDieta}, mas ainda não decidi entre presencial e consultoria online. Pode me ajudar a escolher?`;
      }

      if (elResult) elResult.dataset.tone = tom;
      if (elPlan) elPlan.textContent = plano;
      if (elPrice) elPrice.textContent = preco;
      if (elReason) elReason.textContent = motivo;
      if (elPreview) elPreview.textContent = mensagem;
      if (elCta) elCta.href = waUrl(mensagem);
    };

    quiz.addEventListener("change", atualizarQuiz);
    atualizarQuiz();

    // No celular, o botão flutuante cobria o "Enviar no WhatsApp" do quadro (e manda outra mensagem).
    // Ele some enquanto o botão do quadro está na tela; o tamanho de tela é decidido no CSS.
    const flutuante = document.querySelector(".wa-float");
    if (flutuante && elCta && "IntersectionObserver" in window) {
      new IntersectionObserver(([entrada]) => {
        flutuante.classList.toggle("is-away", entrada.isIntersecting);
      }).observe(elCta);
    }
  }

  // Anos de experiência e ano do rodapé sempre atualizados.
  const year = new Date().getFullYear();
  document.querySelectorAll("[data-since]").forEach((el) => {
    el.textContent = String(year - Number(el.dataset.since));
  });
  document.querySelectorAll("[data-year]").forEach((el) => {
    el.textContent = String(year);
  });

  // Cabeçalho com fundo ao rolar.
  const header = document.querySelector("[data-header]");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 24);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  // Menu mobile.
  const toggle = document.querySelector("[data-menu-toggle]");
  const nav = document.querySelector("[data-nav]");
  const backdrop = document.querySelector("[data-nav-backdrop]");
  const desktopMq = window.matchMedia("(min-width: 1181px)");
  const isMenuOpen = () => toggle.getAttribute("aria-expanded") === "true";

  const setMenu = (open, { restoreFocus = false } = {}) => {
    const aberto = Boolean(open) && !desktopMq.matches;
    toggle.setAttribute("aria-expanded", String(aberto));
    toggle.setAttribute("aria-label", aberto ? "Fechar menu" : "Abrir menu");
    header.classList.toggle("menu-open", aberto);
    document.body.classList.toggle("menu-locked", aberto);
    if (backdrop) backdrop.classList.toggle("is-open", aberto);
    if (!aberto && restoreFocus) toggle.focus();
  };

  toggle.addEventListener("click", () => setMenu(!isMenuOpen()));
  nav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
  backdrop?.addEventListener("click", () => setMenu(false));
  document.addEventListener("click", (e) => {
    if (isMenuOpen() && !header.contains(e.target)) setMenu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isMenuOpen()) setMenu(false, { restoreFocus: true });
  });
  desktopMq.addEventListener?.("change", (e) => {
    if (e.matches && isMenuOpen()) setMenu(false);
  });

  // Elementos aparecem ao rolar.
  const reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    reveals.forEach((el) => io.observe(el));

    // Destaca no menu a seção que está na tela.
    const links = new Map(
      [...nav.querySelectorAll('a[href^="#"]')].map((a) => [a.getAttribute("href").slice(1), a])
    );
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const link = links.get(entry.target.id);
          if (!link) return;
          if (entry.isIntersecting) {
            links.forEach((l) => l.removeAttribute("aria-current"));
            link.setAttribute("aria-current", "true");
          }
        });
      },
      { rootMargin: "-45% 0px -50% 0px" }
    );
    document.querySelectorAll("main section[id]").forEach((s) => spy.observe(s));
  } else {
    reveals.forEach((el) => el.classList.add("is-visible"));
  }
})();
