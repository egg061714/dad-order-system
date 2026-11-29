const { createClient, escapeHtml } = window.orderSystem;

const PACKAGE_PRICES = [6000, 7000];
const MAX_ORDER_PORTIONS = 100000;
const productList = document.getElementById("productList");
const orderDateInput = document.getElementById("orderDate");
const mealPeriodInput = document.getElementById("orderMealPeriod");
const totalInput = document.getElementById("orderTotal");
const badge = document.getElementById("counterBadge");
const message = document.getElementById("validationMessage");
const submitBtn = document.getElementById("submitOrder");
const successMessage = document.getElementById("successMessage");
const systemMessage = document.getElementById("systemMessage");
const packageStatus = document.getElementById("packageStatus");
const packageButtons = [...document.querySelectorAll("[data-package-price]")];
const packageCountInput = document.getElementById("packageCount");
const decreasePackageCount = document.getElementById("decreasePackageCount");
const increasePackageCount = document.getElementById("increasePackageCount");

let db;
let products = [];
let packagePresets = [];
let selectedPackagePrice = null;
let packageCount = 1;
let packageQuantities = new Map();
const packageAdjustments = new Map();
let isSubmitting = false;

function formatPrice(price) {
  return Number(price).toLocaleString("zh-TW");
}

function showSystemError(text) {
  systemMessage.textContent = text;
  systemMessage.classList.remove("hidden");
}

function renderProducts() {
  productList.innerHTML = "";

  if (products.length === 0) {
    productList.innerHTML = '<div class="empty">目前沒有可訂購品項，請聯絡管理者。</div>';
    updateValidation();
    return;
  }

  products.forEach(product => {
    const row = document.createElement("div");
    row.className = "product-row";
    row.innerHTML = `
      <div class="product-name">${escapeHtml(product.name)}</div>
      <div class="qty-control">
        <button type="button" data-action="minus" aria-label="減少 ${escapeHtml(product.name)} 數量">−</button>
        <input class="qty-input" data-id="${product.id}" type="number" min="0" step="1" value="0" aria-label="${escapeHtml(product.name)} 數量" />
        <button type="button" data-action="plus" aria-label="增加 ${escapeHtml(product.name)} 數量">＋</button>
      </div>`;
    productList.appendChild(row);
  });

  productList.querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => {
      const input = button.closest(".product-row").querySelector(".qty-input");
      const value = Number(input.value) || 0;
      input.value = button.dataset.action === "plus" ? value + 1 : Math.max(0, value - 1);
      handleManualQuantityChange(input);
    });
  });

  productList.querySelectorAll(".qty-input").forEach(input => {
    input.addEventListener("input", () => {
      input.value = Math.max(0, Math.floor(Number(input.value) || 0));
      handleManualQuantityChange(input);
    });
  });

  updateValidation();
}

function renderPackageButtons() {
  packageButtons.forEach(button => {
    const price = Number(button.dataset.packagePrice);
    const preset = packagePresets.find(item => Number(item.price) === price);
    const hasItems = Boolean(preset?.package_preset_items?.length);
    const selected = selectedPackagePrice === price;
    button.disabled = !hasItems;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });

  const hasPackage = selectedPackagePrice !== null;
  packageCountInput.disabled = !hasPackage;
  decreasePackageCount.disabled = !hasPackage || packageCount <= 1;
  increasePackageCount.disabled = !hasPackage || packageCount >= Number(packageCountInput.max);

  if (hasPackage) {
    const customized = packageAdjustments.size > 0;
    packageStatus.textContent = `${formatPrice(selectedPackagePrice)} 元套餐 × ${packageCount} 套${customized ? "（已微調）" : ""}`;
    packageStatus.className = `package-status selected${customized ? " customized" : ""}`;
    return;
  }

  const available = packagePresets.filter(item => item.package_preset_items?.length).length;
  packageStatus.textContent = available
    ? "請選擇套餐，或直接在下方手動輸入數量。"
    : "套餐內容尚未設定，請管理者先到後台設定。";
  packageStatus.className = "package-status";
}

function applyPackage(price) {
  const preset = packagePresets.find(item => Number(item.price) === price);
  if (!preset?.package_preset_items?.length) return;

  packageQuantities = new Map(
    preset.package_preset_items.map(item => [item.product_id, Number(item.quantity) || 0])
  );
  const portionsPerSet = [...packageQuantities.values()].reduce((sum, qty) => sum + qty, 0);
  const maxSets = Math.max(1, Math.floor(MAX_ORDER_PORTIONS / portionsPerSet));
  selectedPackagePrice = price;
  packageCountInput.max = String(maxSets);
  packageAdjustments.clear();
  successMessage.classList.add("hidden");
  setPackageCount(Math.min(packageCount, maxSets));
}

function setPackageCount(count) {
  packageCount = count;
  packageCountInput.value = String(count);
  document.querySelectorAll(".qty-input").forEach(input => {
    const id = input.dataset.id;
    input.value = Math.max(0, (packageQuantities.get(id) || 0) * count + (packageAdjustments.get(id) || 0));
  });
  totalInput.value = selectedTotal();
  renderPackageButtons();
  updateValidation();
}

function clearPackageSelection(options = {}) {
  selectedPackagePrice = null;
  packageCount = 1;
  packageCountInput.value = "1";
  packageQuantities.clear();
  packageAdjustments.clear();
  totalInput.value = "";
  document.querySelectorAll(".qty-input").forEach(input => { input.value = 0; });
  if (!options.keepSuccess) successMessage.classList.add("hidden");
  renderPackageButtons();
  updateValidation();
}

function handleManualQuantityChange(input) {
  if (selectedPackagePrice) {
    const id = input.dataset.id;
    const difference = Number(input.value) - (packageQuantities.get(id) || 0) * packageCount;
    if (difference) packageAdjustments.set(id, difference);
    else packageAdjustments.delete(id);
    totalInput.value = selectedTotal();
    renderPackageButtons();
  }
  updateValidation();
}

packageButtons.forEach(button => {
  button.addEventListener("click", () => applyPackage(Number(button.dataset.packagePrice)));
});
packageCountInput.addEventListener("input", () => {
  if (selectedPackagePrice && packageCountInput.validity.valid) setPackageCount(Number(packageCountInput.value));
  else updateValidation();
});
decreasePackageCount.addEventListener("click", () => setPackageCount(packageCount - 1));
increasePackageCount.addEventListener("click", () => setPackageCount(packageCount + 1));
document.getElementById("clearPackage").addEventListener("click", clearPackageSelection);

function selectedTotal() {
  return [...document.querySelectorAll(".qty-input")]
    .reduce((sum, element) => sum + (Number(element.value) || 0), 0);
}

function updateValidation() {
  const target = Number(totalInput.value) || 0;
  const selected = selectedTotal();
  badge.textContent = `已選 ${selected} / 總數 ${target}`;
  badge.className = "counter-badge neutral";

  if (!orderDateInput.validity.valid) {
    message.textContent = "請先選擇訂購日期。";
    message.style.color = "#b45309";
  } else if (!mealPeriodInput.validity.valid) {
    message.textContent = "請先選擇中午或晚上。";
    message.style.color = "#b45309";
  } else if (selectedPackagePrice && !packageCountInput.validity.valid) {
    message.textContent = `套餐套數請輸入 1 到 ${Number(packageCountInput.max).toLocaleString("zh-TW")} 的整數。`;
    message.style.color = "#b45309";
  } else if (selected > MAX_ORDER_PORTIONS || target > MAX_ORDER_PORTIONS) {
    message.textContent = "單筆訂單最多 100,000 份。";
    message.style.color = "#b45309";
  } else if (!Number.isInteger(target)) {
    message.textContent = "總訂購數量請輸入整數。";
    message.style.color = "#b45309";
  } else if (target <= 0) {
    message.textContent = "請先輸入總訂購數量或套用套餐。";
    message.style.color = "#6b7280";
  } else if (selected === target) {
    badge.className = "counter-badge ok";
    message.textContent = "✓ 數量正確，可以送出訂單。";
    message.style.color = "#15803d";
  } else if (selected < target) {
    badge.className = "counter-badge warn";
    message.textContent = `還差 ${target - selected} 份。`;
    message.style.color = "#b45309";
  } else {
    badge.className = "counter-badge bad";
    message.textContent = `已超過 ${selected - target} 份。`;
    message.style.color = "#b91c1c";
  }
  validateForm();
}

function validateForm() {
  const name = document.getElementById("customerName").value.trim();
  const phone = document.getElementById("customerPhone").value.trim();
  const target = Number(totalInput.value);
  submitBtn.disabled = Boolean(
    isSubmitting || !db || !name || !phone || !orderDateInput.validity.valid || !mealPeriodInput.validity.valid ||
    (selectedPackagePrice && !packageCountInput.validity.valid) ||
    !Number.isInteger(target) || target <= 0 || target > MAX_ORDER_PORTIONS ||
    products.length === 0 || selectedTotal() !== target
  );
}

["customerName", "customerPhone", "orderDate", "orderMealPeriod"].forEach(id => {
  document.getElementById(id).addEventListener("input", updateValidation);
});
totalInput.addEventListener("input", updateValidation);

submitBtn.addEventListener("click", async () => {
  if (submitBtn.disabled) return;
  const items = [...document.querySelectorAll(".qty-input")]
    .map(element => ({ product_id: element.dataset.id, qty: Number(element.value) || 0 }))
    .filter(item => item.qty > 0);
  const customerName = document.getElementById("customerName").value.trim();
  const orderDate = orderDateInput.value;
  const orderDateText = orderDateInput.selectedOptions[0].textContent;
  const mealPeriod = mealPeriodInput.value;
  const mealText = mealPeriodInput.selectedOptions[0].textContent;
  const orderTotal = selectedTotal();
  const packagePrice = selectedPackagePrice;
  const purchasedSets = packagePrice ? packageCount : null;

  isSubmitting = true;
  submitBtn.textContent = "送出中…";
  successMessage.classList.add("hidden");
  systemMessage.classList.add("hidden");
  validateForm();

  const { error } = await db.rpc("submit_order_for_meal_with_package_count", {
    p_customer_name: customerName,
    p_customer_phone: document.getElementById("customerPhone").value.trim(),
    p_customer_address: document.getElementById("customerAddress").value.trim(),
    p_items: items,
    p_package_price: packagePrice,
    p_package_customized: packageAdjustments.size > 0,
    p_package_count: purchasedSets,
    p_order_date: orderDate,
    p_meal_period: mealPeriod
  });

  isSubmitting = false;
  submitBtn.textContent = "送出訂單";

  if (error) {
    showSystemError(`訂單送出失敗：${error.message}`);
    updateValidation();
    return;
  }

  const packageText = packagePrice ? `，${formatPrice(packagePrice)} 元套餐 × ${purchasedSets} 套` : "";
  successMessage.textContent = `訂單已送出：${orderDateText} ${mealText}，${customerName}${packageText}，共 ${orderTotal} 份。`;
  successMessage.classList.remove("hidden");

  document.getElementById("customerName").value = "";
  document.getElementById("customerPhone").value = "";
  document.getElementById("customerAddress").value = "";
  orderDateInput.value = "";
  mealPeriodInput.value = "";
  clearPackageSelection({ keepSuccess: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
});

async function initialize() {
  productList.innerHTML = '<div class="empty">正在載入品項…</div>';
  try {
    db = createClient();
    const [productResult, packageResult] = await Promise.all([
      db.from("products")
        .select("id,name")
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
      db.from("package_presets")
        .select("id,price,name,package_preset_items(product_id,quantity)")
        .eq("active", true)
        .in("price", PACKAGE_PRICES)
        .order("price", { ascending: true })
    ]);

    if (productResult.error) throw productResult.error;
    if (packageResult.error) throw packageResult.error;
    products = productResult.data || [];
    packagePresets = packageResult.data || [];
    renderProducts();
    renderPackageButtons();
  } catch (error) {
    db = null;
    products = [];
    packagePresets = [];
    productList.innerHTML = '<div class="empty">暫時無法載入品項。</div>';
    packageStatus.textContent = "暫時無法載入套餐。";
    showSystemError(error.message || "系統載入失敗，請稍後再試。");
    updateValidation();
  }
}

initialize();
