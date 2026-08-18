// Supabase 的「Project URL」與「Publishable key」可以安全地放在前端；
// 真正的資料權限由 supabase-schema.sql 內的 RLS 規則保護。
// 絕對不要把 service_role key 或資料庫密碼放進這個檔案。
window.APP_CONFIG = {
  supabaseUrl: "https://ztkvyrdghnpeamoxtdde.supabase.co",
  supabasePublishableKey: "sb_publishable_Gs1c0J5t7I73B_qsGgpG-Q_eUSshNFt"
};
