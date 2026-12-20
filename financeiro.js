import {command,newOperationId} from "./src/operations.js";
import {cents,periodBounds,orderDate,money,costSummary} from "./src/domain.mjs";
import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";

import {
    collection,
    getDocs,
    getDoc,
    doc, addDoc, updateDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";

import {
    auth,
    db
} from "./firebase.js";


// =========================================
// DOM
// =========================================

const sidebar =
    document.getElementById("sidebar");

const userAvatar =
    document.getElementById("userAvatar");

const sidebarUserName =
    document.getElementById("sidebarUserName");

const sidebarUserRole =
    document.getElementById("sidebarUserRole");

const logoutButton =
    document.getElementById("logoutButton");

const mobileMenu =
    document.getElementById("mobileMenu");

const companyName =
    document.getElementById("companyName");

const topbarAvatar =
    document.getElementById("topbarAvatar");

const totalRevenue =
    document.getElementById("totalRevenue");

const completedOrders =
    document.getElementById("completedOrders");

const averageTicket =
    document.getElementById("averageTicket");

const cancelledOrders =
    document.getElementById("cancelledOrders");

const searchFinance =
    document.getElementById("searchFinance");

const financePeriod =
    document.getElementById("financePeriod");

const financeTableBody =
    document.getElementById("financeTableBody");

const financeEmpty =
    document.getElementById("financeEmpty");

const transactionCount =
    document.getElementById("transactionCount");

const sideRevenue =
    document.getElementById("sideRevenue");

const sideOrders =
    document.getElementById("sideOrders");

const sideCancelled =
    document.getElementById("sideCancelled");

const revenueProgress =
    document.getElementById("revenueProgress");

const ordersProgress =
    document.getElementById("ordersProgress");

const cancelProgress =
    document.getElementById("cancelProgress");


// =========================================
// STATE
// =========================================

let currentEmpresaId = null;

let orders = [];
let ordersReady=false;
let expensesReady=false;
let expenses=[];


// =========================================
// FORMATTERS
// =========================================

function formatCurrency(value) {

    const number =
        Number(value) || 0;

    return number.toLocaleString(
        "pt-BR",
        {
            style: "currency",
            currency: "BRL"
        }
    );
}


function formatDate(timestamp) {

    if (!timestamp) {
        return "—";
    }

    let date;

    if (
        typeof timestamp.toDate === "function"
    ) {
        date = timestamp.toDate();
    }
    else if (
        timestamp instanceof Date
    ) {
        date = timestamp;
    }
    else {
        return "—";
    }

    return date.toLocaleDateString(
        "pt-BR"
    );
}


function formatOrderNumber(id, index) {

    if (!id) {
        return `#${String(index + 1).padStart(4, "0")}`;
    }

    return `#${id.slice(-6).toUpperCase()}`;
}


function getInitials(name) {

    if (!name) {
        return "N";
    }

    const parts =
        name
            .trim()
            .split(/\s+/)
            .filter(Boolean);

    if (parts.length === 1) {
        return parts[0]
            .slice(0, 2)
            .toUpperCase();
    }

    return (
        parts[0][0] +
        parts[parts.length - 1][0]
    ).toUpperCase();
}


function escapeHTML(value) {

    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}


// =========================================
// USER / COMPANY
// =========================================

async function loadUserData(user) {

    try {

        const userRef =
            doc(
                db,
                "users",
                user.uid
            );

        const userSnapshot =
            await getDoc(userRef);

        if (!userSnapshot.exists()) {
            throw new Error(
                "Perfil do usuário não encontrado."
            );
        }

        const userData =
            userSnapshot.data();

        currentEmpresaId =
            userData.empresaId;

        if (!currentEmpresaId) {
            throw new Error(
                "Empresa do usuário não encontrada."
            );
        }

        const name =
            userData.nome ||
            user.displayName ||
            "Usuário";

        const role =
            userData.role ||
            "usuário";

        sidebarUserName.textContent =
            name;

        sidebarUserRole.textContent =
            translateRole(role);

        const initials =
            getInitials(name);

        userAvatar.textContent =
            initials;

        topbarAvatar.textContent =
            initials;


        const empresaRef =
            doc(
                db,
                "empresas",
                currentEmpresaId
            );

        const empresaSnapshot =
            await getDoc(empresaRef);

        if (empresaSnapshot.exists()) {

            const empresaData =
                empresaSnapshot.data();

            companyName.textContent =
                empresaData.nome ||
                "Minha empresa";
        }
        else {

            companyName.textContent =
                "Minha empresa";
        }

        await Promise.all([loadOrders(),loadExpenses()]);

    }
    catch (error) {

        console.error(
            "Erro ao carregar usuário:",
            error
        );

        companyName.textContent =
            "NEXUS";

    }
}


function translateRole(role) {

    const roles = {
        owner: "Proprietário",
        admin: "Administrador",
        manager: "Gerente",
        employee: "Funcionário",
        usuário: "Usuário"
    };

    return (
        roles[role] ||
        "Usuário"
    );
}


// =========================================
// LOAD ORDERS
// =========================================

async function loadOrders() {

    if (!currentEmpresaId) {
        return;
    }

    try {

        const ordersRef =
            collection(
                db,
                "empresas",
                currentEmpresaId,
                "pedidos"
            );

        const snapshot =
            await getDocs(ordersRef);

        orders =
            snapshot.docs.map(
                orderDoc => {

                    const data =
                        orderDoc.data();

                    return {
                        id: orderDoc.id,
                        ...data
                    };
                }
            );


        orders.sort(
            (a, b) => {

                const dateA =
                    getTimestampMillis(
                        a.criadoEm
                    );

                const dateB =
                    getTimestampMillis(
                        b.criadoEm
                    );

                return dateB - dateA;
            }
        );


        ordersReady=true;
        renderFinance();

    }
    catch (error) {

        console.error(
            "Erro ao carregar pedidos:",
            error
        );

        ordersReady=false;
        orders = [];
        renderFinance();
        totalRevenue.textContent="Indisponível";
        financeEmpty.textContent="Não foi possível carregar os pedidos. Tente novamente.";

    }
}


// =========================================
// TIMESTAMP
// =========================================

function getTimestampMillis(timestamp) {

    if (!timestamp) {
        return 0;
    }

    if (
        typeof timestamp.toMillis === "function"
    ) {
        return timestamp.toMillis();
    }

    if (
        typeof timestamp.toDate === "function"
    ) {
        return timestamp.toDate().getTime();
    }

    if (
        timestamp instanceof Date
    ) {
        return timestamp.getTime();
    }

    return 0;
}


// =========================================
// DATE FILTER
// =========================================

function isWithinSelectedPeriod(order) {
    const d=orderDate(order);const [start,end]=periodBounds(financePeriod.value);
    return d && d>=start && d<=end;
}

// =========================================
// FILTER
// =========================================

function getFilteredOrders() {

    const search =
        searchFinance.value
            .trim()
            .toLowerCase();


    return orders.filter(
        order => {

            if (
                !isWithinSelectedPeriod(order)
            ) {
                return false;
            }


            if (!search) {
                return true;
            }


            const orderId =
                String(order.id || "")
                    .toLowerCase();

            const clientName =
                String(
                    order.clienteNome ||
                    order.cliente ||
                    ""
                ).toLowerCase();

            const status =
                String(
                    order.status || ""
                ).toLowerCase();


            return (
                orderId.includes(search) ||
                clientName.includes(search) ||
                status.includes(search)
            );
        }
    );
}


// =========================================
// RENDER FINANCE
// =========================================

function renderFinance() {

    const filteredOrders =
        getFilteredOrders();


    updateSummary(orders.filter(isWithinSelectedPeriod));
    if(!ordersReady)totalRevenue.textContent="Indisponível";


    renderTable(filteredOrders);
    renderExpenses();
    renderCostSummary();
}


// =========================================
// SUMMARY
// =========================================

function updateSummary(list) {

    const completed =
        list.filter(
            order =>
                normalizeStatus(order.status)
                === "concluido"
        );


    const cancelled =
        list.filter(
            order =>
                normalizeStatus(order.status)
                === "cancelado"
        );


    const revenue =
        completed.reduce(
            (total, order) => {

                return (
                    total +
                    getOrderTotal(order)
                );

            },
            0
        );


    const average =
        completed.length > 0
            ? revenue / completed.length
            : 0;


    totalRevenue.textContent =
        formatCurrency(revenue);

    completedOrders.textContent =
        completed.length;

    averageTicket.textContent =
        formatCurrency(average);

    cancelledOrders.textContent =
        cancelled.length;


    sideRevenue.textContent =
        formatCurrency(revenue);

    sideOrders.textContent =
        completed.length;

    sideCancelled.textContent =
        cancelled.length;


    transactionCount.textContent =
        `${completed.length} ${
            completed.length === 1
                ? "venda"
                : "vendas"
        }`;


    updateProgress(
        completed.length,
        cancelled.length
    );
}


// =========================================
// PROGRESS
// =========================================

function updateProgress(
    completed,
    cancelled
) {

    const total =
        completed + cancelled;


    if (total <= 0) {

        revenueProgress.style.width =
            "0%";

        ordersProgress.style.width =
            "0%";

        cancelProgress.style.width =
            "0%";

        return;
    }


    const completedPercentage =
        Math.min(
            (completed / total) * 100,
            100
        );


    const cancelledPercentage =
        Math.min(
            (cancelled / total) * 100,
            100
        );


    revenueProgress.style.width =
        `${completedPercentage}%`;

    ordersProgress.style.width =
        `${completedPercentage}%`;

    cancelProgress.style.width =
        `${cancelledPercentage}%`;
}


// =========================================
// RENDER TABLE
// =========================================

function renderTable(list) {

    financeTableBody.innerHTML = "";


    const completed =
        list.filter(
            order =>
                normalizeStatus(order.status)
                === "concluido"
        );


    const cancelled =
        list.filter(
            order =>
                normalizeStatus(order.status)
                === "cancelado"
        );


    const financialOrders =
        [
            ...completed,
            ...cancelled
        ].sort(
            (a, b) => {

                return (
                    getTimestampMillis(
                        b.criadoEm
                    ) -
                    getTimestampMillis(
                        a.criadoEm
                    )
                );
            }
        );


    if (financialOrders.length === 0) {

        financeEmpty.classList.add(
            "visible"
        );

        return;
    }


    financeEmpty.classList.remove(
        "visible"
    );


    financialOrders.forEach(
        (order, index) => {

            const tr =
                document.createElement("tr");


            const clientName =
                getClientName(order);


            const initials =
                getInitials(clientName);


            const itemsCount =
                getItemsCount(order);


            const status =
                normalizeStatus(
                    order.status
                );


            const statusLabel =
                status === "concluido"
                    ? "Concluído"
                    : "Cancelado";


            const orderTotal =
                getOrderTotal(order);


            tr.innerHTML = `

                <td>
                    <span class="finance-order">
                        ${escapeHTML(
                            formatOrderNumber(
                                order.id,
                                index
                            )
                        )}
                    </span>
                </td>


                <td>

                    <div class="finance-client">

                        <span class="finance-client-avatar">
                            ${escapeHTML(initials)}
                        </span>

                        <span class="finance-client-name">
                            ${escapeHTML(clientName)}
                        </span>

                    </div>

                </td>


                <td>
                    <span class="finance-items">
                        ${itemsCount}
                        ${
                            itemsCount === 1
                                ? "item"
                                : "itens"
                        }
                    </span>
                </td>


                <td>
                    <span class="finance-date">
                        ${escapeHTML(
                            formatDate(orderDate(order))
                        )}
                    </span>
                </td>


                <td>

                    <span
                        class="finance-status ${status}"
                    >
                        ${statusLabel}
                    </span>

                </td>


                <td>
                    <span class="finance-price">
                        ${formatCurrency(orderTotal)}
                    </span>
                </td>

            `;


            financeTableBody.appendChild(
                tr
            );

        }
    );
}


// =========================================
// STATUS
// =========================================

function normalizeStatus(status) {

    const value =
        String(
            status || "pendente"
        )
            .trim()
            .toLowerCase();


    if (
        value === "concluído" ||
        value === "concluido"
    ) {
        return "concluido";
    }


    if (
        value === "cancelado" ||
        value === "cancelada"
    ) {
        return "cancelado";
    }


    if (
        value === "andamento" ||
        value === "em andamento" ||
        value === "em processo"
    ) {
        return "andamento";
    }


    return value;
}


// =========================================
// ORDER TOTAL
// =========================================

function getOrderTotal(order) {

    if (
        typeof order.total === "number"
    ) {
        return order.total;
    }


    if (
        typeof order.valorTotal === "number"
    ) {
        return order.valorTotal;
    }


    if (
        typeof order.total === "string"
    ) {

        const parsed =
            Number(
                order.total
                    .replace("R$", "")
                    .replace(/\./g, "")
                    .replace(",", ".")
                    .trim()
            );

        if (
            Number.isFinite(parsed)
        ) {
            return parsed;
        }
    }


    if (
        typeof order.valorTotal === "string"
    ) {

        const parsed =
            Number(
                order.valorTotal
                    .replace("R$", "")
                    .replace(/\./g, "")
                    .replace(",", ".")
                    .trim()
            );

        if (
            Number.isFinite(parsed)
        ) {
            return parsed;
        }
    }


    if (
        Array.isArray(order.itens)
    ) {

        return order.itens.reduce(
            (total, item) => {

                const quantity =
                    Number(
                        item.quantidade
                    ) || 0;

                const price =
                    Number(
                        item.preco
                    ) || 0;

                return (
                    total +
                    quantity * price
                );

            },
            0
        );
    }


    return 0;
}


// =========================================
// CLIENT NAME
// =========================================

function getClientName(order) {

    return (
        order.clienteNome ||
        order.cliente ||
        order.nomeCliente ||
        "Cliente não informado"
    );
}


// =========================================
// ITEMS COUNT
// =========================================

function getItemsCount(order) {

    if (
        !Array.isArray(order.itens)
    ) {
        return 0;
    }


    return order.itens.reduce(
        (total, item) => {

            return (
                total +
                (
                    Number(
                        item.quantidade
                    ) || 0
                )
            );

        },
        0
    );
}


// =========================================
// SEARCH
// =========================================

searchFinance.addEventListener(
    "input",
    () => {

        renderFinance();

    }
);


// =========================================
// PERIOD
// =========================================

financePeriod.addEventListener(
    "change",
    () => {

        renderFinance();

    }
);


// =========================================
// LOGOUT
// =========================================

logoutButton.addEventListener(
    "click",
    async () => {

        try {

            await signOut(auth);

            window.location.href =
                "index.html";

        }
        catch (error) {

            console.error(
                "Erro ao sair:",
                error
            );

        }

    }
);


// =========================================
// MOBILE MENU
// =========================================

mobileMenu.addEventListener(
    "click",
    () => {

        sidebar.classList.toggle(
            "open"
        );

    }
);


// =========================================
// CLOSE MOBILE MENU
// =========================================

document.addEventListener(
    "click",
    event => {

        if (
            window.innerWidth > 900
        ) {
            return;
        }


        const clickedInsideSidebar =
            sidebar.contains(
                event.target
            );

        const clickedMenu =
            mobileMenu.contains(
                event.target
            );


        if (
            !clickedInsideSidebar &&
            !clickedMenu
        ) {

            sidebar.classList.remove(
                "open"
            );

        }

    }
);


// =========================================
// AUTH
// =========================================

onAuthStateChanged(
    auth,
    async user => {

        if (!user) {

            window.location.href =
                "index.html";

            return;
        }


        await loadUserData(
            user
        );

    }
);

const expenseForm=document.getElementById("expenseForm");
const expenseMessage=document.getElementById("expenseMessage");
const expenseDate=document.getElementById("expenseDate");
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
expenseDate.value=localDate();
expenseDate.max=localDate();
const expensesRef=()=>collection(db,"empresas",currentEmpresaId,"despesas");
async function loadExpenses(){
  try{const snap=await getDocs(expensesRef());expenses=snap.docs.map(d=>({...d.data(),id:d.id}));expensesReady=true;expenseMessage.textContent="";renderExpenses();}
  catch(e){expensesReady=false;expenseMessage.textContent="Despesas indisponíveis. Verifique as regras do Firestore.";renderExpenses();}
}
function expensesInPeriod(){
  const [start,end]=periodBounds(financePeriod.value);
  return expenses.filter(e=>{const d=new Date(e.data+"T12:00:00");return e.cancelada!==true&&d>=start&&d<=end;}).sort((a,b)=>b.data.localeCompare(a.data));
}
function renderExpenses(){
  const rows=document.getElementById("expenseRows");rows.replaceChildren();
  const expenseTotal=document.getElementById("expenseTotal");
  const result=document.getElementById("estimatedResult");
  if(!expensesReady){expenseTotal.textContent=result.textContent="—";return;}
  const list=expensesInPeriod(); const sum=list.reduce((v,e)=>v+cents(e.valor),0)/100;
  expenseTotal.textContent=money(sum);
  // Search filters the table, not the period's financial result.
  const revenue=orders.filter(o=>o.status==="concluido"&&isWithinSelectedPeriod(o)).reduce((v,o)=>v+cents(getOrderTotal(o)),0)/100;
  result.textContent=ordersReady?money(revenue-sum):"—";
  if(!list.length){const tr=document.createElement("tr");const td=document.createElement("td");td.colSpan=5;td.textContent="Nenhuma despesa registrada no período.";tr.append(td);rows.append(tr);}
  for(const e of list){
    const tr=document.createElement("tr");
    for(const value of [e.data,e.descricao,e.categoria,money(e.valor)]){const td=document.createElement("td");td.textContent=value;tr.append(td);}
    const td=document.createElement("td");const button=document.createElement("button");button.textContent="Anular";
    button.addEventListener("click",async()=>{if(!confirm("Anular a despesa? O registro será preservado."))return;button.disabled=true;try{await command(currentEmpresaId,"voidExpense",{id:e.id});await loadExpenses();}catch(err){expenseMessage.textContent="Falha ao anular a despesa.";button.disabled=false;}});
    td.append(button);tr.append(td);rows.append(tr);
  }
}
let expenseOperationId=newOperationId();
expenseForm.addEventListener("submit",async e=>{
  e.preventDefault();if(!currentEmpresaId||!expensesReady)return;
  const btn=document.getElementById("expenseSave");if(btn.disabled)return;
  btn.disabled=true;try{
    const descricao=document.getElementById("expenseDescription").value.trim();
    const categoria=document.getElementById("expenseCategory").value.trim();
    const valor=cents(document.getElementById("expenseAmount").value)/100;
    if(!descricao||!categoria||valor<=0||expenseDate.value>localDate()||!expenseDate.value)throw new Error("Dados inválidos.");
    await command(currentEmpresaId,"createExpense",{descricao,categoria,valor,data:expenseDate.value},expenseOperationId);
    expenseOperationId=newOperationId();
    expenseForm.reset();expenseDate.value=localDate();await loadExpenses();
  }catch(err){expenseMessage.textContent=err.message||"Não foi possível registrar a despesa.";}finally{btn.disabled=false;}
});
document.getElementById("exportFinance").addEventListener("click",()=>{
  if(!ordersReady||!expensesReady){expenseMessage.textContent="Não é possível exportar enquanto os dados estão indisponíveis.";return;}
  const cell=value=>{let s=String(value??"");if(["=","+","@","-",String.fromCharCode(9),String.fromCharCode(13)].includes(s.trimStart()[0]) || s.startsWith(String.fromCharCode(9)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const data=[["Tipo","Data","Descrição","Valor BRL"],...orders.filter(o=>o.status==="concluido"&&isWithinSelectedPeriod(o)).map(o=>["Faturamento",orderDate(o)?.toLocaleDateString("pt-BR"),o.clienteNome,getOrderTotal(o)]),...expensesInPeriod().map(e=>["Despesa",e.data,e.descricao,e.valor])];
  const url=URL.createObjectURL(new Blob(["﻿"+data.map(row=>row.map(cell).join(";")).join("\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="nexus-financeiro.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});

function renderCostSummary(){
 const cmv=document.getElementById("cmvValue"),gross=document.getElementById("grossMarginValue"),note=document.getElementById("costCoverage");
 if(!ordersReady){cmv.textContent=gross.textContent="—";note.textContent="Dados de vendas indisponíveis.";return;}
 try{
 const summary=costSummary(orders.filter(isWithinSelectedPeriod));
 cmv.textContent=summary.cmv===null?"Incompleto":money(summary.cmv);
 gross.textContent=summary.margemBruta===null?"Indisponível":money(summary.margemBruta);
 note.textContent=summary.semCusto?summary.semCusto+" pedido(s) sem custo histórico completo. CMV conhecido: "+money(summary.cmvConhecido)+".":summary.conhecidos+" pedido(s) com custo registrado.";
 }catch{cmv.textContent=gross.textContent="—";note.textContent="Não foi possível calcular custos históricos.";}
}
