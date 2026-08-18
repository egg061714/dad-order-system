// Supabase 的「Project URL」與「Publishable key」可以安全地放在前端；
// 真正的資料權限由 supabase-schema.sql 內的 RLS 規則保護。
// 絕對不要把 service_role key 或資料庫密碼放進這個檔案。
window.APP_CONFIG = {
  supabaseUrl: "YOUR_SUPABASE_URL",
  supabasePublishableKey: "YOUR_SUPABASE_PUBLISHABLE_KEY"
};
