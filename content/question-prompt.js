/**
 * Diálogo interativo para perguntas adicionais não respondidas
 *
 * Quando o bot encontra campos SELECT sem resposta configurada,
 * exibe este diálogo pausando a automação até o usuário:
 *  - Responder todas as perguntas e clicar "Continuar"
 *  - Ou clicar "Cancelar esta vaga" para pular
 */

const QuestionPrompt = {

  /**
   * Exibe o diálogo de perguntas e aguarda a resposta do usuário
   *
   * @param {Array<{element: HTMLSelectElement, label: string, options: Array<{value,text}>}>} questions
   * @param {string} jobTitle - Título da vaga para exibir no cabeçalho
   * @returns {Promise<{
   *   cancelled: boolean,
   *   answers: Map<HTMLSelectElement, {value: string, text: string}>,
   *   shouldSave: boolean
   * }>}
   */
  askQuestions(questions, jobTitle) {
    // Remove diálogo anterior (segurança)
    document.getElementById('lbot-question-overlay')?.remove();

    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.id = 'lbot-question-overlay';
      overlay.innerHTML = QuestionPrompt._buildHTML(questions, jobTitle);
      document.body.appendChild(overlay);

      // Animação de entrada
      requestAnimationFrame(() => overlay.classList.add('lbot-qo-visible'));

      const errorMsg = overlay.querySelector('.lbot-qd-global-error');

      // ── Confirmar ────────────────────────────────────────────────
      overlay.querySelector('#lbot-confirm-btn').addEventListener('click', () => {
        const answers = new Map();
        let allAnswered = true;

        questions.forEach((q, i) => {
          const item = overlay.querySelector(`#lbot-q-item-${i}`);
          let value, text;

          if (q.fieldType === 'select') {
            const sel = overlay.querySelector(`#lbot-q-select-${i}`);
            if (sel?.value) {
              value = sel.value;
              text  = sel.options[sel.selectedIndex]?.text ?? sel.value;
            }
          } else {
            const inp = overlay.querySelector(`#lbot-q-input-${i}`);
            if (inp?.value?.trim()) {
              value = inp.value.trim();
              text  = value;
            }
          }

          if (value !== undefined && value !== '') {
            answers.set(q.element, { value, text });
            item?.classList.remove('lbot-q-item--error');
          } else {
            allAnswered = false;
            item?.classList.add('lbot-q-item--error');
          }
        });

        if (!allAnswered) {
          if (errorMsg) {
            errorMsg.style.display = 'flex';
            setTimeout(() => { if (errorMsg) errorMsg.style.display = 'none'; }, 3000);
          }
          return;
        }

        const shouldSave = overlay.querySelector('#lbot-save-answers')?.checked ?? true;
        overlay.classList.remove('lbot-qo-visible');
        setTimeout(() => overlay.remove(), 250);
        resolve({ cancelled: false, answers, shouldSave });
      });

      // ── Cancelar vaga ────────────────────────────────────────────
      overlay.querySelector('#lbot-cancel-btn').addEventListener('click', () => {
        overlay.classList.remove('lbot-qo-visible');
        setTimeout(() => overlay.remove(), 250);
        resolve({ cancelled: true, answers: new Map(), shouldSave: false });
      });
    });
  },

  // ─────────────────────────────────────────────────────────────────
  // Internos
  // ─────────────────────────────────────────────────────────────────

  _buildHTML(questions, jobTitle) {
    const safeTitle = (jobTitle || 'Vaga sem título')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const questionsHTML = questions.map((q, i) => {
      const safeLabel = (q.label || `Pergunta ${i + 1}`)
        .replace(/</g, '&lt;').replace(/>/g, '&gt;')
        // Remove o asterisco já que vamos adicionar nosso próprio indicador
        .replace(/\*\s*$/, '').trim();

      // Gera o controle de entrada adequado para cada tipo de campo
      let inputHTML = '';
      let errorMsg  = '';
      const inputId = `lbot-q-input-${i}`;

      if (q.fieldType === 'select') {
        const optionsHTML = q.options
          .map(o => `<option value="${o.value.replace(/"/g, '&quot;')}">${o.text.replace(/</g, '&lt;')}</option>`)
          .join('');
        inputHTML = `
          <select class="lbot-q-select" id="lbot-q-select-${i}">
            <option value="">Selecione uma opção...</option>
            ${optionsHTML}
          </select>`;
        errorMsg = '⚠ Selecione uma opção';

      } else if (q.fieldType === 'number') {
        inputHTML = `
          <input type="number" class="lbot-q-input" id="${inputId}"
                 min="0" step="0.1" placeholder="Ex: 5" />`;
        errorMsg = '⚠ Insira um número válido';

      } else if (q.fieldType === 'textarea') {
        inputHTML = `
          <textarea class="lbot-q-input lbot-q-textarea" id="${inputId}"
                    rows="3" placeholder="Digite sua resposta..."></textarea>`;
        errorMsg = '⚠ Preencha este campo';

      } else { // text, email, tel, etc.
        inputHTML = `
          <input type="text" class="lbot-q-input" id="${inputId}"
                 placeholder="Digite sua resposta..." />`;
        errorMsg = '⚠ Preencha este campo';
      }

      return `
        <div class="lbot-q-item" id="lbot-q-item-${i}">
          <label class="lbot-q-label" for="${q.fieldType === 'select' ? `lbot-q-select-${i}` : inputId}">
            ${safeLabel} <span class="lbot-q-required">*</span>
          </label>
          ${inputHTML}
          <span class="lbot-q-item-error">${errorMsg}</span>
        </div>
      `;
    }).join('');

    return `
      <div id="lbot-question-dialog" role="dialog" aria-modal="true"
           aria-label="Perguntas adicionais da vaga">

        <!-- Cabeçalho -->
        <div class="lbot-qd-header">
          <span class="lbot-qd-icon" aria-hidden="true">❓</span>
          <div class="lbot-qd-header-text">
            <div class="lbot-qd-title">Perguntas adicionais</div>
            <div class="lbot-qd-subtitle" title="${safeTitle}">${safeTitle}</div>
          </div>
        </div>

        <!-- Corpo -->
        <div class="lbot-qd-body">
          <p class="lbot-qd-desc">
            Esta vaga tem <strong>${questions.length}</strong>
            ${questions.length === 1 ? 'pergunta' : 'perguntas'}
            sem resposta configurada. Responda abaixo ou cancele esta candidatura.
          </p>

          <div class="lbot-questions-list">
            ${questionsHTML}
          </div>

          <!-- Erro global -->
          <div class="lbot-qd-global-error" style="display:none" role="alert">
            ⚠ Responda todas as perguntas antes de continuar.
          </div>

          <!-- Opção de salvar -->
          <label class="lbot-save-row">
            <input type="checkbox" id="lbot-save-answers" checked />
            <span>Salvar respostas para futuras vagas com as mesmas perguntas</span>
          </label>
        </div>

        <!-- Rodapé -->
        <div class="lbot-qd-footer">
          <button id="lbot-cancel-btn" class="lbot-qd-btn lbot-qd-btn-cancel">
            ❌ Cancelar esta vaga
          </button>
          <button id="lbot-confirm-btn" class="lbot-qd-btn lbot-qd-btn-confirm">
            ✅ Responder e continuar
          </button>
        </div>

      </div>
    `;
  },
};

window.LinkedInBotQuestionPrompt = QuestionPrompt;
