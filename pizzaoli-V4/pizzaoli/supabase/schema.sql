create table if not exists categorias (
  id bigint generated always as identity primary key,
  nome text not null,
  slug text not null unique,
  ordem int not null default 1,
  ativa boolean not null default true
);

create table if not exists produtos (
  id bigint generated always as identity primary key,
  categoria_id bigint not null references categorias(id) on delete restrict,
  nome text not null,
  descricao text not null default '',
  preco numeric(10,2) not null check (preco >= 0),
  imagem_url text,
  selo text,
  disponivel boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists config_loja (
  id int primary key default 1 check (id = 1),
  fechada_manual boolean not null default false,
  taxa_entrega numeric(10,2) not null default 6 check (taxa_entrega >= 0)
);

create table if not exists horarios (
  dia_semana int primary key check (dia_semana between 0 and 6),
  aberto boolean not null default true,
  abre time not null default '00:00',
  fecha time not null default '23:59'
);

create table if not exists perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default 'Cliente',
  email text,
  papel text not null default 'cliente' check (papel in ('cliente', 'funcionario', 'admin')),
  perm_pedidos boolean not null default false,
  perm_cardapio boolean not null default false,
  perm_caixa boolean not null default false
);

create table if not exists pedidos (
  id bigint generated always as identity (start with 1001) primary key,
  cliente_id uuid references auth.users(id) on delete set null,
  cliente_nome text not null,
  status text not null default 'Pendente' check (status in ('Pendente', 'Em Preparo', 'Saiu para Entrega', 'Entregue', 'Cancelado')),
  pagamento text not null check (pagamento in ('Pix', 'Cartão', 'Dinheiro')),
  rua text not null,
  numero text not null,
  bairro text not null,
  complemento text,
  referencia text,
  observacoes text,
  subtotal numeric(10,2) not null default 0,
  taxa_entrega numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  criado_em timestamptz not null default now()
);

create table if not exists itens_pedido (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references pedidos(id) on delete cascade,
  produto_id bigint references produtos(id) on delete set null,
  nome text not null,
  preco_unit numeric(10,2) not null,
  quantidade int not null check (quantidade between 1 and 50),
  observacao text
);

create index if not exists idx_produtos_categoria on produtos(categoria_id);
create index if not exists idx_pedidos_cliente on pedidos(cliente_id, criado_em desc);
create index if not exists idx_pedidos_status on pedidos(status);
create index if not exists idx_itens_pedido on itens_pedido(pedido_id);

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' from perfis where id = auth.uid()), false)
$$;

create or replace function public.tem_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select papel = 'admin' or (papel = 'funcionario' and case p
      when 'pedidos' then perm_pedidos
      when 'cardapio' then perm_cardapio
      when 'caixa' then perm_caixa
      else false end)
    from perfis where id = auth.uid()
  ), false)
$$;

create or replace function public.loja_aberta() returns boolean
language sql stable security definer set search_path = public as $$
  select not c.fechada_manual
    and coalesce(h.aberto and (now() at time zone 'America/Sao_Paulo')::time between h.abre and h.fecha + interval '59 seconds', false)
  from config_loja c
  left join horarios h on h.dia_semana = extract(dow from now() at time zone 'America/Sao_Paulo')::int
  where c.id = 1
$$;

create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis (id, nome, email)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), split_part(new.email, '@', 1)), new.email)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

create or replace function public.criar_pedido(p_itens jsonb, p_endereco jsonb, p_pagamento text, p_observacoes text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id bigint;
  v_sub numeric(10,2) := 0;
  v_taxa numeric(10,2);
  v_nome text;
  r record;
  pr produtos%rowtype;
begin
  if v_uid is null then raise exception 'Entre na sua conta para fazer o pedido'; end if;
  if not loja_aberta() then raise exception 'A loja está fechada no momento'; end if;
  if p_pagamento not in ('Pix', 'Cartão', 'Dinheiro') then raise exception 'Forma de pagamento inválida'; end if;
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then raise exception 'O carrinho está vazio'; end if;
  if coalesce(trim(p_endereco->>'rua'), '') = '' or coalesce(trim(p_endereco->>'numero'), '') = ''
     or coalesce(trim(p_endereco->>'bairro'), '') = '' then
    raise exception 'Preencha rua, número e bairro';
  end if;

  select taxa_entrega into v_taxa from config_loja where id = 1;
  select nome into v_nome from perfis where id = v_uid;

  insert into pedidos (cliente_id, cliente_nome, pagamento, rua, numero, bairro, complemento, referencia, observacoes, taxa_entrega)
  values (v_uid, coalesce(v_nome, 'Cliente'), p_pagamento, trim(p_endereco->>'rua'), trim(p_endereco->>'numero'),
          trim(p_endereco->>'bairro'), nullif(trim(p_endereco->>'complemento'), ''), nullif(trim(p_endereco->>'referencia'), ''),
          nullif(trim(p_observacoes), ''), v_taxa)
  returning id into v_id;

  for r in select * from jsonb_to_recordset(p_itens) as x(produto_id bigint, quantidade int, observacao text) loop
    if r.quantidade is null or r.quantidade not between 1 and 50 then raise exception 'Quantidade inválida'; end if;
    select * into pr from produtos where id = r.produto_id and disponivel;
    if not found then raise exception 'Um dos produtos não está mais disponível'; end if;
    insert into itens_pedido (pedido_id, produto_id, nome, preco_unit, quantidade, observacao)
    values (v_id, pr.id, pr.nome, pr.preco, r.quantidade, nullif(trim(r.observacao), ''));
    v_sub := v_sub + pr.preco * r.quantidade;
  end loop;

  update pedidos set subtotal = v_sub, total = v_sub + v_taxa where id = v_id;
  return v_id;
end $$;

create or replace function public.atualizar_status_pedido(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not tem_perm('pedidos') then raise exception 'Sem permissão para alterar pedidos'; end if;
  if p_status not in ('Pendente', 'Em Preparo', 'Saiu para Entrega', 'Entregue', 'Cancelado') then
    raise exception 'Status inválido';
  end if;
  update pedidos set status = p_status where id = p_id;
end $$;

revoke all on function public.criar_pedido(jsonb, jsonb, text, text) from public, anon;
revoke all on function public.atualizar_status_pedido(bigint, text) from public, anon;
grant execute on function public.criar_pedido(jsonb, jsonb, text, text) to authenticated;
grant execute on function public.atualizar_status_pedido(bigint, text) to authenticated;

alter table categorias enable row level security;
alter table produtos enable row level security;
alter table config_loja enable row level security;
alter table horarios enable row level security;
alter table perfis enable row level security;
alter table pedidos enable row level security;
alter table itens_pedido enable row level security;

drop policy if exists categorias_ler on categorias;
drop policy if exists categorias_gerir on categorias;
create policy categorias_ler on categorias for select using (ativa or tem_perm('cardapio'));
create policy categorias_gerir on categorias for all using (tem_perm('cardapio')) with check (tem_perm('cardapio'));

drop policy if exists produtos_ler on produtos;
drop policy if exists produtos_gerir on produtos;
create policy produtos_ler on produtos for select using (disponivel or tem_perm('cardapio'));
create policy produtos_gerir on produtos for all using (tem_perm('cardapio')) with check (tem_perm('cardapio'));

drop policy if exists config_ler on config_loja;
drop policy if exists config_editar on config_loja;
create policy config_ler on config_loja for select using (true);
create policy config_editar on config_loja for update using (eh_admin()) with check (eh_admin());

drop policy if exists horarios_ler on horarios;
drop policy if exists horarios_editar on horarios;
create policy horarios_ler on horarios for select using (true);
create policy horarios_editar on horarios for update using (eh_admin()) with check (eh_admin());

drop policy if exists perfis_ler on perfis;
drop policy if exists perfis_editar on perfis;
create policy perfis_ler on perfis for select using (id = auth.uid() or eh_admin());
create policy perfis_editar on perfis for update using (eh_admin()) with check (eh_admin());

drop policy if exists pedidos_ler on pedidos;
create policy pedidos_ler on pedidos for select
  using (cliente_id = auth.uid() or tem_perm('pedidos') or tem_perm('caixa'));

drop policy if exists itens_ler on itens_pedido;
create policy itens_ler on itens_pedido for select
  using (exists (select 1 from pedidos p where p.id = pedido_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pedidos') then
    alter publication supabase_realtime add table pedidos;
  end if;
end $$;

insert into config_loja (id, fechada_manual, taxa_entrega) values (1, false, 6.00) on conflict (id) do nothing;

insert into horarios (dia_semana, aberto, abre, fecha)
select d, true, '00:00', '23:59' from generate_series(0, 6) d on conflict (dia_semana) do nothing;

insert into categorias (nome, slug, ordem) values
  ('Pizzas tradicionais', 'tradicionais', 1),
  ('Pizzas especiais', 'especiais', 2),
  ('Bebidas', 'bebidas', 3),
  ('Sobremesas', 'sobremesas', 4)
on conflict (slug) do nothing;

insert into produtos (categoria_id, nome, descricao, preco, imagem_url, selo)
select c.id, v.nome, v.descricao, v.preco, v.imagem_url, v.selo
from (values
  (1, 'tradicionais', 'Margherita da casa', 'Molho de tomate artesanal, mozzarella fresca, manjericão e azeite extravirgem.', 49.90, 'assets/img/a0f58edec2.jpg', 'Mais pedida'),
  (2, 'tradicionais', 'Pepperoni', 'Mozzarella derretida, pepperoni levemente picante e nosso molho especial.', 59.90, 'assets/img/9d114525e7.jpg', null),
  (3, 'tradicionais', 'Quatro queijos', 'Mozzarella, gorgonzola, parmesão e catupiry. Uma combinação irresistível.', 62.90, 'assets/img/37dfa68501.jpg', 'Favorita da casa'),
  (4, 'especiais', 'Burrata & rúcula', 'Burrata cremosa, tomates cereja, rúcula fresca e um toque de pesto.', 74.90, 'assets/img/737a713c37.jpg', 'Especial'),
  (5, 'especiais', 'Margherita especial', 'Mozzarella de búfala, tomates frescos e manjericão selecionado.', 64.90, 'assets/img/a0f58edec2.jpg', null),
  (6, 'especiais', 'Pepperoni picante', 'Pepperoni, mozzarella e uma finalização de azeite com pimenta.', 66.90, 'assets/img/9d114525e7.jpg', null)
) as v(ord, slug, nome, descricao, preco, imagem_url, selo)
join categorias c on c.slug = v.slug
where not exists (select 1 from produtos p where p.nome = v.nome)
order by v.ord;

