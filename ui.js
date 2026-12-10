// =========================
// MODALE GLOBALE
// =========================

function openModal(title, contentHTML){

  const modal =
    document.getElementById("appModal");

  const modalTitle =
    document.getElementById("modalTitle");

  const modalContent =
    document.getElementById("modalContent");

  if(!modal) return;

  modalTitle.textContent = title;
  modalContent.innerHTML = contentHTML;

  modal.classList.remove("hidden");

  document.body.style.overflow = "hidden";

}

function closeModal(){

  const modal =
    document.getElementById("appModal");

  if(!modal) return;

  modal.classList.add("hidden");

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

const sections = [
  "resume",
  "revenus",
  "depenses",
  "depenses-fixes",
  "depenses-variables",
  "epargne",
  "epargne-historique",
  "settings"
];

let currentSectionIndex = 0;

function showSection(name, element){

  document.querySelectorAll(".section")
    .forEach(sec => sec.classList.remove("active"));

  document.querySelectorAll(".tab")
    .forEach(tab => tab.classList.remove("active"));

  const section = document.getElementById("section-" + name);
  if(section) section.classList.add("active");

  if(element) element.classList.add("active");

  if(name === "resume"){
    renderDashboard?.();
  }

  if(name === "revenus"){
    renderRevenusPage?.();
  }

  if(name === "depenses"){
    renderDepensesPage?.();
  }

  if(name === "epargne"){
    renderEpargneHistorique?.();
    renderEpargneMois?.();
  }
}
// =========================
// NAVIGATION SWIPE (optionnel)
// =========================

function goToSection(index){

  if(index < 0 || index >= sections.length) return;

  document.querySelectorAll(".section")
    .forEach(sec => sec.classList.remove("active"));

  document.querySelectorAll(".tab")
    .forEach(tab => tab.classList.remove("active"));

  document.getElementById("section-"+sections[index])
    ?.classList.add("active");

  document.querySelectorAll(".tab")[index]
    ?.classList.add("active");

  currentSectionIndex = index;
}

// =========================
// MODALS
// =========================

function ouvrirModal(){
  document.getElementById("depenseModal")?.classList.add("show");
}

function fermerModal(){
  document.getElementById("depenseModal")?.classList.remove("show");
}
