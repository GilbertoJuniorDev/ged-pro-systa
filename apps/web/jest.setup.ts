import '@testing-library/jest-dom';

// O jsdom conhece `<dialog>`, mas não `showModal`/`close`. Só o bastante para os testes de
// componente: foco, fundo inerte e camada do navegador se provam no Playwright.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
}
