# PizzaOli 

Site de pedidos online de uma pizzaria artesanal, feito com **HTML, CSS e JavaScript **, usando o **Supabase** (PostgreSQL + Login + Tempo real) como banco de dados.

O cliente escolhe as pizzas, monta o carrinho, faz login e finaliza o pedido. A equipe acompanha e atualiza os pedidos em um painel administrativo.

## Como rodar

1. Crie um projeto grátis em [supabase.com](https://supabase.com).
2. No projeto, abra **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. Isso cria as tabelas, as regras de segurança e os dados iniciais (categorias, 6 pizzas, horários e taxa de entrega).
3. Vá em **Project Settings → API** e copie a **Project URL** e a chave **anon public**.
4. Cole os dois valores em `js/config.js`.
5. Em **Authentication → Providers → Email**, desligue **Confirm email** (assim o cadastro funciona na hora durante os testes).
6. Abra `index.html` no navegador (dê dois cliques ou use o Live Server do VS Code). É preciso ter internet, pois a biblioteca do Supabase é carregada por CDN.

### Criando o primeiro administrador

1. No site, clique em **Entrar → Cadastrar** e crie sua conta.
2. No SQL Editor do Supabase, rode (trocando pelo seu e-mail):

```sql
update perfis set papel = 'admin' where email = 'seu@email.com';
```

3. Acesse `equipe.html` (link **Área da equipe** no rodapé) e entre com essa conta.

Para criar funcionários: cada pessoa se cadastra no site normalmente; depois o admin vai em **Equipe → Adicionar funcionário**, informa o e-mail e marca as permissões.

## Funcionalidades

**Cliente**
- Cardápio vindo do banco, com abas de categoria e busca por sabor ou ingrediente.
- Carrinho com quantidades, observação por item e totais (o carrinho fica salvo no navegador).
- Cadastro e login.
- Finalização com endereço e forma de pagamento (Pix, Cartão ou Dinheiro).
- **Meus pedidos**, com linha do tempo do status atualizando em tempo real.
- Indicador "Aberto agora / Fechado agora" calculado pelo banco (horário de Brasília). Com a loja fechada, o pedido é recusado.

**Painel da equipe**
- **Pedidos** (`admin.html`): quadro Pendente → Em Preparo → Saiu para Entrega → Entregue, histórico, detalhes, cancelamento e aviso sonoro de novo pedido.
- **Produtos**: criar, editar, excluir e ativar/desativar disponibilidade.
- **Categorias**: criar, renomear, reordenar, ativar e excluir.
- **Funcionamento**: horário de cada dia, fechar a loja manualmente e taxa de entrega.
- **Equipe**: permissões por funcionário (Pedidos, Cardápio, Caixa).
- **Caixa**: faturamento, ticket médio, total por forma de pagamento e exportação em CSV.

## Banco de dados

| Tabela | Conteúdo |
|---|---|
| `categorias` | Nome, slug, ordem e se está ativa |
| `produtos` | Categoria, nome, descrição, preço, imagem, selo e disponibilidade |
| `config_loja` | Loja fechada manualmente e taxa de entrega |
| `horarios` | Abertura e fechamento de cada dia da semana |
| `perfis` | Um por usuário: nome, e-mail, papel (`cliente`, `funcionario`, `admin`) e permissões |
| `pedidos` | Cliente, status, pagamento, endereço e totais |
| `itens_pedido` | Itens de cada pedido, com nome e preço guardados no momento da compra |

Funções no banco: `criar_pedido`, `atualizar_status_pedido` e `loja_aberta`.

## Segurança

- **RLS ativado em todas as tabelas.** Visitantes só leem cardápio, horários e taxa. Cada cliente vê apenas os próprios pedidos.
- O pedido é criado pela função `criar_pedido`, que **recalcula preços e total no servidor**. Mexer no JavaScript do navegador não altera valores.
- Ninguém consegue se promover a admin pelo site: só o admin altera `perfis`.
- A chave `anon` pode ficar no código do site, pois quem protege os dados são as regras RLS. **Nunca coloque a chave `service_role` no site.**

## Estrutura

```
index.html, cardapio.html, ...   páginas do site (cliente e painel)
estilos.css                      visual
js/config.js                     URL e chave do Supabase
js/app.js                        toda a lógica do site
supabase/schema.sql              banco de dados completo
assets/img/                      fotos das pizzas
```

## Limitações

- As imagens dos produtos são informadas por caminho ou URL (não há upload de arquivo).
- Não há pagamento online: Pix, Cartão e Dinheiro são apenas registrados no pedido.
- Para recuperação de senha e e-mails de confirmação em produção, configure o envio de e-mail no Supabase.
