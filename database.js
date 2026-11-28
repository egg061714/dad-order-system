(function () {
  const config = window.APP_CONFIG || {};

  function hasValidConfig() {
    return Boolean(
      config.supabaseUrl &&
      config.supabasePublishableKey &&
      !config.supabaseUrl.startsWith("YOUR_") &&
      !config.supabasePublishableKey.startsWith("YOUR_")
    );
  }

  function createClient() {
    if (!hasValidConfig()) {
      throw new Error("網站尚未完成雲端資料庫設定，請管理者先填寫 config.js。");
    }
    if (!window.supabase?.createClient) {
      throw new Error("無法載入雲端資料庫程式庫，請檢查網路連線後重試。");
    }
    return window.supabase.createClient(
      config.supabaseUrl,
      config.supabasePublishableKey,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>'"]/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;"
    })[char]);
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString("zh-TW", { hour12: false });
    } catch {
      return iso;
    }
  }

  const taipeiDateFormat = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });

  function taipeiDate(value = new Date()) {
    const parts = taipeiDateFormat.formatToParts(new Date(value));
    const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    return `${fields.year}-${fields.month}-${fields.day}`;
  }

  window.orderSystem = { createClient, escapeHtml, formatDate, hasValidConfig, taipeiDate };
})();
