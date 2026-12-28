# RXCONCURSO — Raio-X de Questões (PWA)

Aplicativo **PWA 100% offline-first** para monitorar sua progressão em questões de concursos públicos por **matéria** e por **tópico do edital**, pronto para publicação gratuita no **GitHub Pages** e instalação na tela inicial do **iPhone (Safari)**, **Android (Chrome)** e computador.

## Funcionalidades

- **Painel Geral (Raio-X):**
  - Total global de questões resolvidas, taxa geral de acertos e erros (somando todas as matérias) e cobertura do edital.
  - **Gráfico de Rosca Global** + distribuição de tópicos por faixa (*Crítico*, *Atenção*, *Forte* e *Pendente*).
  - **Gráfico de Evolução Diária** acompanhando sua taxa de acerto ao longo dos dias.
  - **Gráfico Interativo de Acertos × Erros** (barras empilhadas) alternável **Por Matéria** ou **Por Tópico**, com filtro por disciplina e ordenação.
- **Ranking & Diagnóstico:**
  - Lista de **Disciplinas** e lista de **Tópicos** mostrando os pontos mais fracos (*Foco de Revisão*) e os melhores (*Pontos Fortes*), com busca, filtro por matéria e faixa de desempenho.
- **Lançamento Rápido de Questões:**
  - Preencha por **Total + Acertos** ou **Acertos + Erros**, com pré-visualização instantânea da porcentagem, data e observação/banca opcional.
  - Histórico completo com edição e exclusão de registros.
- **Cadastro Prático do Edital:**
  - Cadastro manual de matérias (com cor identificadora) e tópicos.
  - **Colar Lista de Tópicos** (um por linha) dentro de cada matéria.
  - **Importar Edital Completo** em texto (`# Nome da Matéria` seguido pelos tópicos).
- **100% Offline + Backup Seguro:**
  - Salvamento automático local (`IndexedDB` + fallback em `localStorage`).
  - **Exportar Backup (.json)**, **Restaurar Backup (.json)** (substituindo ou mesclando dados) e **Gerar Relatório Raio-X (PDF)** em 3 páginas A4 (visão geral e constância no calendário, acertos por disciplina e tópicos prioritários, e cobertura do edital).
  - Tema **Escuro e Claro** alternável e metas de desempenho personalizáveis.

---

## Como Publicar Gratuitamente no GitHub Pages

1. Crie um repositório no GitHub (por exemplo, `rxconcurso`).
2. Envie **todos os arquivos desta pasta** para a branch `main` (via `git push` ou clicando em **Add file → Upload files** no site do GitHub):
   ```bash
   cd rxconcurso
   git init
   git add .
   git commit -m "Publicar RXCONCURSO PWA"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/rxconcurso.git
   git push -u origin main
   ```
3. No GitHub, abra **Settings → Pages**:
   - Em **Source**, selecione **Deploy from a branch**.
   - Em **Branch**, selecione `main` e pasta `/ (root)` e clique em **Save**.
4. Em cerca de 1 minuto o aplicativo estará disponível em:
   `https://SEU_USUARIO.github.io/rxconcurso/`

---

## Como Fixar na Tela Inicial do Celular

### No iPhone (iOS)
1. Abra o link do GitHub Pages no **Safari**.
2. Toque no botão **Compartilhar** (quadrado com seta para cima).
3. Toque em **Adicionar à Tela de Início** → **Adicionar**.

### No Android
1. Abra o link no **Google Chrome**.
2. Toque no ícone de instalar no topo do app ou no menu **`⋮` → Instalar aplicativo** (ou **Adicionar à tela inicial**).

> **Dica:** periodicamente clique em **Edital & Dados → Exportar Backup (.json)** e salve o arquivo no Google Drive ou iCloud para proteger seu histórico ou transferir para outro aparelho.
