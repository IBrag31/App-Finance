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

function showToast(message){

  const toast = document.getElementById("toast");
  if(!toast) return;

  clearTimeout(toastTimeout);

  toast.style.opacity = "0";

  setTimeout(()=>{
    toast.innerText = message;
    toast.style.opacity = "1";
  },10);

  toastTimeout = setTimeout(()=>{
    toast.style.opacity = "0";
  },1500);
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
