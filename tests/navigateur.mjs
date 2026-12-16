import assert from "node:assert/strict";
import {cp, mkdir, readFile, readdir, writeFile} from "node:fs/promises";
import {join} from "node:path";

const endpoint = process.env.FINANCE_CDP || "http://127.0.0.1:9331";
const url = process.env.FINANCE_URL || "http://127.0.0.1:3000/";
const browser = await fetch(endpoint + "/json/version").then(response => response.json());
const socket = new WebSocket(browser.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener("open", resolve, {once: true});
  socket.addEventListener("error", reject, {once: true});
});
const pending = new Map();
let id = 0, sessionId;
socket.onmessage = event => {
  const {id, result, error} = JSON.parse(event.data);
  if (!pending.has(id)) return;
  const {resolve, reject} = pending.get(id);
  pending.delete(id);
  if (error) reject(Error(error.message));
  else resolve(result);
};
function cdp(method, params = {}, session = sessionId) {
  const call = ++id;
  return new Promise((resolve, reject) => {
    pending.set(call, {resolve, reject});
    socket.send(JSON.stringify({id: call, method, params, sessionId: session || undefined}));
  });
}
async function evaluate(expression) {
  const result = await cdp("Runtime.evaluate", {expression, returnByValue: true, awaitPromise: true});
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || expression);
  return result.result.value;
}
async function until(expression) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error("Condition non atteinte : " + expression);
}
async function browserTest(name, body) {
  assert.equal(await evaluate(`(async () => {
    const check = (condition, message) => { if (!condition) throw Error(message); };
    ${body}
    return true;
  })()`), true);
  console.log("OK " + name);
}

const {browserContextId} = await cdp("Target.createBrowserContext", {disposeOnDetach: true});
try {
  const {targetId} = await cdp("Target.createTarget", {url: "about:blank", browserContextId});
  ({sessionId} = await cdp("Target.attachToTarget", {targetId, flatten: true}));
  await cdp("Page.enable");
  const beta = process.env.FINANCE_BETA === "1";
  const prefix = beta ? "finance-plus-beta:" : "";
  if (process.env.FINANCE_DELETION_BASELINE === "1") {
    await cdp("Page.navigate",{url:new URL("?demo=1",process.env.FINANCE_UPGRADE_URL).href});
    await until("document.getElementById('finance-shell')?.inert === false");
    for (const conflict of [false,true]) await browserTest("3F.6.2 · suppression et conflit " + conflict,`
      const row={id:"baseline-363",nom:"Test suppression",type:"variable",montant:1,date:getDateAujourdhui(),mois:getMoisBudget()};
      await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,row])});
      refreshApp();
      if (${conflict}) await new Promise((ok,fail)=>{
        const request=indexedDB.open(financeBetaDatabase);
        request.onerror=fail;
        request.onsuccess=()=>{
          const db=request.result, tx=db.transaction("state","readwrite"), store=tx.objectStore("state");
          const read=store.get("current");
          read.onsuccess=()=>store.put({...read.result,revision:read.result.revision+1},"current");
          tx.oncomplete=()=>{db.close();ok()};
          tx.onabort=fail;
        };
      });
      window.confirm=()=>true;
      showBalanceExpense(row);
      [...document.querySelectorAll("#balance-expense-more button")].find(button=>button.textContent==="Supprimer").click();
      let error="";
      try { await financeStore.settled(); } catch(failure) { error=failure.message; }
      check(window.depensesDetail.some(item=>item.id===row.id) === ${conflict},"affichage après suppression");
      if (${conflict}) {
        check(error.includes("autre fenêtre") && !JSON.parse(financeStore.snapshot().depensesDetail).some(item=>item.id===row.id),
          "la suppression non validée a déjà modifié le cache interne");
      }
    `);
  }
  if (process.env.FINANCE_UPGRADE_DIR && process.env.FINANCE_UPGRADE_URL) {
    const targetUrl = new URL("?demo=1", process.env.FINANCE_UPGRADE_URL).href;
    await cdp("Page.navigate", {url: targetUrl});
    await until("document.getElementById('finance-shell') && document.getElementById('finance-shell')?.inert === false");
    assert.ok(["Finance+ Beta", "Balance Beta"].includes(await evaluate("document.title")));
    await until("Boolean(navigator.serviceWorker.controller)");
    if (process.env.FINANCE_REFERENCE_3F51 === "1") {
      await browserTest("avant correction, Variables à zéro malgré les lignes conservées et le nouveau type", `
        const snapshot = financeStore.snapshot();
        const raw = {depenses:[
          {nom:"Variable historique sans période",montant:70,type:"variable"},
          {nom:"Libellé historique non normalisé",montant:50,type:" Variable ",mois:"2026-12",date:"2026-12-02"},
          {nom:"Paiement déplacé",montant:100,type:"fixe",mois:"2026-11",date:"2026-11-25"}
        ]};
        const prepared = await prepareFinanceMigration({},raw);
        await financeStore.restore(snapshot,{...snapshot,...financeMigrationPayload(prepared,"complete").values});
        refreshApp();
        balanceExpenseState.month = "2026-12";
        renderContinuityExpenses();
        check(document.getElementById("balance-expense-variable").textContent === euro(0) && window.depensesDetail.length === 3,"carte à zéro avec trois lignes");
        modifierDepense(window.depensesDetail.findIndex(row => row.nom === "Paiement déplacé"));
        document.getElementById("editTypeDepense").value = "variable";
        document.getElementById("finance-transaction-date").value = "2026-12-07";
        document.getElementById("btnSaveDepense").click();
        await financeStore.settled();
        const moved = window.depensesDetail.find(row => row.nom === "Paiement déplacé");
        check(moved.type === "variable" && moved.mois === "2026-11" && document.getElementById("balance-expense-variable").textContent === euro(0),
          "type écrit, mois périmé, carte inchangée");
        await financeStore.restore(financeStore.snapshot(),snapshot);
        refreshApp();
      `);
    }
    if (process.env.FINANCE_REFERENCE_3F6 === "1") {
      await browserTest("3F.5.1 reproduite : sauvegarde Finance+ visible en historique, cartes à zéro", `
        const snapshot = financeStore.snapshot();
        const raw = {depenses:[
          {nom:"Eau fictive",montant:40,type:"fixe"},
          {nom:"Fixe fictive",montant:100,type:"fixe"},
          {nom:"Autres fixes",montant:460,type:"fixe"},
          {nom:"Variables fictives",montant:400,type:"variable"}
        ]};
        const prepared = await prepareFinanceMigration({},raw);
        await financeStore.restore(snapshot,{...snapshot,...financeMigrationPayload(prepared,"complete").values,
          finance_echeances:"[]", finance_virements:"[]"});
        balanceExpenseState.month = getDateAujourdhui().slice(0,7);
        refreshApp();
        check(window.depensesDetail.length === 4,"les quatre lignes sont conservées");
        check(["fixed","variable","total"].every(id => document.getElementById("balance-expense-" + id).textContent === euro(0)),
          "les trois cartes ignorent les références sans mois");
        showSection("depenses");
      `);
      if (process.env.FINANCE_SCREENSHOTS) {
        await mkdir(process.env.FINANCE_SCREENSHOTS,{recursive:true});
        await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
        const capture = await cdp("Page.captureScreenshot",{format:"png"});
        await writeFile(join(process.env.FINANCE_SCREENSHOTS,"3f6-avant-depenses-iphone.png"),Buffer.from(capture.data,"base64"));
        await cdp("Emulation.clearDeviceMetricsOverride");
      }
    }
    await evaluate("financeStore.write({objectifRevenus: '3123'}).then(() => true)");
    const previousIds = await evaluate("financeAccounts().map(account => account.id)");
    for (const asset of await readdir(new URL("../", import.meta.url))) {
      if (/^[^/]+\.(js|css|html|json|csv|txt)$/.test(asset) || asset === "icons") {
        await cp(new URL("../" + asset, import.meta.url), join(process.env.FINANCE_UPGRADE_DIR, asset), {recursive: true});
      }
    }
    await evaluate(`navigator.serviceWorker.addEventListener("controllerchange", () => { window.balanceWorkerChanged = true; });
      navigator.serviceWorker.getRegistration().then(registration => registration.update()).then(() => true)`);
    await until("window.balanceWorkerChanged === true");
    await until('caches.keys().then(keys => keys.includes("financeplus-beta-v21") && !keys.includes("financeplus-beta-v20") && !keys.includes("financeplus-beta-v19") && !keys.includes("financeplus-beta-v18") && !keys.includes("financeplus-beta-v17") && !keys.includes("financeplus-beta-v16") && !keys.includes("financeplus-beta-v15") && !keys.includes("financeplus-beta-v14") && !keys.includes("financeplus-beta-v13") && !keys.includes("financeplus-beta-v12") && !keys.includes("financeplus-beta-v11") && !keys.includes("financeplus-beta-v10") && !keys.includes("financeplus-beta-v9") && !keys.includes("financeplus-beta-v8") && !keys.includes("financeplus-beta-v1") && !keys.includes("financeplus-beta-v3") && !keys.includes("financeplus-beta-v4") && !keys.includes("financeplus-beta-v5") && !keys.includes("financeplus-beta-v6") && !keys.includes("financeplus-beta-v7"))');
    await cdp("Page.reload");
    await until("document.title === 'Balance Beta' && document.getElementById('finance-shell')?.inert === false");
    assert.deepEqual(await evaluate("financeAccounts().map(account => account.id)"), previousIds);
    assert.equal(await evaluate("financeStore.getItem('objectifRevenus')"), "3123");
    console.log("OK mise à jour réelle du service worker et conservation IndexedDB");
    if (process.env.FINANCE_REFERENCE_3F6 === "1") {
      await browserTest("mise à jour sans restauration : 600 € fixes, 400 € variables et aucun débit fictif", `
        showSection("depenses");
        const month = getDateAujourdhui().slice(0,7);
        balanceExpenseState.month = month;
        renderContinuityExpenses();
        const cards = amounts => check(Object.entries(amounts).every(([id,total]) =>
          document.getElementById("balance-expense-" + id).textContent === euro(total)),JSON.stringify(amounts));
        cards({fixed:600,variable:400,total:1000});
        check(window.depensesDetail.length === 4 && window.depensesDetail.every(row => !financeDate(row)),"identité et absence de date");
        check(!budgetActualRows([],window.depensesDetail,financeDate).length,"aucun mouvement réel");
        openBalanceExpenseList({kind:"variable"});
        check(document.getElementById("balance-expense-list").textContent.includes("Variables fictives"),"variable accessible");
        closeModal();
        const account = financeAccounts().find(balanceCurrentAccount);
        const water = window.depensesDetail.find(row => row.nom === "Eau fictive");
        const date = getDateAujourdhui();
        editFinanceSchedule(null,{...water,date,compteId:account.id,referenceBudgetId:String(water.id)},"fixe");
        document.getElementById("finance-planner-form").requestSubmit();
        await financeStore.settled();
        await new Promise(resolve => setTimeout(resolve,80));
        refreshApp();
        const plan = financeSchedules().find(row => row.referenceBudgetId === String(water.id));
        check(plan && balanceCalendarEvents(date,date).some(row => row.title === water.nom && row.cents === 4000),"programmé une seule fois dans le calendrier");
        cards({fixed:600,variable:400,total:1000});
        const paid = {...water,id:"3f6-fictif-paye",date,mois:month,compteId:account.id,referenceBudget:false,
          rapprochement:budgetOccurrenceKey(plan,date)};
        await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,paid])});
        refreshApp();
        cards({fixed:600,variable:400,total:1000});
        check(financeBudgetSummary(balanceMonthlyBudget(month)).paid === 4000 &&
          budgetActualRows([],window.depensesDetail,financeDate).length === 1,"paiement et banque comptés une seule fois");
        modifierDepense(window.depensesDetail.findIndex(row => row.nom === "Fixe fictive"));
        document.querySelector('input[name="balance-expense-kind"][value="variable"]').click();
        document.getElementById("btnSaveDepense").click();
        await financeStore.settled();
        refreshApp();
        cards({fixed:500,variable:500,total:1000});
      `);
      if (process.env.FINANCE_SCREENSHOTS) {
        await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await evaluate("showSection('depenses'); document.activeElement.blur()");
        const capture = await cdp("Page.captureScreenshot",{format:"png"});
        await writeFile(join(process.env.FINANCE_SCREENSHOTS,"3f6-apres-depenses-iphone.png"),Buffer.from(capture.data,"base64"));
        await cdp("Emulation.clearDeviceMetricsOverride");
      }
      await cdp("Page.reload");
      await until("document.getElementById('finance-shell')?.inert === false");
      await browserTest("reclassement de la référence après rechargement", `
        check(document.getElementById("balance-expense-variable").textContent === euro(500),"500 € variables persistants");
      `);
    }
  }

  await cdp("Page.addScriptToEvaluateOnNewDocument", {source: `
    if (location.origin === ${JSON.stringify(new URL(url).origin)} && !localStorage.getItem("test-seeded")) {
      localStorage.setItem("test-seeded", "1");
      ${beta ? 'caches.open("financeplus-beta-v1"); caches.open("financeplus-stable-fixture");' : ""}
      localStorage.setItem("${prefix}revenusDetail", JSON.stringify([{id: 42, nom: "Salaire", mois: "2026-01", montant: 1500}]));
      localStorage.setItem("${prefix}depensesDetail", JSON.stringify([
        {id: 42, nom: "<b>Énergie</b>", montant: 30, date: "03/02/2026 10:15", categorie: "CB"},
        {id: 42, nom: "<b>Énergie</b>", montant: 30, date: "03/02/2026 10:15", categorie: "CB"}
      ]));
      localStorage.setItem("${prefix}epargneHistorique", JSON.stringify([{id: 44, mois: "2026-02", montant: 100}]));
      localStorage.setItem("${prefix}atelier", JSON.stringify([{id: 45, appareil: "iPhone", achat: 80, pieces: 15, vente: 120, date: "2026-02"}]));
      localStorage.setItem("${prefix}especes", "125");
      localStorage.setItem("${prefix}objectifRevenus", "1500");
      localStorage.setItem("${prefix}finance_objectifs_epargne", JSON.stringify([{id: 46, nom: "Vacances", emoji: "🌊", montant: 20, cible: 200}]));
      localStorage.setItem("${prefix}categoriesFinance", JSON.stringify(["Tests & café"]));
      localStorage.setItem("${prefix}finance_theme", "light");
    }
  `});
  await cdp("Page.navigate", {url});
  await until("document.getElementById('finance-shell') && document.getElementById('finance-shell')?.inert === false");
  await browserTest("migration atomique, conservation, identifiants et libellés", `
    check(window.revenusDetail[0].moisBudget === "2026-02", "mois du salaire");
    check(window.depensesDetail.length === 2, "multiplicité");
    check(new Set([window.revenusDetail[0], ...window.depensesDetail].map(r => r.id)).size === 3, "identifiants");
    check(JSON.parse(localStorage.getItem("${prefix}depensesDetail")).every(r => r.id === 42), "source intacte");
    check(window.especes === 125 && window.atelier.length === 1 && window.epargneHistorique.length === 1, "données");
    check(window.objectifsEpargne.length === 1 && window.categoriesPersonnalisees[0] === "Tests & café", "préférences");
    window.moisSelectionne = "2026-02";
    refreshApp();
    check(document.getElementById("depensesCBPage").textContent.includes("<b>Énergie</b>"), "texte échappé");
    window.testIds = window.depensesDetail.map(r => r.id);
    await financeStore.write({objectifRevenus: "1600"});
  `);
  const ids = await evaluate("window.testIds");
  await cdp("Page.reload");
  await until("document.getElementById('finance-shell') && document.getElementById('finance-shell')?.inert === false");
  assert.deepEqual(await evaluate("window.depensesDetail.map(r => r.id)"), ids);
  assert.equal(await evaluate("financeStore.getItem('objectifRevenus')"), "1600");
  console.log("OK rechargement IndexedDB et stabilité des identifiants");

  await browserTest("sauvegarde AES-GCM, intégrité, fusion et point local", `
    const password = "phrase de test synthétique";
    const original = financeStore.snapshot();
    const envelope = JSON.parse(await encryptFinance(original, password));
    check(envelope.version === 2 && !JSON.stringify(envelope).includes("Salaire"), "enveloppe");
    const roundtrip = await decryptFinance(envelope, password);
    check(canonicalFinance(roundtrip) === canonicalFinance(original), "aller-retour");
    let failures = 0;
    for (const [file, phrase] of [[envelope, "erronée"], [{...envelope, ciphertext:
      (envelope.ciphertext[0] === "A" ? "B" : "A") + envelope.ciphertext.slice(1)}, password]]) {
      try { await decryptFinance(file, phrase); } catch { failures++; }
    }
    check(failures === 2, "échec d’authentification");
    const [existing] = JSON.parse(original.depensesDetail);
    const incoming = {depensesDetail: JSON.stringify([{...existing, montant: 31},
      {...existing, id: financeId()}]), objectifRevenus: "900"};
    const merged = mergeFinance(original, incoming);
    check(merged.added === 2 && merged.conflicts === 2 && merged.values.objectifRevenus === "1600", "fusion");
    check(mergeFinance(merged.values, incoming).added === 0, "fusion répétée");
    await financeStore.write(merged.values, true);
    check(canonicalFinance(await financeStore.checkpoint()) === canonicalFinance(original), "point antérieur");
    await financeStore.write(original);
    refreshApp();
  `);

  await browserTest("imports Apple et CSV, validation et multiplicité", `
    const line = "03/02/2026 10:15|Paiement|<b>Énergie</b>|30,00 €|";
    const rows = parseImportFinance([line, line, line].join("\\n"), "apple");
    check(importCandidatesFinance(rows, "apple", "").length === 1, "doublons historiques");
    const csv = 'date;libelle;montant\\n2026-02-04;"salaire; prime";+42,30\\n05/02/2026;Prélèvement;-9,99';
    const bank = parseImportFinance(csv, "fortuneo");
    check(bank[0].credit && bank[0].nom === "salaire; prime" && !bank[1].credit, "CSV");
    check(parseImportFinance(csv, "credit-mutuel").length === 2, "CSV Crédit Mutuel");
    let rejected = 0;
    for (const bad of [line.replace("03/02", "31/02"), line.replace("30,00", "30 € surprise"), line + "|extra"]) {
      try { parseImportFinance(bad, "apple"); } catch { rejected++; }
    }
    check(rejected === 3, "rejet des fichiers invalides");
    importTransactionsCB();
    const transfer = new DataTransfer();
    transfer.items.add(new File([line + "\\n" + line + "\\n" + line], "operations.txt"));
    document.querySelector("#finance-import input[type=file]").files = transfer.files;
    document.querySelector("#finance-import").requestSubmit();
  `);
  await until("Boolean(document.getElementById('finance-apply-import'))");
  await evaluate("document.getElementById('finance-apply-import').click()");
  await until("window.depensesDetail.length === 3 && document.getElementById('appModal').classList.contains('hidden')");
  console.log("OK aperçu, confirmation et import réel du fichier");

  await browserTest("multi-comptes, échéances et rapprochement", `
    const first = {id: financeId(), nom: "Compte A", date: "2026-02-01", solde: 1000};
    const second = {id: financeId(), nom: "Compte B", date: "2026-02-01", solde: 200};
    const schedule = {id: financeId(), nom: "Énergie", date: "2026-01-31", montant: 30, compteId: first.id, mensuelle: true};
    const operation = {id: financeId(), nom: "Énergie", date: "2026-02-27", mois: "2026-02", montant: 30,
      compteId: first.id, type: "CB", categorie: "Maison"};
    const expected = occurrenceFinance(schedule, "2026-02");
    check(expected === "2026-02-28", "dernier jour");
    check(forecastFinance(first, expected, [schedule], [], [operation]) === 940, "solde avant rapprochement");
    await financeStore.write({finance_comptes: JSON.stringify([first, second]), finance_echeances: JSON.stringify([schedule])});
    window.depensesDetail.push(operation);
    await saveAll();
    window.moisSelectionne = "2026-02";
    refreshApp();
    check(document.querySelectorAll("#finance-balances li").length === 2, "deux comptes");
    check(reconcileCandidatesFinance(schedule, expected, window.depensesDetail).length === 1, "candidat");
    showFinanceReconciliation(schedule, expected);
    document.querySelector("#finance-matches button").click();
    await financeStore.settled();
    check(forecastFinance(first, expected, [schedule], [], window.depensesDetail) === 970, "solde rapproché");
    check(forecastFinance(second, expected, [schedule], [], window.depensesDetail) === 200, "isolation");
    check(recurringFinance(["01","02","03"].map(month => ({...operation, date: "2026-" + month + "-27"}))).length === 1, "récurrence");
  `);

  await browserTest("prévision budgétaire et exception dans le calendrier", `
    const schedules = financeSchedules();
    const variable = {id: financeId(), nom: "Électricité test", compteId: String(financeAccounts()[0].id),
      date: "2026-02-11", nature: "variable", montant: 50, mensuelle: true};
    await financeStore.write({finance_echeances: JSON.stringify([...schedules, variable])});
    refreshApp();
    balanceCalendar.month = "2026-02";
    balanceCalendar.monthDay = "2026-02-11";
    renderBalanceMonthly();
    [...document.querySelectorAll("#finance-calendar button")].find(row => row.textContent.includes(variable.nom)).click();
    [...document.querySelectorAll("#balance-occurrence-detail button")].find(button => button.textContent === "Cette échéance").click();
    const form = document.getElementById("finance-planner-form");
    form.elements.date.value = "2026-02-12";
    form.elements.montant.value = "68";
    form.elements.confirmee.checked = true;
    form.requestSubmit();
    await financeStore.settled();
    check(financeSchedules().find(row => row.id === variable.id).exceptions["2026-02-11"].montant === 68, "exception enregistrée");
    balanceCalendar.monthDay = "2026-02-12";
    renderBalanceMonthly();
    [...document.querySelectorAll("#finance-calendar button")].find(row => row.textContent.includes(variable.nom)).click();
    check(document.getElementById("balance-occurrence-detail").textContent.includes("Confirmée"), "statut visible");
    closeModal();
    const envelope = JSON.parse(await encryptFinance(financeStore.snapshot(), "séance de test prévision"));
    const decoded = await decryptFinance(envelope, "séance de test prévision");
    check(JSON.parse(decoded.finance_echeances).find(row => row.id === variable.id).exceptions["2026-02-11"].date
      === "2026-02-12", "exception dans la sauvegarde chiffrée");
    editFinanceScenario();
    const simulation = document.getElementById("finance-planner-form");
    simulation.elements.compteId.value = variable.compteId;
    simulation.elements.date.value = budgetDateOffset(getDateAujourdhui(), 1);
    simulation.elements.montant.value = "75";
    simulation.requestSubmit();
    for (let attempt = 0; attempt < 30 && !document.getElementById("finance-scenario-status").textContent; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    check(document.getElementById("finance-scenario-status").textContent.includes("Simulation active"), "simulation visible");
    check(financeSchedules().length === schedules.length + 1, "simulation temporaire");
    closeModal();
    clearFinanceScenario();
  `);

  await browserTest("création d’un financement, compteur, échéancier et Intelligence", `
    const account = financeAccounts()[0];
    editFinanceSchedule(null,null,"credit");
    const form = document.getElementById("finance-planner-form");
    check(form.elements.nature.value === "credit" && form.elements.frequence.value === "mensuelle", "formulaire prérempli");
    form.elements.nom.value = "Financement test";
    form.elements.compteId.value = String(account.id);
    form.elements.montant.value = "55";
    form.elements.date.value = "2026-02-28";
    form.elements.fin.value = "2026-04-28";
    form.requestSubmit();
    for (let attempt = 0; attempt < 30 && !document.getElementById("finance-credits").textContent.includes("Financement test"); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    check(document.getElementById("finance-credits").textContent.includes("0 / 3"), "compteur initial");
    window.depensesDetail.push({id: financeId(), nom: "Financement test", montant: 55, date: "2026-02-28",
      mois: "2026-02", compteId: String(account.id), type: "CB"});
    await saveAll();
    refreshApp();
    document.querySelector("#finance-credits li button").click();
    document.querySelector("#finance-credit-primary button").click();
    check(document.querySelectorAll("#finance-credit-installments li").length === 3, "trois mensualités");
    document.querySelector("#finance-credit-installments li button").click();
    document.querySelector("#finance-matches li button").click();
    for (let attempt = 0; attempt < 30 && !document.getElementById("finance-credits").textContent.includes("1 / 3"); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    check(document.getElementById("finance-credits").textContent.includes("1 / 3"), "compteur après rapprochement");
    check(document.getElementById("finance-insights").textContent.includes("2 échéance(s) passée(s)"), "alerte mensuelle");
  `);

  if (beta) {
    const before = await evaluate("financeStore.snapshot()");
    await browserTest("formulaire unique, dates en fiche, reprise 6/24 et recherche du financement", `
      const account = financeAccounts()[0];
      const day = getDateAujourdhui();
      const field = id => document.getElementById(id);
      const save = async id => { field(id).click(); await financeStore.settled(); };
      openAddDepense(String(account.id));
      field("depenseNom").value = "Abonnement fictif 361";
      field("depenseMontant").value = "41";
      field("typeDepense").value = "fixe";
      field("depenseReference").checked = true;
      field("editDepenseCarte").value = "apple";
      await save("btnValidateDepense");
      const initial = window.depensesDetail.find(row => row.nom === "Abonnement fictif 361");
      check(initial?.referenceBudget && balanceAppleExpense(initial) && !initial.sourceImport,"référence et moyen de paiement indépendant");
      const tomorrow = budgetDateOffset(day,1);
      modifierDepense(window.depensesDetail.indexOf(initial),updated => showBalanceExpense(updated),true);
      field("depensePremierPaiement").value = tomorrow;
      await save("btnSaveDepense");
      const plan = financeSchedules().find(row => row.referenceBudgetId === String(initial.id));
      const dateText = balanceFormatDate(tomorrow);
      check(plan && field("balance-expense-detail").textContent.includes(dateText) &&
        financeDate(window.depensesDetail.find(row => row.id === initial.id)) === "","date du plan visible séparément");
      check(balanceCalendarEvents(tomorrow,tomorrow).filter(row => row.title === initial.nom).length === 1,"actualisation immédiate");
      modifierDepense(window.depensesDetail.findIndex(row => row.id === initial.id));
      const moved = budgetDateOffset(day,2);
      field("depensePremierPaiement").value = moved;
      await save("btnSaveDepense");
      const changed = financeSchedules().filter(row => row.referenceBudgetId === String(initial.id));
      check(changed.length === 1 && changed[0].id === plan.id && changed[0].date === moved,"modification sans seconde règle");
      const originalConfirm = window.confirm;
      window.confirm = () => true;
      modifierDepense(window.depensesDetail.findIndex(row => row.id === initial.id));
      field("depenseRepeter").checked = false;
      await save("btnSaveDepense");
      window.confirm = originalConfirm;
      check(financeSchedules().find(row => row.id === plan.id).arret === day &&
        window.depensesDetail.some(row => row.id === initial.id),"arrêt et référence conservée");
      openExpenseEditor(null,{financing:true,compteId:String(account.id)});
      field("depenseNom").value = "Portable fictif 361";
      field("depenseMontant").value = "50.31";
      field("depensePremierPaiement").value = "2026-01-15";
      const form = field("balance-expense-editor");
      form.elements.creditTotal.value = "24";
      form.elements.creditPaid.value = "6";
      form.elements.creditRef.value = "2026-06-15";
      form.elements.creditLender.value = "Prêteur fictif";
      await save("btnValidateDepense");
      const loan = financeSchedules().find(row => row.nom === "Portable fictif 361");
      const details = budgetCreditDetails(loan,window.depensesDetail,day,financeDate);
      check(details.paid === 6 && details.remaining === 18 && details.openCents === 90558 && loan.fin === "2027-12-15","reprise 6/24");
      check(!budgetActualRows([],window.depensesDetail,financeDate).some(row => row.name === loan.nom),"aucun débit synthétique");
      check(balanceSearchOperations(balanceOperationCatalog(),"preteur fictif","",false).length === 1,"recherche par prêteur");
      showSection("credits");
      field("finance-credit-horizon").value = "all";
      field("finance-credit-horizon").dispatchEvent(new Event("change"));
      showFinanceCreditDetails(loan);
      check(field("finance-credit-detail").textContent.includes("Non renseigné") && field("finance-credit-release").querySelector("svg"),"capital inconnu et escalier");
      const backup = await decryptFinance(JSON.parse(await encryptFinance(financeStore.snapshot(),"secret fictif 361")),"secret fictif 361");
      check(JSON.parse(backup.finance_echeances).find(row => row.id === loan.id)?.financement.reprise.nombre === 6,"chiffrement des données du crédit");
      closeModal();
    `);
    if (process.env.FINANCE_SCREENSHOTS) {
      await until("Number(getComputedStyle(document.getElementById('toast')).opacity) < 0.01");
      await mkdir(process.env.FINANCE_SCREENSHOTS,{recursive:true});
      await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
      for (const section of ["credits","depenses"]) {
        await evaluate(`showSection("${section}"); document.activeElement.blur()`);
        const capture = await cdp("Page.captureScreenshot",{format:"png"});
        await writeFile(join(process.env.FINANCE_SCREENSHOTS,"3f61-" + section + "-iphone.png"),Buffer.from(capture.data,"base64"));
        if (section === "credits") {
          await evaluate("document.getElementById('finance-credit-release').scrollIntoView({block:'center',behavior:'instant'})");
          const chart = await cdp("Page.captureScreenshot",{format:"png"});
          await writeFile(join(process.env.FINANCE_SCREENSHOTS,"3f61-budget-libere-iphone.png"),Buffer.from(chart.data,"base64"));
        }
      }
      await cdp("Emulation.clearDeviceMetricsOverride");
    }
    await cdp("Page.reload");
    await until("document.getElementById('finance-shell')?.inert === false");
    await browserTest("reprise du crédit et arrêt de programmation relus dans IndexedDB", `
      const planned = financeSchedules().find(row => row.nom === "Abonnement fictif 361");
      const loan = financeSchedules().find(row => row.nom === "Portable fictif 361");
      check(planned?.arret && loan?.financement.reprise.nombre === 6 &&
        window.depensesDetail.some(row => String(row.id) === loan.referenceBudgetId),"liens persistants");
    `);
    await browserTest("3F.6.2 · groupe de quatre prêts, budget et échéances inchangés", `
      const loan=financeSchedules().find(s=>s.nom==="Portable fictif 361");
      const contracts=[1,2,3,4].map(i=>({...loan,id:"fic-"+i,referenceBudgetId:null,nom:"Prêt fictif "+i,
        financement:{...loan.financement,capital:30000,restant:20000,dateRestant:getDateAujourdhui()}}));
      await financeStore.write({finance_echeances:JSON.stringify(contracts),finance_groupes:"[]"});
      refreshApp();
      const before=financeStore.getItem("finance_echeances"),budget=calculTotalDepensesMois();
      editCreditGroup();
      const form=document.querySelector("#finance-planner-form");
      form.elements.nom.value="Maison fictive";
      form.querySelectorAll("input[type=checkbox]").forEach(box=>box.click());
      await form.onsubmit({preventDefault(){}});
      check(creditGroups()[0]?.members.length===4,"groupe");
      check(before===financeStore.getItem("finance_echeances")&&budget===calculTotalDepensesMois(),"aucun impact");
      const box=document.querySelector("#finance-credits details");
      check(!box.open && box.textContent.includes("33,33%"),"capital pondéré");
      box.open=true;
      box.querySelector(":scope > div > button").click();
      check(document.getElementById("finance-credit-detail"),"fiche du prêt");
      closeModal();
      const sort=document.getElementById("credit-sort");
      for(const opt of sort.options){sort.value=opt.value;await sort.onchange()}
      const move=document.getElementById("credit-move");
      await move.onclick();
      await document.querySelector(".credit-group .credit-tools button:last-child").onclick();
      await financeStore.snapshot();
      await move.onclick();
      showSection("credits");
    `);
    await cdp("Page.reload");
    await until("document.getElementById('finance-shell')?.inert === false");
    await browserTest("3F.6.2 · tri persistant, sauvegarde chiffrée, restauration et alertes", `
      check(creditGroups()[0]?.members[0]==="fic-2" && creditPrefs().mode==="manual","ordre relu");
      const snapshot=financeStore.snapshot();
      const restored=await decryptFinance(JSON.parse(await encryptFinance(snapshot,"secret fictif 362")),"secret fictif 362");
      await financeStore.restore(snapshot,restored); refreshApp();
      check(creditGroups()[0].members.length===4,"restauration");
      for(const button of document.querySelectorAll("#finance-insights button,#balance-insight-summary button")){
        button.click();check(document.getElementById("insight-detail"),"ouverture");closeModal();
      }
      check(canonicalFinance(snapshot)===canonicalFinance(financeStore.snapshot()),"consultation seule");
      showSection("credits");
    `);
    if(process.env.CAPTURES_362){
      await mkdir("docs/3f62",{recursive:true});
      await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
      for(const section of ["credits","intelligence"]){
        await evaluate("showSection('"+section+"')");
        await new Promise(resolve=>setTimeout(resolve,450));
        const capture=await cdp("Page.captureScreenshot",{format:"png"});
        await writeFile("docs/3f62/"+section+".png",Buffer.from(capture.data,"base64"));
      }
      await cdp("Emulation.clearDeviceMetricsOverride");
    }
    await browserTest("3F.6.2 · retrait, dissociation et suppression sans perte", `
      const before=financeStore.getItem("finance_echeances");
      editCreditGroup(creditGroups()[0]);
      const form=document.getElementById("finance-planner-form");
      form.querySelector("input[type=checkbox]").click();
      await form.onsubmit({preventDefault(){}});
      check(creditGroups()[0].members.length===3,"retrait");
      editCreditGroup(creditGroups()[0]);
      document.querySelectorAll("#finance-planner-form button")[1].click();
      await document.getElementById("balance-delete-form").onsubmit({preventDefault(){}});
      check(!creditGroups().length&&before===financeStore.getItem("finance_echeances"),"suppression sans perte");
    `);
    await browserTest("3F.6.2 · alertes explicables, simulation et confirmation sans débit", `
      const today=getDateAujourdhui(),bank=financeAccounts()[0],date=budgetDateOffset(today,-1);
      const s={id:"fin362",nom:"Prêt test",compteId:bank.id,date,fin:date,frequence:"mensuelle",nature:"credit",
        montant:80,financement:{type:"auto",nombre:1,reprise:{nombre:0,date}}};
      const next=budgetDateOffset(today,5);
      const ending={...s,id:"fin363",nom:"Prêt à terme",date:next,fin:next};
      const exp=[1,2,3].map(i=>({id:"recur"+i,nom:"Abonnement test",compteId:bank.id,montant:14,type:"variable",
        date:new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7)-i,1)).toISOString().slice(0,10)}));
      const variable={id:"var362",nom:"Variable test",compteId:bank.id,nature:"variable",montant:10,date:today};
      exp.push({id:"posted",nom:"Variable test",compteId:bank.id,type:"variable",montant:100,date:today,rapprochement:budgetOccurrenceKey(variable,today)});
      const rules=[s,ending,variable,{...variable,id:"joint362",nom:"Commune test",commun:true,compteId:""}];
      await financeStore.write({finance_echeances:JSON.stringify(rules),finance_comptes:JSON.stringify([{...bank,date:budgetDateOffset(today,-7),solde:20}]),
        depensesDetail:JSON.stringify(exp),objectifDepenses:"1"});
      refreshApp();
      const button=kind=>document.querySelector("#section-intelligence [data-insight="+kind+"] button");
      for(const kind of ["variance","limit","repeat","ending","foyer","overdraft","installments"]){
        check(button(kind),"absente "+kind);button(kind).click();
        check(document.getElementById("insight-detail").children.length,"fiche "+kind);
        if(kind==="overdraft"){
          const simulate=[...document.querySelectorAll("#insight-detail button")].find(b=>b.textContent.includes("Simuler"));
          simulate.click();
          const field=document.querySelector("#modalContent input");field.value=200;field.oninput();
          check(document.querySelector("#modalContent output").textContent.includes(bank.nom),"simulation");
        }
        closeModal();
      }
      const before=financeStore.snapshot();
      const original=window.confirm;window.confirm=()=>true;
      button("installments").click();
      await [...document.querySelectorAll("#insight-detail button")].find(b=>b.textContent.includes("sans débit")).onclick();
      window.confirm=original;closeModal();
      check(!button("installments")&&button("overdraft"),"seule l’alerte résolue disparaît");
      check(before.depensesDetail===financeStore.getItem("depensesDetail")&&before.finance_comptes===financeStore.getItem("finance_comptes"),"aucun débit");
      await financeStore.write({finance_echeances:JSON.stringify([...financeSchedules(),{...variable,id:"rec362",nom:exp[0].nom,frequence:"mensuelle",montant:14}])});
      refreshApp();
      check(!button("repeat"),"règle déjà programmée");
    `);
    await evaluate(`financeStore.restore(financeStore.snapshot(), ${JSON.stringify(before)}).then(() => {refreshApp(); showSection("resume");})`);
  }

  await browserTest("3F.6.3 · dépense de 1 €, annulation, double appui et listes filtrées", `
    const date=getDateAujourdhui(), month=date.slice(0,7);
    const row={id:363001,nom:"Test suppression",montant:1,type:"variable",date,mois:month};
    const before=balanceExpenseTotal(balanceExpenseRows({month,kind:"variable"}));
    await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,row])});
    refreshApp();
    check(balanceExpenseTotal(balanceExpenseRows({month,kind:"variable"}))===before+100,"un euro dans le budget");
    const detail=()=>{
      const list=document.getElementById("balance-expense-list");
      [...list.querySelectorAll("button")].find(b=>b.textContent.includes(row.nom)).click();
      [...document.querySelectorAll("#balance-expense-more button")].find(b=>b.textContent==="Supprimer").click();
    };
    openBalanceExpenseList({kind:"variable",month});
    detail();
    document.querySelector("#balance-delete-form button[type=button]").click();
    check(window.depensesDetail.some(item=>item.id===row.id),"annulation sans écriture");
    openBalanceExpenseList({kind:"variable",month});
    detail();
    const form=document.getElementById("balance-delete-form");
    const a=form.onsubmit({preventDefault(){}}), b=form.onsubmit({preventDefault(){}});
    await Promise.all([a,b]);
    check(!window.depensesDetail.some(item=>item.id===row.id) && !document.getElementById("balance-expense-list").textContent.includes(row.nom),"liste actualisée");
    check(balanceExpenseTotal(balanceExpenseRows({month,kind:"variable"}))===before,"budget actualisé");
    const envelope=JSON.parse(await encryptFinance(financeStore.snapshot(),"secret fictif 363"));
    const backup=await decryptFinance(envelope,"secret fictif 363");
    check(!JSON.parse(backup.depensesDetail).some(item=>item.id===row.id),"sauvegarde postérieure");
    closeModal();
  `);
  await cdp("Page.reload");
  await until("document.getElementById('finance-shell')?.inert === false");
  await browserTest("3F.6.3 · suppression persistante et erreur visible depuis les résultats", `
    check(!window.depensesDetail.some(item=>item.id===363001),"suppression relue depuis IndexedDB");
    const date=getDateAujourdhui();
    const row={id:financeId(),nom:"Test recherche 363",montant:1,type:"variable",date,mois:date.slice(0,7)};
    const before=financeStore.snapshot();
    await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,row])});refreshApp();
    const erase=()=>{
      balanceSearchOperations(balanceOperationCatalog(),"test recherche 363","",false)[0].open();
      [...document.querySelectorAll("#balance-expense-more button")].find(b=>b.textContent==="Supprimer").click();
      return document.getElementById("balance-delete-form");
    };
    let form=erase();
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){
      if (key==="current") this.transaction.abort();
      return original.call(this,value,key);
    };
    const operation=form.onsubmit({preventDefault(){}});
    closeModal();
    check(!document.getElementById("appModal").classList.contains("hidden"),"fermeture bloquée pendant l’écriture");
    await operation;
    check(form.querySelector("[role=alert]").textContent.includes("Aucune donnée") && window.depensesDetail.some(item=>item.id===row.id),
      "erreur visible, ligne intacte");
    IDBObjectStore.prototype.put=original;
    await form.onsubmit({preventDefault(){}});
    check(!window.depensesDetail.some(item=>item.id===row.id),"nouvelle tentative réussie");
    confirmBalanceDeletion({key:"depensesDetail",id:row.id,name:row.nom});
    check(document.querySelector("#balance-delete-form [role=alert]").textContent.includes("introuvable") &&
      document.querySelector("#balance-delete-form button[type=submit]").disabled,"identifiant absent expliqué");
    closeModal();
    await financeStore.restore(financeStore.snapshot(),before);refreshApp();
  `);
  if (process.env.FINANCE_SCREENSHOTS) {
    await mkdir(process.env.FINANCE_SCREENSHOTS,{recursive:true});
    await cdp("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await evaluate(`(async()=>{const row={id:"capture363",nom:"Test suppression",montant:1,type:"variable",
      referenceBudget:true}; await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,row])});
      refreshApp(); supprimerDepense(row);})()`);
    const capture = await cdp("Page.captureScreenshot",{format:"png"});
    await writeFile(join(process.env.FINANCE_SCREENSHOTS,"suppression-iphone.png"),Buffer.from(capture.data,"base64"));
    await evaluate("document.getElementById('balance-delete-form').onsubmit({preventDefault(){}})");
    await cdp("Emulation.clearDeviceMetricsOverride");
  }
  const beforeRevisionConflict = await evaluate("financeStore.snapshot()");
  await browserTest("3F.6.3 · conflit réel de révision sans modification du cache mémoire", `
    const row={id:"conflict363",nom:"Dépense conflit fictif",type:"variable",montant:1};
    await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,row])});
    refreshApp();
    supprimerDepense(row);
    await new Promise((ok,fail)=>{
      const request=indexedDB.open(financeBetaDatabase);
      request.onerror=fail;
      request.onsuccess=()=>{
        const db=request.result, tx=db.transaction("state","readwrite"), store=tx.objectStore("state");
        const read=store.get("current");
        read.onsuccess=()=>store.put({...read.result,revision:read.result.revision+1},"current");
        tx.oncomplete=()=>{db.close();ok()};
        tx.onabort=fail;
      };
    });
    const form=document.getElementById("balance-delete-form");
    await form.onsubmit({preventDefault(){}});
    check(form.querySelector("[role=alert]").textContent.includes("autre fenêtre") &&
      JSON.parse(financeStore.snapshot().depensesDetail).some(item=>item.id===row.id) &&
      window.depensesDetail.some(item=>item.id===row.id),"donnée intacte et conflit explicite");
  `);
  await cdp("Page.reload");
  await until("document.getElementById('finance-shell')?.inert === false");
  await evaluate(`(async()=>{if (!window.depensesDetail.some(row=>row.id==="conflict363")) throw Error("effacement persistant");
    await financeStore.restore(financeStore.snapshot(),${JSON.stringify(beforeRevisionConflict)});refreshApp();})()`);
  await browserTest("3G · objectifs, commandes circulaires, analyses et compteur commun", `
    showSection("resume");
    check(!document.querySelector("#section-resume .balance-brand"),"en-tête compact");
    document.querySelector('[data-objective="objectifRevenus"] .balance-objective-amount').click();
    check(document.querySelector(".section.active").id==="section-revenus","montant interactif");
    const month=document.querySelector("#balance-income-chart button");
    if (month) { month.click(); check(document.querySelector('#balance-income-chart [aria-pressed="true"]'),"mois sélectionné"); }
    showSection("settings"); document.getElementById("balance-goal-settings").click();
    check(document.querySelector("#finance-planner-form input[name=objectifDepenses]"),"objectifs centralisés"); closeModal();
    showSection("depenses");
    check(document.querySelectorAll("#balance-expense-budget-status dt").length===3,"trois états séparés");
    const search=document.querySelector("#section-depenses button[data-continuity-icon=search]");
    const bounds=search.getBoundingClientRect();
    check(bounds.width>=44 && bounds.width===bounds.height && getComputedStyle(search).borderRadius==="50%","action circulaire");
    check(getComputedStyle(search.querySelector("svg")).color==="rgb(212, 183, 125)","loupe champagne");
    showSection("analyses");
    check(document.getElementById("analysis-expenses").children.length || document.getElementById("analysis-expenses").textContent,"série des dépenses");
    showSection("intelligence");
    check(document.getElementById("insight-counts").textContent===document.getElementById("balance-insight-summary").textContent,"mêmes compteurs");
    document.querySelector('[data-insight-filter="Risque financier"]').click();
    check([...document.querySelectorAll("#finance-insights [data-level]")].every(row=>row.dataset.level==="Risque financier" || row.hidden),"filtre des risques");
    document.querySelector('[data-insight-filter=""]').click();
    showSection("resume");
  `);
  const beforeDesignRemovals = await evaluate("financeStore.snapshot()");
  await browserTest("3G · suppressions depuis les fiches et l’historique", `
    const date=getDateAujourdhui(), month=date.slice(0,7);
    const bank=financeAccounts()[0], extra={id:"3g-empty-account",nom:"Compte fictif vide",usage:"courant",date,solde:0};
    const revenue={id:"3g-income",nom:"Revenu fictif 3G",date,mois:month,moisBudget:month,montant:19};
    const saving={id:"3g-saving",type:"versement",mois:month,montant:8};
    const device={id:"3g-device",appareil:"Appareil fictif 3G",date:month,statut:"encours",achat:15,pieces:0,frais:0,vente:22};
    const cash={id:"3g-cash",type:"ajout",date,delta:100,solde:1000};
    const credit={id:"3g-credit",nom:"Crédit fictif 3G",compteId:String(bank.id),date,fin:date,frequence:"mensuelle",nature:"credit",montant:5};
    const transfer={id:"3g-transfer",nom:"Virement fictif 3G",source:String(bank.id),destination:extra.id,
      debit:date,credit:date,debite:false,credite:false,montant:4};
    const add=(key,row)=>JSON.stringify([...JSON.parse(financeStore.getItem(key)||"[]"), row]);
    await financeStore.write({revenusDetail:add("revenusDetail",revenue),
      epargneHistorique:add("epargneHistorique",saving),atelier:add("atelier",device),especes:"10",
      finance_cash_history:JSON.stringify([cash]),finance_comptes:add("finance_comptes",extra),
      finance_echeances:add("finance_echeances",credit),finance_virements:add("finance_virements",transfer)});
    refreshApp();
    const click=(root,label)=>[...document.querySelectorAll(root+" button")].find(button=>button.textContent.includes(label)).click();
    const verify=async(key,id)=>{
      const form=document.getElementById("balance-delete-form");
      check(form,"confirmation pour "+key);
      if (form.elements.confirm.required) form.elements.confirm.checked=true;
      await form.onsubmit({preventDefault(){}});
      check(!JSON.parse(financeStore.getItem(key)||"[]").some(row=>row.id===id),"écriture "+key);
    };
    modifierRevenu(revenue);
    document.getElementById("balance-delete-transaction").click();
    await verify("revenusDetail",revenue.id);
    supprimerEpargne(saving);
    await verify("epargneHistorique",saving.id);
    voirDetailsAppareil(window.atelier.findIndex(row=>row.id===device.id));
    document.getElementById("btnDeleteAppareil").click();
    await verify("atelier",device.id);
    showBalanceCashHistory(); click("#balance-cash-modal","Supprimer");
    await verify("finance_cash_history",cash.id);
    closeModal();
    showFinanceCreditDetails(credit); click("#finance-credit-detail","Supprimer le financement");
    await verify("finance_echeances",credit.id);
    editFinanceTransfer(transfer); click("#finance-planner-form","Supprimer le virement");
    await verify("finance_virements",transfer.id);
    editFinanceAccount(extra); click("#finance-planner-form","Supprimer le compte");
    await verify("finance_comptes",extra.id);
  `);
  await cdp("Page.reload");
  await until("document.getElementById('finance-shell')?.inert === false");
  await browserTest("3G · suppressions relues dans IndexedDB", `
    check(!Object.values(financeStore.snapshot()).some(value=>/"id":"3g-/.test(value)),"aucun enregistrement supprimé relu");
  `);
  await evaluate(`financeStore.restore(financeStore.snapshot(),${JSON.stringify(beforeDesignRemovals)}).then(()=>refreshApp())`);
  for (const width of [390, 1280]) {
    await cdp("Emulation.setDeviceMetricsOverride", {width, height: 900, deviceScaleFactor: 1, mobile: false});
    assert.equal(await evaluate("document.querySelector('#section-resume').scrollWidth <= document.querySelector('#section-resume').clientWidth + 1"), true);
  }
  console.log("OK tableau de bord sans débordement à 390 et 1280 px");

  await until("navigator.serviceWorker.getRegistration().then(registration => Boolean(registration?.active))");
  await cdp("Page.reload");
  await until("Boolean(navigator.serviceWorker.controller)");
  await cdp("Network.enable");
  await cdp("Network.emulateNetworkConditions", {offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0});
  await cdp("Page.reload");
  await until("document.getElementById('finance-shell') && document.getElementById('finance-shell')?.inert === false");
  assert.equal(await evaluate("financeAccounts().length"), 2);
  console.log("OK rechargement PWA hors ligne");

  await browserTest("conflit de révision sans écrasement", `
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("${beta ? "finance-plus-beta" : "finance-plus"}", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction("state", "readwrite");
        const store = tx.objectStore("state");
        const request = store.get("current");
        request.onsuccess = () => {
          const state = request.result;
          state.revision++;
          state.values.objectifRevenus = "1900";
          store.put(state, "current");
        };
        tx.oncomplete = resolve;
        tx.onabort = reject;
      });
      let failed = false;
      try { await financeStore.write({objectifRevenus: "999"}); } catch { failed = true; }
      check(failed && document.getElementById("finance-shell").inert, "conflit détecté");
      const persisted = await new Promise(resolve => {
        const request = db.transaction("state").objectStore("state").get("current");
        request.onsuccess = () => resolve(request.result.values.objectifRevenus);
      });
      check(persisted === "1900" && localStorage.getItem("${prefix}objectifRevenus") === "1500", "écritures préservées");
    } finally {
      db.close();
    }
  `);


  if (beta) {
    await evaluate('localStorage.setItem("objectifRevenus", "stable-intact")');
    await cdp("Page.navigate", {url: new URL("?demo=1", url).href});
    await until("typeof financeDemoMode !== 'undefined' && financeDemoMode && document.getElementById('finance-shell')?.inert === false");
    await browserTest("démonstration Beta hors ligne, réinitialisation et cloisonnement", `
      check(document.title === "Balance Beta", "nom PWA");
      check(!document.getElementById("finance-demo-tools").hidden, "indicateur de démonstration");
      check(await caches.has("financeplus-beta-v21"), "cache bêta");
      check(financeAccounts().some(account => account.nom === "Compte courant fictif"), "comptes de démonstration");
      check(document.getElementById("finance-credits").textContent.includes("Financement vélo fictif"), "crédit de démonstration");
      check(document.getElementById("finance-insights").textContent.includes("Risque de découvert"), "risque de démonstration");
      await financeStore.write({objectifRevenus: "666"});
      window.confirm = () => true;
      await resetFinanceDemo();
      check(financeStore.getItem("objectifRevenus") === "2250", "réinitialisation du jeu de données");
      check((await financeStore.checkpoint()).objectifRevenus === "666", "point de restauration");
      check(localStorage.getItem("objectifRevenus") === "stable-intact", "localStorage stable ignoré");
    `);
    await browserTest("identité PWA et nettoyage du seul cache bêta", `
      const manifest = await fetch("./manifest.json").then(response => response.json());
      check(manifest.id === "./finance-plus-beta" && manifest.name === "Balance Beta", "identité maintenue");
      check(manifest.start_url === "./index.html" && manifest.scope === "./", "périmètre existant");
      check(document.querySelector('link[rel="apple-touch-icon"]').getAttribute("href") === "icons/balance-180.png", "icône Apple");
      for (const icon of manifest.icons) {
        const image = new Image();
        image.src = icon.src;
        await image.decode();
        check(icon.sizes === image.naturalWidth + "x" + image.naturalHeight, "dimensions officielles");
      }
      check(!(await caches.has("financeplus-beta-v1")), "ancien cache retiré");
      check(await caches.has("financeplus-stable-fixture"), "cache étranger conservé");
    `);

    await browserTest("navigation, comptes, graphique, calendrier, masquage et actions rapides", `
      const total = document.getElementById("balance-total");
      const summaryIds = [...document.querySelectorAll("#section-resume .section-scroll > section")].map(node => node.getAttribute("aria-labelledby"));
      check(summaryIds.join() === ["balance-objectives-title", "balance-wealth-title", "balance-upcoming-title", "balance-chart-title", "balance-insights-title"].join(), "cinq cartes");
      const expected = financeAccounts().filter(balanceCurrentAccount).map(account =>
        financeProjection(account, getDateAujourdhui(), financeSchedules(), window.revenusDetail, window.depensesDetail).real).reduce((a,b) => a+b, 0);
      check(total.textContent === balanceMoney(expected), "solde courant uniquement");
      for (const days of [30, 60, 90]) {
        document.querySelector("[data-days='" + days + "']").click();
        check(balanceState.points.length === days + 1 && document.getElementById("balance-period-label").textContent === String(days), "horizon journalier");
      }
      inspectBalanceChart(2);
      check(balanceState.marker === 2 && document.querySelector("#balance-chart .balance-chart-marker"), "point actif");
      document.getElementById("balance-mask").click();
      check(total.textContent.includes("••••") && !document.querySelector("#balance-chart svg") && !document.querySelector("#balance-wealth-bar span"), "confidentialité");
      document.getElementById("balance-mask").click();
      document.querySelector(".balance-nav [data-section='calendrier']").click();
      check(document.querySelector("#section-calendrier").classList.contains("active"), "navigation Calendrier");
      check(document.querySelector("#balance-month-grid [data-date][aria-pressed='true']"), "jour sélectionné");
      document.querySelector(".balance-nav [data-section='plus']").click();
      check(document.querySelector("#section-plus button[onclick*=intelligence]"), "lien Intelligence");
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {bubbles: true, code: "Digit2", altKey: true}));
      check(document.querySelector("#section-comptes").classList.contains("active"), "raccourci Comptes");
      document.querySelector(".balance-quick").click();
      check(document.querySelectorAll("#balance-quick-actions button").length === 4, "menu rapide");
      document.getElementById("closeModalBtn").click();
      selectBalanceAccount("");
      selectBalanceHorizon(30);
      showSection("resume");
    `);

    await browserTest("virement interne, rapprochement des lignes importées et sauvegarde", `
      const source = financeAccounts().find(row => row.usage === "salaire");
      const destination = financeAccounts().find(row => row.usage === "variable");
      const today = getDateAujourdhui(), previous = budgetDateOffset(today, -1);
      const month = getMoisBudget();
      const names = {debit: "Débit bancaire fictif", credit: "Crédit bancaire fictif"};
      window.depensesDetail.push({id: financeId(), nom: names.debit, montant: 25, date: previous,
        mois: month, type: "CB", compteId: source.id});
      window.revenusDetail.push({id: financeId(), nom: names.credit, montant: 25, date: today,
        mois: month, moisBudget: month, compteId: destination.id});
      await saveAll();
      refreshApp();
      const sum = account => financeProjection(account, today, financeSchedules(), window.revenusDetail,
        window.depensesDetail, today).real;
      const before = [sum(source), sum(destination)];
      showSection("comptes");
      document.querySelector("[aria-labelledby=balance-transfers-title] .finance-panel-heading button").click();
      const form = document.getElementById("finance-planner-form");
      form.elements.nom.value = "Répartition test";
      form.elements.source.value = source.id;
      form.elements.destination.value = destination.id;
      form.elements.montant.value = "25";
      form.elements.debit.value = previous;
      form.elements.credit.value = today;
      form.requestSubmit();
      const wait = async predicate => {
        for (let attempt = 0; attempt < 50 && !predicate(); attempt++) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        check(predicate(), "enregistrement ou rendu");
      };
      const transferRow = () => [...document.querySelectorAll("#balance-transfers li")]
        .find(row => row.firstElementChild.textContent.includes("Répartition test"));
      const link = async label => {
        [...transferRow().querySelectorAll("button")].find(button => button.textContent === label).click();
        document.querySelector("#balance-transfer-matches li button").click();
        await wait(() => document.getElementById("appModal").classList.contains("hidden"));
      };
      await wait(transferRow);
      await link("Associer le débit");
      await link("Associer le crédit");
      check(sum(source) === before[0] && sum(destination) === before[1], "reclassement sans double comptage");
      check(financeExternal(window.depensesDetail).every(row => row.nom !== names.debit), "débit exclu des dépenses");
      check(financeExternal(window.revenusDetail).every(row => row.nom !== names.credit), "crédit exclu des revenus");
      const transfer = financeTransfers().find(row => row.nom === "Répartition test");
      check(transfer.debitId && transfer.creditId && transfer.debit !== transfer.credit, "deux lignes liées");
      const password = "phrase de vérification des virements";
      const decoded = await decryptFinance(JSON.parse(await encryptFinance(financeStore.snapshot(), password)), password);
      check(JSON.parse(decoded.finance_virements).some(row => row.id === transfer.id && row.creditId), "transfert sauvegardé");
      check(mergeFinance(financeStore.snapshot(), decoded).added === 0, "fusion sans duplication");
    `);

    await browserTest("assistant du salaire et ajustement de solde explicite", `
      const source = financeAccounts().find(row => row.usage === "salaire");
      showFinanceSalarySplit();
      const assistant = document.getElementById("balance-salary-form");
      assistant.elements.variableTarget.value = "450";
      assistant.elements.savingsTarget.value = "250";
      assistant.elements.reserve.value = "100";
      assistant.requestSubmit();
      check(document.getElementById("balance-salary-result").textContent.includes("Salaire reçu"), "cycle calculé");
      check(document.getElementById("balance-salary-result").querySelectorAll("li").length >= 11, "minima et budget affichés");
      const actions = document.querySelector("#balance-salary-actions button");
      check(Boolean(actions), "solution sûre à enregistrer");
      const previous = financeTransfers().length;
      actions.click();
      const wait = async predicate => {
        for (let attempt = 0; attempt < 50 && !predicate(); attempt++) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        check(predicate(), "enregistrement ou rendu");
      };
      await wait(() => financeTransfers().length > previous && document.getElementById("appModal").classList.contains("hidden"));
      check(financeTransfers().slice(previous).every(row => !row.debite && !row.credite), "propositions locales");
      showFinanceStatement(source);
      const form = document.getElementById("balance-statement-form");
      const date = form.elements.date.value;
      const initial = financeBankReconciliation(source, date, 0, financeFlowData()).calcule;
      const count = window.depensesDetail.length + window.revenusDetail.length;
      form.elements.solde.value = (initial - 1200) / 100;
      form.requestSubmit();
      check(document.getElementById("balance-statement-result").textContent.includes("Écart"), "écart signalé");
      window.confirm = () => true;
      [...document.querySelectorAll("#balance-statement-actions button")].find(button => button.textContent.includes("ajustement")).click();
      await wait(() => financeStatements().some(row => row.ajuste) && document.getElementById("appModal").classList.contains("hidden"));
      check(financeBankReconciliation(source, date, initial - 1200, financeFlowData()).calcule === initial - 1200, "écart résolu");
      check(window.depensesDetail.length + window.revenusDetail.length === count, "historique préservé");
      selectBalanceAccount("");
      showSection("resume");
    `);

    const legacy = JSON.parse(await readFile(new URL("./fixtures/finance-legacy-3d-synthetique.json", import.meta.url), "utf8"));
    const legacyExpression = JSON.stringify(legacy);
    const demoBaseline = await evaluate("financeStore.snapshot()");
    await browserTest("restauration complète du fichier volumineux sur base vide", `
      const legacy = ${legacyExpression};
      await financeStore.restore(financeStore.snapshot(), {});
      const prepared = await prepareFinanceMigration(financeStore.snapshot(), legacy);
      check(prepared.rows.length === 161, "10 + 133 + 14 + 3 + 1 lignes");
      check(prepared.rows.some(item => migrationPayment(item.row) === "Fortuneo" &&
        item.row.date === "2026-04-03" && item.row.heure === "09:14:00"), "dates françaises");
      check(prepared.rows.some(item => migrationPayment(item.row) === "Visa Classic" && item.row.heure === "09:14:00"), "dates ISO");
      const originalClick = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function() {
        const transfer = new DataTransfer();
        transfer.items.add(new File([JSON.stringify(legacy)], "finance-fictif.json", {type:"application/json"}));
        this.files = transfer.files;
        this.dispatchEvent(new Event("change"));
      };
      try { restaurerDepuisIcloud(); } finally { HTMLInputElement.prototype.click = originalClick; }
      for (let attempt = 0; attempt < 100 && !document.getElementById("migration-form"); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
      const form = document.getElementById("migration-form");
      check(form && form.elements.mode.value === "complete", "mode recommandé depuis le fichier local");
      check(document.getElementById("migration-review").hidden, "aucun tri manuel");
      form.requestSubmit();
    `);
    await until("document.getElementById('migration-outcome')?.textContent.includes('vérifiées')");
    await browserTest("lignes, montants, espèces et réimportation sans double comptage", `
      check(window.revenusDetail.length === 10 && window.depensesDetail.length === 133 &&
        window.epargneHistorique.length === 14 && window.atelier.length === 3, "volumes exacts");
      check(window.depensesDetail.filter(row => row.nom === "Courses fictives migration").length === 2, "achats similaires conservés");
      const d = window.depensesDetail.find(row => row.financeLegacyId === 31001.125);
      check(d.id.startsWith("finance-legacy-") && budgetExpenseAmount(d) === 41.82, "ID décimal et quote-part");
      check(window.depensesDetail.every(row => !row.compteId), "aucune affectation bancaire automatique");
      check(window.categoriesPersonnalisees.includes("🥕 Courses fictives"), "catégories personnalisées");
      check(window.especes === 53.42 && financeStore.getItem("objectifRevenus") === "1800.50" &&
        financeStore.getItem("objectifDepenses") === "1300" && financeStore.getItem("objectifEpargne") === "150", "scalaires restaurés");
      const previous = await financeStore.checkpoint();
      check(!Object.keys(previous).length, "point précédant l’écriture");
      const again = await prepareFinanceMigration(financeStore.snapshot(), ${legacyExpression});
      check(again.rows.every(row => row.processed), "identifiants reconnus");
      check(financeMigrationPayload(again, "fusion").added === 0, "réimportation sans duplication");
      check(canonicalFinance(again.snapshot) === canonicalFinance(financeMigrationPayload(again, "complete").values), "restauration identique");
    `);
    await cdp("Page.reload");
    await until("document.title === 'Balance Beta' && document.getElementById('finance-shell')?.inert === false");
    assert.equal(await evaluate("window.depensesDetail.length"), 133);
    assert.equal(await evaluate("window.especes"), 53.42);
    console.log("OK import volumineux conservé après rechargement");

    await browserTest("fusion prudente, solde de référence et annulation", `
      const legacy = ${legacyExpression};
      const snapshot = financeStore.snapshot();
      const modified = {depenses: [{...legacy.depenses[1], id: 70001.25}, {...legacy.depenses[1], id: 70002.25,
        date: " 03/04/2026 10:15 ", carte: "Visa Classic"}]};
      const candidate = await prepareFinanceMigration(snapshot, modified);
      check(candidate.rows[0].status === "identique" && candidate.rows[1].status === "similaire", "distinction des conflits");
      check(financeMigrationPayload(candidate, "fusion").added === 2, "conservation par défaut");
      check(financeMigrationPayload(candidate, "fusion", new Set([candidate.rows[0].id])).added === 1, "exception volontaire");
      await openFinanceMigration(modified);
      const form = document.getElementById("migration-form");
      form.elements.mode.value = "fusion";
      form.elements.mode[1].dispatchEvent(new Event("change", {bubbles:true}));
      check(!document.getElementById("migration-review").hidden, "revue facultative en fusion");
      closeModal();
      check(canonicalFinance(snapshot) === canonicalFinance(financeStore.snapshot()), "annulation sans écriture");
      await openFinanceMigration(modified);
      const fusion = document.getElementById("migration-form");
      fusion.elements.mode.value = "fusion";
      fusion.elements.mode[1].dispatchEvent(new Event("change", {bubbles:true}));
      document.getElementById("migration-ignore-identical").click();
      fusion.requestSubmit();
      for (let attempt = 0; attempt < 100 && !document.getElementById("migration-outcome"); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
      check(window.depensesDetail.length === 134 && document.getElementById("migration-outcome")?.textContent.includes("ignorées"), "fusion enregistrée et revue groupée");
      const mergedAgain = await prepareFinanceMigration(financeStore.snapshot(), modified);
      check(financeMigrationPayload(mergedAgain, "fusion").added === 0, "fusion idempotente et décisions mémorisées");
      const account = {id: "test-reference-3d", nom:"Compte d’essai", usage:"courant", date:"2026-04-05", solde:640};
      await financeStore.write({finance_comptes: JSON.stringify([account])});
      refreshApp();
      openFinanceMigrationFollowup();
      const assignment = document.getElementById("migration-assignment");
      assignment.elements.Fortuneo.value = account.id;
      assignment.requestSubmit();
      const started = Date.now();
      while (document.getElementById("appModal").dataset.busy === "true" && Date.now() - started < 2500) await new Promise(resolve => setTimeout(resolve, 10));
      check(window.depensesDetail.find(row => row.financeLegacyId === 31001.125).compteId === account.id, "affectation groupée facultative");
      check(window.depensesDetail.filter(row => migrationPayment(row) === "Swile").every(row => !row.compteId), "Swile non débité automatiquement");
      check(financeBankReconciliation(account, "2026-04-05", 64000, financeFlowData()).calcule === 64000, "référence sans double compte");
    `);

    await browserTest("remplacement partiel, liens bancaires et transaction interrompue", `
      const base = ${JSON.stringify(demoBaseline)};
      await financeStore.restore(financeStore.snapshot(), {...base, objectifRevenus: "0", especes: "0"});
      const before = financeStore.snapshot();
      const checkpoint = await financeStore.checkpoint();
      const prepared = await prepareFinanceMigration(before, ${legacyExpression});
      const result = financeMigrationPayload(prepared, "complete");
      check(result.values.finance_comptes === before.finance_comptes &&
        result.values.finance_echeances === before.finance_echeances &&
        result.values.finance_virements === before.finance_virements, "données Balance préservées");
      check(result.retained > 0 && result.warnings === 0, "liens protégés");
      check(result.values.objectifRevenus === "1800.50" && result.values.especes === "53.42", "remplacement des zéros");
      const nativePut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(value, key) {
        if (key === "current") throw Error("Échec fictif après création du point de retour");
        return nativePut.call(this, value, key);
      };
      let rejected = false;
      try { await financeStore.restore(before, result.values); } catch { rejected = true; }
      finally { IDBObjectStore.prototype.put = nativePut; }
      check(rejected && canonicalFinance(before) === canonicalFinance(financeStore.snapshot()), "ancienne base toujours visible");
      check(canonicalFinance(checkpoint) === canonicalFinance(await financeStore.checkpoint()), "point de retour intact après interruption");
      await openFinanceMigration(${legacyExpression});
      document.getElementById("migration-form").requestSubmit();
    `);
    await until("document.getElementById('migration-outcome')?.textContent.includes('conservées')");
    await evaluate("restaurerPointFinance()");
    await until("document.getElementById('finance-confirm-checkpoint')");
    await evaluate("document.getElementById('finance-confirm-checkpoint').click()");
    await until("document.getElementById('modalTitle').textContent === 'Point local restauré'");
    assert.equal(await evaluate("financeStore.getItem('objectifRevenus')"), "0");
    assert.equal(await evaluate("window.especes"), 0);
    await evaluate(`financeStore.restore(financeStore.snapshot(), ${JSON.stringify(demoBaseline)}).then(() => { closeModal(); refreshApp(); })`);
    console.log("OK retour au point local après remplacement complet");

    await browserTest("objectifs, alarmes, icônes et édition du registre d’épargne", `
      const snapshot = financeStore.snapshot();
      check(!document.querySelector("#section-resume .budget-card-new") &&
        !document.querySelector("#section-resume .balance-metrics"), "composants redondants retirés");
      showSection("resume");
      document.querySelector("[data-objective='objectifRevenus'] button").click();
      check(document.querySelector(".section.active").id === "section-revenus", "accès revenus");
      showSection("resume");
      document.querySelector("[data-objective='objectifDepenses'] button").click();
      check(document.querySelector(".section.active").id === "section-depenses", "accès dépenses");
      check(financeCategoryIcon("Impôts et taxes") !== financeCategoryIcon("Banque") &&
        financeCategoryIcon("Carburant") !== financeCategoryIcon("Automobile") &&
        financeCategoryIcon("Hôtel") !== financeCategoryIcon("Vacances"), "icônes distinctes");
      check(balanceObjectiveProgress(250, 100).progress === 100 && balanceObjectiveProgress(250, 100).remaining === -150 &&
        balanceObjectiveProgress(0, 0).percent === null, "bornes et objectif non défini");
      editBalanceObjectives();
      const form = document.getElementById("finance-planner-form");
      form.elements.objectifRevenus.value = "0";
      form.elements.objectifDepenses.value = "0.01";
      form.elements.objectifEpargne.value = "350";
      form.requestSubmit();
      for (let attempt = 0; attempt < 50 && !document.querySelector("[data-objective='objectifRevenus']").textContent.includes("non défini"); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
      check(document.querySelector("[data-objective='objectifRevenus']").textContent.includes("non défini") &&
        financeStore.getItem("objectifEpargne") === "350", "objectifs modifiés");
      await financeStore.write({epargneHistorique: JSON.stringify([...window.epargneHistorique,
        {id:"retrait-fictif-3d", montant:20, type:"retrait", mois:"2026-04", motif:"Motif fictif"}])});
      refreshApp();
      modifierEpargne(window.epargneHistorique.length - 1);
      const saving = document.getElementById("finance-planner-form");
      saving.elements.montant.value = "34.5";
      saving.elements.mois.value = "2026-03";
      saving.elements.motif.value = "Motif corrigé fictif";
      saving.requestSubmit();
      await financeStore.settled();
      const updated = JSON.parse(financeStore.getItem("epargneHistorique")).at(-1);
      check(updated.mois === "2026-03" && updated.montant === 34.5 && updated.motif === "Motif corrigé fictif" &&
        !Object.hasOwn(updated, "date"), "retrait édité sans date inventée");
      await financeStore.restore(financeStore.snapshot(), snapshot);
      closeModal();
      refreshApp();
      showSection("resume");
    `);

    await browserTest("Atelier attend la fin de l’écriture et garde l’erreur visible", `
      const originalWrite = financeStore.write;
      const originalToast = window.showToast;
      const notifications = [];
      window.showToast = message => notifications.push(message);
      let finish;
      financeStore.write = () => new Promise(resolve => { finish = resolve; });
      const operation = persistAtelier(window.atelier, "Succès fictif");
      check(notifications.length === 0, "pas de succès avant écriture");
      finish();
      await operation;
      check(notifications[0] === "Succès fictif", "succès après confirmation");
      financeStore.write = () => Promise.reject(Error("Écriture fictive refusée"));
      try {
        await persistAtelier(window.atelier, "Succès à exclure");
        check(notifications.length === 1 && document.getElementById("atelier-save-error").textContent.includes("refusée"), "erreur persistante");
      } finally {
        financeStore.write = originalWrite;
        window.showToast = originalToast;
        closeModal();
      }
    `);

    await browserTest("dépense planifiée, calendrier actualisé, exclusion et rétablissement", `
      const before = financeStore.snapshot();
      const originalMonth = getMoisBudget();
      const account = financeAccounts()[0];
      const future = budgetDateOffset(getDateAujourdhui(), 2);
      openAddDepense();
      document.getElementById("depenseNom").value = "Charge fixe fictive 3E";
      document.getElementById("depenseMontant").value = "7.89";
      document.getElementById("typeDepense").value = "fixe";
      document.getElementById("finance-transaction-account").value = String(account.id);
      document.getElementById("finance-transaction-date").value = future;
      document.getElementById("depenseRepeter").checked = true;
      document.getElementById("btnValidateDepense").click();
      for (let attempt = 0; attempt < 50 && !financeSchedules().some(row => row.nom.includes("3E")); attempt++) await new Promise(resolve => setTimeout(resolve, 10));
      await financeStore.settled();
      check(!budgetActualRows([],window.depensesDetail,financeDate).some(row => row.name.includes("3E")), "aucun faux débit");
      balanceCalendar.month = future.slice(0, 7);
      balanceCalendar.monthDay = future;
      balanceCalendar.week = balanceWeekStart(future);
      balanceCalendar.weekDay = future;
      refreshApp();
      const entry = () => [...document.querySelectorAll("#finance-calendar button")].find(row => row.textContent.includes("Charge fixe fictive 3E"));
      const button = label => {
        entry().click();
        return [...document.querySelectorAll("#balance-occurrence-detail button")].find(control => control.textContent === label);
      };
      const marker = scope => !document.querySelector(scope + " [data-date='" + future + "'] i").hidden;
      check(entry() && marker("#balance-month-grid") && marker("#balance-week"), "deux calendriers renseignés");
      const schedule = financeSchedules().find(row => row.nom.includes("3E"));
      const through = monthControlsFinance(future.slice(0, 7)).end;
      const project = () => financeProjection(account, through, financeSchedules(), window.revenusDetail, window.depensesDetail).forecast;
      const baseline = project();
      button("Ignorer ce mois-ci").click();
      await financeStore.settled();
      entry().click();
      check(document.getElementById("balance-occurrence-detail").textContent.includes("Exclue") && project() === baseline + 789, "trace et prévision hors exclusion");
      check(!balanceCalendarEvents(future, future).some(row => row.title.includes("3E") && row.due), "marqueur retiré de la source");
      button("Rétablir").click();
      await financeStore.settled();
      check(project() === baseline && marker("#balance-week") && !financeSchedules().find(row => row.id === schedule.id).exceptions[future], "rétablissement");
      await financeStore.restore(financeStore.snapshot(), before);
      selectBalanceMonth(originalMonth);
      closeModal();
    `);

    await browserTest("LEP, taux datés, crédit rapproché et simulation sans écriture bancaire", `
      const before = financeStore.snapshot();
      const today = getDateAujourdhui();
      const account = financeAccounts().find(row => row.lep);
      check(account && account.lep.taux[0].bps === 250, "taux fictif 2,5 %");
      showSection("epargne");
      const card = document.querySelector(".balance-lep-card");
      check(card && card.textContent.includes("Intérêts estimés") && card.textContent.includes("Capital actuel"), "carte LEP");
      const balance = target => financeProjection(target, today, financeSchedules(), window.revenusDetail, window.depensesDetail).real;
      const initial = balance(account);
      const credit = {id: financeId(), nom: "Crédit fictif d’intérêts", montant: 19.25, date: today, mois: today.slice(0,7),
        moisBudget: today.slice(0,7), compteId: String(account.id)};
      await financeStore.write({revenusDetail: JSON.stringify([...window.revenusDetail, credit])});
      refreshApp();
      const actual = balance(account);
      recordFinanceLEPInterest(account);
      const interest = document.getElementById("finance-planner-form");
      interest.elements.existing.value = credit.id;
      interest.elements.existing.dispatchEvent(new Event("change"));
      interest.requestSubmit();
      await financeStore.settled();
      check(balance(account) === actual && actual === initial + 1925 &&
        window.revenusDetail.filter(row => row.id === credit.id).length === 1, "crédit existant, sans doublon");
      check(Number(JSON.parse(financeStore.getItem("revenusDetail")).find(row => row.id === credit.id).lepAnnee) > 2000, "millésime bancaire");
      const persisted = canonicalFinance(financeStore.snapshot());
      openFinanceLEPSimulator(account, actual);
      const form = document.getElementById("lep-simulator");
      form.elements.mensuel.value = "100";
      form.elements.taux.value = "2.5";
      form.elements.duree.value = "5";
      form.requestSubmit();
      check(document.querySelectorAll(".balance-lep-graph progress").length === 6, "projection pluriannuelle");
      check(canonicalFinance(financeStore.snapshot()) === persisted, "simulation sans écritures");
      closeModal();
      const backup = await encryptFinance(financeStore.snapshot(), "montants LEP fictifs uniquement");
      const decoded = await decryptFinance(JSON.parse(backup), "montants LEP fictifs uniquement");
      check(JSON.parse(decoded.finance_comptes).some(row => row.lep?.taux[0].bps === 250), "sauvegarde du taux");
      await financeStore.restore(financeStore.snapshot(), before);
      refreshApp();
      showSection("resume");
    `);

    await browserTest("calendriers interactifs, années bissextiles et reprise d’une ancienne dépense", `
      const before = financeStore.snapshot();
      balanceCalendar.month = "2024-02";
      balanceCalendar.monthDay = "";
      renderBalanceMonthly();
      check(document.querySelector("#balance-month-grid [data-date='2024-02-29']"), "jour bissextile");
      balanceCalendar.month = "2026-12";
      renderBalanceMonthly();
      document.querySelector("#balance-month-grid [data-step='1']").click();
      check(balanceCalendar.month === "2027-01", "changement d’année");
      const grid = document.getElementById("balance-month-grid");
      grid.ontouchstart({touches: [{clientX: 120, clientY: 20}]});
      grid.ontouchend({changedTouches: [{clientX: 35, clientY: 22}]});
      check(balanceCalendar.month === "2027-02", "balayage horizontal");
      const today = getDateAujourdhui(), day = budgetDateOffset(today, 3);
      const account = financeAccounts().find(balanceCurrentAccount);
      const row = {id: financeId(), nom: "Ancienne charge commune fictive", date: day, mois: day.slice(0, 7),
        compteId: String(account.id), type: "fixe", montant: 41, commun: true, quotePart: 35};
      await financeStore.write({depensesDetail: JSON.stringify([...window.depensesDetail, row])});
      refreshApp();
      balanceCalendar.week = balanceWeekStart(day);
      balanceCalendar.weekDay = day;
      renderBalanceUpcoming(today);
      check(document.querySelectorAll("#balance-week [data-date]").length === 7 && balanceWeekStart("2027-01-03") === "2026-12-28", "semaine chevauchante");
      const list = document.getElementById("balance-upcoming");
      check(list.textContent.includes("Ancienne charge commune") && list.textContent.includes(balanceMoney(1435)), "quote-part 35 %");
      [...list.querySelectorAll("button")].find(node => node.textContent.includes(row.nom)).click();
      [...document.querySelectorAll("#balance-occurrence-detail button")].find(node => node.textContent === "Créer une règle associée").click();
      document.getElementById("finance-planner-form").requestSubmit();
      await financeStore.settled();
      check(window.depensesDetail.find(item => item.id === row.id)?.rapprochement, "lien ajouté sans recréer de transaction");
      check(balanceCalendarEvents(day, day).filter(item => item.title === row.nom).length === 1, "une seule occurrence");
      document.querySelector("#balance-week [data-step='1']").click();
      check(balanceCalendar.week === budgetDateOffset(balanceWeekStart(day), 7), "semaine suivante");
      document.querySelector("#balance-week [data-today]").click();
      check(balanceCalendar.weekDay === today, "retour à aujourd’hui");
      await financeStore.restore(financeStore.snapshot(), before);
      closeModal();
      refreshApp();
    `);

    await browserTest("achat de 4 000 € financé par le LEP, propriétés persistées et budget courant inchangé", `
      const before = financeStore.snapshot();
      const today = getDateAujourdhui(), date = budgetDateOffset(today, 2), anchor = budgetDateOffset(today, -1);
      const courant = {id: "courant-fictif-3f", nom: "Courant fictif", usage: "courant", date: anchor, solde: 800};
      const lep = {id: "lep-fictif-3f", nom: "LEP fictif", usage: "epargne", date: anchor, solde: 6000,
        lep: {banque: "Établissement fictif", taux: [{date: today.slice(0, 4) + "-01-01", bps: 250}],
          debut: {date: today.slice(0, 4) + "-01-01", cents: 600000}}};
      const comptes = [courant, lep];
      await financeStore.write({finance_comptes: JSON.stringify(comptes), especes: "500", finance_virements: "[]",
        finance_echeances: "[]", finance_rapprochements: "[]", revenusDetail: "[]", depensesDetail: "[]"});
      refreshApp();
      const purchase = {cents: 400000, savings: 400000, liquid: 0, date, debit: today, credit: budgetDateOffset(today, 1),
        compteId: courant.id, savingsId: lep.id, nom: "Véhicule fictif", category: "", exceptional: true};
      const initial = financeStore.snapshot();
      const result = financePurchaseResult(purchase);
      check(result.before.wealth === 730000 && result.after.wealth === 330000 && result.after.current === 80000 &&
        result.after.savings === 200000 && result.after.cash === 50000 && result.budgetImpact === 0, "cas obligatoire");
      const nominal = lepSavingsOverview(lep, 600000, today);
      const forecast = lepSavingsOverview(lep, 600000, today, [{date: purchase.debit, cents: -400000, actual: false}]);
      check(forecast.future < nominal.future, "intérêts réduits selon quinzaines");
      const mixed = financePurchaseResult({...purchase, savings: 325000, liquid: 25000});
      check(mixed.after.current === 30000 && mixed.after.cash === 25000 && mixed.after.wealth === 330000, "financement mixte");
      const low = financePurchaseResult({...purchase, savings: 300000});
      check(low.insufficient.length && low.risks.some(row => row.account === courant.nom), "fonds et découvert individuel");
      check(canonicalFinance(financeStore.snapshot()) === canonicalFinance(initial), "simulation sans écriture");
      showFinancePurchaseResult(purchase, result);
      document.getElementById("finance-purchase-prepare").click();
      const form = document.getElementById("finance-planner-form");
      check(financeTransfers().length === 0, "confirmation requise");
      form.querySelector('input[type="checkbox"]').checked = true;
      form.requestSubmit();
      await financeStore.settled();
      const rule = financeSchedules()[0], transfer = financeTransfers()[0];
      check(rule.exceptionnelle && transfer.achatId === rule.id && !transfer.debite && !transfer.credite, "programmation atomique et liée");
      const after = financeProjection(courant, date, [rule], [], [], today);
      const interim = financeProjection(courant, purchase.debit, [rule], [], [], today);
      check(after.forecast === 80000 && interim.forecast === 80000, "dates distinctes et un seul achat");
      check(window.depensesDetail.length === 0 && window.revenusDetail.length === 0, "aucun faux débit ou revenu");
      await financeStore.write({finance_echeances: "[]", finance_virements: JSON.stringify([{...transfer, achatId: null}])});
      refreshApp();
      confirmFinancePurchase(purchase);
      const reuse = document.getElementById("finance-planner-form");
      reuse.elements.existingTransfer.value = transfer.id;
      reuse.querySelector('input[type="checkbox"]').checked = true;
      reuse.requestSubmit();
      await financeStore.settled();
      check(financeTransfers().length === 1 && financeTransfers()[0].id === transfer.id &&
        financeTransfers()[0].achatId === financeSchedules()[0].id, "virement existant associé sans doublon");
      const real = {id: financeId(), nom: "Véhicule fictif débité", compteId: courant.id, date: today, mois: today.slice(0, 7),
        type: "variable", exceptionnelle: true, montant: 4000};
      await financeStore.write({depensesDetail: JSON.stringify([real])});
      refreshApp();
      selectBalanceMonth(today.slice(0, 7));
      check(calculTotalDepensesMois() === 0 && calculTotalDepenses() === 4000, "exception exclue du plafond et présente en analyse globale");
      const negative = balanceWealth([{usage: "courant", cents: -80000}, {usage: "epargne", cents: 100000}], 0);
      check(negative.wealth === 20000 && negative.current === -80000 &&
        balanceWealth([], 50000).wealth === 50000, "patrimoine net, espèces et compte négatif");
      const bars = document.querySelectorAll(".balance-objective-progress progress");
      for (const bar of bars) check(bar.value <= 100, "barres bornées");
      await financeStore.restore(financeStore.snapshot(), before);
      refreshApp();
    `);

    await cdp("Emulation.setTimezoneOverride", {timezoneId: "America/Los_Angeles"});
    await browserTest("dates françaises en fuseau américain et épargne synchronisée", `
      check(balanceFormatDate("2026-12-15") === "15 décembre 2026" && balanceMonthLabel("2026-12") === "Décembre 2026",
        "date civile stable et mois capitalisé");
      check(euro(1732.19).replace(/\\s/g, " ") === "1 732,19 €", "montant français");
      const before = financeStore.snapshot();
      const account = financeAccounts().find(row => row.lep);
      const today = getDateAujourdhui();
      const first = today.slice(0,4) + "-01-01";
      const full = {...account, lep: {...account.lep, debut: {date: first, cents: 600000}, taux: [{date: first, bps: 250}]}};
      const incomplete = {...full, date: today, lep: {...full.lep, debut: undefined}};
      const metrics = lepSavingsOverview(incomplete, 600000, today);
      check(metrics.acquired === null && metrics.missing.some(text => text.includes("Solde de départ")), "capital manquant identifié");
      const cannotUseFutureRates = lepSavingsOverview({...full, lep: {...full.lep, taux: [{date: today.slice(0,4) + "-12-16", bps: 250}]}}, 600000, today);
      check(cannotUseFutureRates.acquired === null && cannotUseFutureRates.missing.some(text => text.includes("Taux")), "taux historique absent");
      if (today > today.slice(0,4) + "-01-16") check(lepSavingsOverview(full, 600000, today).acquired > 0, "historique complet");
      await financeStore.write({finance_comptes: JSON.stringify(financeAccounts().map(row => row.id === account.id ? incomplete : row))});
      refreshApp();
      const card = document.querySelector(".balance-lep-card");
      check(card.textContent.includes("Historique à compléter"), "état explicite");
      card.querySelector("[data-complete]").click();
      check(card.querySelector("details").open, "accès configuration");
      check(card.querySelector(".balance-action-grid").textContent.includes("Versement"), "commandes du livret");
      editBalanceObjectives("objectifEpargne");
      const form = document.getElementById("finance-planner-form");
      check(form.elements.objectifEpargne && !form.elements.objectifRevenus, "éditeur du seul objectif global");
      form.elements.objectifEpargne.value = String(Math.max(1, Math.floor(balanceSavingsTotal() / 1.2)));
      form.requestSubmit();
      await financeStore.settled();
      check(document.getElementById("balance-savings-goal").textContent.includes("Objectif dépassé"), "objectif global mis à jour");
      check(document.querySelector('[data-objective="objectifEpargne"] progress').value === 100, "progression bornée dans le Résumé");
      const cash = budgetCents(window.especes);
      const available = balanceSavingsTotal();
      editEspeces("ajout");
      const change = document.getElementById("finance-planner-form");
      change.elements.montant.value = "20";
      change.requestSubmit();
      await financeStore.settled();
      check(budgetCents(window.especes) === cash + 2000 && balanceSavingsTotal() === available + 20, "recalcul après un ajout");
      showBalanceCashHistory();
      check(document.getElementById("balance-cash-modal").textContent.includes("20,00"), "historique des espèces");
      closeModal();
      await financeStore.restore(financeStore.snapshot(), before);
      refreshApp();
    `);
    await cdp("Emulation.setTimezoneOverride", {timezoneId: ""});

    await browserTest("compte joint, participations, découverts et restauration sans double comptage", `
      window.jointTestBefore = financeStore.snapshot();
      const today = getDateAujourdhui();
      const day = offset => budgetDateOffset(today, offset);
      const ref = day(-10), chargeDate = day(-2), debit = day(-5), credit = day(-4);
      const personal = {id: "pers-3f2", nom: "Compte personnel fictif", usage: "salaire", date: ref, solde: 1000};
      await financeStore.write({finance_comptes: JSON.stringify([personal]), finance_foyers: "[]", finance_participations: "[]",
        finance_echeances: "[]", finance_virements: "[]", finance_rapprochements: "[]", revenusDetail: "[]",
        depensesDetail: "[]", especes: "0", finance_theme: "light"});
      refreshApp();
      editFinanceAccount(null, true);
      const form = document.getElementById("finance-planner-form");
      Object.assign(form.elements.nom, {value: "Compte joint fictif"});
      form.elements.owner.value = "Camille";
      form.elements.partner.value = "Alex";
      form.elements.part.value = "60";
      form.elements.banque.value = "Établissement fictif";
      form.requestSubmit();
      await financeStore.settled();
      const unknown = financeAccounts().find(financeJoint);
      const group = financeHousehold(unknown);
      check(group.participants.map(row => row.part).join() === "6000,4000" && unknown.solde === null, "60/40 et solde inconnu");
      check(financeProjection(unknown, today, [], [], []) === null, "prévision indisponible");
      const joint = {...unknown, solde: 200, date: ref};
      const makeRule = (id, index, source) => ({id, frequence: "mensuelle", date: credit, montant: 500,
        espaceId: group.id, participantId: group.participants[index].id, destination: joint.id, source, nom: "Participation fictive"});
      const rules = [makeRule("app-1", 0, personal.id), makeRule("app-2", 1, "")];
      const names = ["Prêt travaux fictif", "EDF fictif", "Eau fictive"];
      const values = [500, 250, 150];
      const charges = names.map((nom, i) => ({id: "charge-" + i, nom, nature: "fixe", frequence: "mensuelle",
        date: chargeDate, compteId: personal.id, montant: values[i], quotePart: 50, commun: true}));
      const routed = financeReassignSchedules(charges, charges.map(row => row.id), joint, chargeDate, today, true);
      check(routed.every((row, i) => row.id === charges[i].id && row.compteId === personal.id), "règles historiques intactes");
      let rejected = false;
      try { financeReassignSchedules(charges, [charges[0].id], joint, chargeDate, today, false); } catch { rejected = true; }
      check(rejected, "correction historique explicite");
      await financeStore.write({finance_comptes: JSON.stringify([personal, joint]), finance_participations: JSON.stringify(rules),
        finance_echeances: JSON.stringify(routed)});
      refreshApp();
      const project = account => financeProjection(account, today, financeSchedules(), window.revenusDetail, window.depensesDetail, today);
      check(project(personal).forecast === 50000 && project(joint).forecast === 30000, "prévisions séparées");
      check(project(personal).real === 100000 && project(joint).real === 20000, "prévisions sans faux débits");
      check(balanceCalendarEvents(chargeDate, chargeDate, id => id === joint.id).filter(row => row.due).length === 3, "calendrier du joint");
      check(!balanceCalendarEvents(chargeDate, chargeDate, id => id === personal.id).some(row => row.due), "aucune charge jointe sur le compte personnel");
      const generated = financeContributionEntries(rules, [], credit, credit);
      check(generated.length === 2 && !Object.hasOwn(financeHouseholdContribution(generated[0]), "source"), "projection sans compte d’origine");
      const paid = generated.map(({transfer}, index) => ({...transfer, id: "virement-fictif-" + index,
        debit, credit, debite: true, credite: true}));
      const expenses = routed.map((row, i) => ({id: "depense-fictive-" + i, nom: row.nom, type: "fixe", montant: row.montant,
        date: chargeDate, mois: getMoisBudget(), compteId: joint.id, commun: true, quotePart: 50,
        rapprochement: budgetOccurrenceKey(row, chargeDate)}));
      const outside = {id: "externe-fictif", nom: "Autre charge fictive", type: "variable", montant: 100,
        date: chargeDate, compteId: "externe", commun: true, quotePart: 60};
      await financeStore.write({finance_virements: JSON.stringify(paid), depensesDetail: JSON.stringify(expenses),
        revenusDetail: JSON.stringify([{id: "credit-externe-fictif", nom: "Crédit du foyer", montant: 500, date: credit,
          mois: getMoisBudget(), compteId: joint.id}])});
      refreshApp();
      check(project(personal).real === 50000 && project(joint).real === 80000, "crédit importé visible avant rapprochement");
      linkFinanceTransfer(paid[1], false);
      document.querySelector("#balance-transfer-matches button").click();
      await financeStore.settled();
      check(project(personal).real === 50000 && project(joint).real === 30000 && project(joint).forecast === 30000, "500 € et 300 € après rapprochement");
      check(expenses.reduce((total,row) => total + row.montant,0) === 900 && calculTotalDepensesMois() === 450 &&
        getRevenusDuMois(getMoisBudget()) === 0 && budgetExpenseAmount(outside) === 60, "900 € de charges, 450 € de quote-part et aucun faux revenu");
      check(financeFlowData().ledger.filter(row => row.account === personal.id).reduce((sum, row) => sum + row.cents, 0) === -50000,
        "500 € de trésorerie personnelle");
      const old = {...expenses[0], compteId: personal.id, date: chargeDate, rapprochement: budgetOccurrenceKey(routed[0], chargeDate)};
      const backdated = financeProjection(joint, today, [routed[0]], [], [old], today);
      check(backdated.real === backdated.forecast, "un historique rapproché ne redébite pas le compte joint");
      const riskRule = {...routed[0], id: "risque", date: day(1), affectations: {}, compteId: joint.id, montant: 800, frequence: "ponctuelle"};
      check(financeProjection(joint, day(2), [riskRule], [], expenses, today).overdraft &&
        !financeProjection(personal, day(2), [riskRule], [], expenses, today).overdraft, "seul le compte joint est à risque");
      const envelope = JSON.parse(await encryptFinance(financeStore.snapshot(), "essai fictif du foyer"));
      const restored = await decryptFinance(envelope, "essai fictif du foyer");
      check(JSON.parse(restored.finance_foyers)[0].id === group.id && JSON.parse(restored.finance_participations).length === 2 &&
        JSON.parse(restored.finance_echeances)[0].affectations[chargeDate] === joint.id, "sauvegarde chiffrée étendue");
      check(mergeFinance(financeStore.snapshot(), restored).added === 0, "réimportation idempotente");
      showSection("comptes");
      check(document.querySelector("#finance-joint-balances").textContent.includes(joint.nom), "carte jointe séparée");
      showFinanceJoint(joint);
      check(document.querySelectorAll(".balance-joint-dashboard > section").length === 3, "tableau de bord joint");
    `);
    if (process.env.FINANCE_SCREENSHOTS) {
      await mkdir(process.env.FINANCE_SCREENSHOTS, {recursive: true});
      for (const [label, width, height] of [["iphone", 390, 844], ["ipad", 820, 1180], ["mac", 1440, 1000]]) {
        await cdp("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
        for (const theme of ["light", "dark"]) {
          await evaluate(`applyTheme("${theme}")`);
          await browserTest("compte joint " + label + " " + theme, `
            const portal = document.querySelector(".balance-joint-dashboard");
            check(portal.clientWidth > 200 && portal.scrollWidth <= portal.clientWidth + 1, "sans débordement");
            check([...portal.querySelectorAll("button")].every(button => button.offsetHeight >= 44), "zones tactiles");
          `);
          const shot = await cdp("Page.captureScreenshot", {format: "png"});
          await writeFile(join(process.env.FINANCE_SCREENSHOTS, `joint-${label}-${theme}.png`), Buffer.from(shot.data, "base64"));
        }
      }
    }
    await evaluate("financeStore.restore(financeStore.snapshot(), window.jointTestBefore).then(() => { closeModal(); refreshApp(); })");

    const beforeTax = await evaluate("financeStore.snapshot()");
    await browserTest("taxe foncière fictive réalisée et prévue, périmètres et recherche", `
      const today = getDateAujourdhui(), tomorrow = budgetDateOffset(today, 1);
      const month = today.slice(0,7), ref = budgetDateOffset(today, -3);
      const p = {id:"pers-taxe",nom:"Banque personnelle fictive",usage:"courant",date:ref,solde:1000};
      const h = {id:"joint-taxe",nom:"Foyer fictif",usage:"courant",date:ref,solde:5000,propriete:"joint",espaceId:"foyer-taxe"};
      const g = {id:"foyer-taxe",proprietaireId:"a",participants:[{id:"a",nom:"Camille",part:5000},{id:"b",nom:"Alex",part:5000}]};
      await financeStore.write({finance_comptes:JSON.stringify([p,h]),finance_foyers:JSON.stringify([g]),finance_participations:"[]",
        finance_virements:"[]",finance_rapprochements:"[]",finance_echeances:"[]",depensesDetail:"[]",revenusDetail:"[]",
        categoriesFinance:JSON.stringify(["Fiscalité fictive"]),objectifRevenus:"1000"});
      refreshApp();
      const entry = async (label,date) => {
        openAddDepense(h.id);
        document.getElementById("depenseNom").value = label;
        document.getElementById("depenseMontant").value = "1200";
        document.getElementById("typeDepense").value = "fixe";
        document.getElementById("depenseCommune").checked = true;
        document.getElementById("depenseQuotePart").value = "50";
        document.getElementById("categorieDepense").value = "Fiscalité fictive";
        document.getElementById("finance-transaction-date").value = date;
        document.getElementById("btnValidateDepense").click();
        await financeStore.settled();
      };
      await entry("Taxe foncière fictive",today);
      check(window.depensesDetail.length === 1 && window.depensesDetail[0].compteId === h.id, "débit conservé");
      check(document.getElementById("balance-expense-notice").textContent.includes("Dépense enregistrée"), "confirmation");
      document.querySelector("#balance-expense-notice button").click();
      check(document.getElementById("balance-expense-detail").textContent.includes(euro(600)), "deux quotes-parts");
      closeModal();
      openBalanceExpenseList({scope:"joint",month});
      check(document.getElementById("balance-expense-list-total").textContent === euro(1200), "débit commun");
      closeModal();
      check(document.getElementById("balance-expense-total").textContent === euro(600), "budget personnel");
      check(document.querySelector("#balance-category-analysis .balance-monthly-category").textContent.includes(euro(600)), "répartition cohérente");
      openBalanceExpenseList({scope:"personal",month});
      check(document.getElementById("balance-expense-list-total").textContent === euro(0), "aucun débit personnel");
      closeModal();
      check(financeProjection(p,today,[],[],window.depensesDetail).real === 100000, "solde personnel intact");
      showFinanceAccountMovements(h);
      check(document.getElementById("balance-account-movements").textContent.includes("Taxe foncière"), "mouvements du foyer");
      closeModal();
      await entry("Taxe future fictive",tomorrow);
      await financeStore.settled();
      check(financeSchedules().length === 1 && budgetActualRows([],window.depensesDetail,financeDate).length === 1, "aucun faux débit planifié");
      check(document.getElementById("balance-expense-notice").textContent.includes("Échéance planifiée"), "confirmation échéance");
      const catalog = balanceOperationCatalog();
      for (const token of ["taxe fonciere","fiscalite","1200","Foyer fictif"]) {
        check(balanceSearchOperations(catalog,token,"depenses",false).length === 1, "critère " + token);
      }
      check(balanceSearchOperations(catalog,"1200","depenses",true).length === 0, "montant masqué absent des critères");
      openBalanceSearch();
      const search = document.getElementById("balance-search-query");
      search.value = "taxe fonciere";
      search.dispatchEvent(new Event("input"));
      document.querySelector("#balance-search-results button").click();
      check(document.getElementById("balance-expense-detail"), "fiche exacte");
      closeModal();
      openBalanceExpenseList({kind:"fixe",month});
      check(document.getElementById("modalTitle").textContent === "Dépenses fixes", "liste fixe distincte");
      closeModal();
      openBalanceExpenseList({month});
      check(document.getElementById("modalTitle").textContent === "Toutes les dépenses", "retour à toutes");
      closeModal();
      await financeStore.write({revenusDetail:JSON.stringify([{id:"salaire-fictif",nom:"Salaire fictif",date:today,mois:month,moisBudget:month,montant:1500,compteId:p.id},
        {id:"versement-foyer",nom:"Versement foyer fictif",date:today,mois:month,moisBudget:month,montant:500,compteId:h.id}])});
      refreshApp();
      selectBalanceMonth(month);
      showSection("revenus");
      check(document.querySelectorAll("#balance-income-chart button").length === 6 && document.getElementById("balance-income-target").textContent.includes("150 %"), "six mois et objectif");
      check(!document.getElementById("revenusList").textContent.includes("Versement foyer"), "apport hors revenus personnels");
    `);
    await cdp("Page.reload");
    await until("document.getElementById('finance-shell') && document.getElementById('finance-shell')?.inert === false");
    await browserTest("taxe et règle distinctes après rechargement", `
      check(window.depensesDetail.some(row => row.nom === "Taxe foncière fictive" && row.quotePart === 50), "débit persistant");
      check(financeSchedules().some(row => row.nom === "Taxe future fictive") &&
        window.depensesDetail.some(row => row.nom === "Taxe future fictive" && row.referenceBudget && !financeDate(row)), "référence et prélèvement persistants sans débit");
    `);
    await evaluate(`financeStore.restore(financeStore.snapshot(), ${JSON.stringify(beforeTax)}).then(() => { refreshApp(); showSection("resume"); })`);

    const beforeIntegrity = await evaluate("financeStore.snapshot()");
    const historical = JSON.parse(await readFile(new URL("./fixtures/finance-legacy-3f4-synthetique.json", import.meta.url), "utf8"));
    await browserTest("156 dépenses historiques, mois d’origine et récupération sélective", `
      const history = ${JSON.stringify(historical)};
      const base = financeStore.snapshot();
      const prepared = await prepareFinanceMigration({},history);
      const restored = financeMigrationPayload(prepared,"complete").values;
      const incoming = await readFinanceIntegrityBackup(history);
      check(JSON.parse(restored.depensesDetail).length === 156,"156 dépenses restaurées");
      const totals = (rows,month) => rows.filter(row => row.mois === month).reduce((sum,row) => sum + budgetCents(row.montant),0);
      for (const month of new Set(history.depenses.map(row => row.mois))) {
        check(totals(history.depenses,month) === totals(JSON.parse(restored.depensesDetail),month),"totaux identiques " + month);
      }
      const account = {id:"compte-historique",nom:"Compte fictif historique",solde:1000,usage:"courant",date:"2026-11-30"};
      await financeStore.restore(base,{...base,...restored,finance_comptes:JSON.stringify([account]),finance_virements:"[]",finance_echeances:"[]"});
      refreshApp();
      balanceExpenseState.month = "2026-12";
      renderContinuityExpenses();
      openBalanceExpenseList({scope:"personal",month:"2026-12"});
      check(document.getElementById("balance-expense-list-total").textContent === euro(0),"périmètre bancaire sans affectation");
      closeModal();
      openBalanceExpenseList({kind:"variable",month:"2026-12"});
      check(document.getElementById("balance-expense-list-total").textContent !== euro(0),"variables sans compte visibles");
      document.querySelector("#balance-expense-list .balance-operation-row").click();
      check(document.getElementById("balance-expense-detail").textContent.includes("Sans compte"),"compte non renseigné conservé");
      closeModal();
      balanceExpenseState.month = "2024-01";
      renderContinuityExpenses();
      openBalanceExpenseList({kind:"CB",month:"2024-01"});
      check(document.getElementById("balance-expense-list").textContent.includes("Opération fictive 3F.4"),"CB ancienne non reclassée");
      closeModal();
      const catalog = balanceOperationCatalog();
      check(balanceSearchOperations(catalog,"operation fictive 3f.4 001","depenses",false).length === 1,"recherche sur plusieurs années");
      const legacySum = rows => rows.reduce((sum,row) => sum + budgetPersonal(budgetCents(row.montant),row.commun ? 50 : 100),0);
      const month = "2026-12";
      const inMonth = history.depenses.filter(row => row.mois === month);
      check(balanceExpenseTotal(balanceExpenseRows({month})) === legacySum(inMonth),"mêmes parts pour la même sélection mensuelle");
      const financePlus = history.depenses.filter(row => row.type !== "CB" || row.mois === month);
      check(legacySum(financePlus) > legacySum(inMonth),"ancienne synthèse Finance+ toutes dates pour fixes et variables");
      for (const kind of ["fixe","variable","CB"]) {
        check(balanceExpenseTotal(balanceExpenseRows({month,kind})) === legacySum(inMonth.filter(row => row.type === kind)),
          "fidélité historique " + kind);
      }
      check(balanceExpenseRows({month,kind:"apple"}).length === 0,"anciens CB sans provenance Apple Pay");
      const knownApple = {...inMonth.find(row => row.type === "variable"),id:"ap-fictif-3f5",sourceImport:"apple",nom:"Paiement test Apple"};
      await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,knownApple])});
      refreshApp();
      check(balanceExpenseRows({month,kind:"apple"}).length === 1 &&
        balanceExpenseTotal(balanceExpenseRows({month})) === legacySum([...inMonth,knownApple]),"Apple Pay et variable sans double addition");
      await financeStore.write({depensesDetail:JSON.stringify(window.depensesDetail.filter(row => row.id !== knownApple.id))});
      refreshApp();
      balanceExpenseState.month = month;
      showSection("depenses");
      renderContinuityExpenses();
      const page = document.getElementById("section-depenses");
      const tiles = [...page.querySelectorAll(".balance-expense-dashboard button")];
      check(tiles.length === 6 && tiles[2].textContent.includes("Apple Pay") && page.querySelector(".balance-budget-total"),"budget principal et six raccourcis");
      tiles[1].click();
      check(document.getElementById("modalTitle").textContent === "Dépenses variables","titre de liste variable");
      closeModal();
      page.querySelector(".balance-monthly-category").click();
      check(document.querySelector("#balance-expense-list .balance-operation-row"),"catégorie ouvre les opérations");
      document.querySelector("#balance-expense-list .balance-operation-row").click();
      [...document.querySelectorAll("#balance-expense-detail button")].find(button => button.textContent === "Retour à la liste").click();
      check(document.querySelector("#balance-expense-list .balance-operation-row") && balanceExpenseState.month === month,"retour et mois conservé");
      closeModal();
      const full = financeStore.snapshot();
      const original = JSON.parse(full.depensesDetail);
      const missing = original[0], untouched = {...original[1],id:"operation-apres-sauvegarde",nom:"Nouvelle opération fictive"};
      const edited = {...original[2],montant:original[2].montant + 1};
      const partial = {...full,depensesDetail:JSON.stringify([...original.slice(1).map(row => row.id === edited.id ? edited : row), untouched])};
      await financeStore.restore(full,partial);
      const report = compareFinanceIntegrity(partial,incoming);
      const candidate = report.find(row => row.source?.id === missing.id);
      check(candidate.status === "potentiellement manquante" &&
        report.find(row => row.source?.id === edited.id).status === "modifiée", "perte distinguée d’une modification");
      const withoutIdentity = {...missing,id:"autre",montant:999};
      const ambiguous = compareFinanceIntegrity({...partial,depensesDetail:JSON.stringify([withoutIdentity])},
        {depensesDetail:JSON.stringify([missing])});
      check(ambiguous.some(row => row.status === "ambiguë"),"correspondance ambiguë");
      showFinanceIntegrity(incoming);
      check(document.getElementById("integrity-summary").textContent.includes("Dépenses variables"),"bilan par famille");
      const selected = new Set([candidate.key + ":" + candidate.index]);
      const next = financeIntegrityRecovery(partial,incoming,selected);
      await financeStore.restore(partial,next);
      refreshApp();
      check(window.depensesDetail.length === 157 && window.depensesDetail.some(row => row.id === untouched.id) &&
        !window.depensesDetail.find(row => row.id === missing.id).compteId,"récupération sans écraser et sans affectation");
      const checkAgain = compareFinanceIntegrity(financeStore.snapshot(),incoming);
      check(checkAgain.find(row => row.source?.id === missing.id)?.status === "retrouvée","répétition sans doublon");
      const old = window.depensesDetail.find(row => row.id === missing.id).montant;
      const schedule = {id:"recurrence-fictive",nom:"Taxe récurrente fictive",compteId:account.id,nature:"fixe",
        montant:65,date:getDateAujourdhui(),frequence:"mensuelle"};
      await financeStore.write({finance_echeances:JSON.stringify([schedule])});
      refreshApp();
      showBalanceRecurringExpense(schedule);
      check(document.getElementById("balance-recurring-detail").textContent.includes("Arrêter les prochains paiements"),"registre accessible");
      stopBalanceRecurringExpense(schedule);
      const form = document.getElementById("finance-planner-form");
      form.elements.confirmed.checked = true;
      form.requestSubmit();
      await financeStore.settled();
      check(financeSchedules()[0].arret === getDateAujourdhui() && window.depensesDetail.find(row => row.id === missing.id).montant === old,
        "arrêt sans réécriture historique");
      showFinanceIntegrity(incoming);
    `);
    if (process.env.FINANCE_SCREENSHOTS) {
      const shot = await cdp("Page.captureScreenshot",{format:"png"});
      await writeFile(join(process.env.FINANCE_SCREENSHOTS,"balance-integrite.png"),Buffer.from(shot.data,"base64"));
    }
    await cdp("Page.reload");
    await until("document.getElementById('finance-shell')?.inert === false");
    await browserTest("récupération historique relue dans IndexedDB", `
      check(window.depensesDetail.length === 157 && window.depensesDetail.some(row => row.id === "operation-apres-sauvegarde"), "persistance de la récupération");
    `);
    await evaluate(`financeStore.restore(financeStore.snapshot(), ${JSON.stringify(beforeIntegrity)}).then(() => {refreshApp(); showSection("resume");})`);

    const beforeReclassification = await evaluate("financeStore.snapshot()");
    await browserTest("après correction, reclassement 600/400 puis 500/500 et part commune inchangée", `
      const before = financeStore.snapshot();
      const p = {id:"reg-pers",nom:"Compte fictif personnel",usage:"courant",date:"2026-11-30",solde:2000};
      const h = {id:"reg-commun",nom:"Compte fictif commun",usage:"courant",date:"2026-11-30",solde:2000,propriete:"joint",espaceId:"reg-foyer"};
      const group = {id:"reg-foyer",proprietaireId:"a",participants:[{id:"a",nom:"A",part:5000},{id:"b",nom:"B",part:5000}]};
      const row = (id,montant,type,extra={}) => ({id,nom:id,montant,type,date:"2026-12-02",mois:"2026-12",categorie:"Fiscalité fictive",compteId:p.id,...extra});
      const rows = [row("Changer type",100,"fixe"),row("Autres fixes",500,"fixe"),row("Autres variables",400,"variable")];
      await financeStore.restore(before,{...before,finance_comptes:JSON.stringify([p,h]),finance_foyers:JSON.stringify([group]),
        finance_virements:"[]",finance_echeances:"[]",finance_participations:"[]",finance_rapprochements:"[]",
        depensesDetail:JSON.stringify(rows),revenusDetail:"[]"});
      refreshApp();
      balanceExpenseState.month = "2026-12";
      showSection("depenses");
      renderContinuityExpenses();
      const card = name => document.getElementById("balance-expense-"+name).textContent;
      const save = async (id,kind,fields = {}) => {
        modifierDepense(window.depensesDetail.findIndex(row => row.id === id));
        if (kind) document.querySelector('input[name="balance-expense-kind"][value="'+kind+'"]').click();
        for (const [field,value] of Object.entries(fields)) document.getElementById(field).value = value;
        const old = window.confirm;
        window.confirm = () => true;
        document.getElementById("btnSaveDepense").click();
        window.confirm = old;
        await financeStore.settled();
      };
      const bank = account => financeProjection(account,"2026-12-10",[],[],window.depensesDetail,"2026-12-10").real;
      const personal = bank(p);
      check(card("fixed") === euro(600) && card("variable") === euro(400) && card("total") === euro(1000),"600/400/1000 avant reclassement");
      await save("Changer type","variable");
      check(card("fixed") === euro(500) && card("variable") === euro(500) && card("total") === euro(1000) && bank(p) === personal,
        "500/500/1000 immédiat et solde constant");
      const changed = window.depensesDetail.find(item => item.id === "Changer type");
      check(changed.categorie === rows[0].categorie && changed.compteId === p.id,"identité compte catégorie");
      openBalanceExpenseList({kind:"fixe"});
      check(!document.getElementById("balance-expense-list").textContent.includes("Changer type"),"retiré des fixes");
      closeModal();
      openBalanceExpenseList({kind:"variable"});
      check(document.getElementById("balance-expense-list").textContent.includes("Changer type") && document.getElementById("balance-expense-list-total").textContent === euro(500),"ajouté aux variables");
      closeModal();
      check(document.getElementById("balance-category-analysis").textContent.includes(euro(1000)),"répartition cohérente");
      await save("Changer type","fixe");
      check(card("fixed") === euro(600) && card("variable") === euro(400),"sens inverse");
      const shared = row("Part de chacun",200,"fixe",{compteId:h.id,commun:true,quotePart:50});
      await financeStore.write({depensesDetail:JSON.stringify([...window.depensesDetail,shared])});
      refreshApp();
      const common = bank(h);
      await save(shared.id,"variable");
      check(card("fixed") === euro(600) && card("variable") === euro(500) && card("total") === euro(1100) && bank(h) === common,
        "part de 100 €, même total et solde commun");
      const legacy = {depenses:[
        {nom:"Variable historique sans période",montant:70,type:"variable"},
        {nom:"Fixe historique sans période",montant:40,type:"fixe",id:12},
        {nom:"Libellé historique non normalisé",montant:50,type:" Variable ",mois:"2026-12",date:"2026-12-02"},
        {nom:"Paiement déplacé",montant:100,type:"fixe",mois:"2026-11",date:"2026-11-25"},
        {nom:"Mois volontaire",montant:21,type:"fixe",mois:"2026-11",moisBudget:"2026-10",date:"2026-11-25"},
        {nom:"CB de décembre",montant:30,type:"CB",mois:"2026-12",carte:"Carte fictive"}
      ]};
      const snapshot = financeStore.snapshot();
      const prepared = await prepareFinanceMigration(snapshot,legacy);
      const fused = financeMigrationPayload(prepared,"fusion").values;
      await financeStore.restore(snapshot,fused);
      refreshApp();
      check(card("variable") === euro(620) && card("total") === euro(1290),"la variable normalisée apparaît, références sans date intégrées");
      check(!document.getElementById("balance-expense-undated").hidden,"accès ancien visible");
      openBalanceExpenseList({all:true,undated:true});
      check(document.getElementById("balance-expense-list").textContent.includes("Variable historique sans période") &&
        document.getElementById("balance-expense-list-total").textContent.includes(euro(140)),"anciens montants identifiables");
      closeModal();
      const byName = name => window.depensesDetail.find(row => row.nom === name);
      await save(byName("Paiement déplacé").id,"variable",{"finance-transaction-date":"2026-12-07"});
      check(byName("Paiement déplacé").mois === "2026-12" && card("variable") === euro(720),"nouvelle date et nouveau mois");
      await save(byName("Mois volontaire").id,"variable",{"finance-transaction-date":"2026-12-07"});
      check(financeExpensePeriod(byName("Mois volontaire")) === "2026-10","mois budgétaire volontaire préservé");
      await save(byName("CB de décembre").id,"variable");
      check(byName("CB de décembre").type === "CB" && byName("CB de décembre").nature === "variable" &&
        byName("CB de décembre").carte === "Carte fictive" && card("variable") === euro(750),"CB classée sans perdre son moyen de paiement");
      await save(byName("Variable historique sans période").id,"fixe");
      check(balanceExpenseClass(byName("Variable historique sans période")) === "fixe" && !financeDate(byName("Variable historique sans période")),"référence reclassée sans inventer de jour");
      const current = financeStore.snapshot();
      const repeat = await prepareFinanceMigration(current,legacy);
      check(financeMigrationPayload(repeat,"fusion").added === 0,"pas de doublon après seconde fusion");
      const legacyCard = (await prepareFinanceMigration({}, {depenses:[{nom:"Variable en CB",type:"variable",
        categorie:"CB",montant:18,mois:"2026-12"}]})).rows[0].row;
      check(balanceExpenseClass(legacyCard) === "variable" && financeLegacyCard(legacyCard),
        "le marqueur historique CB ne remplace pas un type connu");
      const diagnostic = financeExpenseDiagnostic("2026-12");
      check(diagnostic.noMonth === 2 && diagnostic.card === 1,"causes de la sélection");
      openFinanceExpenseDiagnostic("2026-12");
      check(document.getElementById("expense-diagnostic-summary").textContent.includes("Sans mois"),"diagnostic accessible");
      closeModal();
    `);
    await cdp("Page.reload");
    await until("document.getElementById('finance-shell')?.inert === false");
    await browserTest("reclassement, dates et CB persistants dans IndexedDB", `
      const rows = window.depensesDetail;
      check(rows.find(row => row.id === "Part de chacun")?.type === "variable","part commune reclassée et persistante");
      check(rows.find(row => row.nom === "Paiement déplacé")?.mois === "2026-12","mois relu");
      check(rows.find(row => row.nom === "CB de décembre")?.nature === "variable","nature CB relue");
      refreshApp();
      balanceExpenseState.month = "2026-12";
      renderContinuityExpenses();
      check(document.getElementById("balance-expense-variable").textContent === euro(680),"carte persistante à 680 €");
    `);
    await browserTest("ajout d’une variable régulière exceptionnelle sans faux débit", `
      const tomorrow = budgetDateOffset(getDateAujourdhui(),1);
      openAddDepense("reg-pers");
      document.getElementById("depenseNom").value = "Variable régulière fictive";
      document.getElementById("depenseMontant").value = "17";
      document.querySelector('input[name="balance-expense-kind"][value="variable"]').click();
      const date = document.getElementById("finance-transaction-date");
      date.value = tomorrow;
      date.dispatchEvent(new Event("input"));
      document.getElementById("depenseRepeter").checked = true;
      document.getElementById("depenseExceptionnelle").checked = true;
      const before = window.depensesDetail.length;
      document.getElementById("btnValidateDepense").click();
      await financeStore.settled();
      const planned = financeSchedules().find(row => row.nom === "Variable régulière fictive");
      check(planned?.nature === "variable" && planned.frequence === "mensuelle" && planned.exceptionnelle &&
        window.depensesDetail.length === before + 1 && window.depensesDetail.find(row => row.nom === planned.nom)?.referenceBudget,"paiement prévu, type et options indépendants");
    `);
    await evaluate(`financeStore.restore(financeStore.snapshot(), ${JSON.stringify(beforeReclassification)}).then(() => {refreshApp(); showSection("resume");})`);

    await browserTest("navigation sur les modules historiques et le menu Plus", `
      for (const section of ["resume","comptes","calendrier","epargne","plus","revenus","depenses","atelier",
        "credits","analyses","intelligence","importation","sauvegardes","settings","apropos"]) {
        showSection(section);
        check(document.querySelector(".section.active").id === "section-" + section, "navigation " + section);
        check(!document.querySelector(".section.active").inert, "panneau interactif " + section);
      }
      showSection("resume");
    `);

    await evaluate("document.activeElement.blur()");
    await until("Number(getComputedStyle(document.getElementById('toast')).opacity) < 0.02");
    await cdp("Page.navigate", {url: new URL("index.html?demo=1", url).href});
    await until("document.title === 'Balance Beta' && typeof financeDemoMode !== 'undefined' && financeDemoMode && document.getElementById('finance-shell')?.inert === false");
    console.log("OK démarrage hors ligne depuis l’URL du manifeste");

    await cdp("Emulation.setDeviceMetricsOverride", {width:390,height:844,deviceScaleFactor:1,mobile:false});
    await browserTest("navigation flottante et fenêtre de recherche au format iPhone", `
      showSection("resume");
      const nav = document.querySelector(".balance-nav");
      const y = nav.getBoundingClientRect().bottom;
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(resolve => requestAnimationFrame(resolve));
      check(Math.abs(nav.getBoundingClientRect().bottom - y) <= 1, "ancrage en bas");
      window.scrollTo(0,0);
      openBalanceSearch();
      check(getComputedStyle(nav).visibility === "hidden", "navigation masquée sous la fenêtre");
      check(document.activeElement.id === "balance-search-query", "focus sur la recherche");
      closeModal();
      check(getComputedStyle(nav).visibility === "visible", "barre rétablie");
    `);

    const output = process.env.FINANCE_SCREENSHOTS;
    if (output) await mkdir(output, {recursive: true});
    for (const [device, width, height, navigation, columns] of [
      ["iphone", 390, 844, "grid", 1], ["ipad", 820, 1180, "flex", 2], ["mac", 1440, 1000, "flex", 2]
    ]) {
      await cdp("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: false});
      await cdp("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "reduce"}, {name: "prefers-color-scheme", value: "dark"}]});
      await browserTest("contrôle visuel " + device, `
        const navigation = document.querySelector(".balance-nav");
        const hero = document.querySelector(".balance-hero");
        check(getComputedStyle(navigation).display === "${navigation}", "navigation adaptative");
        check(document.querySelectorAll("#balance-week [data-date]").length === 7, "sept jours");
        check(document.documentElement.scrollWidth <= innerWidth + 1, "sans débordement horizontal");
        check(hero.getBoundingClientRect().width > 250 && document.querySelector("#balance-chart svg"), "contenu principal visible");
        check(parseFloat(getComputedStyle(document.getElementById("section-resume")).animationDuration) < .001, "animations réduites");
        for (const page of ["revenus", "depenses", "epargne", "atelier", "plus", "settings", "credits", "intelligence"]) {
          showSection(page);
          const active = document.querySelector(".section.active");
          check(active.scrollWidth <= active.clientWidth + 1, "sans débordement : " + page + " " + [...active.querySelectorAll("*")].filter(node => node.getBoundingClientRect().right > innerWidth + 2).slice(0,8).map(node=>node.id || node.className).join(","));
        }
        showSection("epargne");
        const savingsCards = [...document.querySelectorAll("#section-epargne .section-scroll > section")];
        check(savingsCards.map(card => card.getAttribute("aria-labelledby")).join() ===
          "balance-savings-title,balance-bank-savings-title,balance-savings-goal-title,balance-cash-title", "ordre des quatre cartes");
        for (const actions of document.querySelectorAll("#section-epargne .balance-action-grid")) {
          const buttons = [...actions.querySelectorAll("button")];
          check(buttons.length === 3 && buttons.every(button => Math.abs(button.offsetWidth - buttons[0].offsetWidth) <= 1 &&
            button.offsetHeight === buttons[0].offsetHeight && button.offsetHeight >= 44), "trois commandes d’épargne alignées");
        }
        showSection("resume");
        const objectives = document.querySelector(".balance-objectives");
        const selector = objectives.querySelector(".balance-period");
        check(Math.abs(selector.clientWidth - objectives.querySelector(".balance-objectives-list").clientWidth) <= 1, "sélecteur pleine largeur");
        const weekButtons = [...document.querySelectorAll("#balance-week .balance-action-grid button")];
        check(weekButtons.length === 3 && Math.abs(weekButtons[0].offsetWidth - weekButtons[1].offsetWidth) <= 1 &&
          weekButtons[0].offsetHeight === weekButtons[1].offsetHeight && weekButtons[0].offsetHeight >= 44, "commandes alignées");
        check(getComputedStyle(hero.querySelector("h2")).fontSize === getComputedStyle(objectives.querySelector("h2")).fontSize, "même titre");
        for (const track of objectives.querySelectorAll(".balance-objective-progress")) {
          check(Math.abs(track.clientWidth - track.querySelector("progress").offsetWidth) <= 1, "progression pleine largeur");
        }
        for (const theme of ["theme-light", "theme-dark"]) {
          await financeStore.write({finance_theme: theme.slice(6)});
          applyTheme(theme.slice(6));
          const background = theme === "theme-light" ? "rgb(221, 242, 230)" : "rgb(6, 47, 41)";
          for (let attempt = 0; attempt < 30 && getComputedStyle(document.body).backgroundColor !== background; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          check(getComputedStyle(document.body).backgroundColor === background, "fond du thème " + theme + " : " + getComputedStyle(document.body).backgroundColor + " token " + getComputedStyle(document.body).getPropertyValue("--bg-main"));
          for (const page of ["resume", "comptes", "calendrier", "revenus", "depenses", "epargne", "atelier", "plus", "settings",
            "credits", "intelligence", "analyses", "sauvegardes", "importation", "apropos"]) {
            showSection(page);
            const active = document.querySelector(".section.active");
            const card = active.querySelector(".finance-panel, .card, .balance-hero");
            if (card) check(getComputedStyle(card).backgroundImage.includes("radial-gradient"), "fond officiel : " + page);
            check(active.scrollWidth <= active.clientWidth + 1, "mode et format : " + page);
          }
        }
        showSection("resume");
        document.activeElement.blur();
      `);
      if (output) {
        await evaluate("applyTheme('light'); showSection('epargne'); document.activeElement.blur()");
        await until("getComputedStyle(document.body).backgroundColor === 'rgb(221, 242, 230)'");
        const savingsLight = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
        await writeFile(join(output, "balance-epargne-clair-" + device + ".png"), Buffer.from(savingsLight.data, "base64"));
        await evaluate("showSection('resume'); document.activeElement.blur()");
        const summaryLight = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
        await writeFile(join(output, "balance-resume-clair-" + device + ".png"), Buffer.from(summaryLight.data, "base64"));
        await evaluate("applyTheme('dark')");
        await until("getComputedStyle(document.body).backgroundColor === 'rgb(6, 47, 41)'");
        const screenshot = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
        await writeFile(join(output, "balance-" + device + ".png"), Buffer.from(screenshot.data, "base64"));
        if (device === "mac") {
          for (const view of ["calendrier", "revenus", "depenses", "epargne", "atelier", "plus", "credits", "analyses", "intelligence", "settings", "importation", "sauvegardes"]) {
            await evaluate(`showSection("${view}"); document.activeElement.blur()`);
            const shot = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
            await writeFile(join(output, "balance-" + view + ".png"), Buffer.from(shot.data, "base64"));
          }
        }
        if (device === "mac") {
          await evaluate("showSection('epargne'); document.activeElement.blur()");
          const lep = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
          await writeFile(join(output, "balance-lep.png"), Buffer.from(lep.data, "base64"));
          await evaluate("openFinanceLEPSimulator(financeAccounts().find(row => row.lep), 60000); document.getElementById('lep-simulator').elements.mensuel.value = '120'; document.getElementById('lep-simulator').elements.duree.value = '5'; document.getElementById('lep-simulator').requestSubmit()");
          const simulator = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
          await writeFile(join(output, "balance-simulateur-lep.png"), Buffer.from(simulator.data, "base64"));
          await evaluate("closeModal()");
          await evaluate(`openFinanceMigration(${JSON.stringify(legacy)})`);
          const migration = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
          await writeFile(join(output, "balance-migration.png"), Buffer.from(migration.data, "base64"));
          await evaluate("closeModal()");
          await evaluate("showSection('comptes'); document.activeElement.blur()");
          const accounts = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
          await writeFile(join(output, "balance-comptes.png"), Buffer.from(accounts.data, "base64"));
          await evaluate("showFinanceSalarySplit(); document.getElementById('balance-salary-form').requestSubmit()");
          const split = await cdp("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
          await writeFile(join(output, "balance-repartition.png"), Buffer.from(split.data, "base64"));
          await evaluate("closeModal(); showSection('resume')");
        }
      }
    }

    await cdp("Page.navigate", {url});
    await until("typeof financeDemoMode !== 'undefined' && !financeDemoMode && document.getElementById('finance-shell')?.inert === false");
    assert.equal(await evaluate("financeStore.getItem('objectifRevenus')"), "1900");
    assert.equal(await evaluate("localStorage.getItem('objectifRevenus')"), "stable-intact");
    console.log("OK retour à la bêta personnelle : données préservées");
  }

} finally {
  await cdp("Target.disposeBrowserContext", {browserContextId}, null);
  socket.close();
}
