// =========================
// MODALE GLOBALE
// =========================

let balanceModalTrigger;

function openModal(title, contentHTML){

  const modal =
    document.getElementById("appModal");

  const modalTitle =
    document.getElementById("modalTitle");

  const modalContent =
    document.getElementById("modalContent");

  if(!modal) return;

  if (modal.classList.contains("hidden")) balanceModalTrigger = document.activeElement;
  modalTitle.textContent = title;
  modalContent.innerHTML = contentHTML;

  modal.classList.remove("hidden");
  document.getElementById("closeModalBtn").focus();

  document.body.style.overflow = "hidden";

}

function setBalanceModalBusy(busy) {
  const modal = document.getElementById("appModal");
  modal.dataset.busy = String(busy);
  modal.setAttribute("aria-busy", String(busy));
  document.getElementById("closeModalBtn").disabled = busy;
}

function closeModal(){

  const modal =
    document.getElementById("appModal");

  if (!modal || modal.dataset.busy === "true") return;

  modal.classList.add("hidden");
  if (balanceModalTrigger?.isConnected) balanceModalTrigger.focus();

  document.body.style.overflow = "";

}

// fermeture bouton X
document.addEventListener("click", e => {

  if(e.target.id === "closeModalBtn"){
    closeModal();
  }

});

// fermeture fond noir
document.addEventListener("click", e => {

  if(e.target.id === "appModal"){
    closeModal();
  }

});

// =========================
// TOAST
// =========================

let toastTimeout;

function showToast(message, action){
  const toast = document.getElementById("toast");
  if (!toast) return;
  clearTimeout(toastTimeout);
  toast.replaceChildren(document.createTextNode(message));
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "balance-button";
    button.textContent = action.label;
    button.onclick = () => action.run(button);
    toast.append(" ",button);
  }
  toast.style.opacity = "1";
  toast.style.pointerEvents = action ? "auto" : "none";
  toastTimeout = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.pointerEvents = "none";
    toast.querySelector("button")?.remove();
  },action ? 7000 : 1500);
}

// =========================
// NAVIGATION (SIMPLIFIÉE)
// =========================

function showSection(name) {
  const target = document.getElementById("section-" + name);
  if (!target) return;
  for (const section of document.querySelectorAll(".section")) {
    section.classList.toggle("active", section === target);
    section.inert = section !== target;
  }
  const primary = balancePrimarySections.includes(name) ? name :
    name.startsWith("epargne-") ? "epargne" : name === "credits" ? "calendrier" :
      ["revenus", "depenses", "categorie-detail"].includes(name) || name.startsWith("depenses-") ? "comptes" : "plus";
  for (const control of document.querySelectorAll(".balance-nav [data-section]")) {
    if (control.dataset.section === primary) control.setAttribute("aria-current", "page");
    else control.removeAttribute("aria-current");
  }
  if (name === "resume") renderDashboard();
  if (name === "revenus") renderRevenusPage();
  if (name === "depenses") renderDepensesPage();
  if (name === "analyses") renderBalanceAnalyses();
  if (name === "epargne") {
    renderEpargneHistorique();
    renderEpargneMois();
  }
  window.scrollTo(0, 0);
  const title = target.querySelector("h1");
  if (title && !document.getElementById("finance-shell").inert) {
    title.tabIndex = -1;
    title.focus({preventScroll: true});
  }
}

document.addEventListener("keydown", event => {
  const modal = document.getElementById("appModal");
  if (modal.classList.contains("hidden")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeModal();
  }
  if (event.key !== "Tab") return;
  const focusable = [...modal.querySelectorAll("button, input, select, textarea, a[href]")]
    .filter(element => !element.disabled && element.getClientRects().length);
  const first = focusable[0], last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

// =========================
// MODALS
// =========================

function ouvrirModal(){
  document.getElementById("depenseModal")?.classList.add("show");
}

function fermerModal(){
  document.getElementById("depenseModal")?.classList.remove("show");
}

function initBalanceVisualViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  let frame;
  const update = () => {
    frame = null;
    const root = document.documentElement;
    const unzoomed = Math.abs(viewport.scale - 1) < .02;
    const offset = unzoomed ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
    const editing = document.activeElement?.matches("input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable=true]");
    root.style.setProperty("--balance-viewport-inset", Math.round(offset) + "px");
    root.style.setProperty("--balance-modal-viewport", unzoomed ? Math.round(viewport.height) + "px" : "100dvh");
    root.style.setProperty("--balance-modal-top", unzoomed ? Math.max(0, Math.round(viewport.offsetTop)) + "px" : "0px");
    root.toggleAttribute("data-balance-keyboard", Boolean(editing && offset > 110));
  };
  const request = () => { if (frame == null) frame = requestAnimationFrame(update); };
  for (const event of ["resize", "scroll"]) viewport.addEventListener(event, request, {passive: true});
  window.addEventListener("resize", request, {passive: true});
  document.addEventListener("focusin", request);
  document.addEventListener("focusout", request);
  request();
}
