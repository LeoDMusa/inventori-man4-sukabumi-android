'use strict';

// ============================================================================
// Event Listeners Global, Android Back Navigation & Bootstrap Aplikasi
// ============================================================================

editor.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!submitDialog || saving) return;
  if (!editor.checkValidity()) {
    const invalid = editor.querySelector(':invalid');
    if (invalid) {
      invalid.focus();
      formError(new Error(invalid.validationMessage || 'Lengkapi kolom yang wajib diisi.'));
    }
    return;
  }
  saving = true;
  const button = $('form-submit');
  button.disabled = true;
  $('form-error').hidden = true;
  try {
    await submitDialog(Object.fromEntries(new FormData(editor)));
    dialog.close();
  } catch (error) {
    formError(error);
  } finally {
    saving = false;
    const confirmation = editor.elements.namedItem('confirmation');
    button.disabled = Boolean(confirmation && confirmation.value !== 'KONFIRMASI');
  }
});

dialog.addEventListener('cancel', (event) => {
  if (saving) event.preventDefault();
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog && !saving) closeDialog();
});

function closeDialog() {
  if (dialog.open) dialog.close();
}

function navigateBack() {
  if (dialog.open) {
    if (!saving) closeDialog();
    return true;
  }
  if (['people', 'history', 'export'].includes(activePage)) {
    go('more');
    return true;
  }
  if (activePage !== 'home') {
    go('home');
    return true;
  }
  return false;
}

window.__handleAndroidBack = () => navigateBack();

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-page],[data-action]');
  if (!trigger || (saving && dialog.contains(trigger))) return;

  if (trigger.dataset.page) {
    closeDialog();
    go(trigger.dataset.page, trigger.dataset.tab || 'list');
    return;
  }

  const { action: name, id, kind, type, key, value } = trigger.dataset;
  try {
    switch (name) {
      case 'close': closeDialog(); break;
      case 'nav-back': navigateBack(); break;
      case 'go-export': closeDialog(); go('export'); break;
      case 'item-add': itemEditor(kind); break;
      case 'item-detail': showItem(id); break;
      case 'item-edit': itemEditor(kind, itemRef(state, id)); break;
      case 'stock-add': stockForm(id); break;
      case 'condition': conditionForm(id); break;
      case 'asset-repair': repairForm(id); break;
      case 'asset-found': foundForm(id); break;
      case 'move-asset': moveAsset(id); break;
      case 'delete-item': deleteRecord(id); break;
      case 'delete-person': deleteRecord(id, true); break;
      case 'person-add': staffEditor(); break;
      case 'person-edit': staffEditor(personRef(state, id)); break;
      case 'person-detail': showPerson(id); break;
      case 'person-history':
        closeDialog();
        go('history', 'list', { person: id });
        break;
      case 'loan':
      case 'request': entryDialog(name, kind, id); break;
      case 'loan-detail': showLoan(id); break;
      case 'request-detail': showRequest(id); break;
      case 'request-step': requestStep(id, type); break;
      case 'chip-filter':
        filters[key] = value;
        page = 1;
        render();
        break;
      case 'export-scope':
        exportConfig.scope = value;
        if (value === 'backup') exportConfig.format = 'xlsx';
        exportConfig.criteria = {};
        render();
        break;
      case 'export-format':
        if (exportConfig.scope !== 'backup') {
          exportConfig.format = value;
          render();
        }
        break;
      case 'export-period':
        exportConfig.criteria.period = value;
        render();
        break;
      case 'export-download':
        executeExport('download');
        break;
      case 'export-whatsapp':
        executeExport('whatsapp');
        break;
      case 'db-status': showDatabaseStatus(); break;
      case 'import-excel': closeDialog(); $('excel-file').click(); break;
      case 'delete-all': confirmDeleteAll(); break;
      case 'reset-filters':
        filters = activeTab === 'loans' ? { status: 'active' } : {};
        page = 1;
        render();
        break;
      case 'previous': page--; renderListContent(); window.scrollTo(0, 0); break;
      case 'next': page++; renderListContent(); window.scrollTo(0, 0); break;
    }
  } catch (error) {
    if (dialog.open) formError(error);
    else notify(error.message);
  }
});

function applyFilter(input) {
  filters[input.dataset.filter] = input.value;
  page = 1;
  renderListContent();
}

document.addEventListener('input', (event) => {
  if (event.target.dataset.filter === 'query') applyFilter(event.target);
});

document.addEventListener('change', (event) => {
  if (event.target.dataset.filter && event.target.dataset.filter !== 'query') applyFilter(event.target);
});

async function reloadFromExternalChange() {
  if (dialog.open) closeDialog();
  await load();
  render();
  notify('Data inventori diperbarui.');
}

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY || event.key === null) reloadFromExternalChange();
});
initSyncChannel(reloadFromExternalChange);

$('excel-file').addEventListener('change', importExcel);
setInterval(updateCountdowns, 1000);

document.querySelectorAll('[data-icon]').forEach((element) => {
  element.innerHTML = icon(element.dataset.icon);
});

(async function bootstrap() {
  await load();
  render();
})();
