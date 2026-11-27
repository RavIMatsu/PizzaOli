(() => {
  const cfg = window.PIZZAOLI_CONFIG || {};
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const brl = n => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const file = location.pathname.split('/').pop() || 'index.html';
  const BTN = 'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer transition-colors h-9 px-4 py-2 ';
  const PRI = BTN + 'bg-primary text-primary-foreground shadow hover:bg-primary/90';
  const OUT = BTN + 'border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground';
  const SQ = OUT.replace('px-4 py-2', 'w-9');
  const H2 = 'font-semibold leading-none tracking-tight display-title';
  const FLOW = { 'Pendente': ['Em Preparo', 'Aceitar pedido'], 'Em Preparo': ['Saiu para Entrega', 'Enviar para entrega'], 'Saiu para Entrega': ['Entregue', 'Marcar como entregue'] };
  const STEPS = ['Pendente', 'Em Preparo', 'Saiu para Entrega', 'Entregue'];
  const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
  const NEED = { 'admin.html': 'pedidos', 'admin-produtos.html': 'cardapio', 'admin-categorias.html': 'cardapio', 'admin-caixa.html': 'caixa', 'admin-horarios.html': 'admin', 'admin-equipe.html': 'admin' };
  const CATFILE = { 'tradicionais.html': 'tradicionais', 'especiais.html': 'especiais', 'bebidas.html': 'bebidas', 'sobremesas.html': 'sobremesas' };
  const EMPTY = '<div class="empty-state"><h3>Nenhum sabor por aqui</h3><p>Volte em breve para novidades.</p></div>';

  const toast = (m, bad) => {
    const t = document.createElement('div');
    t.textContent = m;
    t.style.cssText = `position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100;padding:12px 18px;border-radius:8px;color:#fff;font-size:14px;max-width:90vw;background:${bad ? '#b3261e' : '#2e2a26'}`;
    document.body.append(t);
    setTimeout(() => t.remove(), 3500);
  };

  if (!cfg.url || !cfg.anonKey || cfg.url.includes('SEU-PROJETO') || !window.supabase) {
    document.body.insertAdjacentHTML('afterbegin', '<div style="background:#b3261e;color:#fff;padding:10px 16px;text-align:center;font-size:14px">Banco não configurado: preencha a URL e a chave em js/config.js (veja o README).</div>');
    return;
  }

  const db = window.supabase.createClient(cfg.url, cfg.anonKey);
  const run = async (p, ok) => {
    const { data, error } = await p;
    if (error) { toast(error.message, true); return null; }
    if (ok) toast(ok);
    return data ?? true;
  };

  let cart = [];
  try { cart = JSON.parse(localStorage.getItem('pizzaoli_carrinho') || '[]'); } catch { cart = []; }
  const S = { cats: [], prods: [], cfg: { taxa_entrega: 6 }, aberta: true, user: null, perfil: null };

  const saveCart = () => {
    localStorage.setItem('pizzaoli_carrinho', JSON.stringify(cart));
    $$('.cart-count').forEach(e => { e.textContent = cart.reduce((n, i) => n + i.qtd, 0); });
  };
  const subtotal = () => cart.reduce((n, i) => n + i.preco * i.qtd, 0);

  const close = () => $$('[data-modal]').forEach(e => e.remove());
  const modal = (html, cls = '') => {
    close();
    const o = document.createElement('div');
    o.className = 'fixed inset-0 z-50 bg-foreground/60';
    o.dataset.modal = 1;
    o.onclick = close;
    const d = document.createElement('div');
    d.className = `fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200 sm:rounded-lg ${cls}`;
    d.setAttribute('role', 'dialog');
    d.dataset.modal = 1;
    d.innerHTML = html + '<a href="#" data-close aria-label="Fechar" class="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100">✕</a>';
    d.addEventListener('click', e => { if (e.target.closest('[data-close]')) { e.preventDefault(); close(); } });
    document.body.append(o, d);
    return d;
  };

  const can = p => {
    const u = S.perfil;
    if (!u) return false;
    if (u.papel === 'admin') return true;
    return u.papel === 'funcionario' && ({ pedidos: u.perm_pedidos, cardapio: u.perm_cardapio, caixa: u.perm_caixa }[p] === true);
  };

  const refreshAuth = async () => {
    const { data } = await db.auth.getSession();
    S.user = data?.session?.user || null;
    S.perfil = null;
    if (S.user) S.perfil = (await db.from('perfis').select('*').eq('id', S.user.id).single()).data;
    const b = $('.account-button span');
    if (b) b.textContent = S.perfil ? S.perfil.nome.split(' ')[0] : 'Entrar';
  };

  const refreshStatus = async () => {
    const { data } = await db.rpc('loja_aberta');
    S.aberta = data !== false;
    $$('.store-status').forEach(e => {
      e.className = 'store-status ' + (S.aberta ? 'is-open' : 'is-closed');
      e.style.color = S.aberta ? '' : '#b3261e';
      e.innerHTML = `<i></i>${S.aberta ? 'Aberto agora' : 'Fechado agora'}`;
    });
  };

  const loadMenu = async () => {
    const [c, p, k] = await Promise.all([
      db.from('categorias').select('*').eq('ativa', true).order('ordem'),
      db.from('produtos').select('*').eq('disponivel', true).order('id'),
      db.from('config_loja').select('*').eq('id', 1).single()
    ]);
    S.cats = c.data || [];
    S.prods = (p.data || []).filter(x => S.cats.some(k2 => k2.id === x.categoria_id));
    if (k.data) S.cfg = k.data;
  };

  const card = p => `<article class="product-card"><div class="product-photo"><img alt="${esc(p.nome)}" loading="lazy" src="${esc(p.imagem_url)}">${p.selo ? `<span class="product-badge">${esc(p.selo)}</span>` : ''}</div><div class="product-body"><h3>${esc(p.nome)}</h3><p>${esc(p.descricao)}</p><div class="product-bottom"><strong>${brl(p.preco)}</strong><a href="#" data-add="${p.id}">Adicionar</a></div></div></article>`;

  const renderMenu = () => {
    const grid = $('.product-grid');
    if (!grid) return;
    const cat = new URLSearchParams(location.search).get('cat') || CATFILE[file] || '';
    const tabs = $('.category-tabs');
    if (tabs) tabs.innerHTML = [['', 'Todos'], ...S.cats.map(c => [c.slug, c.nome])]
      .map(([s, n]) => `<a href="cardapio.html${s ? '?cat=' + s : ''}" class="${s === cat ? PRI : OUT}">${esc(n)}</a>`).join('');
    const q = ($('.search-box input')?.value || '').toLowerCase().trim();
    const cid = S.cats.find(c => c.slug === cat)?.id;
    let list = S.prods.filter(p => (!cid || p.categoria_id === cid) && (!q || (p.nome + ' ' + p.descricao).toLowerCase().includes(q)));
    if (file === 'index.html') list = list.slice(0, 6);
    grid.innerHTML = list.length ? list.map(card).join('') : EMPTY;
  };

  const addToCart = id => {
    const p = S.prods.find(x => x.id == id);
    if (!p) return;
    const i = cart.find(x => x.id == id);
    if (i) i.qtd++; else cart.push({ id: p.id, nome: p.nome, preco: p.preco, imagem: p.imagem_url, qtd: 1, obs: '' });
    saveCart();
    openCart();
  };

  const openCart = () => {
    cart = cart.filter(i => S.prods.some(p => p.id == i.id)).map(i => ({ ...i, preco: S.prods.find(p => p.id == i.id).preco }));
    saveCart();
    const taxa = Number(S.cfg.taxa_entrega);
    const d = modal(`<h2 class="${H2}">Seu carrinho</h2><p>${cart.length ? 'Uma boa pizza está a caminho.' : 'Seu carrinho está vazio.'}</p>
      <div class="cart-items">${cart.map(i => `<div class="cart-item" data-id="${i.id}"><img alt="${esc(i.nome)}" src="${esc(i.imagem)}"><div><h3>${esc(i.nome)}</h3><strong>${brl(i.preco)}</strong><div class="quantity"><button type="button" class="${SQ}" data-q="-1" aria-label="Diminuir">−</button><span>${i.qtd}</span><button type="button" class="${SQ}" data-q="1" aria-label="Aumentar">+</button><button type="button" class="${SQ}" data-q="0" aria-label="Remover">🗑</button></div><input class="field compact" aria-label="Observação" placeholder="Alguma observação?" value="${esc(i.obs)}"></div></div>`).join('')}</div>
      ${cart.length ? `<div class="totals"><span>Subtotal <b>${brl(subtotal())}</b></span><span>Taxa de entrega <b>${brl(taxa)}</b></span><span class="total">Total <b>${brl(subtotal() + taxa)}</b></span></div><a href="#" data-go class="${PRI}">Finalizar pedido</a>` : ''}`, 'cart-drawer');
    d.addEventListener('click', e => {
      const q = e.target.closest('[data-q]');
      if (q) {
        const it = cart.find(x => x.id == q.closest('.cart-item').dataset.id);
        const n = +q.dataset.q;
        if (n === 0 || it.qtd + n < 1) cart = cart.filter(x => x !== it); else it.qtd += n;
        saveCart();
        openCart();
      }
      if (e.target.closest('[data-go]')) {
        e.preventDefault();
        if (!S.aberta) return toast('A loja está fechada no momento', true);
        S.user ? openCheckout() : openLogin(true);
      }
    });
    d.addEventListener('change', e => {
      if (e.target.matches('.compact')) cart.find(x => x.id == e.target.closest('.cart-item').dataset.id).obs = e.target.value, saveCart();
    });
  };

  const openLogin = (next, cad = false) => {
    const d = modal(`<h2 class="${H2}">${cad ? 'Criar conta' : 'Que bom ter você aqui'}</h2><p>${cad ? 'Leva menos de um minuto.' : 'Entre para fazer e acompanhar seus pedidos.'}</p>
      <form class="form-stack">${cad ? '<label>Nome<input class="field" name="nome" required></label>' : ''}<label>E-mail<input class="field" type="email" name="email" placeholder="voce@email.com" required></label><label>Senha<input class="field" type="password" name="senha" minlength="6" placeholder="Pelo menos 6 caracteres" required></label><button class="${PRI}">${cad ? 'Cadastrar' : 'Entrar'}</button></form>
      <button type="button" class="underline-offset-4" data-sw>${cad ? 'Já tenho conta · Entrar' : 'Ainda não tenho conta · Cadastrar'}</button>`);
    $('[data-sw]', d).onclick = () => openLogin(next, !cad);
    $('form', d).onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const { error } = cad
        ? await db.auth.signUp({ email: f.email, password: f.senha, options: { data: { nome: f.nome } } })
        : await db.auth.signInWithPassword({ email: f.email, password: f.senha });
      if (error) return toast(error.message, true);
      await refreshAuth();
      close();
      if (!S.user) return toast('Conta criada! Confirme o e-mail para entrar.');
      toast('Bem-vindo(a)!');
      if (next) openCheckout();
    };
  };

  const openCheckout = () => {
    if (!cart.length) return toast('Seu carrinho está vazio', true);
    let pag = 'Pix';
    const total = subtotal() + Number(S.cfg.taxa_entrega);
    const d = modal(`<h2 class="${H2}">Só falta um detalhe</h2><p>Confira o endereço e a forma de pagamento.</p>
      <form class="form-stack"><h3 class="section-label">Endereço de entrega</h3><div class="form-grid"><label class="span-two">Rua<input class="field" name="rua" required></label><label>Número<input class="field" name="numero" required></label><label>Bairro<input class="field" name="bairro" required></label><label>Complemento<input class="field" name="complemento"></label><label>Ponto de referência<input class="field" name="referencia"></label></div>
      <h3>Forma de pagamento</h3><div class="payment-options">${['Pix', 'Cartão', 'Dinheiro'].map(p => `<button type="button" data-p="${p}" class="${p === pag ? PRI : OUT}">${p}</button>`).join('')}</div>
      <label>Observações<textarea class="field" name="observacoes" placeholder="Algo que devemos saber?"></textarea></label>
      <div class="totals"><span class="total">Total <b>${brl(total)}</b></span></div><button class="${PRI}">Confirmar pedido</button><span class="delivery-note">Entrega estimada: 35–50 min</span></form>`, 'checkout-modal');
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-p]');
      if (!b) return;
      pag = b.dataset.p;
      $$('[data-p]', d).forEach(x => { x.className = x.dataset.p === pag ? PRI : OUT; });
    });
    $('form', d).onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const id = await run(db.rpc('criar_pedido', {
        p_itens: cart.map(i => ({ produto_id: i.id, quantidade: i.qtd, observacao: i.obs })),
        p_endereco: { rua: f.rua, numero: f.numero, bairro: f.bairro, complemento: f.complemento, referencia: f.referencia },
        p_pagamento: pag,
        p_observacoes: f.observacoes
      }));
      if (id) { cart = []; saveCart(); location.href = 'meus-pedidos.html'; }
    };
  };

  const orderCard = o => {
    const at = STEPS.indexOf(o.status);
    return `<article class="order-card"><div class="order-header"><div><h3>Pedido #${o.id}</h3><p class="mt-2">${new Date(o.criado_em).toLocaleString('pt-BR')}</p></div><span class="status-badge">${esc(o.status)}</span><strong>${brl(o.total)}</strong></div>
      ${o.status === 'Cancelado' ? '' : `<div class="order-timeline">${STEPS.map((s, i) => `<div class="order-step ${i <= at ? 'done' : ''}">${s}</div>`).join('')}</div>`}
      <div class="detail-lines">${o.itens_pedido.map(i => `<p>${i.quantidade}× ${esc(i.nome)}</p>`).join('')}<p>${esc(o.rua)}, ${esc(o.numero)}, ${esc(o.bairro)}</p><p>Pagamento: ${esc(o.pagamento)} · entrega ${brl(o.taxa_entrega)}</p></div></article>`;
  };

  const renderOrders = async () => {
    const m = $('main');
    const head = '<span class="eyebrow">DO FORNO ATÉ VOCÊ</span><h1 class="display-title mt-3">Meus pedidos</h1>';
    if (!S.user) {
      m.innerHTML = head + `<p class="mt-3">Entre na sua conta para acompanhar seus pedidos.</p><p class="mt-3"><button type="button" class="${PRI}" data-login>Entrar</button></p>`;
      $('[data-login]', m).onclick = () => openLogin();
      return;
    }
    const { data } = await db.from('pedidos').select('*, itens_pedido(*)').order('criado_em', { ascending: false });
    m.innerHTML = head + ((data || []).length ? data.map(orderCard).join('') : '<p class="mt-3">Você ainda não fez nenhum pedido.</p>');
  };

  const top = (t, p, extra = '') => `<div class="admin-top"><div><h1 class="display-title">${t}</h1><p>${p}</p></div><div class="inline-actions">${extra}</div></div>`;
  const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const beep = () => {
    try { const a = new AudioContext(), o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); o.stop(a.currentTime + 0.25); } catch { }
  };

  const ADMIN = {};

  ADMIN['admin.html'] = async m => {
    let som = false, lista = [];
    const draw = async () => {
      lista = (await db.from('pedidos').select('*, itens_pedido(*)').order('criado_em', { ascending: false })).data || [];
      const hoje = lista.filter(o => o.status === 'Entregue' && new Date(o.criado_em).toDateString() === new Date().toDateString());
      const hist = lista.filter(o => !FLOW[o.status]);
      m.innerHTML = top('Gestão de pedidos', 'Cada pedido, no tempo certo.', `<button type="button" class="${OUT}" data-som>${som ? 'Som ativado' : 'Ativar som'}</button>`)
        + `<div class="metrics-grid"><div class="metric"><span>Pedidos em andamento</span><h3>${lista.filter(o => FLOW[o.status]).length}</h3></div><div class="metric"><span>Concluídos hoje</span><h3>${hoje.length}</h3></div><div class="metric"><span>Vendas concluídas</span><h3>${brl(hoje.reduce((n, o) => n + +o.total, 0))}</h3></div></div>`
        + `<div class="kanban">${Object.keys(FLOW).map(s => {
          const os = lista.filter(o => o.status === s);
          return `<section class="kanban-column"><h3>${s}<span>${os.length}</span></h3>${os.map(o => `<article class="kanban-order"><h4>#${o.id} · ${esc(o.cliente_nome)}</h4>${o.itens_pedido.map(i => `<p>${i.quantidade}× ${esc(i.nome)}</p>`).join('')}<p>${esc(o.pagamento)} · <b>${brl(o.total)}</b></p><button type="button" class="${OUT}" data-det="${o.id}">Ver detalhes</button><button type="button" class="${PRI}" data-st="${o.id}" data-to="${FLOW[s][0]}">${FLOW[s][1]}</button></article>`).join('')}</section>`;
        }).join('')}</div>`
        + `<h2 class="mt-8 mb-4 font-semibold">Histórico de pedidos</h2><div class="table-wrap"><table class="data-table"><thead><tr><th>Pedido</th><th>Cliente</th><th>Status</th><th>Total</th><th>Detalhes</th></tr></thead><tbody>${hist.map(o => `<tr><td>#${o.id}</td><td>${esc(o.cliente_nome)}</td><td>${esc(o.status)}</td><td>${brl(o.total)}</td><td><button type="button" class="${OUT}" data-det="${o.id}">Ver</button></td></tr>`).join('')}</tbody></table></div>`;
    };
    const mudar = async (id, to) => { if (await run(db.rpc('atualizar_status_pedido', { p_id: id, p_status: to }))) { close(); draw(); } };
    m.onclick = async e => {
      const st = e.target.closest('[data-st]'), det = e.target.closest('[data-det]');
      if (e.target.closest('[data-som]')) { som = !som; if (som) beep(); draw(); }
      if (st) mudar(+st.dataset.st, st.dataset.to);
      if (det) {
        const o = lista.find(x => x.id == det.dataset.det);
        const d = modal(`<h2 class="${H2}">Pedido #${o.id}</h2><div class="detail-lines"><p><b>${esc(o.cliente_nome)}</b> · ${esc(o.status)}</p>${o.itens_pedido.map(i => `<p>${i.quantidade}× ${esc(i.nome)}${i.observacao ? ' — ' + esc(i.observacao) : ''}</p>`).join('')}<p>${esc(o.rua)}, ${esc(o.numero)}, ${esc(o.bairro)}${o.complemento ? ' · ' + esc(o.complemento) : ''}</p>${o.referencia ? `<p>Referência: ${esc(o.referencia)}</p>` : ''}${o.observacoes ? `<p>Obs.: ${esc(o.observacoes)}</p>` : ''}<p>Pagamento: ${esc(o.pagamento)} · subtotal ${brl(o.subtotal)} · entrega ${brl(o.taxa_entrega)}</p><p><b>Total ${brl(o.total)}</b></p></div>${FLOW[o.status] ? `<button type="button" class="${OUT}" data-cancel>Cancelar pedido</button>` : ''}`);
        const c = $('[data-cancel]', d);
        if (c) c.onclick = () => confirm('Cancelar este pedido?') && mudar(o.id, 'Cancelado');
      }
    };
    await draw();
    db.channel('pedidos-admin').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, p => { if (p.eventType === 'INSERT' && som) beep(); draw(); }).subscribe();
  };

  ADMIN['admin-produtos.html'] = async m => {
    let ps = [], cs = [];
    const draw = async () => {
      const [p, c] = await Promise.all([db.from('produtos').select('*, categorias(nome)').order('id'), db.from('categorias').select('*').order('ordem')]);
      ps = p.data || []; cs = c.data || [];
      m.innerHTML = top('Produtos', 'Tudo pronto para uma operação bem cuidada.', `<button type="button" class="${PRI}" data-new>Novo produto</button>`)
        + `<div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Disponibilidade</th><th>Ações</th></tr></thead><tbody>${ps.map(x => `<tr><td><div class="table-product"><img alt="${esc(x.nome)}" src="${esc(x.imagem_url)}"><b>${esc(x.nome)}</b></div></td><td>${esc(x.categorias?.nome)}</td><td>${brl(x.preco)}</td><td><label><input type="checkbox" data-disp="${x.id}" ${x.disponivel ? 'checked' : ''}>Disponível</label></td><td><div class="row-actions"><button type="button" class="${OUT}" data-ed="${x.id}">Editar</button><button type="button" class="${OUT}" data-del="${x.id}">Excluir</button></div></td></tr>`).join('')}</tbody></table></div>`;
    };
    const form = x => {
      const d = modal(`<h2 class="${H2}">${x ? 'Editar produto' : 'Novo produto'}</h2><form class="form-stack"><label>Nome<input class="field" name="nome" required value="${esc(x?.nome)}"></label><label>Categoria<select class="field" name="categoria_id">${cs.map(c => `<option value="${c.id}" ${x?.categoria_id === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label><label>Preço (R$)<input class="field" name="preco" type="number" step="0.01" min="0" required value="${x?.preco ?? ''}"></label><label>Descrição<textarea class="field" name="descricao">${esc(x?.descricao)}</textarea></label><label>Selo (opcional)<input class="field" name="selo" value="${esc(x?.selo)}"></label><label>Imagem (caminho ou URL)<input class="field" name="imagem_url" value="${esc(x?.imagem_url)}"></label><button class="${PRI}">Salvar</button></form>`);
      $('form', d).onsubmit = async e => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target));
        f.categoria_id = +f.categoria_id; f.preco = +f.preco; f.selo = f.selo || null; f.imagem_url = f.imagem_url || null;
        if (await run(x ? db.from('produtos').update(f).eq('id', x.id) : db.from('produtos').insert(f), 'Produto salvo')) { close(); draw(); }
      };
    };
    m.onclick = async e => {
      const ed = e.target.closest('[data-ed]'), del = e.target.closest('[data-del]');
      if (e.target.closest('[data-new]')) form(null);
      if (ed) form(ps.find(x => x.id == ed.dataset.ed));
      if (del && confirm('Excluir este produto? Pedidos antigos continuam salvos.')) { if (await run(db.from('produtos').delete().eq('id', del.dataset.del), 'Produto excluído')) draw(); }
    };
    m.onchange = async e => {
      const t = e.target.closest('[data-disp]');
      if (t && await run(db.from('produtos').update({ disponivel: t.checked }).eq('id', t.dataset.disp))) draw();
    };
    await draw();
  };

  ADMIN['admin-categorias.html'] = async m => {
    let cs = [];
    const draw = async () => {
      cs = (await db.from('categorias').select('*').order('ordem')).data || [];
      m.innerHTML = top('Categorias', 'Tudo pronto para uma operação bem cuidada.')
        + `<div class="inline-actions mb-6"><input id="nova" class="field" aria-label="Nome da categoria" placeholder="Nome da nova categoria"><button type="button" class="${PRI}" data-add>Adicionar</button></div><table class="data-table"><thead><tr><th>Categoria</th><th>Ordem</th><th>Ativa</th><th>Excluir</th></tr></thead><tbody>${cs.map(c => `<tr data-id="${c.id}"><td><input class="field" name="nome" value="${esc(c.nome)}"></td><td><input class="field" name="ordem" type="number" min="1" value="${c.ordem}"></td><td><input type="checkbox" name="ativa" ${c.ativa ? 'checked' : ''}></td><td><button type="button" class="${OUT}" data-del="${c.id}">Excluir</button></td></tr>`).join('')}</tbody></table>`;
    };
    m.onclick = async e => {
      if (e.target.closest('[data-add]')) {
        const nome = $('#nova', m).value.trim();
        if (!nome) return toast('Digite o nome da categoria', true);
        if (await run(db.from('categorias').insert({ nome, slug: slug(nome), ordem: cs.length + 1 }), 'Categoria criada')) draw();
      }
      const del = e.target.closest('[data-del]');
      if (del && confirm('Excluir esta categoria?')) {
        const { error } = await db.from('categorias').delete().eq('id', del.dataset.del);
        if (error) toast('Não foi possível excluir: mova ou remova os produtos desta categoria primeiro.', true); else { toast('Categoria excluída'); draw(); }
      }
    };
    m.onchange = async e => {
      const tr = e.target.closest('tr[data-id]');
      if (!tr) return;
      const patch = { nome: $('[name=nome]', tr).value.trim(), ordem: +$('[name=ordem]', tr).value || 1, ativa: $('[name=ativa]', tr).checked };
      if (await run(db.from('categorias').update(patch).eq('id', tr.dataset.id), 'Categoria atualizada')) draw();
    };
    await draw();
  };

  ADMIN['admin-horarios.html'] = async m => {
    const draw = async () => {
      const [h, c, a] = await Promise.all([db.from('horarios').select('*').order('dia_semana'), db.from('config_loja').select('*').eq('id', 1).single(), db.rpc('loja_aberta')]);
      m.innerHTML = top('Funcionamento da loja', 'Tudo pronto para uma operação bem cuidada.')
        + `<div class="inline-actions mb-7"><span class="store-status ${a.data ? 'is-open' : ''}"><i></i>${a.data ? 'Aberto agora' : 'Fechado agora'}</span><button type="button" class="${OUT}" data-man="true">Fechar loja manualmente</button><button type="button" class="${OUT}" data-man="false">Seguir horários</button></div><p class="mb-5">Horários de Brasília · ${c.data?.fechada_manual ? 'Loja fechada manualmente' : 'Funcionamento automático'}</p>`
        + (h.data || []).map(x => `<div class="settings-row" data-d="${x.dia_semana}"><label><input type="checkbox" name="aberto" ${x.aberto ? 'checked' : ''}>${DIAS[x.dia_semana]}</label><input class="field" type="time" name="abre" value="${x.abre.slice(0, 5)}"><input class="field" type="time" name="fecha" value="${x.fecha.slice(0, 5)}"></div>`).join('')
        + `<label class="block mt-7">Taxa de entrega padrão (R$)<input class="field" id="taxa" type="number" min="0" step="0.01" value="${c.data?.taxa_entrega ?? 6}"></label>`;
    };
    m.onclick = async e => {
      const b = e.target.closest('[data-man]');
      if (b && await run(db.from('config_loja').update({ fechada_manual: b.dataset.man === 'true' }).eq('id', 1), 'Funcionamento atualizado')) draw();
    };
    m.onchange = async e => {
      const row = e.target.closest('.settings-row');
      if (row) {
        const patch = { aberto: $('[name=aberto]', row).checked, abre: $('[name=abre]', row).value, fecha: $('[name=fecha]', row).value };
        if (await run(db.from('horarios').update(patch).eq('dia_semana', row.dataset.d), 'Horário salvo')) draw();
      } else if (e.target.id === 'taxa') {
        await run(db.from('config_loja').update({ taxa_entrega: Math.max(0, +e.target.value || 0) }).eq('id', 1), 'Taxa salva');
      }
    };
    await draw();
  };

  ADMIN['admin-equipe.html'] = async m => {
    let eq = [];
    const draw = async () => {
      eq = (await db.from('perfis').select('*').in('papel', ['admin', 'funcionario']).order('nome')).data || [];
      m.innerHTML = top('Equipe e permissões', 'Tudo pronto para uma operação bem cuidada.', `<button type="button" class="${PRI}" data-new>Adicionar funcionário</button>`)
        + `<div class="table-wrap"><table class="data-table"><thead><tr><th>Funcionário</th><th>Pedidos</th><th>Cardápio</th><th>Caixa</th><th>Ações</th></tr></thead><tbody>${eq.map(u => {
          const adm = u.papel === 'admin';
          const ck = k => `<td><input type="checkbox" data-perm="${k}" data-id="${u.id}" ${adm || u[k] ? 'checked' : ''} ${adm ? 'disabled' : ''}></td>`;
          return `<tr><td><b>${esc(u.nome)}</b>${adm ? ' (admin)' : ''}<p class="mt-1">${esc(u.email)}</p></td>${ck('perm_pedidos')}${ck('perm_cardapio')}${ck('perm_caixa')}<td>${adm ? '' : `<button type="button" class="${OUT}" data-rm="${u.id}">Remover</button>`}</td></tr>`;
        }).join('')}</tbody></table></div>`;
    };
    m.onclick = async e => {
      const rm = e.target.closest('[data-rm]');
      if (rm && confirm('Remover o acesso deste funcionário?')) {
        if (await run(db.from('perfis').update({ papel: 'cliente', perm_pedidos: false, perm_cardapio: false, perm_caixa: false }).eq('id', rm.dataset.rm), 'Acesso removido')) draw();
      }
      if (e.target.closest('[data-new]')) {
        const d = modal(`<h2 class="${H2}">Adicionar funcionário</h2><p>A pessoa precisa ter criado uma conta no site antes.</p><form class="form-stack"><label>E-mail da conta<input class="field" type="email" name="email" required></label><button class="${PRI}">Adicionar</button></form>`);
        $('form', d).onsubmit = async ev => {
          ev.preventDefault();
          const email = new FormData(ev.target).get('email').trim().toLowerCase();
          const r = await run(db.from('perfis').update({ papel: 'funcionario', perm_pedidos: true }).eq('email', email).eq('papel', 'cliente').select());
          if (!r) return;
          if (!r.length) return toast('Nenhuma conta de cliente com esse e-mail.', true);
          toast('Funcionário adicionado'); close(); draw();
        };
      }
    };
    m.onchange = async e => {
      const t = e.target.closest('[data-perm]');
      if (t && await run(db.from('perfis').update({ [t.dataset.perm]: t.checked }).eq('id', t.dataset.id), 'Permissão atualizada')) draw();
    };
    await draw();
  };

  ADMIN['admin-caixa.html'] = async m => {
    let periodo = 'hoje', os = [];
    const draw = async () => {
      let q = db.from('pedidos').select('*').eq('status', 'Entregue').order('criado_em', { ascending: false });
      if (periodo === 'hoje') { const d = new Date(); d.setHours(0, 0, 0, 0); q = q.gte('criado_em', d.toISOString()); }
      os = (await q).data || [];
      const tot = os.reduce((n, o) => n + +o.total, 0);
      m.innerHTML = top('Resumo financeiro', 'Os números que contam a história do seu dia.')
        + `<div class="inline-actions"><select class="field" id="per" aria-label="Período financeiro"><option value="hoje" ${periodo === 'hoje' ? 'selected' : ''}>Hoje</option><option value="todos" ${periodo === 'todos' ? 'selected' : ''}>Todo o período</option></select><button type="button" class="${OUT}" data-exp>Exportar resumo</button></div>`
        + `<div class="metrics-grid"><div class="metric"><span>Faturamento concluído</span><h3>${brl(tot)}</h3></div><div class="metric"><span>Pedidos concluídos</span><h3>${os.length}</h3></div><div class="metric"><span>Ticket médio</span><h3>${brl(os.length ? tot / os.length : 0)}</h3></div></div>`
        + `<h2 class="font-semibold mt-8">Por forma de pagamento</h2><div class="finance-bars">${['Pix', 'Cartão', 'Dinheiro'].map(p => `<div class="finance-row"><span>${p}</span><strong>${brl(os.filter(o => o.pagamento === p).reduce((n, o) => n + +o.total, 0))}</strong></div>`).join('')}</div>`;
    };
    m.onchange = e => { if (e.target.id === 'per') { periodo = e.target.value; draw(); } };
    m.onclick = e => {
      if (!e.target.closest('[data-exp]')) return;
      const csv = ['pedido;data;cliente;pagamento;subtotal;entrega;total', ...os.map(o => [o.id, new Date(o.criado_em).toLocaleString('pt-BR'), `"${o.cliente_nome.replace(/"/g, '""')}"`, o.pagamento, o.subtotal, o.taxa_entrega, o.total].join(';'))].join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `caixa-${periodo}.csv`;
      a.click();
    };
    await draw();
  };

  const adminInit = async () => {
    const need = NEED[file];
    if (!can(need)) { location.replace('equipe.html'); return; }
    const nav = $('.admin-nav');
    $$('a', nav).forEach(a => { const n = NEED[a.getAttribute('href')]; if (n && !can(n)) a.remove(); });
    nav.insertAdjacentHTML('beforeend', `<a href="#" data-sair class="${OUT}">Sair</a>`);
    $('[data-sair]', nav).onclick = async e => { e.preventDefault(); await db.auth.signOut(); location.replace('equipe.html'); };
    await ADMIN[file]($('main.admin-content'));
  };

  const staffGate = async () => {
    const go = () => { const p = Object.keys(NEED).find(k => can(NEED[k])); if (p) location.replace(p); return !!p; };
    if (go()) return;
    const m = $('main');
    m.innerHTML = `<h1 class="display-title">Área da equipe</h1><p>Entre com a conta de funcionário ou administrador.</p><form class="form-stack" style="max-width:380px;margin:24px auto 0;text-align:left"><label>E-mail<input class="field" type="email" name="email" required></label><label>Senha<input class="field" type="password" name="senha" required></label><button class="${PRI}">Entrar</button></form>`;
    $('form', m).onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const { error } = await db.auth.signInWithPassword({ email: f.email, password: f.senha });
      if (error) return toast(error.message, true);
      await refreshAuth();
      if (!go()) { await db.auth.signOut(); toast('Esta conta não tem acesso ao painel.', true); }
    };
  };

  const publicInit = async () => {
    await Promise.all([loadMenu(), refreshStatus()]);
    saveCart();
    $('.cart-button')?.addEventListener('click', e => { e.preventDefault(); openCart(); });
    $('.account-button')?.addEventListener('click', async e => {
      e.preventDefault();
      if (!S.user) return openLogin();
      if (confirm(`Sair da conta de ${S.perfil?.nome || 'cliente'}?`)) { await db.auth.signOut(); location.reload(); }
    });
    document.addEventListener('click', e => {
      const a = e.target.closest('[data-add]');
      if (a) { e.preventDefault(); addToCart(a.dataset.add); }
    });
    $('.search-box input')?.addEventListener('input', renderMenu);
    renderMenu();
    setInterval(refreshStatus, 60000);
    if (file === 'meus-pedidos.html') {
      await renderOrders();
      if (S.user) db.channel('pedidos-cliente').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, renderOrders).subscribe();
    }
    if (file === 'carrinho.html') openCart();
    if (file === 'entrar.html') S.user ? toast('Você já está conectado(a).') : openLogin();
    if (file === 'finalizar.html') S.user ? openCheckout() : openLogin(true);
  };

  (async () => {
    await refreshAuth();
    if (file in NEED) return adminInit();
    if (file === 'equipe.html') return staffGate();
    publicInit();
  })();
})();
