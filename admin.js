const { createClient, escapeHtml, formatDate } = window.orderSystem;
const { orderDate, displayOrderDate, mealLabel, orderPackageCount, summarizeOrders, dailyDishMatrix } = window.orderReport;
const { downloadWorkbook } = window.orderExport;

const authPanel = document.getElementById("authPanel");
const accountStatus = document.getElementById("accountStatus");
const adminDashboard = document.getElementById("adminDashboard");
const pageMessage = document.getElementById("pageMessage");
const productList = document.getElementById("adminProductList");
const summaryList = document.getElementById("summaryList");
const history = document.getElementById("orderHistory");
const orderHistorySummary = document.getElementById("orderHistorySummary");
const applicationList = document.getElementById("applicationList");
const packageEditorList = document.getElementById("packageEditorList");
const packageSaveMessage = document.getElementById("packageSaveMessage");
const savePackagePresets = document.getElementById("savePackagePresets");
const clearOrdersButton = document.getElementById("clearOrders");
const clearOrdersDialog = document.getElementById("clearOrdersDialog");
const clearOrdersMessage = document.getElementById("clearOrdersMessage");
const exportOrdersButton = document.getElementById("exportOrders");
const exportOrdersMessage = document.getElementById("exportOrdersMessage");
const dailyOrderStats = document.getElementById("dailyOrderStats");
const orderDateFilter = document.getElementById("orderDateFilter");
const dailyDishHead = document.getElementById("dailyDishHead");
const dailyDishList = document.getElementById("dailyDishList");
const dailyDishScope = document.getElementById("dailyDishScope");
const refreshOrdersButton = document.getElementById("refreshOrders");

let db;
let currentUser = null;
let currentProfile = null;
let products = [];
let packagePresets = [];
let orders = [];
let orderReport = summarizeOrders(orders);
let isLoadingOrders = false;
let isClearingOrders = false;
let isExportingOrders = false;

const PACKAGE_PRICES = [6000, 7000];

function formatPrice(price) {
  return Number(price).toLocaleString("zh-TW");
}

function setMessage(element, text, type = "error") {
  element.textContent = text;
  element.className = `form-message ${type}`;
}

function showPageError(text) {
  pageMessage.textContent = text;
  pageMessage.classList.remove("hidden");
}

function friendlyAuthError(error) {
  const message = error?.message || "操作失敗，請稍後再試。";
  if (/invalid login credentials/i.test(message)) return "電子信箱或密碼不正確。";
  if (/email not confirmed/i.test(message)) return "請先到信箱完成驗證，再回來登入。";
  if (/already registered|already been registered/i.test(message)) return "這個電子信箱已註冊，請直接登入。";
  if (/password/i.test(message) && /least|short|characters/i.test(message)) return "密碼至少需要 8 個字元。";
  return message;
}

function setSignedOutView() {
  currentUser = null;
  currentProfile = null;
  authPanel.classList.remove("hidden");
  accountStatus.classList.add("hidden");
  adminDashboard.classList.add("hidden");
}

function setPendingView(profile) {
  authPanel.classList.add("hidden");
  adminDashboard.classList.add("hidden");
  accountStatus.classList.remove("hidden");
  const label = profile.status === "rejected" ? "未通過" : "待審核";
  const help = profile.status === "rejected"
    ? "這份管理者申請未通過。如需重新申請，請聯絡現有管理者。"
    : "申請已送出，請等待現有管理者核准後再登入。";
  document.getElementById("statusText").textContent =
    `${profile.display_name || currentUser.email}（${currentUser.email}）：${label}。${help}`;
}

async function loadProfile() {
  const { data, error } = await db
    .from("admin_profiles")
    .select("user_id,email,display_name,reason,status,created_at")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("找不到這個帳號的管理者申請資料，請聯絡系統管理者。");
  currentProfile = data;
  return data;
}

async function handleSession(session) {
  if (!session?.user) {
    setSignedOutView();
    return;
  }

  currentUser = session.user;
  try {
    const profile = await loadProfile();
    if (profile.status !== "approved") {
      setPendingView(profile);
      return;
    }

    authPanel.classList.add("hidden");
    accountStatus.classList.add("hidden");
    adminDashboard.classList.remove("hidden");
    document.getElementById("welcomeText").textContent = `${profile.display_name || currentUser.email}，您好`;
    await loadDashboard();
  } catch (error) {
    setSignedOutView();
    showPageError(error.message);
  }
}

document.getElementById("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  const output = document.getElementById("loginMessage");
  button.disabled = true;
  button.textContent = "登入中…";
  output.classList.add("hidden");

  const { error } = await db.auth.signInWithPassword({
    email: document.getElementById("loginEmail").value.trim(),
    password: document.getElementById("loginPassword").value
  });

  button.disabled = false;
  button.textContent = "登入";
  if (error) setMessage(output, friendlyAuthError(error));
});

document.getElementById("applyForm").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  const output = document.getElementById("applyMessage");
  const displayName = document.getElementById("applyName").value.trim();
  const reason = document.getElementById("applyReason").value.trim();
  button.disabled = true;
  button.textContent = "申請送出中…";
  output.classList.add("hidden");

  const { data, error } = await db.auth.signUp({
    email: document.getElementById("applyEmail").value.trim(),
    password: document.getElementById("applyPassword").value,
    options: {
      emailRedirectTo: window.location.href.split(/[?#]/)[0],
      data: { display_name: displayName, admin_reason: reason }
    }
  });

  button.disabled = false;
  button.textContent = "送出管理者申請";
  if (error) {
    setMessage(output, friendlyAuthError(error));
    return;
  }

  event.currentTarget.reset();
  if (data.session) {
    setMessage(output, "申請已送出，目前狀態為待審核。", "success");
  } else {
    setMessage(output, "申請已送出。請到信箱完成驗證，再等待管理者核准。", "success");
  }
});

document.querySelectorAll("[data-logout]").forEach(button => {
  button.addEventListener("click", async () => { await db.auth.signOut(); });
});

async function loadProducts() {
  productList.innerHTML = '<div class="empty">載入中…</div>';
  const { data, error } = await db
    .from("products")
    .select("id,name,active,sort_order")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  products = data || [];
  renderProducts();
  renderPackageEditor();
}

async function loadPackagePresets() {
  const { data, error } = await db
    .from("package_presets")
    .select("id,price,name,package_preset_items(product_id,quantity)")
    .in("price", PACKAGE_PRICES)
    .order("price", { ascending: true });
  if (error) throw error;
  packagePresets = data || [];
  renderPackageEditor();
}

function packageQuantity(price, productId) {
  const preset = packagePresets.find(item => Number(item.price) === price);
  const item = preset?.package_preset_items?.find(entry => entry.product_id === productId);
  return Number(item?.quantity) || 0;
}

function renderPackageEditor() {
  if (!packageEditorList) return;
  if (!products.length) {
    packageEditorList.innerHTML = '<div class="empty">請先在品項管理新增菜色。</div>';
    return;
  }

  packageEditorList.innerHTML = "";
  products.forEach(product => {
    const row = document.createElement("div");
    row.className = `package-editor-row${product.active ? "" : " inactive"}`;
    row.innerHTML = `
      <div class="package-editor-name">
        <strong>${escapeHtml(product.name)}</strong>
        ${product.active ? "" : '<span class="status-chip rejected">已停用</span>'}
      </div>
      <label><span class="mobile-only">6,000 數量</span>
        <input class="package-qty-input" data-package-price="6000" data-product-id="${product.id}" type="number" min="0" step="1" value="${packageQuantity(6000, product.id)}" aria-label="${escapeHtml(product.name)} 6,000 元套餐數量" ${product.active ? "" : "disabled"} />
      </label>
      <label><span class="mobile-only">7,000 數量</span>
        <input class="package-qty-input" data-package-price="7000" data-product-id="${product.id}" type="number" min="0" step="1" value="${packageQuantity(7000, product.id)}" aria-label="${escapeHtml(product.name)} 7,000 元套餐數量" ${product.active ? "" : "disabled"} />
      </label>`;
    packageEditorList.appendChild(row);
  });

  packageEditorList.querySelectorAll(".package-qty-input").forEach(input => {
    input.addEventListener("input", () => {
      input.value = Math.max(0, Math.floor(Number(input.value) || 0));
      packageSaveMessage.classList.add("hidden");
    });
  });
}

savePackagePresets.addEventListener("click", async () => {
  savePackagePresets.disabled = true;
  savePackagePresets.textContent = "儲存中…";
  packageEditorList.inert = true;
  packageSaveMessage.classList.add("hidden");

  try {
    const parameters = {};
    PACKAGE_PRICES.forEach(price => {
      parameters[`p_items_${price}`] = [...packageEditorList.querySelectorAll(`.package-qty-input[data-package-price="${price}"]:enabled`)]
        .map(input => ({ product_id: input.dataset.productId, quantity: Number(input.value) || 0 }))
        .filter(item => item.quantity > 0);
    });
    const { error } = await db.rpc("save_package_presets", parameters);
    if (error) throw error;
    await loadPackagePresets();
    setMessage(packageSaveMessage, "6,000 與 7,000 元套餐已儲存。", "success");
  } catch (error) {
    setMessage(packageSaveMessage, `套餐儲存失敗：${error.message}`);
  } finally {
    packageEditorList.inert = false;
    savePackagePresets.disabled = false;
    savePackagePresets.textContent = "儲存套餐";
  }
});

function renderProducts() {
  productList.innerHTML = products.length ? "" : '<div class="empty">目前沒有品項。</div>';
  products.forEach(product => {
    const row = document.createElement("div");
    row.className = `admin-product-row${product.active ? "" : " inactive"}`;
    row.innerHTML = `
      <div><strong>${escapeHtml(product.name)}</strong>${product.active ? "" : '<span class="status-chip rejected">已停用</span>'}</div>
      <div class="admin-product-actions">
        <button class="small-btn" data-action="rename" data-id="${product.id}" type="button">改名</button>
        <button class="small-btn" data-action="toggle" data-id="${product.id}" type="button">${product.active ? "停用" : "啟用"}</button>
        <button class="danger-outline" data-action="delete" data-id="${product.id}" type="button">刪除</button>
      </div>`;
    productList.appendChild(row);
  });

  productList.querySelectorAll("button[data-action]").forEach(button => {
    button.addEventListener("click", () => handleProductAction(button));
  });
}

async function handleProductAction(button) {
  const product = products.find(item => item.id === button.dataset.id);
  if (!product) return;

  if (button.dataset.action === "delete") {
    if (!confirm(`確定刪除「${product.name}」？歷史訂單仍會保留原品項名稱。`)) return;
    const { error } = await db.from("products").delete().eq("id", product.id);
    if (error) return showPageError(error.message);
  } else if (button.dataset.action === "rename") {
    const newName = prompt("輸入新的品項名稱", product.name)?.trim();
    if (!newName || newName === product.name) return;
    const { error } = await db.from("products").update({ name: newName }).eq("id", product.id);
    if (error) return showPageError(error.message);
  } else {
    const { error } = await db.from("products").update({ active: !product.active }).eq("id", product.id);
    if (error) return showPageError(error.message);
  }
  await loadProducts();
}

document.getElementById("addProductForm").addEventListener("submit", async event => {
  event.preventDefault();
  const input = document.getElementById("newProductName");
  const name = input.value.trim();
  if (!name) return;

  const nextSortOrder = products.reduce((max, item) => Math.max(max, item.sort_order || 0), 0) + 1;
  const { error } = await db.from("products").insert({ name, sort_order: nextSortOrder });
  if (error) return showPageError(error.code === "23505" ? "這個品項已存在。" : error.message);
  input.value = "";
  await loadProducts();
});

async function loadOrders() {
  if (isLoadingOrders) return;
  isLoadingOrders = true;
  updateOrderActions();
  orderHistorySummary.textContent = "載入中…";
  try {
    const pageSize = 500;
    const records = [];
    let lastId;
    while (true) {
      let query = db.from("orders")
        .select("id,order_date,meal_period,customer_name,customer_phone,customer_address,total,package_price,package_count,package_customized,created_at,order_items(product_name,quantity)")
        .order("id")
        .limit(pageSize);
      if (lastId) query = query.gt("id", lastId);
      const { data, error } = await query;
      if (error) throw error;
      if (!data?.length) break;
      records.push(...data);
      lastId = data[data.length - 1].id;
    }
    orders = records.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
    renderStatsAndOrders();
  } catch (error) {
    if (orders.length) renderOrderHistory();
    else {
      dailyOrderStats.innerHTML = '<tr><td colspan="9">訂單載入失敗，請重新整理。</td></tr>';
      dailyDishList.innerHTML = '<tr><td colspan="3">菜色統計載入失敗，請重新整理。</td></tr>';
      orderHistorySummary.textContent = "訂單載入失敗，請重新整理。";
    }
    throw error;
  } finally {
    isLoadingOrders = false;
    updateOrderActions();
  }
}

function updateOrderActions() {
  const busy = isLoadingOrders || isClearingOrders;
  clearOrdersButton.disabled = busy || !orders.length;
  refreshOrdersButton.disabled = busy;
  orderDateFilter.disabled = busy || !orderReport.days.length;
  exportOrdersButton.disabled = busy || isExportingOrders || !orders.length;
}

function renderDishTotals(list, dishes) {
  const entries = [...dishes].sort(([nameA, dishA], [nameB, dishB]) => dishB.total - dishA.total || nameA.localeCompare(nameB, "zh-TW"));
  list.innerHTML = entries.length ? "" : '<div class="empty">尚無菜色統計。</div>';
  entries.forEach(([name, dish]) => {
    const row = document.createElement("div");
    row.className = "summary-row";
    row.innerHTML = `<span>${escapeHtml(name)}</span><strong>${dish.total.toLocaleString("zh-TW")}</strong>`;
    list.appendChild(row);
  });
}

function renderStatsAndOrders() {
  orderReport = summarizeOrders(orders);
  const { total, days } = orderReport;
  document.getElementById("orderCount").textContent = total.orders.toLocaleString("zh-TW");
  document.getElementById("itemCount").textContent = total.items.toLocaleString("zh-TW");
  document.getElementById("package6000Count").textContent = total.package6000.toLocaleString("zh-TW");
  document.getElementById("package7000Count").textContent = total.package7000.toLocaleString("zh-TW");
  renderDishTotals(summaryList, total.dishes);

  const selectedDate = orderDateFilter.value;
  orderDateFilter.innerHTML = '<option value="">全部日期</option>';
  dailyOrderStats.innerHTML = days.length ? "" : '<tr><td colspan="9">目前沒有訂單。</td></tr>';
  days.forEach(day => {
    const row = document.createElement("tr");
    const dateOption = document.createElement("option");
    dateOption.value = day.date;
    dateOption.textContent = displayOrderDate(day.date);
    orderDateFilter.appendChild(dateOption);
    const counts = [
      day.orders, day.items, day.meals.lunch.orders, day.meals.dinner.orders, day.meals.unspecified.orders,
      day.package6000, day.package7000, day.noPackage
    ].map(count => `<td>${count.toLocaleString("zh-TW")}</td>`);
    row.innerHTML = `<th scope="row">${escapeHtml(displayOrderDate(day.date))}</th>${counts.join("")}`;
    dailyOrderStats.appendChild(row);
  });
  orderDateFilter.value = days.some(day => day.date === selectedDate) ? selectedDate : "";
  renderOrderHistory();
}

function renderOrderHistory() {
  const day = orderReport.days.find(entry => entry.date === orderDateFilter.value);
  const days = day ? [day] : orderReport.days;
  const totals = day || orderReport.total;
  const scope = day ? displayOrderDate(day.date) : "全部日期";
  orderHistorySummary.textContent = `${scope} · ${totals.orders.toLocaleString("zh-TW")} 筆訂單 · 共 ${totals.items.toLocaleString("zh-TW")} 份`;
  dailyDishScope.textContent = scope;
  const matrix = dailyDishMatrix(days);
  const headers = ["訂購日期", "餐期", "套餐", ...matrix.columns];
  dailyDishHead.innerHTML = `<tr>${headers.map(name => `<th scope="col">${escapeHtml(name)}</th>`).join("")}</tr>`;
  dailyDishList.innerHTML = matrix.rows.length ? matrix.rows.map(row => {
    const counts = row.values.map(count => `<td>${count.toLocaleString("zh-TW")}</td>`).join("");
    return `<tr${row.isTotal ? ' class="dish-report-total"' : ""}><td>${escapeHtml(displayOrderDate(row.date))}</td><td>${row.period}</td><th scope="row">${row.category}</th>${counts}</tr>`;
  }).join("") : '<tr><td colspan="3">目前沒有菜色份數。</td></tr>';

  const ordersByDate = new Map(days.map(({ date }) => [date, []]));
  for (const order of orders) {
    ordersByDate.get(orderDate(order))?.push(order);
  }
  history.innerHTML = days.length ? days.map(entry => `
    <section class="order-day">
      <div class="order-day-heading">
        <h3>${escapeHtml(displayOrderDate(entry.date))}</h3>
        <p>${entry.orders.toLocaleString("zh-TW")} 筆 · ${entry.items.toLocaleString("zh-TW")} 份</p>
      </div>
      <div class="order-day-list">${ordersByDate.get(entry.date).map(renderOrderCard).join("")}</div>
    </section>`).join("") : '<div class="empty">目前沒有訂單紀錄。</div>';

  history.querySelectorAll("button[data-order-id]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("確定刪除這筆訂單？")) return;
      const { error } = await db.from("orders").delete().eq("id", button.dataset.orderId);
      if (error) return showPageError(error.message);
      await loadOrders().catch(error => showPageError(error.message));
    });
  });
}

function renderOrderCard(order) {
  const itemText = (order.order_items || [])
    .map(item => `<li><span>${escapeHtml(item.product_name)}</span> <strong>× ${Number(item.quantity).toLocaleString("zh-TW")}</strong></li>`)
    .join("");
  const packageLabel = order.package_price
    ? `${formatPrice(order.package_price)} 元套餐 × ${orderPackageCount(order).toLocaleString("zh-TW")} 套${order.package_customized ? "（已微調）" : ""}`
    : "未指定套餐";
  return `
    <article class="order-card">
      <div class="order-card-head">
        <div>
          <h4>${escapeHtml(order.customer_name)} <span>共 ${Number(order.total).toLocaleString("zh-TW")} 份</span></h4>
          <span class="status-chip order-package${order.package_price ? " active" : ""}">${mealLabel(order)} · ${packageLabel}</span>
        </div>
        <button class="danger-outline" data-order-id="${escapeHtml(order.id)}" type="button">刪除</button>
      </div>
      <ul class="order-items">${itemText}</ul>
      <div class="order-meta">
        電話：${escapeHtml(order.customer_phone)}<br>
        地址：${escapeHtml(order.customer_address || "未填寫")}<br>
        建立：${formatDate(order.created_at)}
      </div>
    </article>`;
}

orderDateFilter.addEventListener("change", renderOrderHistory);

exportOrdersButton.addEventListener("click", async () => {
  if (exportOrdersButton.disabled) return;
  isExportingOrders = true;
  exportOrdersButton.textContent = "匯出中…";
  exportOrdersMessage.classList.add("hidden");
  updateOrderActions();
  try {
    await downloadWorkbook(orders, orderReport);
  } catch (error) {
    setMessage(exportOrdersMessage, `Excel 匯出失敗：${error.message}`);
  } finally {
    isExportingOrders = false;
    exportOrdersButton.textContent = "匯出全部 Excel";
    updateOrderActions();
  }
});

clearOrdersButton.addEventListener("click", () => {
  if (clearOrdersButton.disabled) return;
  clearOrdersMessage.classList.add("hidden");
  clearOrdersDialog.returnValue = "";
  clearOrdersDialog.showModal();
});

clearOrdersDialog.addEventListener("close", async () => {
  if (clearOrdersDialog.returnValue !== "confirm" || isClearingOrders) return;
  isClearingOrders = true;
  clearOrdersButton.textContent = "清除中…";
  updateOrderActions();

  try {
    const { error } = await db.rpc("clear_all_orders");
    if (error) throw error;
    orders = [];
    renderStatsAndOrders();
    try {
      await loadOrders();
      setMessage(clearOrdersMessage, "已清除全部訂單。", "success");
    } catch {
      renderStatsAndOrders();
      setMessage(clearOrdersMessage, "清除已完成，請重新整理訂單紀錄。", "success");
    }
  } catch (error) {
    setMessage(clearOrdersMessage, `清除失敗：${error.message}`);
  } finally {
    isClearingOrders = false;
    clearOrdersButton.textContent = "清除全部訂單";
    updateOrderActions();
  }
});

async function loadApplications() {
  applicationList.innerHTML = '<div class="empty">載入中…</div>';
  const { data, error } = await db
    .from("admin_profiles")
    .select("user_id,email,display_name,reason,status,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;

  applicationList.innerHTML = data.length ? "" : '<div class="empty">目前沒有管理者申請。</div>';
  data.forEach(application => {
    const row = document.createElement("div");
    row.className = "application-card";
    const isSelf = application.user_id === currentUser.id;
    const actions = isSelf ? "" : `
      <div class="application-actions">
        <button class="approve-btn" data-status="approved" data-user-id="${application.user_id}" type="button">核准</button>
        <button class="danger-outline" data-status="rejected" data-user-id="${application.user_id}" type="button">拒絕</button>
      </div>`;
    row.innerHTML = `
      <div class="application-head">
        <div>
          <strong>${escapeHtml(application.display_name || "未填姓名")}</strong>
          <div class="helper-text">${escapeHtml(application.email)}</div>
        </div>
        <span class="status-chip ${application.status}">${statusLabel(application.status)}</span>
      </div>
      <p>${escapeHtml(application.reason || "未填申請原因")}</p>
      <div class="application-footer"><small>${formatDate(application.created_at)}</small>${actions}</div>`;
    applicationList.appendChild(row);
  });

  applicationList.querySelectorAll("button[data-user-id]").forEach(button => {
    button.addEventListener("click", async () => {
      const nextStatus = button.dataset.status;
      if (!confirm(`確定要${nextStatus === "approved" ? "核准" : "拒絕"}這份申請？`)) return;
      const { error } = await db.rpc("review_admin_application", {
        p_user_id: button.dataset.userId,
        p_status: nextStatus
      });
      if (error) return showPageError(error.message);
      await loadApplications();
    });
  });
}

function statusLabel(status) {
  return ({ approved: "已核准", pending: "待審核", rejected: "未通過" })[status] || status;
}

async function loadDashboard() {
  pageMessage.classList.add("hidden");
  savePackagePresets.disabled = true;
  clearOrdersButton.disabled = true;
  try {
    const loadPackageEditor = Promise.all([loadProducts(), loadPackagePresets()]).then(() => {
      savePackagePresets.disabled = false;
    });
    await Promise.all([loadPackageEditor, loadOrders(), loadApplications()]);
  } catch (error) {
    showPageError(`後台資料載入失敗：${error.message}`);
  }
}

refreshOrdersButton.addEventListener("click", () => loadOrders().catch(error => showPageError(error.message)));
document.getElementById("refreshApplications").addEventListener("click", () => loadApplications().catch(error => showPageError(error.message)));

async function initialize() {
  try {
    db = createClient();
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    await handleSession(data.session);
    db.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => handleSession(session), 0);
    });
  } catch (error) {
    authPanel.querySelectorAll("input,textarea,button").forEach(element => { element.disabled = true; });
    showPageError(error.message || "後台載入失敗。");
  }
}

initialize();
