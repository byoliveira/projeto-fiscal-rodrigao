/**
 * Cliente leve da página de importação.
 *
 * Sem framework: vanilla DOM + fetch + EventSource. Mantém a página
 * dentro da CSP default-src 'self' do servidor.
 */
(() => {
  'use strict';

  const dropArea = document.getElementById('drop-area');
  const fileInput = document.getElementById('file-input');
  const statusContainer = document.getElementById('upload-status');

  let nextTipo = null;

  document.querySelectorAll('[data-trigger-upload]').forEach((btn) => {
    btn.addEventListener('click', () => {
      nextTipo = btn.getAttribute('data-trigger-upload');
      fileInput.click();
    });
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0 && nextTipo) {
      const file = fileInput.files[0];
      startUpload(nextTipo, file);
      fileInput.value = '';
      nextTipo = null;
    }
  });

  // Drag & drop
  ['dragenter', 'dragover'].forEach((ev) => {
    dropArea.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropArea.classList.add('is-active');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    dropArea.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropArea.classList.remove('is-active');
    });
  });
  dropArea.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files[0];
    if (!file) return;
    const tipo = guessTipo(file.name);
    startUpload(tipo, file);
  });

  function guessTipo(filename) {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.txt')) return 'sped';
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'sefaz_atual';
    return 'sped';
  }

  function startUpload(tipo, file) {
    const card = renderCard(file.name, tipo);
    statusContainer.prepend(card.root);

    const fd = new FormData();
    fd.append('arquivo', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/importacoes/${tipo}`);
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        card.setBar(pct, `Enviando… ${pct}%`);
      }
    });
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText);
          card.setBar(100, 'Upload concluído — processando…');
          subscribeSSE(data.importId, card);
        } catch (e) {
          card.setError('Resposta inválida do servidor');
        }
      } else {
        try {
          const data = JSON.parse(xhr.responseText);
          card.setError(data.message || `Erro ${xhr.status}`);
        } catch {
          card.setError(`Erro ${xhr.status}`);
        }
      }
    });
    xhr.addEventListener('error', () => {
      card.setError('Falha de rede');
    });
    xhr.send(fd);
  }

  function subscribeSSE(importId, card) {
    const es = new EventSource(`/importacoes/${importId}/eventos`);
    es.addEventListener('progress', (ev) => {
      const data = JSON.parse(ev.data);
      const det = data.statusDetalhe || {};
      const line = [
        `${data.status}`,
        det.registrosEmitidos ? `${det.registrosEmitidos} registros` : null,
        det.linhasLidas ? `${det.linhasLidas} linhas` : null,
        det.errosIgnorados ? `${det.errosIgnorados} erros` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      card.setBar(100, line);
    });
    es.addEventListener('done', (ev) => {
      const data = JSON.parse(ev.data);
      const det = data.statusDetalhe || {};
      if (data.status === 'concluida') {
        card.setSuccess(`Concluído — ${det.registrosEmitidos || 0} registros importados`);
      } else {
        card.setError(det.mensagemErro || 'Falhou');
      }
      es.close();
    });
    es.addEventListener('error', () => {
      es.close();
    });
  }

  function renderCard(filename, tipo) {
    const root = document.createElement('div');
    root.className = 'upload-card';
    root.innerHTML = `
      <div style="display: flex; justify-content: space-between; gap: var(--space-3);">
        <strong style="word-break: break-all;">${escapeHtml(filename)}</strong>
        <span class="badge badge-warning">${escapeHtml(tipo)}</span>
      </div>
      <div class="progress"><div class="progress-bar"></div></div>
      <small class="text-muted status-msg">Iniciando…</small>
    `;
    const bar = root.querySelector('.progress-bar');
    const msg = root.querySelector('.status-msg');
    return {
      root,
      setBar(pct, text) {
        bar.style.width = `${Math.min(100, pct)}%`;
        if (text) msg.textContent = text;
      },
      setSuccess(text) {
        bar.style.background = 'var(--color-success)';
        msg.textContent = text;
        msg.style.color = 'var(--color-success)';
      },
      setError(text) {
        bar.style.background = 'var(--color-danger)';
        msg.textContent = `Erro: ${text}`;
        msg.style.color = 'var(--color-danger)';
      },
    };
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
