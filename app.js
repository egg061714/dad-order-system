const { createClient, escapeHtml } = window.orderSystem;

const productList = document.getElementById("productList");
const totalInput = document.getElementById("orderTotal");
const badge = document.getElementById("counterBadge");
const message = document.getElementById("validationMessage");
const submitBtn = document.getElementById("submitOrder");
const successMessage = document.getElementById("successMessage");
const systemMessage = document.getElementById("systemMessage");

let db;
let products = [];
let isSubmitting = false;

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
      let value = Number(input.value) || 0;
      value = button.dataset.action === "plus" ? value + 1 : Math.max(0, value - 1);
      input.value = value;
      updateValidation();
    });
  });

  productList.querySelectorAll(".qty-input").forEach(input => {
    input.addEventListener("input", () => {
      const value = Math.max(0, Math.floor(Number(input.value) || 0));
      input.value = value;
      updateValidation();
    });
  });

  updateValidation();
}

function selectedTotal() {
  return [...document.querySelectorAll(".qty-input")]
    .reduce((sum, element) => sum + (Number(element.value) || 0), 0);
}

function updateValidation() {
  const target = Math.floor(Number(totalInput.value) || 0);
  const selected = selectedTotal();
  badge.textContent = `已選 ${selected} / 總數 ${target}`;
  badge.className = "counter-badge neutral";

  if (target <= 0) {
    message.textContent = "請先輸入總訂購數量。";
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
  const address = document.getElementById("customerAddress").value.trim();
  const target = Math.floor(Number(totalInput.value) || 0);
  submitBtn.disabled = Boolean(
    isSubmitting || !db || !name || !phone || !address ||
    target <= 0 || products.length === 0 || selectedTotal() !== target
  );
}

["customerName", "customerPhone", "customerAddress", "orderTotal"].forEach(id => {
  document.getElementById(id).addEventListener("input", updateValidation);
});

submitBtn.addEventListener("click", async () => {
  const items = [...document.querySelectorAll(".qty-input")]
    .map(element => ({ product_id: element.dataset.id, qty: Number(element.value) || 0 }))
    .filter(item => item.qty > 0);

  isSubmitting = true;
  submitBtn.textContent = "送出中…";
  successMessage.classList.add("hidden");
  systemMessage.classList.add("hidden");
  validateForm();

  const { error } = await db.rpc("submit_order", {
    p_customer_name: document.getElementById("customerName").value.trim(),
    p_customer_phone: document.getElementById("customerPhone").value.trim(),
    p_customer_address: document.getElementById("customerAddress").value.trim(),
    p_items: items
  });

  isSubmitting = false;
  submitBtn.textContent = "送出訂單";

  if (error) {
    showSystemError(`訂單送出失敗：${error.message}`);
    updateValidation();
    return;
  }

  const customerName = document.getElementById("customerName").value.trim();
  const orderTotal = Number(totalInput.value);
  successMessage.textContent = `訂單已送出：${customerName}，共 ${orderTotal} 份。`;
  successMessage.classList.remove("hidden");

  document.getElementById("customerName").value = "";
  document.getElementById("customerPhone").value = "";
  document.getElementById("customerAddress").value = "";
  totalInput.value = "";
  document.querySelectorAll(".qty-input").forEach(element => { element.value = 0; });
  updateValidation();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

async function initialize() {
  productList.innerHTML = '<div class="empty">正在載入品項…</div>';
  try {
    db = createClient();
    const { data, error } = await db
      .from("products")
      .select("id,name")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    if (error) throw error;
    products = data || [];
    renderProducts();
  } catch (error) {
    db = null;
    products = [];
    productList.innerHTML = '<div class="empty">暫時無法載入品項。</div>';
    showSystemError(error.message || "系統載入失敗，請稍後再試。");
    updateValidation();
  }
}

initialize();
