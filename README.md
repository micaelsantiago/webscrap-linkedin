# 🤖 LinkedIn Easy Apply Bot

Extensão Chrome que automatiza candidaturas **Easy Apply** no LinkedIn.

## ✨ Funcionalidades

- **Candidatura automática** em vagas com botão "Candidatura simplificada"
- **Preenchimento inteligente** de formulários usando dados do seu perfil
- **Filtro por palavras-chave** no título da vaga
- **Overlay de progresso** flutuante na página do LinkedIn
- **Configurações de delay** para evitar detecção
- **Navegação automática** para próxima página de resultados

---

## 📦 Instalação

### Modo Desenvolvedor (sem publicar na Chrome Store)

1. Abra o Chrome e acesse `chrome://extensions/`
2. Ative **"Modo do desenvolvedor"** (canto superior direito)
3. Clique em **"Carregar sem compactação"**
4. Selecione a pasta `webscrap-linkedin/`
5. A extensão aparecerá na barra de ferramentas

---

## ⚙️ Configuração Inicial

1. Clique no ícone da extensão → ícone **⚙️** (configurações)
2. Preencha seu **perfil**: telefone, cidade, pretensão salarial, etc.
3. Adicione **respostas customizadas** para perguntas específicas:
   - Exemplo: `trabalho remoto` → `Sim`
   - Exemplo: `possui veículo` → `Não`
4. Clique em **Salvar Configurações**

---

## 🚀 Como Usar

1. Acesse [linkedin.com/jobs](https://www.linkedin.com/jobs/)
2. Pesquise as vagas desejadas (use filtros do LinkedIn para refinar)
3. Clique no ícone da extensão
4. (Opcional) adicione filtro por cargo no campo "Filtrar por cargo"
5. Ajuste o delay entre candidaturas (padrão: 3s)
6. Clique em **▶ Iniciar Bot**

O bot irá:
- Percorrer cada vaga da lista
- Verificar se tem botão Easy Apply
- Preencher o formulário automaticamente
- Enviar a candidatura
- Avançar para a próxima vaga

---

## 📁 Estrutura do Projeto

```
webscrap-linkedin/
├── manifest.json              # Configuração da extensão (MV3)
├── icons/                     # Ícones da extensão
├── popup/
│   ├── popup.html             # Interface do popup
│   ├── popup.css              # Estilos do popup
│   └── popup.js               # Lógica do popup
├── content/
│   ├── utils.js               # Utilitários (delays, DOM helpers)
│   ├── form-handler.js        # Preenchimento de formulários
│   ├── apply-handler.js       # Fluxo de candidatura
│   ├── content.js             # Script principal (orquestrador)
│   └── overlay.css            # Estilos do overlay flutuante
├── background/
│   └── service-worker.js      # Service worker (badge, mensagens)
└── options/
    ├── options.html           # Página de configurações
    ├── options.css            # Estilos das configurações
    └── options.js             # Lógica das configurações
```

---

## ⚠️ Limitações Conhecidas

- **Só funciona com Easy Apply** — vagas que redirecionam para outros sites não são suportadas
- **Formulários muito complexos** com uploads ou captchas podem falhar
- O LinkedIn pode atualizar seus seletores CSS — se parar de funcionar, os seletores em `apply-handler.js` precisam ser atualizados
- Use com moderação para não arriscar restrições na conta

---

## 🛠️ Manutenção

Se o bot parar de funcionar após uma atualização do LinkedIn:

1. Inspecione o elemento do botão Easy Apply e do modal
2. Atualize os seletores em `content/apply-handler.js` → objeto `SELECTORS`

---

## 📄 Licença

MIT — Use por sua conta e risco.
