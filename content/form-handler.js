/**
 * Responsável por detectar e preencher os campos do formulário Easy Apply
 *
 * Feature 2: handleFileInputs() injeta o currículo selecionado via DataTransfer API
 */

const FormHandler = {

  /**
   * Preenche todos os campos do modal/step atual
   * @param {HTMLElement} modal - O elemento do modal
   * @param {Object} config - Configurações do usuário
   * @returns {boolean} - true se preencheu com sucesso
   */
  async fillCurrentStep(modal, config) {
    const U = window.LinkedInBotUtils;
    U.log('Preenchendo etapa do formulário...');

    // Feature 2: injeta currículo em campos de upload ANTES dos campos de texto
    await FormHandler.handleFileInputs(modal, config);

    const fields = modal.querySelectorAll(
      'input[type="text"], input[type="number"], input[type="email"], input[type="tel"], textarea, select'
    );

    for (const field of fields) {
      await FormHandler.fillField(field, config);
    }

    // Preenche radio buttons e checkboxes
    await FormHandler.handleChoiceFields(modal, config);

    return true;
  },

  // ─── Feature 2: Upload de Currículo ──────────────────────────────

  /**
   * Detecta campos de upload (input[type="file"]) no modal e injeta o currículo
   * mais adequado para a vaga atual, usando a DataTransfer API do Chrome.
   *
   * @param {HTMLElement} modal
   * @param {Object} config - deve conter config.resumes[] e config.currentJobTitle
   */
  async handleFileInputs(modal, config) {
    const U = window.LinkedInBotUtils;
    const fileInputs = modal.querySelectorAll('input[type="file"]');
    if (fileInputs.length === 0) return;

    const resumes = config.resumes || [];
    if (resumes.length === 0) {
      U.log('Campo de upload detectado, mas nenhum currículo configurado — pulando', 'warn');
      return;
    }

    const jobTitle = config.currentJobTitle || '';
    const resume = U.selectResumeForJob(jobTitle, resumes);
    if (!resume || !resume.fileData) {
      U.log('Nenhum currículo válido encontrado para upload', 'warn');
      return;
    }

    U.log(`Currículo selecionado: "${resume.name}" para vaga "${jobTitle}"`, 'info');

    for (const input of fileInputs) {
      try {
        // Converte base64 → Uint8Array → File
        const binaryStr = atob(resume.fileData);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        const file = new File([bytes], resume.fileName, { type: resume.fileType || 'application/pdf' });

        // Injeta via DataTransfer (funciona em Chrome MV3 content scripts)
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;

        // Dispara eventos para compatibilidade com React/Vue
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('input', { bubbles: true }));

        U.log(`✅ Arquivo "${resume.fileName}" injetado no campo de upload`, 'success');
      } catch (err) {
        U.log(`Erro ao injetar currículo: ${err.message}`, 'error');
      }
    }
  },

  // ─── Preenchimento de Campos ──────────────────────────────────────

  /**
   * Preenche um campo individual baseado no label e tipo
   */
  async fillField(field, config) {
    const U = window.LinkedInBotUtils;
    if (field.disabled || field.readOnly) return;

    // Pula campos já preenchidos com valor não-padrão
    if (field.value && field.value.trim() !== '' && field.tagName !== 'SELECT') {
      const currentVal = field.value.trim();
      // Mantém valores já preenchidos pelo LinkedIn (dados do perfil)
      if (currentVal.length > 1) {
        U.log(`Campo já preenchido: "${currentVal.substring(0, 30)}"`, 'info');
        return;
      }
    }

    const label = FormHandler.getFieldLabel(field);
    const normalLabel = U.normalizeText(label);

    U.log(`Processando campo: "${label}" (${field.type || field.tagName})`);

    // SELECT - lista suspensa
    if (field.tagName === 'SELECT') {
      await FormHandler.handleSelect(field, normalLabel, config);
      return;
    }

    // Detecta tipo de campo pelo label
    const value = FormHandler.getValueForLabel(normalLabel, config);

    if (value !== null) {
      await U.humanType(field, value);
      U.log(`Preenchido "${label}" com "${value}"`, 'success');
    }
  },

  /**
   * Detecta o valor adequado para um campo baseado no seu label
   */
  getValueForLabel(normalLabel, config) {
    const U = window.LinkedInBotUtils;  // Bug fix: U estava faltando neste método
    const answers = config.customAnswers || {};

    // Verifica respostas customizadas primeiro
    for (const [key, val] of Object.entries(answers)) {
      if (normalLabel.includes(U.normalizeText(key))) {
        return val;
      }
    }

    // Mapeamentos automáticos por palavras-chave
    const mappings = [
      {
        keywords: ['salario', 'salário', 'salary', 'pretensao', 'pretensão', 'remuneracao', 'remuneração'],
        value: config.expectedSalary || ''
      },
      {
        keywords: ['anos de experiencia', 'anos experiencia', 'years of experience', 'experience'],
        value: config.yearsExperience || ''
      },
      {
        keywords: ['telefone', 'celular', 'phone', 'mobile'],
        value: config.phone || ''
      },
      {
        keywords: ['cidade', 'city', 'location', 'localizacao'],
        value: config.city || ''
      },
      {
        keywords: ['linkedin', 'perfil'],
        value: config.linkedinUrl || ''
      },
      {
        keywords: ['github', 'portfólio', 'portfolio', 'website', 'site'],
        value: config.portfolio || ''
      },
      {
        keywords: ['disponibilidade', 'availability', 'inicio', 'início', 'start date'],
        value: config.availability || 'Imediata'
      },
      {
        keywords: ['cnpj', 'cpf', 'pj', 'pessoa juridica'],
        value: config.cpfCnpj || ''
      }
    ];

    for (const mapping of mappings) {
      if (mapping.keywords.some(kw => normalLabel.includes(kw))) {
        return mapping.value || null;
      }
    }

    return null;
  },

  /**
   * Lida com campos SELECT (lista suspensa)
   */
  async handleSelect(select, normalLabel, config) {
    const U = window.LinkedInBotUtils;
    const options = Array.from(select.options);

    // Tenta encontrar opção de "Sim" ou afirmativa para perguntas genéricas
    const positiveOptions = ['sim', 'yes', 'concordo', 'agree', 'posso', 'can'];
    const nativeSetterDesc = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value');

    // Verifica se tem resposta customizada
    const answers = config.customAnswers || {};
    for (const [key, val] of Object.entries(answers)) {
      if (normalLabel.includes(U.normalizeText(key))) {
        const option = options.find(o => U.normalizeText(o.text).includes(U.normalizeText(val)));
        if (option) {
          if (nativeSetterDesc?.set) {
            nativeSetterDesc.set.call(select, option.value);
          } else {
            select.value = option.value;
          }
          select.dispatchEvent(new Event('change', { bubbles: true }));
          U.log(`Select "${normalLabel}" → "${option.text}"`, 'success');
          return;
        }
      }
    }

    // Para campos de "anos de experiência" tenta selecionar valor configurado
    if (normalLabel.includes('anos') || normalLabel.includes('experience')) {
      const yearsStr = String(config.yearsExperience || '');
      const option = options.find(o => o.value === yearsStr || o.text.includes(yearsStr));
      if (option && option.value !== '') {
        if (nativeSetterDesc?.set) {
          nativeSetterDesc.set.call(select, option.value);
        } else {
          select.value = option.value;
        }
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
    }

    // Pula campos já selecionados
    if (select.value && select.value !== '' && select.selectedIndex > 0) return;

    // Seleciona opção positiva se não há resposta específica
    const posOption = options.find(o => {
      const norm = U.normalizeText(o.text);
      return positiveOptions.some(p => norm.startsWith(p));
    });

    if (posOption && posOption.value !== '') {
      if (nativeSetterDesc?.set) {
        nativeSetterDesc.set.call(select, posOption.value);
      } else {
        select.value = posOption.value;
      }
      select.dispatchEvent(new Event('change', { bubbles: true }));
      U.log(`Select "${normalLabel}" → "${posOption.text}" (padrão positivo)`, 'info');
    }
  },

  /**
   * Lida com radio buttons e checkboxes
   */
  async handleChoiceFields(modal, config) {
    const U = window.LinkedInBotUtils;
    const fieldsets = modal.querySelectorAll('fieldset');

    for (const fieldset of fieldsets) {
      const legend = fieldset.querySelector('legend, .fb-dash-form-element__label');
      const legendText = U.normalizeText(U.getText(legend));

      const radios = fieldset.querySelectorAll('input[type="radio"]');
      const checkboxes = fieldset.querySelectorAll('input[type="checkbox"]');

      if (radios.length > 0) {
        // Verifica se algum já está selecionado
        const alreadySelected = Array.from(radios).some(r => r.checked);
        if (alreadySelected) continue;

        await FormHandler.handleRadioGroup(radios, legendText, config);
      }

      if (checkboxes.length > 0) {
        await FormHandler.handleCheckboxGroup(checkboxes, legendText, config);
      }
    }

    // Radio buttons fora de fieldsets
    const standaloneRadioGroups = new Map();
    modal.querySelectorAll('input[type="radio"]:not(fieldset input)').forEach(radio => {
      const name = radio.name || 'unnamed';
      if (!standaloneRadioGroups.has(name)) {
        standaloneRadioGroups.set(name, []);
      }
      standaloneRadioGroups.get(name).push(radio);
    });

    for (const [, radios] of standaloneRadioGroups) {
      const alreadySelected = radios.some(r => r.checked);
      if (!alreadySelected) {
        await FormHandler.handleRadioGroup(radios, '', config);
      }
    }
  },

  /**
   * Seleciona opção em grupo de radio buttons
   */
  async handleRadioGroup(radios, legendText, config) {
    const U = window.LinkedInBotUtils;
    const answers = config.customAnswers || {};

    // Verifica respostas customizadas
    for (const [key, val] of Object.entries(answers)) {
      if (legendText.includes(U.normalizeText(key))) {
        const targetRadio = Array.from(radios).find(r => {
          const radioLabel = FormHandler.getFieldLabel(r);
          return U.normalizeText(radioLabel).includes(U.normalizeText(val));
        });
        if (targetRadio) {
          targetRadio.click();
          U.log(`Radio "${legendText}" → "${val}"`, 'success');
          return;
        }
      }
    }

    // Lógica de detecção automática
    // Para "tem deficiência" e similares → seleciona "Não"
    const negativeTopics = ['deficiencia', 'pcd', 'disability', 'lgbtq', 'minoria', 'etnia'];
    const isNegativeTopic = negativeTopics.some(t => legendText.includes(t));

    for (const radio of radios) {
      const radioLabelNorm = U.normalizeText(FormHandler.getFieldLabel(radio));

      if (isNegativeTopic) {
        if (radioLabelNorm.includes('nao') || radioLabelNorm.includes('não') || radioLabelNorm.includes('no')) {
          radio.click();
          U.log(`Radio "${legendText}" → "Não" (tópico sensível)`, 'info');
          return;
        }
      } else {
        if (radioLabelNorm.includes('sim') || radioLabelNorm.includes('yes')) {
          radio.click();
          U.log(`Radio "${legendText}" → "Sim"`, 'info');
          return;
        }
      }
    }

    // Fallback: clica no primeiro
    if (radios.length > 0) {
      radios[0].click();
      U.log(`Radio "${legendText}" → fallback primeiro item`, 'warn');
    }
  },

  /**
   * Lida com checkboxes
   */
  async handleCheckboxGroup(checkboxes, legendText, config) {
    const U = window.LinkedInBotUtils;

    // Para termos/acordos → aceita
    const agreementKeywords = ['termos', 'terms', 'aceito', 'concordo', 'lgpd', 'privacidade'];
    const isAgreement = agreementKeywords.some(k => legendText.includes(k));

    for (const checkbox of checkboxes) {
      const labelText = U.normalizeText(FormHandler.getFieldLabel(checkbox));
      const isRequired = checkbox.hasAttribute('required') || checkbox.closest('[data-required]');

      if (isAgreement || (isRequired && !checkbox.checked)) {
        if (!checkbox.checked) {
          checkbox.click();
          U.log(`Checkbox "${labelText}" marcado`, 'success');
        }
      }
    }
  },

  // ─── Detecção de Perguntas Adicionais Não Respondidas ────────────

  /**
   * Retorna todos os campos SELECT do modal que ainda estão sem
   * resposta após a tentativa de preenchimento automático.
   *
   * Esses campos precisam de resposta manual do usuário (via QuestionPrompt).
   *
   * @param {HTMLElement} modal
   * @returns {Array<{element: HTMLSelectElement, label: string, options: Array<{value,text}>}>}
   */
  getUnansweredQuestions(modal) {
    const unanswered = [];
    const seen = new Set(); // Evita duplicatas

    // ── 1. SELECT vazios ────────────────────────────────────────────
    for (const select of modal.querySelectorAll('select')) {
      if (select.disabled || seen.has(select)) continue;
      if (select.value && select.value !== '' && select.selectedIndex > 0) continue;

      const options = Array.from(select.options)
        .filter(o => o.value !== '' && o.text.trim() !== '' &&
                     o.text.toLowerCase() !== 'select an option' &&
                     o.text.toLowerCase() !== 'selecione uma opção')
        .map(o => ({ value: o.value, text: o.text.trim() }));

      if (options.length === 0) continue;

      seen.add(select);
      unanswered.push({
        element:   select,
        label:     FormHandler.getFieldLabel(select),
        options,
        fieldType: 'select',
      });
    }

    // ── 2. Inputs de texto / número / textarea vazios e obrigatórios ─
    const textInputs = modal.querySelectorAll(
      'input[type="text"], input[type="number"], input[type="email"], input[type="tel"], textarea'
    );

    for (const input of textInputs) {
      if (input.disabled || input.readOnly || seen.has(input)) continue;
      if (input.value && input.value.trim() !== '') continue; // já preenchido

      // Determina se o campo é obrigatório por qualquer sinal
      const container = input.closest(
        '.fb-dash-form-element, .jobs-easy-apply-form-element, [class*="form-element"]'
      ) || input.parentElement?.parentElement;

      const hasError = !!(container?.querySelector(
        '.artdeco-inline-feedback--error, ' +
        '[data-test-form-element-error-message], ' +
        '.fb-dash-form-element__error-message'
      ));

      const isRequired = input.required ||
                         input.getAttribute('aria-required') === 'true';

      const label = FormHandler.getFieldLabel(input);
      const labelRequired = label.includes('*') ||
                            label.toLowerCase().includes('obrigatório') ||
                            label.toLowerCase().includes('required');

      if (!hasError && !isRequired && !labelRequired) continue;

      const fieldType = input.tagName === 'TEXTAREA' ? 'textarea'
                      : input.type === 'number'       ? 'number'
                      : 'text';

      seen.add(input);
      unanswered.push({ element: input, label, options: [], fieldType });
    }

    return unanswered;
  },

  /**
   * Aplica as respostas do usuário (vindas do QuestionPrompt) nos campos do formulário.
   * Usa humanType para inputs de texto/número (compatibilidade com React).
   *
   * @param {Map<HTMLElement, {value: string, text: string}>} answers
   */
  async applyUserAnswers(answers) {
    const U = window.LinkedInBotUtils;
    const nativeSelectSetter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype, 'value'
    );

    for (const [el, { value, text }] of answers) {
      try {
        if (el.tagName === 'SELECT') {
          if (nativeSelectSetter?.set) {
            nativeSelectSetter.set.call(el, value);
          } else {
            el.value = value;
          }
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.dispatchEvent(new Event('input',  { bubbles: true }));
        } else {
          // text / number / textarea — usa humanType para acionar os eventos do React
          await U.humanType(el, value);
        }
        U.log(`Pergunta respondida: "${text}"`, 'success');
      } catch (err) {
        U.log(`Erro ao aplicar resposta: ${err.message}`, 'error');
      }
    }

    await U.humanDelay(300, 150);
  },

  // ─────────────────────────────────────────────────────────────────

  /**
   * Obtém o label de um campo de forma inteligente
   */
  getFieldLabel(field) {
    // Tenta pelo ID
    if (field.id) {
      const label = document.querySelector(`label[for="${field.id}"]`);
      if (label) return label.textContent.trim();
    }

    // Tenta label pai
    const parentLabel = field.closest('label');
    if (parentLabel) return parentLabel.textContent.trim();

    // Tenta div pai com label
    const parentDiv = field.closest('.fb-dash-form-element, .jobs-easy-apply-form-element, [class*="form-element"]');
    if (parentDiv) {
      const label = parentDiv.querySelector('label, .fb-dash-form-element__label, legend');
      if (label) return label.textContent.trim();
    }

    // Fallback: aria-label ou placeholder
    return field.getAttribute('aria-label') ||
           field.getAttribute('placeholder') ||
           field.getAttribute('name') ||
           '';
  }
};

window.LinkedInBotFormHandler = FormHandler;
