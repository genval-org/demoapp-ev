

let pieChart = null;
let barChart = null;
let deleteExpenseId = null;

//----Launch Screen ----

document.addEventListener("DOMContentLoaded", () => {

    // Automatic Date Input For Current Day And Month Filters.

    const today = new Date().toISOString().split("T")[0];
    const dateInput = document.getElementById("input-date");
    if (dateInput) dateInput.value = today;

    const currentMonth = today.substring(0, 7);
    const filterMonth = document.getElementById("filter-month");
    if (filterMonth) filterMonth.value = currentMonth;

    const monthDisplay = document.getElementById("current-month-display");
    if (monthDisplay) {
        monthDisplay.innerText = new Date().toLocaleString("default", {
            month: "long",
            year: "numeric"
        });
    }

    loadDashboard();
    loadExpenses();
});

// -----Tab Switching Navigation  ------

function showSection(sectionName) {
    const sections = document.querySelectorAll(".section");
    sections.forEach(section => section.classList.add("hidden"));

    const activeSection = document.getElementById(`section-${sectionName}`);
    if (activeSection) activeSection.classList.remove("hidden");

    const navItems = document.querySelectorAll(".nav-item");
    navItems.forEach(item => item.classList.remove("active"));

    const selectedNav = document.querySelector(`[data-section="${sectionName}"]`);
    if (selectedNav) selectedNav.classList.add("active");

    const title = document.getElementById("page-title");
    const subtitle = document.getElementById("page-subtitle");

    const titles = {
        dashboard: { title: "Dashboard", subtitle: "Your financial overview at a glance" },
        add: { title: "Add Expense", subtitle: "Track your spending intelligently" },
        expenses: { title: "All Expenses", subtitle: "View and manage your transactions" },
        insights: { title: "AI Insights", subtitle: "Smart analysis powered by Gemini AI" }
    };

    if (title && subtitle && titles[sectionName]) {
        title.innerText = titles[sectionName].title;
        subtitle.innerText = titles[sectionName].subtitle;
    }

     //  updating data tables in the background . 

    if (sectionName === "dashboard") loadDashboard();
    if (sectionName === "expenses") loadExpenses();
    if (sectionName === "insights") loadInsights();
}

//-------Filling Dashboard With API Data And Rendering Charts.------

async function loadDashboard() {
    try {
        const response = await fetch("/api/summary");
        const data = await response.json();

        // Updated global application metric output labels to Rupees (₹)
        document.getElementById("stat-monthly").innerText = `₹${Number(data.monthly_total).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        document.getElementById("stat-count").innerText = data.monthly_count;
        document.getElementById("stat-avg").innerText = `₹${Number(data.avg_per_transaction).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        document.getElementById("stat-top-cat").innerText = data.top_category || "N/A";

        renderPieChart(data.by_category);
        renderBarChart(data.monthly_trend);
        loadRecentExpenses();
    } catch (error) {
        console.error("Dashboard Error:", error);
        showToast("Failed to load dashboard statistics", false);
    }
}

async function loadRecentExpenses() {
    try {
        const response = await fetch("/api/expenses");
        const data = await response.json();
        const container = document.getElementById("recent-expenses-list");
        if (!container) return;

        const expenses = data.expenses ? data.expenses.slice(0, 5) : [];

        if (expenses.length === 0) {
            container.innerHTML = `
                <div class="empty-state" style="text-align:center; padding: 20px; color:#64748b;">
                    <i class="fa-solid fa-inbox" style="font-size: 24px; margin-bottom:8px;"></i>
                    <p>No expenses recorded yet.</p>
                </div>`;
            return;
        }

        container.innerHTML = "";
        expenses.forEach(expense => {
            container.innerHTML += `
                <div class="recent-item" style="display:flex; justify-content:space-between; padding:12px; border-bottom:1px solid #f1f5f9;">
                    <div class="recent-info">
                        <div class="recent-desc" style="font-weight:600; color:#1e293b;">${expense.description}</div>
                        <div class="recent-date" style="font-size:12px; color:#94a3b8;">${expense.date}</div>
                    </div>
                    <div class="recent-amount" style="font-weight:700; color:#0f172a;">
                        ₹${Number(expense.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                </div>`;
        });
    } catch (error) {
        console.error(error);
    }
}

// -------Saving an entry to the database.------

async function addExpense() {
    const amount = document.getElementById("input-amount").value;
    const description = document.getElementById("input-description").value;
    const date = document.getElementById("input-date").value;
    const category = document.getElementById("input-category").value;

    if (!amount || !description || !date) {
        showFormMessage("Please fill in all requested fields", false);
        return;
    }

     // Lock down the save button and turn it into a loading spinner(User cant click it while backend runs)(avoids mutliple data entires)

    const submitBtn = document.getElementById("submit-btn");
    const originalHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Processing with AI...`;

    try {
        const response = await fetch("/api/add-expense", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ amount, description, date, category })
        });

        const data = await response.json();

        if (response.ok) {
            showFormMessage(data.message, true);
            showToast("Transaction logged successfully!", true);
            resetForm();
            loadDashboard();
        } else {
            showFormMessage(data.error || "An error occurred", false);
        }
    } catch (error) {
        console.error(error);
        showFormMessage("Server connection lost", false);
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHtml;
    }
}

function resetForm() {
    document.getElementById("input-amount").value = "";
    document.getElementById("input-description").value = "";
    document.getElementById("input-date").value = new Date().toISOString().split("T")[0];
    document.getElementById("input-category").value = "auto";
}

function showFormMessage(message, success = true) {
    const box = document.getElementById("form-message");
    if (!box) return;
    box.classList.remove("hidden");
    box.className = success ? "success-message" : "error-message"; 
    box.innerText = message;
    setTimeout(() => box.classList.add("hidden"), 4000);
}

//  -------All Expenses Section With Filtering and  Deletion .-------

async function loadExpenses() {
    try {
        // Check what settings the user picked in the filtering dropdown filters.
        const month = document.getElementById("filter-month")?.value || "";
        const category = document.getElementById("filter-category")?.value || "all";

        const url = `/api/expenses?month=${month}&category=${category}`;
        const response = await fetch(url);
        const data = await response.json();

        const tableBody = document.getElementById("expenses-table-body");
        const countLabel = document.getElementById("expense-count-label");
        const expenses = data.expenses || [];

        if (countLabel) countLabel.innerText = `Showing ${expenses.length} expenses`;
        if (!tableBody) return;

        // Display an empty search box look if no items fit the filter rules

        if (expenses.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align:center; padding:30px; color:#94a3b8;">
                        <i class="fa-solid fa-folder-open" style="font-size:28px; margin-bottom:10px; display:block;"></i>
                        No matching transactions found
                    </td>
                </tr>`;
            return;
        }

        tableBody.innerHTML = "";
        expenses.forEach(expense => {
            tableBody.innerHTML += `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                    <td class="td-date" style="padding:12px;">${expense.date}</td>
                    <td style="padding:12px; font-weight:500;">${expense.description}</td>
                    <td style="padding:12px;">
                        <span class="badge badge-${expense.category.toLowerCase()}" style="padding:4px 8px; border-radius:12px; font-size:12px; font-weight:600;">
                            ${expense.category}
                        </span>
                    </td>
                    <td class="td-amount" style="padding:12px; font-weight:600; color:#0f172a;">
                        ₹${Number(expense.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td style="padding:12px;">
                        <button class="btn-delete" style="background:none; border:none; color:#ef4444; cursor:pointer;" onclick="openDeleteModal(${expense.id})">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </td>
                </tr>`;
        });
    } catch (error) {
        console.error(error);
        showToast("Failed to sync structural list view", false);
    }
}

//  -------Double confirmation modal for deleting an expense record permanently from the database.------

function openDeleteModal(id) {
    deleteExpenseId = id;
    const modal = document.getElementById("modal-overlay");
    if (modal) modal.classList.remove("hidden");
    const confirmBtn = document.getElementById("confirm-delete-btn");
    if (confirmBtn) confirmBtn.onclick = deleteExpense;
}

function closeModal() {
    const modal = document.getElementById("modal-overlay");
    if (modal) modal.classList.add("hidden");
}

async function deleteExpense() {
    try {
        const response = await fetch(`/api/expense/${deleteExpenseId}`, { method: "DELETE" });
        const data = await response.json();

        if (response.ok) {
            showToast(data.message || "Record cleared", true);
            closeModal();
            loadExpenses();
            loadDashboard();
        } else {
            showToast("Action rejected by database", false);
        }
    } catch (error) {
        console.error(error);
    }
}

// Transforms AI-generated markdown insights into styled HTML for display in the insights section Also changing dollar to ruppe .


function parseMarkdown(text) {
    if (!text) return "";
    let html = text;
    // Cleans potential AI output string dollar mismatches to Rupees dynamically
    html = html.replace(/\$/g, "₹");
    html = html.replace(/^### (.*$)/gim, '<h4 style="color:#0f172a; font-size:1.15rem; margin-top:16px; margin-bottom:8px; font-weight:700;">$1</h4>');
    html = html.replace(/^## (.*$)/gim, '<h3 style="color:#1e293b; font-size:1.25rem; margin-top:18px; margin-bottom:8px; font-weight:700;">$1</h3>');
    html = html.replace(/^# (.*$)/gim, '<h2 style="color:#1e293b; font-size:1.5rem; margin-top:20px; margin-bottom:10px; font-weight:800;">$1</h2>');
    html = html.replace(/\*\*(.*)\*\*/gim, '<strong style="color:#0f172a; font-weight:600;">$1</strong>');
    html = html.replace(/\*(.*)\*/gim, '<em>$1</em>');
    html = html.replace(/^\s*-\s*(.*$)/gim, '<li style="margin-left:16px; margin-bottom:6px; list-style-type: disc;">$1</li>');
    return html.split('\n').map(line => {
        if (!line.trim().startsWith('<h') && !line.trim().startsWith('<li') && line.trim() !== '') {
            return `<p style="margin-bottom:10px; color:#334155;">${line}</p>`;
        }
        return line;
    }).join('');
}

// -------Fetching AI-generated insights from the backend and displaying them in the insights section.-------

async function loadInsights() {
    const loading = document.getElementById("insights-loading");
    const output = document.getElementById("insights-output");
    const idle = document.getElementById("insights-idle");

    if (idle) idle.classList.add("hidden");
    if (output) output.classList.add("hidden");
    if (loading) loading.classList.remove("hidden");

    try {
        const response = await fetch("/api/insights");
        const data = await response.json();

        if (loading) loading.classList.add("hidden");
        if (output) {
            output.classList.remove("hidden");
            if (data && data.insight) {
                output.innerHTML = `<div class="insight-card" style="background:#fff; border-radius:12px; padding:24px; box-shadow:0 4px 6px -1px rgba(0,0,0,0.05); border:1px solid #e2e8f0; line-height:1.7;">${parseMarkdown(data.insight)}</div>`;
            } else {
                output.innerHTML = `<div style="color:#f43f5e; padding:16px; border-radius:8px; background:#fff1f2; border:1px solid #fda4af;">⚠️ Received empty insight data from server.</div>`;
            }
        }
    } catch (error) {
        console.error("Insights error:", error);
        if (loading) loading.classList.add("hidden");
        if (output) {
            output.classList.remove("hidden");
            output.innerHTML = `<div style="color:#f43f5e; padding:16px; border-radius:8px; background:#fff1f2; border:1px solid #fda4af;">Failed to communicate with AI engine.</div>`;
        }
    }
}

// -----Pop up Toast-----

function showToast(message, success = true) {
    const toast = document.getElementById("toast");
    const toastMessage = document.getElementById("toast-message");
    if (!toast || !toastMessage) return;

  // Set matching colors dynamically: Green if successful operation, Red if it failed

    toastMessage.innerText = message;
    toast.style.background = success ? "#10b981" : "#ef4444";
    toast.classList.remove("hidden");

    setTimeout(() => toast.classList.add("hidden"), 3000);
}

// -----Canvas Chart Functions for Dashboard Section -----

function renderPieChart(categoryData) {
    const canvas = document.getElementById("category-pie-chart");
    if (!canvas) return;

    const labels = Object.keys(categoryData || {});
    const values = Object.values(categoryData || {});

    if (pieChart) pieChart.destroy();

    const emptyState = document.getElementById("pie-empty");
    if (labels.length === 0) {
        if (emptyState) emptyState.classList.remove("hidden");
        return;
    }
    if (emptyState) emptyState.classList.add("hidden");

    pieChart = new Chart(canvas, {
        type: "pie",
        data: {
            labels: labels,
            datasets: [{
                data: values,
                backgroundColor: ["#3b82f6", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444", "#06b6d4", "#64748b"]
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    });
}

function renderBarChart(monthlyTrend) {
    const canvas = document.getElementById("monthly-bar-chart");
    if (!canvas) return;

    if (barChart) barChart.destroy();

    const emptyState = document.getElementById("bar-empty");
    if (!monthlyTrend || monthlyTrend.length === 0) {
        if (emptyState) emptyState.classList.remove("hidden");
        return;
    }
    if (emptyState) emptyState.classList.add("hidden");

    // Map month names and spending metrics values out cleanly into distinct drawing arrays

    const labels = monthlyTrend.map(item => item.month);
    const values = monthlyTrend.map(item => item.total);

    // Initialize standard progress Bar layout.

    barChart = new Chart(canvas, {
        type: "bar",
        data: {
            labels: labels,
            datasets: [{
                // Updated chart metrics to display Rupees (₹)
                label: "Monthly Volume Spend (₹)",
                data: values,
                backgroundColor: "#3b82f6",
                borderRadius: 4
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
    });
}