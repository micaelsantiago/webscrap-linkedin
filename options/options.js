/**
 * Página de opções do LinkedIn Easy Apply Bot
 *
 * Feature 1: campo devLogs no objeto fields e em behavior
 * Feature 2: gerenciamento de múltiplos currículos (resumes[])
 */

const fields = {
  phone:           document.getElementById('phone'),
  city:            document.getElementById('city'),
  expectedSalary:  document.getElementById('expected-salary'),
  yearsExperience: document.getElementById('years-experience'),
  availability:    document.getElementById('availability'),
  linkedinUrl:     document.getElementById('linkedin-url'),
  portfolio:       document.getElementById('portfolio'),
  cpfCnpj:         document.getElementById('cpf-cnpj'),
  skipApplied:     document.getElementById('skip-applied'),
  skipNoEasyApply: document.getElementById('skip-no-easy-apply'),
  devLogs:         document.getElementById('dev-logs'),  // Feature 1
};

let customAnswers = {}; // { "pergunta": "resposta" }
let resumes = [];       // Feature 2: Array<{ id, name, keywords[], fileData, fileName, fileType }>

// ─── Load ─────────────────────────────────────────────────────────

async function loadSettings() {
  const stored = await chrome.storage.local.get(['userProfile', 'customAnswers', 'behavior', 'resumes']);
  const profile = stored.userProfile || {};
  const behavior = stored.behavior || {};

  fields.phone.value           = profile.phone || '';
  fields.city.value            = profile.city || '';
  fields.expectedSalary.value  = profile.expectedSalary || '';
  fields.yearsExperience.value = profile.yearsExperience || '';
  fields.linkedinUrl.value     = profile.linkedinUrl || '';
  fields.portfolio.value       = profile.portfolio || '';
  fields.cpfCnpj.value         = profile.cpfCnpj || '';

  if (profile.availability) fields.availability.value = profile.availability;

  fields.skipApplied.checked     = behavior.skipApplied !== false;
  fields.skipNoEasyApply.checked = behavior.skipNoEasyApply !== false;
  fields.devLogs.checked         = behavior.devLogs === true;  // Feature 1

  customAnswers = stored.customAnswers || {};
  renderCustomAnswers();

  // Feature 2
  resumes = stored.resumes || [];
  renderResumes();
}

// ─── Save ─────────────────────────────────────────────────────────

async function saveSettings() {
  const userProfile = {
    phone:           fields.phone.value.trim(),
    city:            fields.city.value.trim(),
    expectedSalary:  fields.expectedSalary.value.trim(),
    yearsExperience: fields.yearsExperience.value.trim(),
    availability:    fields.availability.value,
    linkedinUrl:     fields.linkedinUrl.value.trim(),
    portfolio:       fields.portfolio.value.trim(),
    cpfCnpj:         fields.cpfCnpj.value.trim(),
  };

  const behavior = {
    skipApplied:     fields.skipApplied.checked,
    skipNoEasyApply: fields.skipNoEasyApply.checked,
    devLogs:         fields.devLogs.checked,  // Feature 1
  };

  collectCustomAnswers();
  collectResumes();  // Feature 2

  await chrome.storage.local.set({ userProfile, behavior, customAnswers, resumes });

  showToast();
}

// ─── Custom Answers ───────────────────────────────────────────────

function renderCustomAnswers() {
  const list = document.getElementById('custom-answers-list');

  const headerHtml = Object.keys(customAnswers).length > 0
    ? `<div class="answer-header">
        <span>Palavra-chave da pergunta</span>
        <span>Sua resposta</span>
        <span></span>
      </div>`
    : '';

  const rowsHtml = Object.entries(customAnswers).map(([question, answer], idx) => `
    <div class="answer-row" data-idx="${idx}">
      <input type="text" class="answer-question" value="${escapeHtml(question)}" placeholder="ex: trabalho remoto" />
      <input type="text" class="answer-value"    value="${escapeHtml(answer)}"   placeholder="ex: Sim" />
      <button class="btn-remove" data-idx="${idx}" title="Remover">✕</button>
    </div>
  `).join('');

  list.innerHTML = headerHtml + rowsHtml;

  list.querySelectorAll('.btn-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = Object.keys(customAnswers)[parseInt(btn.dataset.idx)];
      delete customAnswers[key];
      renderCustomAnswers();
    });
  });
}

function collectCustomAnswers() {
  const rows = document.querySelectorAll('.answer-row');
  customAnswers = {};

  rows.forEach(row => {
    const q = row.querySelector('.answer-question')?.value?.trim();
    const a = row.querySelector('.answer-value')?.value?.trim();
    if (q && a) {
      customAnswers[q] = a;
    }
  });
}

document.getElementById('add-answer-btn').addEventListener('click', () => {
  collectCustomAnswers();
  const newKey = `pergunta_${Date.now()}`;
  customAnswers[newKey] = '';
  renderCustomAnswers();

  // Foca no novo campo de pergunta
  const rows = document.querySelectorAll('.answer-row');
  const lastRow = rows[rows.length - 1];
  const questionInput = lastRow?.querySelector('.answer-question');
  if (questionInput) {
    questionInput.value = '';
    questionInput.focus();
  }
});

// ─── Feature 2: Currículos ────────────────────────────────────────

/**
 * Renderiza a lista de currículos na UI
 */
function renderResumes() {
  const list = document.getElementById('resumes-list');

  if (resumes.length === 0) {
    list.innerHTML = '<p class="resumes-empty">Nenhum currículo adicionado. Clique abaixo para adicionar.</p>';
    return;
  }

  const headerHtml = `
    <div class="resume-header">
      <span>Nome do currículo</span>
      <span>Palavras-chave (separadas por vírgula)</span>
      <span>Arquivo</span>
      <span></span>
    </div>`;

  const rowsHtml = resumes.map((resume, idx) => `
    <div class="resume-row" data-idx="${idx}">
      <input
        type="text"
        class="resume-name"
        value="${escapeHtml(resume.name)}"
        placeholder="ex: Currículo Frontend"
      />
      <input
        type="text"
        class="resume-keywords"
        value="${escapeHtml((resume.keywords || []).join(', '))}"
        placeholder="ex: react, frontend, vue"
      />
      <span class="resume-filename" title="${escapeHtml(resume.fileName)}">
        📎 ${escapeHtml(resume.fileName)}
      </span>
      <button class="btn-remove resume-remove" data-idx="${idx}" title="Remover currículo">✕</button>
    </div>
  `).join('');

  list.innerHTML = headerHtml + rowsHtml;

  list.querySelectorAll('.resume-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      collectResumes();
      resumes.splice(parseInt(btn.dataset.idx), 1);
      renderResumes();
      checkStorageUsage();
    });
  });
}

/**
 * Lê os campos editáveis da UI de volta para o array `resumes`
 */
function collectResumes() {
  const rows = document.querySelectorAll('.resume-row');
  rows.forEach((row, idx) => {
    if (!resumes[idx]) return;
    const nameInput = row.querySelector('.resume-name');
    const kwInput = row.querySelector('.resume-keywords');
    if (nameInput) resumes[idx].name = nameInput.value.trim();
    if (kwInput) {
      resumes[idx].keywords = kwInput.value
        .split(',')
        .map(k => k.trim())
        .filter(Boolean);
    }
  });
}

/**
 * Verifica uso de armazenamento e exibe aviso se > 8MB
 */
async function checkStorageUsage() {
  try {
    const bytes = await chrome.storage.local.getBytesInUse(null);
    const warning = document.getElementById('resumes-storage-warning');
    if (warning) {
      warning.style.display = bytes > 8 * 1024 * 1024 ? 'block' : 'none';
    }
  } catch {
    // getBytesInUse pode não estar disponível em todos os contextos
  }
}

// Handler do input de arquivo
document.getElementById('resume-file-input').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  // Limite de tamanho por arquivo: 5MB (aviso ao usuário)
  if (file.size > 5 * 1024 * 1024) {
    alert(`O arquivo "${file.name}" é muito grande (${(file.size / 1024 / 1024).toFixed(1)} MB). Use arquivos menores que 5 MB.`);
    e.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = async (evt) => {
    // evt.target.result é "data:application/pdf;base64,JVBERi..."
    // Remove o prefixo "data:...;base64," para armazenar apenas o base64 puro
    const fullDataUrl = evt.target.result;
    const base64 = fullDataUrl.split(',')[1];

    collectResumes();
    resumes.push({
      id: Date.now().toString(),
      name: file.name.replace(/\.[^/.]+$/, ''),  // nome sem extensão como padrão
      keywords: [],
      fileData: base64,
      fileName: file.name,
      fileType: file.type || 'application/octet-stream',
    });

    renderResumes();
    await checkStorageUsage();

    // Foca no campo de nome do currículo recém adicionado
    const rows = document.querySelectorAll('.resume-row');
    const lastRow = rows[rows.length - 1];
    lastRow?.querySelector('.resume-name')?.focus();

    e.target.value = '';  // reset para permitir re-upload do mesmo arquivo
  };

  reader.onerror = () => {
    alert('Erro ao ler o arquivo. Tente novamente.');
    e.target.value = '';
  };

  reader.readAsDataURL(file);
});

// ─── Toast ────────────────────────────────────────────────────────

function showToast() {
  const toast = document.getElementById('saved-toast');
  toast.style.display = 'block';
  setTimeout(() => { toast.style.display = 'none'; }, 2500);
}

// ─── Utils ────────────────────────────────────────────────────────

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ─── Events ──────────────────────────────────────────────────────

document.getElementById('save-btn').addEventListener('click', saveSettings);

// ─── Init ─────────────────────────────────────────────────────────

loadSettings();
checkStorageUsage();
